import { BarChart3, Brush, ChevronDown, CircleHelp, Download, Home, Table2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Language, Messages } from '../i18n';

export type View = 'home' | 'help' | 'example' | 'analysis' | 'cleaning' | 'export';

export function Logo() {
  return <span className="logo" aria-hidden="true"><i /><i /><i /></span>;
}

const workflow = [
  ['analysis', BarChart3],
  ['cleaning', Brush],
  ['export', Download],
  ['example', Table2],
] as const;

interface LayoutProps {
  view: View;
  hasDataset: boolean;
  language: Language;
  changeLanguage: (language: Language) => void;
  messages: Messages;
  children: ReactNode;
}

export function Layout({ view, hasDataset, language, changeLanguage, messages, children }: LayoutProps) {
  return (
    <div className="shell">
      <a href="#main" className="skip" onClick={(event) => {
        event.preventDefault();
        document.getElementById('main')?.focus();
      }}>{messages.skip}</a>
      <aside className="sidebar">
        <a className="brand" href="#home"><Logo />DataLens</a>
        <nav className="nav" aria-label={messages.navigation}>
          <a href="#home" aria-current={view === 'home' ? 'page' : undefined}><Home />{messages.home}</a>
          {workflow.map(([key, Icon]) => hasDataset || key === 'example' ? (
            <a key={key} href={'#' + key} aria-current={view === key ? 'page' : undefined}><Icon />{messages[key]}</a>
          ) : (
            <span key={key} className="disabled-nav" role="link" aria-disabled="true" title={messages.locked}>
              <Icon />{messages[key]}
            </span>
          ))}
          <a className="help-link" href="#help" aria-current={view === 'help' ? 'page' : undefined}>
            <CircleHelp />{messages.help}
          </a>
        </nav>
      </aside>
      <main id="main" className="workspace" tabIndex={-1}>
        <header className="toolbar">
          <div className="language">
            <select aria-label={messages.language} value={language} onChange={(event) => changeLanguage(event.target.value === 'en' ? 'en' : 'fr')}>
              <option value="fr" lang="fr">🇫🇷 Français</option>
              <option value="en" lang="en">🇬🇧 English</option>
            </select>
            <ChevronDown aria-hidden="true" size={16} />
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
