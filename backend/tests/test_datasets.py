import csv
from io import BytesIO, StringIO
from pathlib import Path
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook
from starlette.requests import ClientDisconnect, Request

from app import api, datasets, processing
from app.main import app

CSV = (
    "ID;Montant;Nom;Vide\r\n"
    "001;12; Élise ;\r\n"
    "001;12; Élise ;\r\n"
    "002;18;Sacha;\r\n"
    "003;22;   ;\r\n"
    "004;inconnu;Morgan;\r\n"
    ";;;\r\n"
).encode("cp1252")


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def upload(client, data=CSV, filename="contacts.csv", **params):
    return client.post("/api/datasets", params={"filename": filename, **params}, content=data)


@pytest.fixture
def dataset_url(client):
    response = upload(client)
    assert response.status_code == 200
    path = "/api/datasets/" + response.json()["id"]
    yield path
    client.delete(path)


def workbook_bytes() -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Autre"
    sheet.append(["Key"])
    sheet.append(["other"])
    sheet = workbook.create_sheet("Ventes")
    sheet.append(["ID", "Montant", "Calcul"])
    sheet.append(["007", 14.5, "=1+1"])
    data = BytesIO()
    workbook.save(data)
    return data.getvalue()


@pytest.mark.parametrize("dimension", [b"A1:A1", b"A1:C1", b"A1:A2", b"A1:XFD1048576"])
def test_excel_import_uses_physical_cells_when_declared_dimensions_are_wrong(client, dimension):
    stream = BytesIO()
    with ZipFile(BytesIO(workbook_bytes())) as original, ZipFile(stream, "w") as rewritten:
        for name in original.namelist():
            data = original.read(name)
            if name == "xl/worksheets/sheet2.xml":
                assert b'ref="A1:C2"' in data
                data = data.replace(b'ref="A1:C2"', b'ref="' + dimension + b'"', 1)
            rewritten.writestr(name, data)

    result = upload(client, stream.getvalue(), "sales.xlsx", sheet="Ventes")
    assert result.status_code == 200
    path = "/api/datasets/" + result.json()["id"]
    try:
        assert [column["name"] for column in result.json()["statistics"]["columns"]] == ["ID", "Montant", "Calcul"]
        assert client.get(path + "/rows").json()["rows"][0]["values"] == ["007", 14.5, "=1+1"]
    finally:
        client.delete(path)


@pytest.mark.parametrize(("row", "cell", "error", "status"), [
    (b"100002", b"A100002", "row_limit", 413),
    (b"2", b"IW2", "column_limit", 413),
    (b"2", b"A3", "xlsx_layout", 422),
])
def test_excel_import_rejects_invalid_or_excess_physical_coordinates(client, row, cell, error, status):
    stream = BytesIO()
    with ZipFile(BytesIO(workbook_bytes())) as original, ZipFile(stream, "w") as rewritten:
        for name in original.namelist():
            data = original.read(name)
            if name == "xl/worksheets/sheet2.xml":
                data = data.replace(b'<row r="2"', b'<row r="' + row + b'"')
                data = data.replace(b'<c r="A2"', b'<c r="' + cell + b'"')
            rewritten.writestr(name, data)
    result = upload(client, stream.getvalue(), "sales.xlsx", sheet="Ventes")
    assert result.status_code == status
    assert result.json() == {"code": error}


def test_column_ids_survive_removal_of_an_earlier_duplicate_header_and_undo(client):
    response = upload(client, b"Name,Name,City\n,,Paris\n,Alex,Lyon\n")
    assert response.status_code == 200
    path = "/api/datasets/" + response.json()["id"]
    try:
        clean = client.post(path + "/clean", json={"operation": "empty_columns", "revision": 0}).json()
        assert [(column["id"], column["name"]) for column in clean["statistics"]["columns"]] == [(1, "Name"), (2, "City")]
        undo = client.post(path + "/undo", json={"revision": 1}).json()
        assert [column["id"] for column in undo["statistics"]["columns"]] == [0, 1, 2]
    finally:
        client.delete(path)


