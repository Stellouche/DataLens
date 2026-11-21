# DataLens

[Documentation en français](README.fr.md)

DataLens is a bilingual application for inspecting and cleaning tabular data. Import a CSV or select a worksheet from an XLSX file, review data quality issues, and export the corrected table.

- Search and filter a paginated preview for duplicate rows, missing values, or likely type inconsistencies. Review completeness and per-column statistics, or edit a cell directly.
- Preview the impact of removing duplicates or empty rows and columns, trimming whitespace, or filling missing values. Undo the last correction or restore the imported table.
- Export the working table as CSV or XLSX, or download a JSON report with statistics and counts of affected rows, columns, or cells by correction type. Try the workflow with one of the three fictional datasets included in **Example data**.

## Run locally

Use Node.js 22.12+ in the 22 series or Node.js 24+ with npm, and Python 3.12–3.14. Python 3.13 is a good starting point on Windows.

From the repository root, start the frontend.

```sh
cd frontend
npm ci
npm run dev
```

In a second terminal, start the API from the repository root. These commands use Bash.

```sh
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[test]"
python -m uvicorn app.main:app --reload --no-access-log
```

On Windows PowerShell, use the virtual environment's Python directly.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[test]'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --no-access-log
```

Open the URL printed by Vite, normally `http://localhost:5173`. Vite proxies `/api` to FastAPI on port 8000. The API exposes `/api/health` and interactive documentation at `http://127.0.0.1:8000/docs`. Use a single API process because sessions live in that process.

## Stack and architecture

- [Frontend](frontend/) uses React, TypeScript, Vite, Tailwind CSS, and Lucide. The workflow screens use a typed API client and shared French and English translation dictionaries.
- [Backend](backend/app/) uses Python, FastAPI, and Pydantic. `api.py` handles requests and sessions, `datasets.py` handles CSV and XLSX using Python’s CSV module and openpyxl, and `processing.py` computes statistics and applies corrections to immutable tables. Stable row and column IDs keep edits and filters attached to the right data. Revision checks reject changes based on an outdated table.

## Tests

| Directory | Command | Purpose |
| --- | --- | --- |
| `frontend` | `npm test` | Run the Vitest and React Testing Library suite |
| `frontend` | `npm run build` | Check TypeScript and build the frontend |
| `backend` | `python -m pytest` | Run the API and data-processing tests after installing the test dependencies |

On Windows, run `.\.venv\Scripts\python.exe -m pytest` from `backend` if the virtual environment is inactive.

## Limits and data retention

- Each upload is limited to **10 MB (10,000,000 bytes)**. A table can contain up to 100,000 data rows excluding the header, 256 columns, 500,000 cells including blanks, 32,767 characters per cell, and 10 million text characters including headers. The limits apply together, so a 100,000-row table can have at most five columns.
- CSV supports UTF-8, UTF-16 with a BOM, and Windows-1252. Supported separators are commas, semicolons, tabs, and pipes. Non-blank records must match the header width. Values are imported as text to preserve details such as leading zeros.
- XLSX imports one worksheet at a time and limits archives to 2,000 entries and 40 MB uncompressed. Formula text is treated as literal text. XLSX export creates a new worksheet with the working values and column order. It omits formatting and other sheets. Cell edits and replacements are stored as text. CSV export prefixes formula-like text with an apostrophe.
- Type warnings are heuristic. Search and anomaly filters scan the full table in memory, and corrections recalculate statistics.
- The API keeps the imported table, the working table, and one undo snapshot in memory. The server supports eight active datasets per process. A session expires after 30 minutes of inactivity or is lost when the API restarts. Refreshing or closing the tab clears the browser’s session reference. Export the working table before leaving if you want to keep it.

## Screenshots

The screenshots show the fictional invoice dataset before and after duplicate removal.

![DataLens home and file import screen](docs/screenshots/home.png)

[Analysis before cleaning](docs/screenshots/analysis-before.png) · [Cleaning preview](docs/screenshots/cleaning-preview.png) · [Analysis after cleaning](docs/screenshots/analysis-after.png)

## Possible improvements

- Profile wide tables and repeated filters before optimizing scans or raising import limits.
- Add a bounded correction history with multiple undo steps.
- Add browser tests that run against the real API, covering import, cleaning, and export.
