import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';

const mockDataset = {
  id: 'demo', filename: 'demo.csv', size: 9, sheet: null, revision: 0, can_undo: false, applied: {},
  statistics: {
    row_count: 2, column_count: 1, duplicates: 1, missing: 0, issue_columns: 0, completeness: 100, empty_rows: 0,
    columns: [{ id: 0, name: 'name', missing: 0, empty: false, numbers: 0, dates: 0, text: 2, expected_kind: null, inconsistent: 0 }],
  },
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  }
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('starts in French and persists a switch to English', () => {
  const { unmount } = render(<App />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Langue' }), { target: { value: 'en' } });
  expect(screen.getByRole('button', { name: 'Choose a file' })).toBeTruthy();
  expect(document.documentElement.lang).toBe('en');
  unmount();
  render(<App />);
  expect(screen.getByRole('combobox', { name: 'Language' })).toBeTruthy();
});

test('rejects unsupported files and preserves an imported dataset while navigating', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(mockDataset)));
  const { container } = render(<App />);
  const input = container.querySelector('input[type=file]');
  if (!input) throw new Error('File input is missing');
  fireEvent.change(input, { target: { files: [new File(['plain text'], 'notes.txt')] } });
  expect(screen.getByRole('alert').textContent).toBe('Sélectionnez un fichier CSV ou XLSX.');
  fireEvent.change(input, { target: { files: [new File(['name\nDemo'], 'demo.csv')] } });
  expect(await screen.findByRole('link', { name: 'Voir l’analyse' })).toBeTruthy();

  window.history.replaceState(null, '', '#help');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(screen.getByRole('heading', { name: 'Aide' })).toBeTruthy();
  window.history.replaceState(null, '', '#home');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(screen.getByRole('status').textContent).toContain('Fichier importé');
  expect(screen.getByRole('link', { name: 'Nettoyage' }).getAttribute('href')).toBe('#cleaning');
});

test('lets users choose an Excel sheet before finishing import', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ sheets: ['Résumé', 'Ventes'] }))
    .mockResolvedValueOnce(Response.json({ ...mockDataset, filename: 'demo.xlsx', sheet: 'Ventes' }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  const input = container.querySelector('input[type=file]');
  if (!input) throw new Error('File input is missing');
  fireEvent.change(input, { target: { files: [new File(['mock workbook'], 'demo.xlsx')] } });
  fireEvent.change(await screen.findByRole('combobox', { name: 'Feuille Excel' }), { target: { value: 'Ventes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Importer cette feuille' }));
  expect(await screen.findByRole('link', { name: 'Voir l’analyse' })).toBeTruthy();
  expect(fetch.mock.calls[1][0]).toContain('sheet=Ventes');
});

