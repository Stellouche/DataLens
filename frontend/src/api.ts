export interface ColumnStats {
  id: number;
  name: string;
  missing: number;
  empty: boolean;
  numbers: number;
  dates: number;
  text: number;
  expected_kind: 'number' | 'date' | null;
  inconsistent: number;
}

export interface Dataset {
  id: string;
  filename: string;
  size: number;
  sheet: string | null;
  revision: number;
  can_undo: boolean;
  applied: Partial<Record<Operation | 'edit', number>>;
  statistics: {
    row_count: number;
    column_count: number;
    duplicates: number;
    missing: number;
    issue_columns: number;
    empty_rows: number;
    completeness: number;
    columns: ColumnStats[];
  };
}

export type Cell = string | number | boolean | null;
export interface PreviewRow { index: number; id: number; values: Cell[]; missing: number[]; inconsistent: number[] }
export interface Preview { revision: number; total: number; rows: PreviewRow[] }

export const operations = ['duplicates', 'empty_rows', 'empty_columns', 'trim', 'fill'] as const;
export type Operation = typeof operations[number];
export type Change =
  | { operation: Exclude<Operation, 'fill'>; revision: number }
  | { operation: 'fill'; revision: number; value: string; column?: number }
  | { operation: 'edit'; revision: number; value: string; row_id: number; column: number };

export interface Impact { affected: number; row_count: number; column_count: number }
export type ExportFormat = 'csv' | 'xlsx' | 'json';

const base = '/api/datasets';

export class ApiError extends Error {
  constructor(public readonly code: string) { super(code); }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(base + path, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError('network');
  }
  if (!response.ok) {
    const body: { code?: unknown } | null = await response.json().catch(() => null);
    throw new ApiError(typeof body?.code === 'string' ? body.code : 'network');
  }
  return response;
}

function jsonBody(payload: Change | { revision: number }): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
}

export async function upload(file: File, sheet?: string): Promise<Dataset | { sheets: string[] }> {
  const query = new URLSearchParams({ filename: file.name });
  if (sheet !== undefined) query.set('sheet', sheet);
  return (await request('?' + query, { method: 'POST', body: file })).json();
}

export async function release(id: string) {
  await request('/' + id, { method: 'DELETE', keepalive: true });
}

export const anomalyFilters = ['all', 'duplicates', 'missing', 'type'] as const;
export type AnomalyFilter = typeof anomalyFilters[number];

export async function getRows(
  id: string, page: number, limit: number, search: string, column: string, anomaly: AnomalyFilter, signal: AbortSignal,
): Promise<Preview> {
  const query = new URLSearchParams({ page: String(page), limit: String(limit), search, anomaly });
  if (column !== '') query.set('column', column);
  return (await request('/' + id + '/rows?' + query, { signal })).json();
}

export async function previewChange(id: string, change: Change): Promise<Impact> {
  return (await request('/' + id + '/impact', jsonBody(change))).json();
}

export async function applyChange(id: string, change: Change): Promise<Dataset> {
  return (await request('/' + id + '/clean', jsonBody(change))).json();
}

export async function restore(dataset: Dataset, action: 'undo' | 'reset'): Promise<Dataset> {
  return (await request('/' + dataset.id + '/' + action, jsonBody({ revision: dataset.revision }))).json();
}

export async function download(id: string, format: ExportFormat, revision: number) {
  const response = await request('/' + id + '/export/' + format + '?revision=' + revision);
  const filename = response.headers.get('Content-Disposition')?.split("filename*=UTF-8''")[1];
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename ? decodeURIComponent(filename) : 'datalens.' + format;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