def test_csv_import_and_preview(client, dataset_url):
    response = client.get(dataset_url)
    assert response.headers["cache-control"] == "no-store"
    payload = response.json()
    assert payload["size"] == len(CSV)
    stats = payload["statistics"]
    assert stats["row_count"] == 6
    assert stats["column_count"] == 4
    assert stats["duplicates"] == 1
    assert stats["missing"] == 10
    assert stats["empty_rows"] == 1
    assert stats["issue_columns"] == 4
    assert stats["completeness"] == 58.3
    assert stats["columns"][1]["expected_kind"] == "number"
    assert stats["columns"][1]["inconsistent"] == 1
    assert stats["columns"][2]["inconsistent"] == 0
    assert stats["columns"][3]["empty"]

    response = client.get(dataset_url + "/rows", params={"page": 2, "limit": 1}).json()
    assert response["total"] == 6
    assert response["rows"][0]["values"] == ["001", "12", " Élise ", ""]
    response = client.get(dataset_url + "/rows", params={"search": "ÉLISE", "column": 2}).json()
    assert [row["index"] for row in response["rows"]] == [0, 1]
    response = client.get(dataset_url + "/rows", params={"missing_only": True, "column": 2}).json()
    assert [row["index"] for row in response["rows"]] == [3, 5]


@pytest.mark.parametrize(("filename", "shape", "quality", "unusual", "trim"), [
    ("clean.csv", (8, 4), (0, 0, 0, 0), 0, 0),
    ("quality-issues.csv", (10, 5), (1, 16, 1, 1), 1, 2),
    ("business.csv", (360, 6), (5, 48, 2, 0), 11, 12),
])
def test_bundled_examples_have_the_advertised_shape_and_issues(client, filename, shape, quality, unusual, trim):
    examples = Path(__file__).resolve().parents[2] / "frontend" / "src" / "examples"
    response = upload(client, (examples / filename).read_bytes(), filename)
    assert response.status_code == 200
    dataset = response.json()
    path = "/api/datasets/" + dataset["id"]
    try:
        stats = dataset["statistics"]
        assert (stats["row_count"], stats["column_count"]) == shape
        assert (stats["duplicates"], stats["missing"], stats["empty_rows"],
                sum(column["empty"] for column in stats["columns"])) == quality
        assert sum(column["inconsistent"] for column in stats["columns"]) == unusual
        assert client.post(path + "/impact", json={"operation": "trim", "revision": 0}).json()["affected"] == trim
    finally:
        client.delete(path)


@pytest.mark.parametrize(("params", "indexes"), [
    ({"anomaly": "all"}, [0, 1, 2, 3, 4, 5]),
    ({"anomaly": "duplicates", "search": "001", "column": 0}, [0, 1]),
    ({"anomaly": "duplicates", "search": "002", "column": 0}, []),
    ({"anomaly": "missing", "column": 2}, [3, 5]),
    ({"anomaly": "type"}, [4]),
    ({"anomaly": "type", "column": 2}, []),
    ({"anomaly": "type", "column": 1, "search": "INCONNU"}, [4]),
])
def test_anomaly_filters_compose_with_search_and_column(client, dataset_url, params, indexes):
    response = client.get(dataset_url + "/rows", params={**params, "limit": 1})
    assert response.status_code == 200
    assert response.json()["total"] == len(indexes)
    for page, index in enumerate(indexes, start=1):
        result = client.get(dataset_url + "/rows", params={**params, "limit": 1, "page": page}).json()
        assert [row["index"] for row in result["rows"]] == [index]


def test_filters_refresh_after_edit_and_cleaning(client, dataset_url):
    path = dataset_url
    edit = {"operation": "edit", "row_id": 4, "column": 1, "revision": 0, "value": "23"}
    assert client.post(path + "/clean", json=edit).json()["revision"] == 1
    assert client.get(path + "/rows?anomaly=type").json()["total"] == 0
    assert client.get(path + "/rows?anomaly=duplicates").json()["total"] == 2

    clean = {"operation": "duplicates", "revision": 1}
    assert client.post(path + "/clean", json=clean).json()["revision"] == 2
    assert client.get(path + "/rows?anomaly=duplicates").json()["total"] == 0
    assert client.get(path + "/rows?anomaly=missing&column=2").json()["total"] == 2


