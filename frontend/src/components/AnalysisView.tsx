import { useState } from 'react';
import { AlertTriangle, Info, Check, Rows3, Columns3 } from 'lucide-react';
import type { Dataset } from '../api';
import type { Language } from '../i18n';
import { formatFileSize } from '../formatFileSize';
import type { RunUpdate } from '../state/useChangeReview';
import type { WorkflowMessages } from '../workflowMessages';
import { PreviewTable } from './PreviewTable';

interface Props {
  dataset: Dataset;
  messages: WorkflowMessages;
  format: Intl.NumberFormat;
  busy: boolean;
  runUpdate: RunUpdate;
  language: Language;
  startOver: () => void;
  active: boolean;
}

export function AnalysisView({ dataset, messages, format, busy, runUpdate, language, startOver, active }: Props) {
  const stats = dataset.statistics;
  const [view, setView] = useState<'preview' | 'details'>('preview');
  const cards = [
    [Rows3, messages.rows, format.format(stats.row_count)],
    [Columns3, messages.columns, format.format(stats.column_count)],
    [stats.duplicates ? AlertTriangle : Check, messages.duplicates, format.format(stats.duplicates), stats.duplicates ? 'duplicate-stat' : ''],
    [stats.missing ? AlertTriangle : Check, messages.missing, format.format(stats.missing), stats.missing ? 'warning-stat' : ''],
    [stats.issue_columns ? Info : Check, messages.issueColumns, format.format(stats.issue_columns), stats.issue_columns ? 'warning-stat' : ''],
    [Check, messages.completeness, new Intl.NumberFormat(format.resolvedOptions().locale, {
      style: 'percent', maximumFractionDigits: 1,
    }).format(stats.completeness / 100)],
  ] as const;

  return (
    <div className="workflow">
      <div className="panel file-banner">
        <div><strong>{dataset.filename}</strong>{dataset.sheet && <p>{messages.sheet} · {dataset.sheet}</p>}</div>
        <span>{formatFileSize(dataset.size, language)}</span>
        <button type="button" className="secondary" disabled={busy} onClick={startOver}>{messages.newFile}</button>
      </div>
      <dl className="stat-grid">
        {cards.map(([Icon, label, value, tone]) => (
          <div className={`panel stat ${tone ?? ''}`} key={label}>
            <Icon size={20} aria-hidden="true" />
            <div><dt>{label}</dt><dd>{value}</dd></div>
          </div>
        ))}
      </dl>
      <div className="workflow-tabs">
        <button type="button" aria-pressed={view === 'preview'} onClick={() => setView('preview')}>{messages.preview}</button>
        <button type="button" aria-pressed={view === 'details'} onClick={() => setView('details')}>{messages.details}</button>
      </div>
      <div hidden={view !== 'preview'}>
        <PreviewTable key={dataset.id} dataset={dataset} messages={messages} format={format} busy={busy}
          runUpdate={runUpdate} active={active && view === 'preview'} />
      </div>
      {view === 'details' && (
        <div className="panel workflow-panel">
          <p>{messages.typeNote}</p>
          <p>{messages.emptyRows} · {format.format(stats.empty_rows)}</p>
          <div className="table-scroll">
            <table>
              <thead><tr>{[messages.columns, messages.missing, messages.numbers, messages.dates, messages.text, messages.expectedKind, messages.inconsistent]
                .map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{stats.columns.map((column, index) => (
                <tr key={index}>
                  <th scope="row">{column.name || messages.unnamed} {column.empty && <small>({messages.emptyColumn})</small>}</th>
                  {[column.missing, column.numbers, column.dates, column.text].map((value, idx) => (
                    <td key={idx}>{format.format(value)}</td>
                  ))}
                  <td>{column.expected_kind === 'number' ? messages.numbers : column.expected_kind === 'date' ? messages.dates : '—'}</td>
                  <td>{format.format(column.inconsistent)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
