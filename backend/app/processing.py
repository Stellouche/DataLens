from collections import Counter
from dataclasses import dataclass, replace

from pydantic import BaseModel, Field, model_validator

from .datasets import (
    INVALID_TEXT, MAX_CELL_LENGTH, MAX_TEXT, DatasetError, Operation, Row, Table,
    cell_text, duplicate_indexes, missing, text_length, value_kind,
)


class ColumnStats(BaseModel):
    id: int
    name: str
    missing: int
    empty: bool
    numbers: int
    dates: int
    text: int
    expected_kind: str | None
    inconsistent: int


class Statistics(BaseModel):
    row_count: int
    column_count: int
    duplicates: int
    missing: int
    issue_columns: int
    empty_rows: int
    completeness: float
    columns: list[ColumnStats]


def analyze(table: Table) -> Statistics:
    columns = []
    for index, name in enumerate(table.columns):
        kinds: Counter[str] = Counter()
        for row in table.rows:
            value = row[index]
            kinds["missing" if missing(value) else value_kind(value)] += 1
        populated = len(table.rows) - kinds["missing"]
        expected = next((kind for kind in ("number", "date")
                         if kinds[kind] >= 3 and kinds[kind] * 5 >= populated * 4), None)
        columns.append(ColumnStats(
            id=table.column_ids[index], name=name, missing=kinds["missing"], empty=populated == 0 and bool(table.rows),
            numbers=kinds["number"], dates=kinds["date"], text=kinds["text"],
            expected_kind=expected, inconsistent=populated - kinds[expected] if expected else 0,
        ))
    missing_count = sum(column.missing for column in columns)
    cell_count = len(table.rows) * len(table.columns)
    return Statistics(
        row_count=len(table.rows), column_count=len(table.columns),
        duplicates=len(duplicate_indexes(table.rows)), missing=missing_count,
        issue_columns=sum(bool(column.missing or column.inconsistent) for column in columns),
        empty_rows=sum(all(map(missing, row)) for row in table.rows),
        completeness=round(100 * (cell_count - missing_count) / cell_count, 1) if cell_count else 0,
        columns=columns,
    )


class Change(BaseModel):
    operation: Operation
    revision: int = Field(ge=0)
    value: str | None = Field(default=None, max_length=MAX_CELL_LENGTH)
    row: int | None = Field(default=None, ge=0)
    row_id: int | None = Field(default=None, ge=0)
    column: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_operation(self):
        if self.operation in ("edit", "fill"):
            if self.value is None or INVALID_TEXT.search(self.value):
                raise ValueError("Invalid cell value")
            if self.operation == "fill" and not self.value.strip():
                raise ValueError("Replacement must contain a value")
        if self.operation == "edit" and ((self.row_id is None) == (self.row is None) or self.column is None):
            raise ValueError("Cell coordinates are required")
        return self


@dataclass(frozen=True)
class ChangeResult:
    table: Table
    affected: int


def transform(table: Table, change: Change) -> ChangeResult:
    rows = table.rows
    columns = table.columns
    operation = change.operation
    if operation in ("duplicates", "empty_rows"):
        removed = duplicate_indexes(rows) if operation == "duplicates" else {
            index for index, row in enumerate(rows) if all(map(missing, row))
        }
        kept = [index for index in range(len(rows)) if index not in removed]
        return ChangeResult(
            replace(table, rows=tuple(rows[index] for index in kept),
                    row_ids=tuple(table.row_ids[index] for index in kept)), len(removed),
        )
    if operation == "empty_columns":
        keep = [index for index in range(len(columns)) if not rows
                or any(not missing(row[index]) for row in rows)]
        if not keep:
            raise DatasetError("last_column")
        return ChangeResult(Table(tuple(columns[index] for index in keep),
                                  tuple(tuple(row[index] for index in keep) for row in rows), table.row_ids,
                                  tuple(table.column_ids[index] for index in keep)),
                            len(columns) - len(keep))
    if operation == "edit":
        row_index, column_index = change.row, change.column
        if change.row_id is not None:
            try:
                row_index = table.row_ids.index(change.row_id)
            except ValueError as error:
                raise DatasetError("invalid_cell") from error
        if row_index is None or column_index is None or row_index >= len(rows) or column_index >= len(columns):
            raise DatasetError("invalid_cell")
        original = rows[row_index][column_index]
        display = cell_text(original)
        if str(display if display is not None else "") == change.value:
            return ChangeResult(table, 0)
        updated = rows[row_index][:column_index] + (change.value,) + rows[row_index][column_index + 1:]
        if text_length(columns) + sum(text_length(row) for row in rows) - text_length(rows[row_index]) + text_length(updated) > MAX_TEXT:
            raise DatasetError("edit_text_limit", 413)
        return ChangeResult(replace(table, rows=rows[:row_index] + (updated,) + rows[row_index + 1:]), 1)

    if operation == "fill" and change.column is not None and change.column >= len(columns):
        raise DatasetError("invalid_cell")
    affected = 0
    size = text_length(columns)
    result_rows: list[Row] = []
    for row in rows:
        if operation == "trim":
            updated = tuple(value.strip() if isinstance(value, str) else value for value in row)
        elif change.column is None:
            updated = tuple(change.value if missing(value) else value for value in row)
        else:
            index = change.column
            updated = row[:index] + (change.value if missing(row[index]) else row[index],) + row[index + 1:]
        affected += sum(before != after for before, after in zip(row, updated))
        size += text_length(updated)
        if size > MAX_TEXT:
            raise DatasetError("edit_text_limit", 413)
        result_rows.append(updated if updated != row else row)
    return ChangeResult(replace(table, rows=tuple(result_rows)), affected)