test.each([
  ['duplicates', 'Supprimer les lignes en double', 'ligne en double supprimée'],
  ['empty_rows', 'Supprimer les lignes entièrement vides', 'ligne vide supprimée'],
  ['empty_columns', 'Supprimer les colonnes entièrement vides', 'colonne vide supprimée'],
  ['trim', 'Retirer les espaces en début et en fin de texte', 'cellule nettoyée'],
  ['fill', 'Remplacer les valeurs manquantes', 'valeur manquante remplacée'],
])('reviews %s and navigates after applying it', async (operation, label, confirmation) => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(mockDataset))
    .mockResolvedValueOnce(Response.json({ affected: 1, row_count: 1, column_count: 1 }))
    .mockResolvedValueOnce(Response.json({ ...mockDataset, revision: 1, can_undo: true }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  const input = container.querySelector('input[type=file]');
  if (!input) throw new Error('File input is missing');
  fireEvent.change(input, { target: { files: [new File(['name\nDemo'], 'demo.csv')] } });
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  window.history.replaceState(null, '', '#cleaning');
  fireEvent(window, new HashChangeEvent('hashchange'));
  fireEvent.click(screen.getByRole('radio', { name: label }));
  if (operation === 'fill') {
    fireEvent.change(screen.getByRole('textbox', { name: 'Valeur de remplacement (texte)' }), { target: { value: 'Reviewed' } });
  }
  expect(screen.queryByRole('button', { name: 'Confirmer et appliquer' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier les modifications' }));
  const confirm = await screen.findByRole('button', { name: 'Confirmer et appliquer' });
  expect(fetch.mock.calls[1][0]).toBe('/api/datasets/demo/impact');
  expect(JSON.parse(fetch.mock.calls[1][1].body).operation).toBe(operation);
  expect(fetch.mock.calls).toHaveLength(2);
  fireEvent.click(confirm);
  expect(await screen.findByText('Correction appliquée · 1 ' + confirmation)).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Analyse' })).toBeTruthy();
  expect(fetch.mock.calls[2][0]).toBe('/api/datasets/demo/clean');
});

function navigate(hash: string) {
  window.history.replaceState(null, '', '#' + hash);
  fireEvent(window, new HashChangeEvent('hashchange'));
}

function pickFile(container: HTMLElement, name = 'demo.csv') {
  const input = container.querySelector('input[type=file]');
  if (!input) throw new Error('File input is missing');
  fireEvent.change(input, { target: { files: [new File(['name\nDemo'], name)] } });
}

test.each([
  ['Données sans anomalies', 'clean.csv', '8 Lignes · 4 Colonnes'],
  ['Problèmes de qualité', 'quality-issues.csv', '10 Lignes · 5 Colonnes'],
  ['Factures fictives', 'business.csv', '360 Lignes · 6 Colonnes'],
])('loads %s through the ordinary import endpoint', async (title, filename, dimensions) => {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe('/api/datasets?filename=' + filename);
    expect(init?.body).toBeInstanceOf(File);
    expect((init?.body as File).name).toBe(filename);
    return Response.json({ ...mockDataset, filename });
  });
  vi.stubGlobal('fetch', fetch);
  render(<App />);
  expect(within(screen.getByRole('navigation')).getByRole('link', { name: 'Données d’exemple' })).toBeTruthy();
  navigate('example');
  const card = screen.getByRole('article', { name: title });
  expect(within(card).getByText(dimensions)).toBeTruthy();
  fireEvent.click(within(card).getByRole('button', { name: 'Charger cet exemple' }));
  expect(await screen.findByText('Exemple chargé.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Analyse' })).toBeTruthy();
});

