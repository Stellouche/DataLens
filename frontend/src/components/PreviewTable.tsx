import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { anomalyFilters, applyChange, getRows, previewChange } from '../api';
import type { AnomalyFilter, Change, Dataset, Preview } from '../api';
import type { RunUpdate } from '../state/useChangeReview';
import { errorCode, errorMessage } from '../workflowMessages';
import type { WorkflowMessages } from '../workflowMessages';

interface Props {
  dataset: Dataset;
  messages: WorkflowMessages;
  format: Intl.NumberFormat;
  busy: boolean;
  runUpdate: RunUpdate;
  active: boolean;
}

interface Draft {
  rowId: number;
  column: number;
  value: string;
  revision: number;
}

export function PreviewTable({ dataset, messages, format, busy, runUpdate, active }: Props) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [search, setSearch] = useState('');
  const [columnId, setColumnId] = useState<number | null>(null);
  const [anomaly, setAnomaly] = useState<AnomalyFilter>('all');
  const [data, setData] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [editError, setEditError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [unchanged, setUnchanged] = useState(false);
  const columns = dataset.statistics.columns;
  const columnIndex = columns.findIndex((column) => column.id === columnId);
  const selectedColumn = columnIndex < 0 ? '' : String(columnIndex);
  if (columnId !== null && columnIndex < 0) {
    setColumnId(null);
    setPage(1);
  }
  const staleDraft = draft !== null && draft.revision !== dataset.revision;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await getRows(dataset.id, page, limit, search, selectedColumn, anomaly, controller.signal);
        if (controller.signal.aborted) return;
        const maxPage = Math.max(1, Math.ceil(result.total / limit));
        if (page > maxPage) setPage(maxPage);
        else { setError(''); setData(result); }
      } catch (error) {
        if (!controller.signal.aborted) setError(errorCode(error));
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [dataset.id, dataset.revision, page, limit, search, selectedColumn, anomaly, active]);

  function resetResults(nextPage = 1) {
    setPage(nextPage);
    setData(null);
    setError('');
    setUnchanged(false);
  }

  function finishEdit() {
    const target = draft && document.getElementById(`cell-${draft.rowId}-${draft.column}`);
    setDraft(null);
    setEditError('');
    if (target) requestAnimationFrame(() => target.querySelector('button')?.focus());
  }

  async function save() {
    if (!draft || saving || busy) return;
    setSaving(true);
    setEditError('');
    const change: Change = {
      operation: 'edit', revision: draft.revision, row_id: draft.rowId, column: draft.column, value: draft.value,
    };
    try {
      const impact = await previewChange(dataset.id, change);
      if (impact.affected === 0) {
        setUnchanged(true);
        finishEdit();
      } else if (await runUpdate(() => applyChange(dataset.id, change))) finishEdit();
    } catch (error) {
      setEditError(errorCode(error));
    } finally {
      setSaving(false);
    }
  }

  const words = format.format;
  const loaded = data?.revision === dataset.revision ? data : null;
  const pages = Math.max(1, Math.ceil((loaded?.total ?? 0) / limit));

  return (
    <div className="panel workflow-panel">
      <p className="metadata">{messages.editHint}</p>
      <fieldset className="filters" disabled={draft !== null || busy}>
        <input type="search" aria-label={messages.search} placeholder={messages.search}
          value={search} maxLength={200} onChange={(event) => { resetResults(); setSearch(event.target.value); }} />
        <select aria-label={messages.filterColumn} value={selectedColumn}
          onChange={(event) => {
            resetResults();
            setColumnId(event.target.value === '' ? null : columns[Number(event.target.value)].id);
          }}>
          <option value="">{messages.allColumns}</option>
          {columns.map((item, index) => <option key={index} value={index}>{item.name || messages.unnamed} ({index + 1})</option>)}
        </select>
        <label>{messages.anomalyFilter}
          <select value={anomaly} onChange={(event) => {
            resetResults();
            setAnomaly(event.target.value as AnomalyFilter);
          }}>
            {anomalyFilters.map((filter) => <option key={filter} value={filter}>{messages.anomalies[filter]}</option>)}
          </select>
        </label>
        <label>{messages.perPage}
          <select value={limit} onChange={(event) => { resetResults(); setLimit(Number(event.target.value)); }}>
            {[25, 50, 100].map((size) => <option key={size} value={size}>{words(size)}</option>)}
          </select>
        </label>
      </fieldset>
      {staleDraft && <div className="inline-editor">
        <p className="error" role="alert">{errorMessage(messages, 'stale')}</p>
        <textarea readOnly value={draft.value} aria-label={messages.editCell} />
        <button type="button" className="secondary" onClick={finishEdit}>{messages.cancel}</button>
      </div>}
      {error ? <p className="error" role="alert">{errorMessage(messages, error)}</p>
        : !loaded ? <p role="status">{messages.load}</p>
        : !loaded.rows.length ? <p role="status">
          {anomaly === 'all' ? messages.noResults : messages.noAnomalyResults} · {messages.range(words(0), words(0), words(0))}
        </p>
        : (
          <>
            <div className="table-scroll">
              <table aria-label={messages.preview}>
                <thead><tr><th scope="col">#</th>{columns.map((item, index) => (
                  <th scope="col" key={index}>{item.name || messages.unnamed}</th>
                ))}</tr></thead>
                <tbody>{loaded.rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{words(row.index + 1)}</th>
                    {row.values.map((value, index) => {
                      const isMissing = row.missing.includes(index);
                      const suspect = row.inconsistent.includes(index)
                        ? columns[index].expected_kind === 'date' ? messages.suspectDate : messages.suspectNumber
                        : undefined;
                      const visible = isMissing ? messages.empty : String(value);
                      const label = `${columns[index].name || messages.unnamed} · ${messages.rows} ${words(row.index + 1)}`;
                      const editing = !staleDraft && draft?.rowId === row.id && draft.column === index;
                      function start() {
                        if (busy || draft) return;
                        setUnchanged(false);
                        setDraft({ rowId: row.id, column: index, value: String(value ?? ''), revision: dataset.revision });
                      }
                      return (
                        <td key={index} id={`cell-${row.id}-${index}`} className={
                          isMissing ? 'missing-cell' : suspect ? 'suspect-cell' : undefined
                        }>
                          {editing ? (
                            <form className="inline-editor" onSubmit={(event) => { event.preventDefault(); void save(); }}>
                              <textarea autoFocus rows={1} aria-label={`${messages.editCell} · ${label}`}
                                maxLength={32_767} value={draft.value} readOnly={saving}
                                onChange={(event) => setDraft({ ...draft, value: event.target.value })}
                                onKeyDown={(event) => {
                                  if (event.nativeEvent.isComposing) return;
                                  if (event.key === 'Escape' && !saving) { event.preventDefault(); finishEdit(); }
                                  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void save(); }
                                }} />
                              <div className="actions">
                                <button type="submit" className="secondary" disabled={saving}>{messages.saveCell}</button>
                                <button type="button" className="secondary" disabled={saving} onClick={finishEdit}>{messages.cancel}</button>
                              </div>
                              {editError && <p className="error" role="alert">{errorMessage(messages, editError)}</p>}
                            </form>
                          ) : (
                            <button type="button" className="editable-cell" title={suspect || messages.edit}
                              aria-label={`${messages.edit} · ${label} · ${visible}${suspect ? ' · ' + suspect : ''}`}
                              disabled={busy || draft !== null} onDoubleClick={start}
                              onPointerUp={(event) => { if (event.pointerType === 'touch' || event.pointerType === 'pen') start(); }}
                              onClick={(event) => { if (event.detail === 0) start(); }}>
                              {suspect && <AlertTriangle size={14} aria-hidden="true" />}{visible}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {unchanged && <p role="status">{messages.noCorrection}</p>}
            <div className="pagination">
              <button type="button" className="secondary" disabled={page === 1 || draft !== null}
                onClick={() => resetResults(page - 1)}>{messages.previous}</button>
              <span>{messages.range(words((page - 1) * limit + 1), words(Math.min(page * limit, loaded.total)), words(loaded.total))}</span>
              <button type="button" className="secondary" disabled={page >= pages || draft !== null}
                onClick={() => resetResults(page + 1)}>{messages.next}</button>
            </div>
          </>
        )}
    </div>
  );
}
