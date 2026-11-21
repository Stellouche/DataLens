import { useState } from 'react';
import { operations, restore } from '../api';
import type { Change, Dataset, Operation } from '../api';
import { useChangeReview } from '../state/useChangeReview';
import type { RunUpdate } from '../state/useChangeReview';
import { errorMessage } from '../workflowMessages';
import type { WorkflowMessages } from '../workflowMessages';
import { ChangeReview } from './ChangeReview';
import { ConfirmationDialog } from './ConfirmationDialog';

interface Props {
  dataset: Dataset;
  messages: WorkflowMessages;
  format: Intl.NumberFormat;
  busy: boolean;
  runUpdate: RunUpdate;
  onApplied: (operation: Operation, affected: number) => void;
  onRestored: (action: 'undo' | 'reset') => void;
}

export function CleaningView({ dataset, messages, format, busy, runUpdate, onApplied, onRestored }: Props) {
  const [operation, setOperation] = useState<Operation>('duplicates');
  const [value, setValue] = useState('');
  const [column, setColumn] = useState('');
  const [revertAction, setRevertAction] = useState<'undo' | 'reset' | null>(null);
  const change = useChangeReview(dataset, runUpdate);
  const review = change.review;
  const pending = busy || change.reviewing;

  function inspect() {
    const revision = dataset.revision;
    const payload: Change = operation === 'fill'
      ? { operation, revision, value, column: column === '' ? undefined : Number(column) }
      : { operation, revision };
    void change.inspect(payload);
  }

  function revert(action: 'undo' | 'reset') {
    setRevertAction(null);
    change.clear();
    void runUpdate(() => restore(dataset, action)).then((success) => { if (success) onRestored(action); });
  }

  return (
    <div className="workflow">
      <p>{messages.cleanIntro}</p>
      <div className="cleaning-grid">
        <form className="panel workflow-panel" onSubmit={(event) => { event.preventDefault(); inspect(); }}>
          <fieldset disabled={pending}>
            <legend>{messages.operation}</legend>
            {operations.map((key) => (
              <label className="operation" key={key}>
                <input type="radio" name="operation" checked={operation === key}
                  onChange={() => { setOperation(key); change.clear(); }} />
                {messages.operations[key]}
              </label>
            ))}
            {operation === 'fill' && (
              <div className="filters">
                <label>{messages.filterColumn}
                  <select value={column} onChange={(event) => { setColumn(event.target.value); change.clear(); }}>
                    <option value="">{messages.allColumns} ({messages.missingCount(
                      format.format(dataset.statistics.missing), dataset.statistics.missing === 1,
                    )})</option>
                    {dataset.statistics.columns.map((item, index) => item.missing > 0 && (
                      <option key={index} value={index}>{item.name || messages.unnamed} ({format.format(item.missing)})</option>
                    ))}
                  </select>
                </label>
                <label>{messages.replacement}
                  <input value={value} required maxLength={32_767}
                    onChange={(event) => { setValue(event.target.value); change.clear(); }} />
                </label>
              </div>
            )}
            <button type="submit" className="primary"
              disabled={pending || operation === 'fill' && !value.trim()}>{messages.previewChange}</button>
          </fieldset>
        </form>
        <div>
          {change.reviewing && <p role="status">{messages.load}</p>}
          {change.error && <p className="error" role="alert">{errorMessage(messages, change.error)}</p>}
          {review && <ChangeReview review={review} messages={messages} format={format} busy={pending}
            apply={() => {
              void change.apply().then((success) => { if (success) onApplied(operation, review.impact.affected); });
            }} cancel={change.clear} />}
        </div>
      </div>
      <div className="actions">
        <button type="button" className="secondary" disabled={pending || !dataset.can_undo} onClick={() => setRevertAction('undo')}>{messages.undo}</button>
        <button type="button" className="secondary" disabled={pending || !Object.keys(dataset.applied).length} onClick={() => setRevertAction('reset')}>{messages.reset}</button>
      </div>
      {revertAction && <ConfirmationDialog
        title={revertAction === 'undo' ? messages.undoPrompt : messages.resetPrompt}
        description={revertAction === 'undo' ? messages.undoDescription : messages.resetDescription}
        cancelLabel={messages.cancel} onCancel={() => setRevertAction(null)} warning
        actions={[{
          label: revertAction === 'undo' ? messages.undo : messages.reset,
          tone: 'danger', run: () => revert(revertAction),
        }]} />}
    </div>
  );
}
