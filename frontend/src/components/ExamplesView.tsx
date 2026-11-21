import { Table2 } from 'lucide-react';
import { examples } from '../examples/catalog';
import type { Example } from '../examples/catalog';
import type { ResourceMessages } from '../resourceMessages';
import type { WorkflowMessages } from '../workflowMessages';

interface Props {
  title: string;
  messages: ResourceMessages;
  workflow: WorkflowMessages;
  number: Intl.NumberFormat;
  busy: boolean;
  loading: Example['id'] | null;
  load: (example: Example) => void;
}

export function ExamplesView({ title, messages, workflow, number, busy, loading, load }: Props) {
  return (
    <section className="workflow-section" aria-labelledby="examples-title">
      <h1 id="examples-title">{title}</h1>
      <div className="workflow">
        <p>{messages.exampleIntro}</p>
        <div className="examples-grid">
          {examples.map((example) => {
            const [name, description, expected] = messages.examples[example.id];
            return (
              <article className="panel workflow-panel example-card" key={example.id} aria-labelledby={`example-${example.id}`}>
                <h2 id={`example-${example.id}`}><Table2 size={20} aria-hidden="true" />{name}</h2>
                <p>{description}</p>
                <p className="metadata">{number.format(example.rows)} {workflow.rows} · {number.format(example.columns)} {workflow.columns}</p>
                <p><strong>{messages.expected}</strong><br />{expected}</p>
                <button type="button" className="primary" disabled={busy} onClick={() => load(example)}>
                  {loading === example.id ? messages.loadingExample : messages.loadExample}
                </button>
              </article>
            );
          })}
        </div>
        {loading && <p role="status">{messages.loadingExample}</p>}
      </div>
    </section>
  );
}
