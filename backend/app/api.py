import os
from dataclasses import dataclass, field
from pathlib import PureWindowsPath
from threading import RLock
from time import monotonic
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.requests import ClientDisconnect

from .datasets import (
    MAX_BYTES, DatasetError, Operation, Table, cell_text, export_table, missing, read_csv, read_excel,
    Cell, duplicate_indexes, value_kind,
)
from .processing import Change, Statistics, analyze, transform

SESSION_TTL = 30 * 60
MAX_SESSIONS = 8
MAX_UPLOADS = 2

router = APIRouter(prefix="/api/datasets")
lock = RLock()
active_uploads = 0


@dataclass
class Session:
    filename: str
    size: int
    sheet: str | None
    original: Table
    current: Table
    statistics: Statistics
    touched: float = field(default_factory=monotonic)
    revision: int = 0
    previous: Table | None = None
    applied: dict[Operation, int] = field(default_factory=dict)
    previous_applied: dict[Operation, int] = field(default_factory=dict)


sessions: dict[str, Session] = {}


def prune_sessions() -> None:
    with lock:
        cutoff = monotonic() - SESSION_TTL
        for key in [key for key, session in sessions.items() if session.touched < cutoff]:
            del sessions[key]


def get_session(dataset_id: str) -> Session:
    prune_sessions()
    session = sessions.get(dataset_id)
    if session is None:
        raise DatasetError("expired", 404)
    session.touched = monotonic()
    return session


def check_revision(session: Session, revision: int) -> None:
    if revision != session.revision:
        raise DatasetError("stale", 409)


class Dataset(BaseModel):
    id: str
    filename: str
    size: int
    sheet: str | None
    revision: int
    can_undo: bool
    statistics: Statistics
    applied: dict[Operation, int]


class SheetChoices(BaseModel):
    sheets: list[str]


class PreviewRow(BaseModel):
    index: int
    id: int
    values: list[str | int | float | bool | None]
    missing: list[int]
    inconsistent: list[int]


class Preview(BaseModel):
    revision: int
    total: int
    rows: list[PreviewRow]


class Impact(BaseModel):
    affected: int
    row_count: int
    column_count: int


class Revision(BaseModel):
    revision: int = Field(ge=0)


class Report(BaseModel):
    filename: str
    sheet: str | None
    statistics: Statistics
    applied: dict[Operation, int]


def describe(dataset_id: str, session: Session) -> Dataset:
    return Dataset(
        id=dataset_id, filename=session.filename, size=session.size, sheet=session.sheet,
        revision=session.revision, can_undo=session.previous is not None, statistics=session.statistics,
        applied=session.applied,
    )


def import_file(filename: str, data: bytes, extension: str, sheet: str | None) -> Session | SheetChoices:
    table = read_csv(data) if extension == ".csv" else read_excel(data, sheet)
    if isinstance(table, list):
        return SheetChoices(sheets=table)
    return Session(filename, len(data), sheet, table, table, analyze(table))


@router.post("", response_model=Dataset | SheetChoices)
async def upload(
    request: Request,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    sheet: Annotated[str | None, Query(max_length=31)] = None,
) -> Dataset | SheetChoices:
    global active_uploads
    filename = PureWindowsPath(filename).name
    extension = os.path.splitext(filename)[1].lower()
    if extension not in (".csv", ".xlsx"):
        raise DatasetError("invalid", 415)
    with lock:
        if active_uploads >= MAX_UPLOADS:
            raise DatasetError("busy", 503)
        active_uploads += 1
    try:
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > MAX_BYTES:
                raise DatasetError("large", 413)
            data.extend(chunk)
        if not data:
            raise DatasetError("empty")
        imported = await run_in_threadpool(import_file, filename, bytes(data), extension, sheet)
        if await request.is_disconnected():
            raise ClientDisconnect()
        if isinstance(imported, SheetChoices):
            return imported
        with lock:
            prune_sessions()
            if len(sessions) >= MAX_SESSIONS:
                raise DatasetError("busy", 503)
            dataset_id = uuid4().hex
            result = describe(dataset_id, imported)
            sessions[dataset_id] = imported
            return result
    except ClientDisconnect as error:
        raise DatasetError("upload_cancelled", 499) from error
    finally:
        with lock:
            active_uploads -= 1


@router.get("/{dataset_id}")
def summary(dataset_id: str) -> Dataset:
    with lock:
        return describe(dataset_id, get_session(dataset_id))


@router.delete("/{dataset_id}", status_code=204)
def release(dataset_id: str) -> Response:
    with lock:
        sessions.pop(dataset_id, None)
    return Response(status_code=204)