test('protects unexported corrections when loading an example and keeps the dataset on failure', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...mockDataset, revision: 1, applied: { edit: 1 } }))
    .mockResolvedValueOnce(Response.json({ code: 'busy' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...mockDataset, id: 'example', filename: 'clean.csv' }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  navigate('example');
  const load = within(screen.getByRole('article', { name: 'Données sans anomalies' }))
    .getByRole('button', { name: 'Charger cet exemple' });

  fireEvent.click(load);
  const dialog = screen.getByRole('dialog', { name: 'Corrections non exportées' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(load);
  fireEvent.click(screen.getByRole('button', { name: 'Ignorer et continuer' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Données d’exemple' })).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(load);
  expect(screen.getByRole('dialog', { name: 'Corrections non exportées' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ignorer et continuer' }));
  expect(await screen.findByText('Exemple chargé.')).toBeTruthy();
  expect(fetch.mock.calls[3]).toEqual(['/api/datasets/demo', { method: 'DELETE', keepalive: true }]);
});

test('offers localized help accordions, limits and working internal links', () => {
  render(<App />);
  navigate('help');
  const main = screen.getByRole('main');
  const faq = within(main).getByText('Quelle est la taille maximale d’un fichier ?');
  fireEvent.click(faq);
  expect(faq.parentElement).toHaveProperty('open', true);
  fireEvent.click(within(faq.parentElement!).getByRole('link', { name: 'Limites d’import' }));
  expect(document.activeElement).toBe(within(main).getByRole('heading', { name: 'Limites d’import' }));
  expect(within(main).getByRole('region', { name: 'Limites d’import' }).textContent).toContain('500 000 cellules');
  const examples = within(main).getByRole('link', { name: 'Données d’exemple' });
  expect(examples.getAttribute('href')).toBe('#example');
  navigate(examples.getAttribute('href')!.slice(1));
  expect(screen.getByRole('article', { name: 'Factures fictives' })).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: 'Langue' }), { target: { value: 'en' } });
  expect(screen.getByRole('article', { name: 'Business Dataset' })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Load this example' })).toHaveLength(3);
  navigate('help');
  expect(screen.getByRole('heading', { name: 'Frequently asked questions' })).toBeTruthy();
  expect(screen.getByText('What happens if an operation fails?')).toBeTruthy();
});

test('stays in Cleaning when a preview is canceled or applying it fails', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(mockDataset))
    .mockResolvedValueOnce(Response.json({ affected: 1, row_count: 1, column_count: 1 }))
    .mockResolvedValueOnce(Response.json({ affected: 1, row_count: 1, column_count: 1 }))
    .mockResolvedValueOnce(Response.json({ code: 'busy' }, { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  navigate('cleaning');
  const inspect = screen.getByRole('button', { name: 'Vérifier les modifications' });
  fireEvent.click(inspect);
  await screen.findByRole('button', { name: 'Confirmer et appliquer' });
  fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('heading', { name: 'Nettoyage' })).toBeTruthy();
  fireEvent.click(inspect);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmer et appliquer' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Nettoyage' })).toBeTruthy();
});

test('refreshes the anomaly filter after editing a stable row on the second page', async () => {
  let revision = 0;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/rows?')) {
      const query = new URL(url, window.location.origin).searchParams;
      const secondPage = query.get('page') === '2';
      expect(query.get('anomaly')).toBe('duplicates');
      expect(query.get('column')).toBe('0');
      expect(query.get('search')).toBe('Demo');
      if (revision) return Response.json({ revision, total: 0, rows: [] });
      return Response.json({ revision, total: 51, rows: [{
        id: secondPage ? 173 : 8, index: secondPage ? 162 : 0,
        values: [secondPage ? 'Demo target' : 'Demo first'], missing: [], inconsistent: [],
      }] });
    }
    if (url.endsWith('/impact')) {
      expect(JSON.parse(String(init?.body))).toMatchObject({ row_id: 173, column: 0, value: 'Updated' });
      return Response.json({ affected: 1, row_count: 190, column_count: 1 });
    }
    if (url.endsWith('/clean')) revision = 1;
    return Response.json({ ...mockDataset, revision, can_undo: revision > 0 });
  });
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  navigate('analysis');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Demo' } });
  const filter = screen.getByRole('combobox', { name: 'Filtrer les anomalies' });
  expect(within(filter).getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Toutes les lignes', 'Lignes en double', 'Valeurs manquantes', 'Anomalies de type',
  ]);
  fireEvent.change(filter, { target: { value: 'duplicates' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Filtrer par colonne' }), { target: { value: '0' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Lignes par page' }), { target: { value: '50' } });
  expect(await screen.findByText('1–50 sur 51')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
  fireEvent.doubleClick(await screen.findByRole('button', { name: /Demo target/ }));
  const editor = screen.getByRole('textbox');
  expect(document.activeElement).toBe(editor);
  fireEvent.change(editor, { target: { value: 'Canceled' } });
  fireEvent.keyDown(editor, { key: 'Escape' });
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.doubleClick(screen.getByRole('button', { name: /Demo target/ }));
  const reopened = screen.getByRole('textbox');
  fireEvent.change(reopened, { target: { value: 'Updated' } });
  fireEvent.blur(reopened);
  expect(screen.getByRole('textbox')).toHaveProperty('value', 'Updated');
  fireEvent.keyDown(reopened, { key: 'Enter' });
  expect(await screen.findByText(/Aucune ligne ne correspond au filtre d’anomalies actuel/)).toBeTruthy();
  expect(filter).toHaveProperty('value', 'duplicates');
  expect(screen.getByRole('searchbox')).toHaveProperty('value', 'Demo');
  fireEvent.change(screen.getByRole('combobox', { name: 'Langue' }), { target: { value: 'en' } });
  expect(screen.getByRole('combobox', { name: 'Filter anomalies' })).toHaveProperty('value', 'duplicates');
  expect(screen.getByText(/No rows match the current anomaly filter/)).toBeTruthy();
});

