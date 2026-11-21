import { useEffect, useRef, useState } from 'react';
import { release, upload } from './api';
import type { Dataset, Operation } from './api';
import { AnalysisView } from './components/AnalysisView';
import { CleaningView } from './components/CleaningView';
import { ExportView } from './components/ExportView';
import { ExamplesView } from './components/ExamplesView';
import { HelpView } from './components/HelpView';
import { ImportView } from './components/ImportView';
import { Layout } from './components/Layout';
import { ConfirmationDialog } from './components/ConfirmationDialog';
import type { View } from './components/Layout';
import { translations } from './i18n';
import { resourceMessages } from './resourceMessages';
import type { Example } from './examples/catalog';
import type { Language } from './i18n';
import { errorCode, errorMessage, workflowMessages } from './workflowMessages';

function currentView(): View {
  const route = window.location.hash.slice(1);
  if (route === 'help-limits') return 'help';
  return route === 'example' || route === 'help' || route === 'analysis' || route === 'cleaning' || route === 'export' ? route : 'home';
}

interface SwitchRequest {
  next: () => void;
  keepUntilLoaded: boolean;
}

type Completion = { operation: Operation; affected: number } | 'undo' | 'reset' | 'example' | 'updated';

export function App() {
  const [route, setRoute] = useState(currentView);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const activeDataset = useRef<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const [completion, setCompletion] = useState<Completion | null>(null);
  const [loadingExample, setLoadingExample] = useState<Example['id'] | null>(null);
  const [switchRequest, setSwitchRequest] = useState<SwitchRequest | null>(null);
  const [afterExport, setAfterExport] = useState<SwitchRequest | null>(null);
  const [exportedVersion, setExportedVersion] = useState<{ id: string; revision: number } | null>(null);
  const [language, changeLanguage] = useState<Language>(() => {
    try {
      return window.localStorage.getItem('datalens-language') === 'en' ? 'en' : 'fr';
    } catch {
      return 'fr';
    }
  });
  const messages = translations[language];
  const flow = workflowMessages[language];
  const resources = resourceMessages[language];
  const number = new Intl.NumberFormat(language);
  const busy = importing || updating;
  const view = dataset || route === 'help' || route === 'example' ? route : 'home';
  const hasCorrections = Boolean(dataset && Object.keys(dataset.applied).length);
  const exported = Boolean(dataset && exportedVersion?.id === dataset.id && exportedVersion.revision === dataset.revision);
  const unexported = hasCorrections && !exported;
  const notice = typeof completion === 'object' && completion
    ? `${flow.completed} · ${number.format(completion.affected)} ${flow.completion[completion.operation][completion.affected === 1 ? 0 : 1]}`
    : completion === 'example' ? resources.exampleLoaded
    : completion === 'undo' ? flow.undoComplete
    : completion === 'reset' ? flow.resetComplete
    : completion === 'updated' ? flow.updated : null;

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      window.localStorage.setItem('datalens-language', language);
    } catch {
      // The current tab still retains the selected language.
    }
  }, [language]);

  useEffect(() => {
    function handleNavigation() { setRoute(currentView()); }
    window.addEventListener('hashchange', handleNavigation);
    return () => window.removeEventListener('hashchange', handleNavigation);
  }, []);

  function replaceDataset(next: Dataset | null) {
    if (dataset && dataset.id !== next?.id) void release(dataset.id).catch(() => {});
    setError('');
    setCompletion(null);
    setExportedVersion(null);
    activeDataset.current = next?.id ?? null;
    setDataset(next);
  }

  function navigate(next: View) {
    setRoute(next);
    window.location.hash = next;
    requestAnimationFrame(() => document.getElementById('main')?.focus());
  }

  function requestSwitch(next: () => void = () => {}, keepUntilLoaded = false) {
    if (busy) return;
    if (dataset) setSwitchRequest({ next, keepUntilLoaded });
    else next();
  }

  function finishSwitch({ next, keepUntilLoaded }: SwitchRequest) {
    setSwitchRequest(null);
    setAfterExport(null);
    if (!keepUntilLoaded) {
      replaceDataset(null);
      navigate('home');
    }
    next();
  }

  function loadExample(example: Example) {
    requestSwitch(async () => {
      navigate('example');
      setLoadingExample(example.id);
      setImporting(true);
      setError('');
      setCompletion(null);
      try {
        const file = new File([example.content], example.filename, { type: 'text/csv' });
        const imported = await upload(file);
        if ('sheets' in imported) throw new Error('Unexpected worksheet selection for CSV');
        replaceDataset(imported);
        setCompletion('example');
        navigate('analysis');
      } catch (error) {
        setError(errorCode(error));
      } finally {
        setLoadingExample(null);
        setImporting(false);
      }
    }, true);
  }

  async function runUpdate(request: () => Promise<Dataset>) {
    if (busy || !dataset || activeDataset.current !== dataset.id) return false;
    setError('');
    setCompletion(null);
    setUpdating(true);
    try {
      const changed = await request();
      setDataset(changed);
      if (changed.revision === dataset.revision) return false;
      setCompletion('updated');
      return true;
    } catch (error) {
      setError(errorCode(error));
      return false;
    } finally {
      setUpdating(false);
    }
  }

  return (
    <Layout view={view} hasDataset={dataset !== null} language={language} changeLanguage={changeLanguage} messages={messages}>
      {error && <p className="error" role="alert">{errorMessage(flow, error)}</p>}
      {updating && <p role="status">{flow.load}</p>}
      {notice && <p className="update-notice" role="status">{notice}</p>}
      <div hidden={view !== 'home'}>
        <ImportView key={dataset?.id ?? ''} language={language} messages={messages} dataset={dataset} busy={busy} importing={importing}
          setImporting={setImporting} onImported={replaceDataset} startOver={() => requestSwitch()}
          requestImport={(next) => requestSwitch(() => { navigate('home'); next(); }, true)} />
      </div>
      {view === 'help' && <HelpView messages={messages} help={resources} hasDataset={dataset !== null} />}
      {view === 'example' && <ExamplesView title={messages.example} messages={resources} workflow={flow}
        number={number} busy={busy} loading={loadingExample} load={loadExample} />}
      {dataset && <section className="workflow-section" aria-labelledby="analysis-title" hidden={view !== 'analysis'}>
        <h1 id="analysis-title">{messages.analysis}</h1>
        <AnalysisView key={dataset.id} dataset={dataset} messages={flow} format={number} busy={busy}
          runUpdate={runUpdate} language={language} startOver={() => requestSwitch()} active={view === 'analysis'} />
      </section>}
      {dataset && (view === 'cleaning' || view === 'export') && (
        <section className="workflow-section" aria-labelledby="workflow-title">
          <h1 id="workflow-title">{messages[view]}</h1>
          {view === 'cleaning' && <CleaningView key={dataset.id + ':' + dataset.revision} dataset={dataset} messages={flow}
            format={number} busy={busy} runUpdate={runUpdate} onApplied={(operation, affected) => {
              setCompletion({ operation, affected });
              navigate('analysis');
            }} onRestored={(action) => {
              setCompletion(action);
              navigate('analysis');
            }} />}
          {view === 'export' && <ExportView dataset={dataset} messages={flow} number={number} busy={busy}
            language={language} startOver={() => requestSwitch()}
            onExported={(revision) => {
              if (activeDataset.current === dataset.id) setExportedVersion({ id: dataset.id, revision });
            }}
            pendingSwitch={afterExport !== null} canContinue={exported}
            cancelSwitch={() => setAfterExport(null)}
            continueSwitch={() => { if (afterExport && exported) finishSwitch(afterExport); }} />}
        </section>
      )}
      {switchRequest && <ConfirmationDialog
        title={unexported ? flow.unsavedTitle : flow.switchTitle}
        description={unexported ? flow.unsavedDescription : hasCorrections ? flow.confirmDownload : flow.switchDescription}
        cancelLabel={flow.cancel} onCancel={() => setSwitchRequest(null)} warning={unexported}
        actions={unexported ? [
          { label: flow.exportFirst, run: () => {
            setAfterExport(switchRequest);
            setSwitchRequest(null);
            navigate('export');
          } },
          { label: flow.discard, tone: 'danger', run: () => finishSwitch(switchRequest) },
        ] : [{ label: flow.continueSwitch, run: () => finishSwitch(switchRequest) }]} />}
    </Layout>
  );
}
