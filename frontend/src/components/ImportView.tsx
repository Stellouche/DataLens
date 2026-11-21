import { ArrowRight, Brush, Check, CloudUpload, Folder, Search, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Language, Messages } from '../i18n';
import { Logo } from './Layout';
import { validateSelection } from '../state/importSelection';
import { upload } from '../api';
import type { Dataset } from '../api';
import { formatFileSize } from '../formatFileSize';
import { errorCode, errorMessage, workflowMessages } from '../workflowMessages';

const stepIcons = [Upload, Search, Brush];

interface ImportProps {
  language: Language;
  messages: Messages;
  dataset: Dataset | null;
  busy: boolean;
  importing: boolean;
  setImporting: (pending: boolean) => void;
  onImported: (dataset: Dataset) => void;
  startOver: () => void;
  requestImport: (next: () => void) => void;
}

export function ImportView({ language, messages, dataset, busy, importing, setImporting, onImported, startOver, requestImport }: ImportProps) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<ReturnType<typeof validateSelection>>(null);
  const [serverError, setServerError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [candidate, setCandidate] = useState<{ file: File; sheets: string[]; revision?: number } | null>(null);
  const [sheet, setSheet] = useState('');
  const flow = workflowMessages[language];
  const number = new Intl.NumberFormat(language);
  const file = candidate?.file ?? dataset;

  async function importFile(newFile: File, selectedSheet?: string) {
    setImporting(true);
    setServerError('');
    try {
      const result = await upload(newFile, selectedSheet);
      if ('sheets' in result) {
        setCandidate({ file: newFile, sheets: result.sheets, revision: dataset?.revision });
        setSheet(result.sheets[0]);
      } else {
        setCandidate(null);
        onImported(result);
      }
    } catch (error) {
      setServerError(errorCode(error));
    } finally {
      setImporting(false);
    }
  }

  function selectFiles(files: FileList) {
    if (busy || files.length === 0) return;
    setServerError('');
    const issue = validateSelection(files);
    setError(issue);
    if (!issue) {
      const file = files[0];
      requestImport(() => {
        setCandidate(null);
        void importFile(file);
      });
    }
  }

  return (
    <>
      <section className="hero" aria-labelledby="home-title">
        <h1 id="home-title"><Logo /><span>Data<span className="accent">Lens</span></span></h1>
        <p>{messages.tagline}</p>
      </section>
      <ol className="steps">
        {messages.steps.map(([title, subtitle], index) => {
          const Icon = stepIcons[index];
          return (
            <li key={title} className="step panel">
              <span className="icon-box"><Icon aria-hidden="true" /></span>
              <div><h2>{index + 1}. {title}</h2><p>{subtitle}</p></div>
              {index < stepIcons.length - 1 && <ArrowRight className="step-arrow" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      <div className="import-grid">
        <section
          className={dragging ? 'dropzone panel dragging' : 'dropzone panel'}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={(event) => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            selectFiles(event.dataTransfer.files);
          }}
          aria-labelledby="import-title"
        >
          <CloudUpload className="cloud" aria-hidden="true" />
          <h2 id="import-title">{messages.importTitle}</h2>
          <p>{messages.drop}</p>
          <input
            ref={input}
            type="file"
            hidden
            accept=".csv,.xlsx"
            onChange={(event) => {
              if (event.currentTarget.files) selectFiles(event.currentTarget.files);
              event.currentTarget.value = '';
            }}
          />
          <button className="primary" type="button" disabled={busy} onClick={() => input.current?.click()}>
            <Folder size={20} aria-hidden="true" />{messages.choose}
          </button>
          <p className="metadata">{messages.formats}</p>
          {error && <p className="error" role="alert">{messages[error]}</p>}
          {serverError && <p className="error" role="alert">{errorMessage(flow, serverError)}</p>}
          {importing && <p role="status">{flow.uploading}</p>}
          {file && <p className="file-name"><strong>{'filename' in file ? file.filename : file.name}</strong> · {formatFileSize(file.size, language)}</p>}
          {candidate ? (
            <form className="actions" onSubmit={(event) => {
              event.preventDefault();
              if (busy) return;
              if (candidate.revision === dataset?.revision) void importFile(candidate.file, sheet);
              else requestImport(() => { void importFile(candidate.file, sheet); });
            }}>
              <label>{flow.sheet}
                <select value={sheet} disabled={busy} onChange={(event) => setSheet(event.target.value)}>
                  {candidate.sheets.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
              <button type="submit" className="secondary" disabled={busy}>{flow.openSheet}</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => {
                setCandidate(null);
                setServerError('');
              }}>{flow.cancel}</button>
            </form>
          ) : dataset && (
            <>
              <p role="status">{flow.fileInfo} · {number.format(dataset.statistics.row_count)} {flow.rows} · {number.format(dataset.statistics.column_count)} {flow.columns}</p>
              <a className="secondary" href="#analysis">{flow.viewAnalysis}</a>
              <button type="button" className="secondary" disabled={busy} onClick={startOver}>{flow.newFile}</button>
            </>
          )}
        </section>
        <section className="checks panel">
          <h2>{messages.checksTitle}</h2>
          <ul>{messages.checks.map(([title, subtitle]) => (
            <li key={title}>
              <Check aria-hidden="true" size={20} />
              <div><h3>{title}</h3><p>{subtitle}</p></div>
            </li>
          ))}</ul>
        </section>
      </div>
      <div className="home-examples">
        <a className="secondary" href="#example">{messages.example}</a>
      </div>
    </>
  );
}