test('protects a replacement upload and retains the dataset when export first fails or is canceled', async () => {
  const fetch = vi.fn(async (url: string) => url.includes('/export/csv')
    ? Response.json({ code: 'busy' }, { status: 503 })
    : Response.json({ ...mockDataset, revision: 1, can_undo: true, applied: { trim: 1 } }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  pickFile(container, 'replacement.csv');
  const dialog = screen.getByRole('dialog', { name: 'Corrections non exportées' });
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
  expect(screen.getByRole('link', { name: 'Voir l’analyse' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Traiter un autre fichier' }));
  fireEvent.click(screen.getByRole('button', { name: 'Exporter d’abord' }));
  fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: 'Continuer vers un autre fichier' })).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
  expect(screen.getByRole('heading', { name: 'demo.csv' })).toBeTruthy();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/datasets?filename=demo.csv', '/api/datasets/demo/export/csv?revision=1',
  ]);
  fireEvent.change(screen.getByRole('combobox', { name: 'Langue' }), { target: { value: 'en' } });
  expect(screen.getByRole('combobox', { name: 'File format' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Process another file' }));
  expect(screen.getByRole('dialog', { name: 'Unexported corrections' })).toBeTruthy();
});

test('keeps unsaved corrections across failed replacement and canceled worksheet selection', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...mockDataset, revision: 1, can_undo: true, applied: { trim: 1 } }))
    .mockRejectedValueOnce(new TypeError('Network error'))
    .mockResolvedValueOnce(Response.json({ sheets: ['Résumé', 'Ventes'] }))
    .mockResolvedValueOnce(Response.json({ code: 'invalid_sheet' }, { status: 422 }))
    .mockResolvedValueOnce(Response.json({ ...mockDataset, id: 'new', filename: 'good.csv' }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });

  function confirmReplacement(name: string) {
    pickFile(container, name);
    const dialog = screen.getByRole('dialog', { name: 'Corrections non exportées' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ignorer et continuer' }));
  }

  confirmReplacement('broken.csv');
  await screen.findByRole('alert');
  expect(screen.getByRole('link', { name: 'Voir l’analyse' })).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(2);

  confirmReplacement('replacement.xlsx');
  await screen.findByRole('combobox', { name: 'Feuille Excel' });
  fireEvent.click(screen.getByRole('button', { name: 'Importer cette feuille' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
  expect(screen.queryByRole('combobox', { name: 'Feuille Excel' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Voir l’analyse' })).toBeTruthy();
  expect(fetch.mock.calls.every(([, init]) => init?.method === 'POST')).toBe(true);

  confirmReplacement('good.csv');
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  await waitFor(() => expect(fetch.mock.calls[5]).toEqual(['/api/datasets/demo', { method: 'DELETE', keepalive: true }]));
  expect(container.querySelector('.file-name')?.textContent).toContain('good.csv');
});

test('asks again before replacing a dataset changed while a worksheet choice was pending', async () => {
  const fetch = vi.fn(async (url: string) => {
    if (url === '/api/datasets?filename=other.xlsx') return Response.json({ sheets: ['Ventes', 'Résumé'] });
    if (url.endsWith('/impact')) return Response.json({ affected: 1, row_count: 2, column_count: 1 });
    if (url.endsWith('/clean')) return Response.json({ ...mockDataset, revision: 1, applied: { trim: 1 } });
    return Response.json(mockDataset);
  });
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  pickFile(container, 'other.xlsx');
  fireEvent.click(screen.getByRole('button', { name: 'Continuer vers un autre fichier' }));
  await screen.findByRole('combobox', { name: 'Feuille Excel' });
  navigate('cleaning');
  fireEvent.click(screen.getByRole('radio', { name: 'Retirer les espaces en début et en fin de texte' }));
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier les modifications' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmer et appliquer' }));
  await screen.findByRole('heading', { name: 'Analyse' });
  navigate('home');
  fireEvent.click(screen.getByRole('button', { name: 'Importer cette feuille' }));
  const dialog = screen.getByRole('dialog', { name: 'Corrections non exportées' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
  expect(fetch.mock.calls.some(([url]) => url.includes('&sheet='))).toBe(false);
  expect(screen.getByRole('combobox', { name: 'Feuille Excel' })).toBeTruthy();
});

test.each([
  ['0', ''],
  ['1', '0'],
  ['2', '1'],
])('updates the request for column selection %s after removing an earlier column', async (selection, expectedIndex) => {
  const columns = [
    { ...mockDataset.statistics.columns[0], id: 0, empty: true },
    { ...mockDataset.statistics.columns[0], id: 1 },
    { ...mockDataset.statistics.columns[0], id: 2, name: 'City' },
  ];
  let revision = 0;
  const fetch = vi.fn(async (url: string) => {
    if (url.includes('/rows?')) return Response.json({ revision, total: 0, rows: [] });
    if (url.endsWith('/impact')) return Response.json({ affected: 1, row_count: 2, column_count: 2 });
    if (url.endsWith('/clean')) revision = 1;
    return Response.json({
      ...mockDataset, revision,
      statistics: { ...mockDataset.statistics, column_count: revision ? 2 : 3, columns: revision ? columns.slice(1) : columns },
    });
  });
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  navigate('analysis');
  const select = screen.getByRole('combobox', { name: 'Filtrer par colonne' });
  fireEvent.change(select, { target: { value: selection } });
  navigate('cleaning');
  fireEvent.click(screen.getByRole('radio', { name: 'Supprimer les colonnes entièrement vides' }));
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier les modifications' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmer et appliquer' }));
  await screen.findByRole('heading', { name: 'Analyse' });
  expect(select).toHaveProperty('value', expectedIndex);
  await waitFor(() => {
    const url = fetch.mock.calls.at(-1)?.[0] ?? '';
    expect(url).toContain('/rows?');
    expect(new URL(url, window.location.origin).searchParams.get('column')).toBe(expectedIndex || null);
  });
});

test('uses accessible dialogs for undo and restore, including cancel and focus restoration', async () => {
  const fetch = vi.fn<(url: string) => Promise<Response>>()
    .mockImplementation(async (url) => Response.json(url.endsWith('/undo')
      ? { ...mockDataset, revision: 3, applied: { trim: 1 } }
      : url.endsWith('/reset') ? { ...mockDataset, revision: 4 }
      : { ...mockDataset, revision: 2, can_undo: true, applied: { trim: 1, edit: 1 } }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  navigate('cleaning');
  const undo = screen.getByRole('button', { name: 'Annuler la dernière correction' });
  undo.focus();
  fireEvent.click(undo);
  const dialog = screen.getByRole('dialog', { name: 'Annuler la dernière correction appliquée ?' });
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Annuler' }));
  fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Annuler la dernière correction' }));
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(document.activeElement).toBe(undo);
  expect(screen.getByRole('heading', { name: 'Nettoyage' })).toBeTruthy();
  fireEvent.click(undo);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler la dernière correction' }));
  expect(await screen.findByText('Dernière correction annulée.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Analyse' })).toBeTruthy();
  navigate('cleaning');
  fireEvent.click(screen.getByRole('button', { name: 'Restaurer le fichier importé' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restaurer le fichier importé' }));
  expect(await screen.findByText('Données importées restaurées.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Analyse' })).toBeTruthy();
  expect(fetch.mock.calls.some(([url]) => url === '/api/datasets/demo/reset')).toBe(true);
});

test('explains a no-op cleaning preview without applying it', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(mockDataset))
    .mockResolvedValueOnce(Response.json({ affected: 0, row_count: 2, column_count: 1 }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  navigate('cleaning');
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier les modifications' }));
  expect(await screen.findByText('Aucune correction nécessaire.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Confirmer et appliquer' })).toHaveProperty('disabled', true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('heading', { name: 'Nettoyage' })).toBeTruthy();
});

test('requires explicit continuation after a successful file download', async () => {
  const fetch = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.includes('/export/xlsx')) return new Response('workbook');
    if (options?.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json({ ...mockDataset, revision: 1, applied: { edit: 1 } });
  });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:test-download'; }
    static revokeObjectURL() {}
  });
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  try {
    const { container } = render(<App />);
    pickFile(container);
    await screen.findByRole('link', { name: 'Voir l’analyse' });
    fireEvent.click(screen.getByRole('button', { name: 'Traiter un autre fichier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exporter d’abord' }));
    const proceed = screen.getByRole('button', { name: 'Continuer vers un autre fichier' });
    expect(proceed).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByRole('combobox', { name: 'Format du fichier' }), { target: { value: 'xlsx' } });
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' }));
    await waitFor(() => expect(proceed).toHaveProperty('disabled', false));
    expect(anchorClick).toHaveBeenCalledOnce();
    expect(screen.getByRole('heading', { name: 'demo.csv' })).toBeTruthy();
    fireEvent.click(proceed);
    expect(screen.getByRole('button', { name: 'Choisir un fichier' })).toBeTruthy();
    expect(fetch.mock.calls.at(-1)?.[1]?.method).toBe('DELETE');
  } finally {
    anchorClick.mockRestore();
  }
});