@pytest.mark.parametrize(("payload", "name", "status", "code"), [
    (b"abc", "file.txt", 415, "invalid"),
    (b"", "file.csv", 422, "empty"),
    (b"ID,Name\r\n", "file.csv", 422, "empty"),
    (b"ID,Name\r\n1,\"bad", "file.csv", 422, "malformed"),
    (b"ID,Name\r\n1,foo,extra", "file.csv", 422, "malformed"),
    (b"ID,Name\r\n1", "file.csv", 422, "malformed"),
    (b"PK\x03\x04abc", "file.csv", 422, "malformed"),
    (b"plain text", "file.xlsx", 422, "malformed"),
    (b"x" * 10_000_001, "file.csv", 413, "large"),
])
def test_invalid_uploads(client, payload, name, status, code):
    response = upload(client, payload, name)
    assert response.status_code == status
    assert response.json() == {"code": code}


@pytest.mark.parametrize(("width", "rows", "error"), [
    (5, 100_000, None),
    (6, 100_000, "cell_count_limit"),
    (5, 100_001, "row_limit"),
    (257, 1, "column_limit"),
])
def test_independent_table_limits_do_not_leave_partial_sessions(client, width, rows, error):
    header = ",".join(f"Column{index}" for index in range(width))
    line = ("x," * (width - 1)) + ("z" * max(1, 72 - 2 * width)) + "\n"
    data = (header + "\n" + line * rows).encode()
    assert len(data) < 10_000_000
    before = set(api.sessions)
    response = upload(client, data)
    assert api.active_uploads == 0
    if error is not None:
        assert response.status_code == 413
        assert response.json() == {"code": error}
        assert set(api.sessions) == before
        retry = upload(client)
        assert retry.status_code == 200
        client.delete("/api/datasets/" + retry.json()["id"])
    else:
        assert response.status_code == 200
        dataset = response.json()
        assert dataset["statistics"]["row_count"] == rows
        assert dataset["statistics"]["column_count"] == width
        client.delete("/api/datasets/" + dataset["id"])
    assert set(api.sessions) == before


def test_csv_cell_length_error_is_specific_above_the_default_parser_limit(client):
    response = upload(client, b"Header\n" + b"x" * 140_000 + b"\n")
    assert response.status_code == 413
    assert response.json() == {"code": "cell_length_limit"}


@pytest.mark.parametrize(("limit", "code"), [
    ("MAX_XLSX_ENTRIES", "xlsx_entry_limit"),
    ("MAX_XLSX_EXPANDED_BYTES", "xlsx_expanded_limit"),
])
def test_excel_archive_limits_have_distinct_errors(client, monkeypatch, limit, code):
    monkeypatch.setattr(datasets, limit, 1)
    response = upload(client, workbook_bytes(), "sales.xlsx")
    assert response.status_code == 413
    assert response.json() == {"code": code}


def test_text_budget_errors_distinguish_import_from_cleaning(client, dataset_url, monkeypatch):
    monkeypatch.setattr(datasets, "MAX_TEXT", 12)
    response = upload(client, b"Header\n1234567\n")
    assert response.status_code == 413
    assert response.json() == {"code": "import_text_limit"}

    monkeypatch.setattr(processing, "MAX_TEXT", 70)
    change = {"operation": "fill", "revision": 0, "value": "Reviewed", "column": 3}
    response = client.post(dataset_url + "/clean", json=change)
    assert response.status_code == 413
    assert response.json() == {"code": "edit_text_limit"}
    assert client.get(dataset_url).json()["revision"] == 0


@pytest.mark.parametrize("during_transfer", [True, False])
def test_disconnected_upload_releases_slot_without_committing_session(client, monkeypatch, during_transfer):
    if during_transfer:
        async def interrupted_stream(_request):
            yield b"ID,Name\n"
            raise ClientDisconnect()

        monkeypatch.setattr(Request, "stream", interrupted_stream)
    else:
        async def disconnected(_request):
            return True

        monkeypatch.setattr(Request, "is_disconnected", disconnected)
    before = set(api.sessions)
    response = upload(client)
    assert response.status_code == 499
    assert response.json() == {"code": "upload_cancelled"}
    assert api.active_uploads == 0
    assert set(api.sessions) == before


