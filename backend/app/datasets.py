import csv
import io
import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from math import isfinite
from typing import Literal
from zipfile import ZipFile

from defusedxml.ElementTree import iterparse
from openpyxl import Workbook, load_workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.utils.cell import coordinate_to_tuple
from openpyxl.worksheet._read_only import ReadOnlyWorksheet
from openpyxl.worksheet.formula import ArrayFormula
from openpyxl.xml.constants import SHEET_MAIN_NS

MAX_BYTES = 10_000_000
MAX_ROWS = 100_000
MAX_COLUMNS = 256
MAX_CELLS = 500_000
MAX_TEXT = 10_000_000
MAX_CELL_LENGTH = 32_767
MAX_XLSX_ENTRIES = 2_000
MAX_XLSX_EXPANDED_BYTES = 40_000_000
INVALID_TEXT = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]")

# Stop buffering oversized CSV fields at the same limit as Excel cells.
csv.field_size_limit(MAX_CELL_LENGTH)

Cell = str | int | float | bool | date | datetime | time | timedelta | None
Row = tuple[Cell, ...]
Operation = Literal["duplicates", "empty_rows", "empty_columns", "trim", "fill", "edit"]


class DatasetError(Exception):
    def __init__(self, code: str, status: int = 422) -> None:
        self.code = code
        self.status = status


@dataclass(frozen=True)
class Table:
    columns: tuple[str, ...]
    rows: tuple[Row, ...]
    row_ids: tuple[int, ...]
    column_ids: tuple[int, ...]


def missing(value: Cell) -> bool:
    return value is None or isinstance(value, str) and not value.strip()


def check_shape(width: int, rows: int) -> None:
    if width > MAX_COLUMNS:
        raise DatasetError("column_limit", 413)
    if rows > MAX_ROWS:
        raise DatasetError("row_limit", 413)
    if width * rows > MAX_CELLS:
        raise DatasetError("cell_count_limit", 413)


def text_length(row: Sequence[Cell]) -> int:
    return sum(len(value) for value in row if isinstance(value, str))


def validate_cells(row: Sequence[Cell]) -> None:
    for value in row:
        if isinstance(value, str):
            if len(value) > MAX_CELL_LENGTH:
                raise DatasetError("cell_length_limit", 413)
            if INVALID_TEXT.search(value):
                raise DatasetError("malformed")
        elif isinstance(value, float) and not isfinite(value):
            raise DatasetError("malformed")
        elif value is not None and not isinstance(value, (int, float, date, time, timedelta)):
            raise DatasetError("malformed")


def make_table(records: Iterator[Sequence[Cell]], *, rectangular: bool) -> Table:
    header = next(records, None)
    if not header or all(missing(value) for value in header):
        raise DatasetError("empty")
    width = len(header)
    check_shape(width, 0)
    columns = tuple("" if value is None else str(value) for value in header)
    validate_cells(columns)
    size = text_length(columns)
    rows: list[Row] = []
    for record in records:
        if len(record) > width or rectangular and record and len(record) < width:
            raise DatasetError("malformed")
        check_shape(width, len(rows) + 1)
        validate_cells(record)
        size += text_length(record)
        if size > MAX_TEXT:
            raise DatasetError("import_text_limit", 413)
        rows.append(tuple(record) + (None,) * (width - len(record)))
    if not rows or all(all(map(missing, row)) for row in rows):
        raise DatasetError("empty")
    return Table(columns, tuple(rows), tuple(range(len(rows))), tuple(range(width)))


def read_csv(data: bytes) -> Table:
    try:
        if data.startswith((b"\xff\xfe", b"\xfe\xff")):
            source = data.decode("utf-16")
        else:
            try:
                source = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                source = data.decode("cp1252")
        if INVALID_TEXT.search(source):
            raise DatasetError("malformed")
        if not source.strip():
            raise DatasetError("empty")

        # Infer the dialect using the header and then validate every record.
        header = source.split("\n", 1)[0]
        try:
            delimiter = csv.Sniffer().sniff(header, delimiters=",;\t|").delimiter
        except csv.Error:
            delimiter = ","
        records = csv.reader(io.StringIO(source, newline=""), delimiter=delimiter, strict=True)
        return make_table(records, rectangular=True)
    except csv.Error as error:
        if str(error) == f"field larger than field limit ({MAX_CELL_LENGTH})":
            raise DatasetError("cell_length_limit", 413) from error
        raise DatasetError("malformed") from error
    except UnicodeError as error:
        raise DatasetError("malformed") from error


