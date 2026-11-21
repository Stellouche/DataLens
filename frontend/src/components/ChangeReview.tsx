import type { Change, Impact } from '../api';
import type { WorkflowMessages } from '../workflowMessages';

export interface ReviewedChange { change: Change; impact: Impact }

interface Props {
  review: ReviewedChange;
  messages: WorkflowMessages;
  format: Intl.NumberFormat;
  busy: boolean;
  apply: () => void;
  cancel: () => void;
}

export function ChangeReview({ review: { change, impact }, messages, format, busy, apply, cancel }: Props) {
  return (
    <section className="panel workflow-panel" aria-label={messages.expected}>
      <h2>{messages.expected}</h2>
      <dl className="impact">
        <div><dt>{messages.affected[change.operation]}</dt><dd>{format.format(impact.affected)}</dd></div>
        <div><dt>{messages.rows}</dt><dd>{format.format(impact.row_count)}</dd></div>
        <div><dt>{messages.columns}</dt><dd>{format.format(impact.column_count)}</dd></div>
      </dl>
      {impact.affected === 0 && <p role="status">{messages.noCorrection}</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={busy || impact.affected === 0} onClick={apply}>{messages.apply}</button>
        <button type="button" className="secondary" disabled={busy} onClick={cancel}>{messages.cancel}</button>
      </div>
    </section>
  );
}
