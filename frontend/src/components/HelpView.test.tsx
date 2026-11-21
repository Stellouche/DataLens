import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { translations } from '../i18n';
import { resourceMessages } from '../resourceMessages';
import { HelpView } from './HelpView';

afterEach(cleanup);

test('finds French questions and answers regardless of case and accents', () => {
  render(<HelpView messages={translations.fr} help={resourceMessages.fr} hasDataset />);
  const search = screen.getByRole('searchbox', { name: 'Rechercher dans l’aide' });
  const all = screen.getByRole('button', { name: 'Toutes' });
  expect(all.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('status').textContent).toBe('12 résultats');

  fireEvent.change(search, { target: { value: '  DETECTEES ' } });
  expect(screen.getByRole('status').textContent).toBe('1 résultat');
  expect(screen.getByText('Comment sont détectées les lignes en double ?')).toBeTruthy();

  fireEvent.change(search, { target: { value: 'REDEMARRAGE' } });
  expect(screen.getByRole('status').textContent).toBe('1 résultat');
  expect(screen.getByText('Mes données sont-elles conservées après fermeture ?')).toBeTruthy();
});

test('combines the category and query and resets both from the empty state', () => {
  render(<HelpView messages={translations.fr} help={resourceMessages.fr} hasDataset={false} />);
  const search = screen.getByRole('searchbox');
  const categories = screen.getByRole('group', { name: 'Catégories d’aide' });
  const cleaning = within(categories).getByRole('button', { name: 'Nettoyage' });
  fireEvent.click(cleaning);
  expect(cleaning.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('status').textContent).toBe('3 résultats');

  fireEvent.change(search, { target: { value: 'restaurer' } });
  expect(screen.getByRole('status').textContent).toBe('1 résultat');
  expect(screen.getByText('Comment restaurer le fichier original ?')).toBeTruthy();

  fireEvent.change(search, { target: { value: 'formats' } });
  expect(screen.getByRole('status').textContent).toBe('0 résultats');
  expect(screen.getByText(/Aucune question ne correspond/)).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Limites d’import' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' }));
  expect(search).toHaveProperty('value', '');
  expect(document.activeElement).toBe(search);
  expect(within(categories).getByRole('button', { name: 'Toutes' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('status').textContent).toBe('12 résultats');
});

test('shows English controls, searches answer text and keeps the matching accordion link', () => {
  render(<HelpView messages={translations.en} help={resourceMessages.en} hasDataset />);
  const search = screen.getByRole('searchbox', { name: 'Search help' });
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
  fireEvent.change(search, { target: { value: 'MULTIPLE SHEETS' } });
  expect(screen.getByRole('status').textContent).toBe('1 result');
  const question = screen.getByText('Which formats are supported?');
  fireEvent.click(question);
  expect(question.parentElement).toHaveProperty('open', true);
  expect(within(question.parentElement!).getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('#home');

  fireEvent.click(screen.getByRole('button', { name: 'Data' }));
  expect(screen.getByRole('status').textContent).toBe('0 results');
  expect(screen.getByRole('button', { name: 'Reset filters' })).toBeTruthy();
});