test('keeps data-dependent navigation unavailable before import', () => {
  render(<App />);
  const nav = screen.getByRole('navigation');
  for (const name of ['Analyse', 'Nettoyage', 'Export']) {
    expect(within(nav).getByRole('link', { name }).getAttribute('aria-disabled')).toBe('true');
  }
});

test('shows missing counts for the original column indexes after fill and inline edit', async () => {
  let revision = 0;
  const firstColumn = mockDataset.statistics.columns[0];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/impact')) {
      const change = JSON.parse(String(init?.body));
      expect(change.column).toBe(change.operation === 'fill' ? 1 : 2);
      return Response.json({ affected: change.operation === 'fill' ? 10 : 1, row_count: 1000, column_count: 3 });
    }
    if (url.endsWith('/clean')) revision += 1;
    if (url.includes('/rows?')) return Response.json({
      revision, total: 1000, rows: [{
        id: 0, index: 0, values: ['A001', 'Vérifié', revision < 2 ? '' : 'Paris'],
        missing: revision < 2 ? [2] : [], inconsistent: [],
      }],
    });
    const comments = revision === 0 ? 10 : 0;
    const cities = revision < 2 ? 1 : 0;
    return Response.json({
      ...mockDataset, revision, applied: revision ? { fill: 10 } : {},
      statistics: {
        ...mockDataset.statistics, row_count: 1000, column_count: 3, missing: comments + cities,
        columns: [
          { ...firstColumn, name: 'Référence' },
          { ...firstColumn, id: 1, name: 'Commentaire', missing: comments },
          { ...firstColumn, id: 2, name: 'Ville', missing: cities },
        ],
      },
    });
  });
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container);
  await screen.findByRole('link', { name: 'Voir l’analyse' });
  function openFill() {
    navigate('cleaning');
    fireEvent.click(screen.getByRole('radio', { name: 'Remplacer les valeurs manquantes' }));
    return screen.getByRole('combobox', { name: 'Filtrer par colonne' });
  }
  const first = openFill();
  const labels = (select: HTMLElement) => within(select).getAllByRole('option').map((option) => option.textContent);
  expect(labels(first)).toEqual(['Toutes les colonnes (11 valeurs manquantes)', 'Commentaire (10)', 'Ville (1)']);
  fireEvent.change(first, { target: { value: '1' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Valeur de remplacement (texte)' }), { target: { value: 'Vérifié' } });
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier les modifications' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmer et appliquer' }));
  await screen.findByRole('heading', { name: 'Analyse' });
  expect(labels(openFill())).toEqual(['Toutes les colonnes (1 valeur manquante)', 'Ville (1)']);

  navigate('analysis');
  fireEvent.doubleClick(await screen.findByRole('button', { name: /Modifier.*Ville/ }));
  const editor = screen.getByRole('textbox');
  fireEvent.change(editor, { target: { value: 'Paris' } });
  fireEvent.keyDown(editor, { key: 'Enter' });
  await screen.findByRole('button', { name: /Modifier.*Ville.*Paris/ });
  expect(labels(openFill())).toEqual(['Toutes les colonnes (0 valeurs manquantes)']);
  fireEvent.change(screen.getByRole('combobox', { name: 'Langue' }), { target: { value: 'en' } });
  expect(labels(screen.getByRole('combobox', { name: 'Filter by column' }))).toEqual(['All columns (0 missing values)']);
});

test('reports a table limit, releases the loading state, and lets users cancel a later sheet choice', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ code: 'cell_count_limit' }, { status: 413 }))
    .mockResolvedValueOnce(Response.json({ sheets: ['Résumé', 'Ventes'] }))
    .mockResolvedValueOnce(Response.json(mockDataset));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<App />);
  pickFile(container, 'large.csv');
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('500 000 cellules');
  expect(alert.textContent).not.toContain('remplacement');
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByRole('button', { name: 'Choisir un fichier' })).toHaveProperty('disabled', false);

  pickFile(container, 'demo.xlsx');
  await screen.findByRole('combobox', { name: 'Feuille Excel' });
  fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
  expect(screen.queryByRole('combobox', { name: 'Feuille Excel' })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
  pickFile(container);
  expect(await screen.findByRole('link', { name: 'Voir l’analyse' })).toBeTruthy();
});