@pytest.mark.parametrize("rows", [1_000, 10_000])
def test_missing_counts_match_column_fill_and_manual_edit(client, rows):
    data = ("Ref,Comment,City\n" + "".join(
        f"{index},{' ' if index < 10 else 'Ready'},{'' if index == 0 else 'Paris'}\n"
        for index in range(rows)
    )).encode()
    response = upload(client, data)
    assert response.status_code == 200
    dataset = response.json()
    path = "/api/datasets/" + dataset["id"]
    try:
        stats = dataset["statistics"]
        assert stats["missing"] == 11
        assert [column["missing"] for column in stats["columns"]] == [0, 10, 1]
        assert client.get(path + "/rows?anomaly=missing&column=1").json()["total"] == 10
        fill = {"operation": "fill", "revision": 0, "column": 1, "value": "Reviewed"}
        assert client.post(path + "/impact", json=fill).json()["affected"] == 10
        after_fill = client.post(path + "/clean", json=fill).json()["statistics"]
        assert [column["missing"] for column in after_fill["columns"]] == [0, 0, 1]
        assert after_fill["missing"] == 1
        edit = {"operation": "edit", "revision": 1, "row_id": 0, "column": 2, "value": "Paris"}
        after_edit = client.post(path + "/clean", json=edit).json()["statistics"]
        assert after_edit["missing"] == 0
        assert all(not column["missing"] for column in after_edit["columns"])
    finally:
        client.delete(path)


def test_multi_sheet_import_and_excel_export(client):
    data = workbook_bytes()
    choices = upload(client, data, "ventes.xlsx")
    assert choices.json() == {"sheets": ["Autre", "Ventes"]}
    assert upload(client, data, "ventes.xlsx", sheet="Absent").json() == {"code": "invalid_sheet"}
    response = upload(client, data, "ventes.xlsx", sheet="Ventes")
    assert response.status_code == 200
    assert response.json()["sheet"] == "Ventes"
    path = "/api/datasets/" + response.json()["id"]
    try:
        row = client.get(path + "/rows").json()["rows"][0]
        change = {"operation": "edit", "revision": 0, "row_id": row["id"], "column": 0, "value": "008"}
        assert client.post(path + "/impact", json=change).json()["affected"] == 1
        assert client.post(path + "/clean", json=change).json()["revision"] == 1
        exported = client.get(path + "/export/xlsx")
        assert exported.status_code == 200
        workbook = load_workbook(BytesIO(exported.content))
        sheet = workbook.active
        assert list(sheet.values) == [("ID", "Montant", "Calcul"), ("008", 14.5, "=1+1")]
        assert sheet["C2"].data_type == "s"
        workbook.close()
    finally:
        client.delete(path)


def test_cleaning_preview_apply_undo_reset_and_export(client, dataset_url):
    path = dataset_url
    operations = [
        ("duplicates", {}, 1, 5, 4),
        ("empty_rows", {}, 1, 4, 4),
        ("empty_columns", {}, 1, 4, 3),
        ("trim", {}, 2, 4, 3),
        ("fill", {"value": "À vérifier", "column": 2}, 1, 4, 3),
        ("edit", {"row": 1, "column": 2, "value": "=2+2"}, 1, 4, 3),
    ]
    for revision, (operation, fields, affected, rows, columns) in enumerate(operations):
        change = {"operation": operation, "revision": revision, **fields}
        preview = client.post(path + "/impact", json=change)
        assert preview.json() == {"affected": affected, "row_count": rows, "column_count": columns}
        assert client.get(path).json()["revision"] == revision
        updated = client.post(path + "/clean", json=change)
        assert updated.status_code == 200, updated.text
        assert updated.json()["revision"] == revision + 1
        assert updated.json()["statistics"]["row_count"] == rows

    report = client.get(path + "/export/json").json()
    assert report["statistics"]["missing"] == 0
    assert report["applied"] == {operation: affected for operation, _, affected, _, _ in operations}
    export = client.get(path + "/export/csv")
    assert "contacts_cleaned.csv" in export.headers["content-disposition"]
    assert list(csv.reader(StringIO(export.content.decode("utf-8-sig")))) == [
        ["ID", "Montant", "Nom"],
        ["001", "12", "Élise"],
        ["002", "18", "'=2+2"],
        ["003", "22", "À vérifier"],
        ["004", "inconnu", "Morgan"],
    ]
    state = client.post(path + "/undo", json={"revision": 6}).json()
    assert not state["can_undo"]
    assert "edit" not in state["applied"]
    assert client.get(path + "/rows").json()["rows"][1]["values"][2] == "Sacha"
    state = client.post(path + "/reset", json={"revision": 7}).json()
    assert state["applied"] == {}
    assert state["statistics"]["duplicates"] == 1
    assert state["statistics"]["missing"] == 10


