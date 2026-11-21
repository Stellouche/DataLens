import { Search } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Messages } from '../i18n';
import { helpCategories } from '../resourceMessages';
import type { HelpCategory, ResourceMessages } from '../resourceMessages';

interface Props {
  messages: Messages;
  help: ResourceMessages;
  hasDataset: boolean;
}

function searchable(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function HelpView({ messages, help, hasDataset }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<HelpCategory | 'all'>('all');
  const searchInput = useRef<HTMLInputElement>(null);
  const terms = searchable(query.trim()).split(/\s+/).filter(Boolean);
  const matches = help.questions.filter(([question, answer, , topic]) => {
    if (category !== 'all' && category !== topic) return false;
    const text = searchable(question + ' ' + answer);
    return terms.every((term) => text.includes(term));
  });
  const links: Record<string, string> = { home: messages.home };
  if (hasDataset) {
    links.analysis = messages.analysis;
    links.cleaning = messages.cleaning;
    links.export = messages.export;
  }

  return (
    <section className="workflow-section help" aria-labelledby="help-title">
      <h1 id="help-title">{messages.help}</h1>
      <div className="workflow">
        <section className="panel workflow-panel" aria-labelledby="help-start">
          <h2 id="help-start">{help.start}</h2>
          <ol className="help-list help-steps">
            {help.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <div className="actions">
            <a href="#home" className="secondary">{messages.home}</a>
            <a href="#example" className="secondary">{messages.example}</a>
          </div>
        </section>
        <section aria-labelledby="help-faq" className="help-faq">
          <h2 id="help-faq">{help.faq}</h2>
          <div className="panel workflow-panel help-controls">
            <label htmlFor="help-search">{help.search}</label>
            <div className="help-search">
              <Search aria-hidden="true" size={18} />
              <input id="help-search" ref={searchInput} type="search" value={query}
                onChange={(event) => setQuery(event.target.value)} />
            </div>
            <div className="workflow-tabs help-categories" role="group" aria-label={help.categories}>
              {(['all', ...helpCategories] as const).map((topic) => (
                <button key={topic} type="button" aria-pressed={category === topic} onClick={() => setCategory(topic)}>
                  {help.category[topic]}
                </button>
              ))}
            </div>
          </div>
          <p className="metadata help-result-count" role="status">{help.results(matches.length)}</p>
          {matches.length === 0 && (
            <div className="panel workflow-panel">
              <p>{help.noResults}</p>
              <button className="secondary" type="button" onClick={() => {
                setQuery('');
                setCategory('all');
                searchInput.current?.focus();
              }}>{help.resetFilters}</button>
            </div>
          )}
          {helpCategories.map((topic) => {
            const questions = matches.filter((question) => question[3] === topic);
            if (!questions.length) return null;
            return (
              <div key={topic} className="help-topic">
                <h3>{help.category[topic]}</h3>
                {questions.map(([question, answer, link]) => (
                  <details key={question} className="panel">
                    <summary>{question}</summary>
                    <p>{answer}</p>
                    {link === 'limits' ? (
                      <a className="help-link-inline" href="#help-limits" onClick={(event) => {
                        event.preventDefault();
                        document.getElementById('help-limits')?.focus();
                      }}>{help.limitsTitle}</a>
                    ) : links[link] && <a className="help-link-inline" href={`#${link}`}>{links[link]}</a>}
                  </details>
                ))}
              </div>
            );
          })}
        </section>
        <section className="panel workflow-panel" aria-labelledby="help-limits">
          <h2 id="help-limits" tabIndex={-1}>{help.limitsTitle}</h2>
          <ul className="help-list">
            {help.limits.map((limit) => <li key={limit}>{limit}</li>)}
          </ul>
        </section>
      </div>
    </section>
  );
}