def worksheet_shape(worksheet: ReadOnlyWorksheet) -> tuple[int, int]:
    # Check physical coordinates before openpyxl pads gaps or clips values to the declared dimensions.
    sheet_data, row_tag, cell_tag = (f"{{{SHEET_MAIN_NS}}}{tag}" for tag in ("sheetData", "row", "c"))
    row = width = column = 0
    in_data = in_row = False
    with worksheet._get_source() as source:
        for event, element in iterparse(source, events=("start", "end")):
            if event == "end":
                if element.tag == row_tag:
                    in_row = False
                elif element.tag == sheet_data:
                    in_data = False
                element.clear()
                continue
            if element.tag == sheet_data:
                in_data = True
            elif element.tag == row_tag:
                next_row = int(element.get("r", row + 1))
                if not in_data or in_row or next_row <= row:
                    raise DatasetError("xlsx_layout")
                row, column, in_row = next_row, 0, True
                check_shape(width, row - 1)
            elif element.tag == cell_tag:
                address = element.get("r")
                cell_row, next_column = coordinate_to_tuple(address) if address else (row, column + 1)
                if not in_row or cell_row != row or next_column <= column:
                    raise DatasetError("xlsx_layout")
                column = next_column
                if column > width:
                    width = column
                    check_shape(width, row - 1)
    return width, row


def read_excel(data: bytes, sheet: str | None) -> Table | list[str]:
    try:
        with ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_XLSX_ENTRIES:
                raise DatasetError("xlsx_entry_limit", 413)
            if sum(item.file_size for item in entries) > MAX_XLSX_EXPANDED_BYTES:
                raise DatasetError("xlsx_expanded_limit", 413)
            if any(name.lower().endswith("/vbaproject.bin") for name in archive.namelist()):
                raise DatasetError("malformed")
        workbook = load_workbook(io.BytesIO(data), read_only=True, keep_links=False)
        try:
            names = [worksheet.title for worksheet in workbook.worksheets]
            if not names:
                raise DatasetError("empty")
            if sheet is None and len(names) > 1:
                return names
            if sheet is not None and sheet not in names:
                raise DatasetError("invalid_sheet")
            worksheet = workbook[sheet if sheet is not None else names[0]]
            width, rows = worksheet_shape(worksheet)
            if not width:
                raise DatasetError("empty")
            records = (tuple(value.text if isinstance(value, ArrayFormula) else value for value in row)
                       for row in worksheet.iter_rows(max_col=width, max_row=rows, values_only=True))
            return make_table(records, rectangular=False)
        finally:
            workbook.close()
    except DatasetError:
        raise
    except Exception as error:
        # openpyxl can raise errors from ZIP, XML and worksheet decoders.
        raise DatasetError("malformed") from error


def value_kind(value: Cell) -> str:
    if isinstance(value, (date, time)):
        return "date"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return "number"
    if isinstance(value, str):
        text = value.strip()
        if re.fullmatch(r"[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?", text):
            return "number"
        try:
            date.fromisoformat(text)
            return "date"
        except ValueError:
            pass
        for format_string in ("%d/%m/%Y", "%m/%d/%Y"):
            if not re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}", text):
                break
            try:
                datetime.strptime(text, format_string)
                return "date"
            except ValueError:
                continue
    return "text"


def duplicate_indexes(rows: tuple[Row, ...], *, include_first: bool = False) -> set[int]:
    first_indexes = {}
    duplicates = set()
    for index, row in enumerate(rows):
        # Include each type to distinguish e.g. Excel TRUE from numeric 1.
        key = tuple((type(value), value) for value in row)
        first = first_indexes.setdefault(key, index)
        if first != index:
            duplicates.add(index)
            if include_first:
                duplicates.add(first)
    return duplicates


def cell_text(value: Cell) -> str | int | float | bool | None:
    if isinstance(value, (date, time)):
        return value.isoformat()
    if isinstance(value, timedelta):
        return str(value)
    return value


def export_table(table: Table, format_name: Literal["csv", "xlsx"]) -> bytes:
    if format_name == "csv":
        def safe_csv(value: Cell) -> Cell:
            if isinstance(value, str) and (value[:1] in ("\t", "\r", "\n")
                    or value.lstrip().startswith(("=", "+", "-", "@", "＝", "＋", "－", "＠"))):
                return "'" + value
            return cell_text(value)

        output = io.StringIO(newline="")
        writer = csv.writer(output)
        writer.writerow(safe_csv(value) for value in table.columns)
        writer.writerows(tuple(safe_csv(value) for value in row) for row in table.rows)
        return output.getvalue().encode("utf-8-sig")

    def literal(value: Cell):
        if isinstance(value, str):
            cell = WriteOnlyCell(sheet, value=value)
            cell.data_type = "s"
            return cell
        return value

    workbook = Workbook(write_only=True)
    sheet = workbook.create_sheet("Data")
    sheet.append([literal(value) for value in table.columns])
    for row in table.rows:
        sheet.append([literal(value) for value in row])
    output_bytes = io.BytesIO()
    workbook.save(output_bytes)
    return output_bytes.getvalue()