@router.get("/{dataset_id}/rows")
def preview(
    dataset_id: str,
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 15,
    search: Annotated[str, Query(max_length=200)] = "",
    column: Annotated[int | None, Query(ge=0)] = None,
    missing_only: bool = False,
    anomaly: Literal["all", "duplicates", "missing", "type"] = "all",
) -> Preview:
    with lock:
        session = get_session(dataset_id)
        table, revision, stats = session.current, session.revision, session.statistics
    if column is not None and column >= len(table.columns):
        raise DatasetError("invalid_cell")
    needle = search.casefold()
    start = (page - 1) * limit
    total = 0
    result = []
    expected = [(index, col.expected_kind) for index, col in enumerate(stats.columns) if col.expected_kind]
    scoped_types = [(index, kind) for index, kind in expected if column is None or index == column]
    duplicates = duplicate_indexes(table.rows, include_first=True) if anomaly == "duplicates" and stats.duplicates else set()
    filter_missing = anomaly == "missing" or (anomaly == "all" and missing_only)
    filtered = bool(needle or filter_missing or anomaly != "all")

    def inconsistent(value: Cell, kind: str) -> bool:
        return not missing(value) and value_kind(value) != kind

    for index in range(len(table.rows)) if filtered else range(start, min(start + limit, len(table.rows))):
        row = table.rows[index]
        if filtered:
            if anomaly == "duplicates" and index not in duplicates:
                continue
            cells = row if column is None else (row[column],)
            if filter_missing and not any(map(missing, cells)):
                continue
            if needle and not any(not missing(value) and needle in str(cell_text(value)).casefold() for value in cells):
                continue
            if anomaly == "type" and not any(inconsistent(row[col], kind) for col, kind in scoped_types):
                continue
        if not filtered or start <= total < start + limit:
            result.append(PreviewRow(
                index=index, id=table.row_ids[index], values=[cell_text(value) for value in row],
                missing=[idx for idx, value in enumerate(row) if missing(value)],
                inconsistent=[idx for idx, kind in expected if inconsistent(row[idx], kind)],
            ))
        total += 1
    return Preview(revision=revision, total=total if filtered else len(table.rows), rows=result)


@router.post("/{dataset_id}/impact")
def impact(dataset_id: str, change: Change) -> Impact:
    with lock:
        session = get_session(dataset_id)
        check_revision(session, change.revision)
        table = session.current
    result = transform(table, change)
    return Impact(affected=result.affected, row_count=len(result.table.rows),
                  column_count=len(result.table.columns))


@router.post("/{dataset_id}/clean")
def clean(dataset_id: str, change: Change) -> Dataset:
    with lock:
        session = get_session(dataset_id)
        check_revision(session, change.revision)
        table = session.current
    result = transform(table, change)
    statistics = analyze(result.table) if result.affected else None
    with lock:
        session = get_session(dataset_id)
        check_revision(session, change.revision)
        if statistics is not None:
            session.previous, session.current = session.current, result.table
            session.statistics = statistics
            session.previous_applied = session.applied
            session.applied = {
                **session.applied, change.operation: session.applied.get(change.operation, 0) + result.affected,
            }
            session.revision += 1
        return describe(dataset_id, session)


@router.post("/{dataset_id}/{action}")
def restore(dataset_id: str, action: Literal["undo", "reset"], request: Revision) -> Dataset:
    with lock:
        session = get_session(dataset_id)
        check_revision(session, request.revision)
        target = session.original if action == "reset" else session.previous
        if target is None:
            raise DatasetError("nothing_to_undo", 409)
        session.statistics = analyze(target)
        session.current, session.previous = target, None
        session.applied = {} if action == "reset" else session.previous_applied
        session.previous_applied = {}
        session.revision += 1
        return describe(dataset_id, session)


@router.get("/{dataset_id}/export/{format_name}")
def download(dataset_id: str, format_name: Literal["csv", "xlsx", "json"],
             revision: Annotated[int | None, Query(ge=0)] = None) -> Response:
    with lock:
        session = get_session(dataset_id)
        if revision is not None:
            check_revision(session, revision)
        table, statistics, filename = session.current, session.statistics, session.filename
        report = Report(filename=filename, sheet=session.sheet, statistics=statistics, applied=session.applied)
    stem = os.path.splitext(filename)[0]
    suffix = "report" if format_name == "json" else "cleaned"
    name = quote(f"{stem}_{suffix}.{format_name}", safe="")
    media_types = {
        "csv": "text/csv",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "json": "application/json",
    }
    data = report.model_dump_json() if format_name == "json" else export_table(table, format_name)
    return Response(data, media_type=media_types[format_name], headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{name}",
    })