def test_consistent_api_errors(client, dataset_url):
    path = dataset_url
    cases = [
        ("GET", path + "/rows?column=99", None, 422, "invalid_cell"),
        ("GET", path + "/rows?page=0", None, 422, "invalid_request"),
        ("GET", "/api/datasets/missing", None, 404, "expired"),
        ("POST", path + "/undo", {"revision": 0}, 409, "nothing_to_undo"),
        ("POST", path + "/clean", {"operation": "trim", "revision": 99}, 409, "stale"),
        ("POST", path + "/impact", {"operation": "fill", "revision": 0, "value": " "}, 422, "invalid_request"),
        ("POST", path + "/impact", {"operation": "edit", "revision": 0, "row": 1, "column": 99, "value": "x"}, 422, "invalid_cell"),
    ]
    for method, url, data, status, code in cases:
        response = client.request(method, url, json=data)
        assert response.status_code == status
        assert response.json() == {"code": code}


@pytest.mark.parametrize("size", [100, 1_000, 10_000])
def test_full_dataset_pagination_search_edit_and_export(client, size):
    records = ["id,tag,amount", "0,match,42", "0,match,42"]
    records.extend(f"{index},{'match' if index % 3 == 0 else 'other'},42"
                   for index in range(1, size - 2))
    records.append(f"{size - 2},match,abc")
    upload_response = upload(client, "\n".join(records).encode())
    assert upload_response.status_code == 200
    dataset = upload_response.json()
    path = "/api/datasets/" + dataset["id"]
    try:
        assert dataset["statistics"]["row_count"] == size
        assert dataset["statistics"]["duplicates"] == 1
        assert dataset["statistics"]["columns"][2]["inconsistent"] == 1
        query = {"limit": 25, "search": "abc", "column": 2, "anomaly": "type"}
        original = client.get(path + "/rows", params=query).json()["rows"][0]
        assert original["index"] == size - 1
        assert original["inconsistent"] == [2]

        cleaned = client.post(path + "/clean", json={"operation": "duplicates", "revision": 0}).json()
        match_page = client.get(path + "/rows", params={"page": 2, "limit": 25, "search": "match", "column": 1}).json()
        assert match_page["total"] > 25
        assert 0 < len(match_page["rows"]) <= 25
        moved = client.get(path + "/rows", params=query).json()["rows"][0]
        assert moved["index"] == size - 2 and moved["id"] == original["id"]

        edit = {"operation": "edit", "row_id": moved["id"], "column": 2,
                "value": "43", "revision": cleaned["revision"]}
        assert client.post(path + "/impact", json=edit).json()["affected"] == 1
        fixed = client.post(path + "/clean", json=edit).json()
        assert fixed["statistics"]["columns"][2]["inconsistent"] == 0
        assert client.get(path + "/rows", params=query).json()["total"] == 0
        assert client.get(path + "/export/csv", params={"revision": 1}).status_code == 409
        result = client.get(path + "/export/csv", params={"revision": fixed["revision"]})
        assert len(list(csv.reader(StringIO(result.content.decode("utf-8-sig"))))) == size
        assert result.content.decode("utf-8-sig").splitlines()[-1].endswith(",43")
    finally:
        client.delete(path)


def test_edit_empty_and_whitespace_without_creating_undo_for_noop(client, dataset_url):
    path = dataset_url
    edit = {"operation": "edit", "row_id": 3, "column": 2, "revision": 0, "value": ""}
    assert client.post(path + "/impact", json=edit).json()["affected"] == 1
    updated = client.post(path + "/clean", json=edit).json()
    assert updated["can_undo"]
    assert client.get(path + "/rows").json()["rows"][3]["values"][2] == ""
    noop = client.post(path + "/clean", json={**edit, "revision": 1}).json()
    assert noop["revision"] == 1 and noop["applied"]["edit"] == 1
