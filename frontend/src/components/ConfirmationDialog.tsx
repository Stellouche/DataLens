import { AlertTriangle } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';

export interface DialogAction {
  label: string;
  run: () => void;
  tone?: 'primary' | 'danger';
}

interface Props {
  title: string;
  description: string;
  cancelLabel: string;
  onCancel: () => void;
  actions: DialogAction[];
  warning?: boolean;
}

export function ConfirmationDialog({ title, description, cancelLabel, onCancel, actions, warning }: Props) {
  const element = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const dialog = element.current;
    const previous = document.activeElement;
    dialog?.showModal();
    cancel.current?.focus();
    return () => {
      dialog?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  return (
    <dialog ref={element} className="confirm-dialog panel" aria-labelledby={headingId} aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onCancel(); }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
        const first = buttons.item(0);
        const last = buttons.item(buttons.length - 1);
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}>
      <h2 id={headingId}>{warning && <AlertTriangle size={20} aria-hidden="true" />}{title}</h2>
      <p id={descriptionId}>{description}</p>
      <div className="actions">
        <button ref={cancel} type="button" className="secondary" onClick={onCancel}>{cancelLabel}</button>
        {actions.map(({ label, run, tone = 'primary' }) => (
          <button key={label} type="button" className={tone === 'danger' ? 'secondary danger' : 'primary'} onClick={run}>{label}</button>
        ))}
      </div>
    </dialog>
  );
}
