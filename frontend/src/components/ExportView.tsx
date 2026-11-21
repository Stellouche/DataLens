import { useState } from 'react';
import { Download } from 'lucide-react';
import { download, operations } from '../api';
import type { Dataset, ExportFormat } from '../api';
import type { Language } from '../i18n';
import { formatFileSize } from '../formatFileSize';
import { errorCode, errorMessage } from '../workflowMessages';
import type { WorkflowMessages } from '../workflowMessages';

interface Props {
  dataset: Dataset;
  messages: WorkflowMessages;
  number: Intl.NumberFormat;
  busy: boolean;
  startOver: () => void;
  language: Language;
  onExported: (revision: number) => void;
  pendingSwitch: boolean;
  canContinue: boolean;
  continueSwitch: () => void;
  cancelSwitch: () => void;
}

export function ExportView({ dataset, messages, number, busy, startOver, language, onExported,
  pendingSwitch, canContinue, continueSwitch, cancelSwitch }: Props) {
  const [format, setFormat] = useState<'csv' | 'xlsx'>('csv');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  async function save(format: ExportFormat) {
    setDownloading(true);
    setError('');
    try {
      await download(dataset.id, format, dataset.revision);
      if (format !== 'json') onExported(dataset.revision);
    } catch (error) {
      setError(errorCode(error));
    } finally {
      setDownloading(false);
    }
  }

  const pending = busy || downloading;
  const applied = [...operations, 'edit' as const].flatMap((key) => {
    const count = dataset.applied[key];
    return count ? [{ key, count }] : [];
  });
  return (
    <div className="workflow">
      <p>{messages.exportIntro}</p>
      <section className="panel workflow-panel export-panel">
        <h2>{dataset.filename}</h2>
        <p className="metadata">{formatFileSize(dataset.size, language)}</p>
        <p>{number.format(dataset.statistics.row_count)} {messages.rows} · {number.format(dataset.statistics.column_count)} {messages.columns}</p>
        <form className="actions" onSubmit={(event) => { event.preventDefault(); void save(format); }}>
          <label>{messages.format}
            <select value={format} disabled={pending} onChange={(event) => setFormat(event.target.value === 'xlsx' ? 'xlsx' : 'csv')}>
              <option value="csv">CSV</option><option value="xlsx">XLSX</option>
            </select>
          </label>
          <button type="submit" className="primary" disabled={pending}><Download size={20} aria-hidden="true" />{messages.download}</button>
        </form>
        {format === 'csv' && <p className="metadata">{messages.csvNote}</p>}
        {downloading && <p role="status">{messages.load}</p>}
        {error && <p className="error" role="alert">{errorMessage(messages, error)}</p>}
      </section>
      {pendingSwitch && <section className="panel workflow-panel">
        <p role="status">{canContinue ? messages.confirmDownload : messages.exportToContinue}</p>
        <div className="actions">
          <button type="button" className="secondary" disabled={pending || !canContinue} onClick={continueSwitch}>{messages.continueSwitch}</button>
          <button type="button" className="secondary" onClick={cancelSwitch}>{messages.cancel}</button>
        </div>
      </section>}
      <section className="panel workflow-panel">
        <h2>{messages.applied}</h2>
        {applied.length === 0 ? <p>{messages.noChanges}</p> : (
          <dl className="impact">{applied.map(({ key, count }) => (
            <div key={key}><dt>{messages.operations[key]}</dt><dd>{number.format(count)}</dd></div>
          ))}</dl>
        )}
      </section>
      <div className="actions">
        <button type="button" className="secondary" disabled={pending} onClick={() => { void save('json'); }}>{messages.report}</button>
        <button type="button" className="secondary" disabled={pending} onClick={startOver}>{messages.newFile}</button>
      </div>
    </div>
  );
}
