import type { Language } from './i18n';

export const helpCategories = ['import', 'analysis', 'cleaning', 'export', 'data'] as const;
export type HelpCategory = typeof helpCategories[number];
type Question = [question: string, answer: string, link: string, category: HelpCategory];

const fr = {
  exampleIntro: 'Chargez un jeu de données fictif pour découvrir l’analyse et le nettoyage.',
  loadExample: 'Charger cet exemple',
  loadingExample: 'Chargement de l’exemple…',
  exampleLoaded: 'Exemple chargé.',
  expected: 'Anomalies attendues',
  examples: {
    clean: ['Données sans anomalies', 'Un petit inventaire de fournitures avec des quantités et des prix cohérents.', 'Aucune anomalie attendue.'],
    issues: ['Problèmes de qualité', 'Quelques commandes fictives pour tester les filtres et les corrections.', 'Doublon exact, valeurs manquantes, espaces superflus, ligne et colonne vides, montant inhabituel.'],
    business: ['Factures fictives', 'Un registre de factures couvrant plusieurs mois et plusieurs clients fictifs.', 'Doublons, lignes vides, références et clients manquants, espaces superflus, dates et montants inhabituels.'],
  },
  start: 'Guide de démarrage',
  steps: [
    'Importez un fichier CSV ou XLSX, ou chargez un exemple.',
    'Consultez les statistiques et le détail des colonnes dans Analyse.',
    'Filtrez les anomalies, puis modifiez les cellules à vérifier.',
    'Dans Nettoyage, prévisualisez une correction et confirmez son application.',
    'Dans Export, téléchargez le tableau corrigé en CSV ou XLSX.',
  ],
  faq: 'Questions fréquentes',
  search: "Rechercher dans l’aide",
  categories: "Catégories d’aide",
  category: { all: "Toutes", import: "Importation", analysis: "Analyse", cleaning: "Nettoyage", export: "Export", data: "Données" },
  results: (count: number) => `${count} ${count === 1 ? 'résultat' : 'résultats'}`,
  noResults: "Aucune question ne correspond à votre recherche ou à la catégorie sélectionnée.",
  resetFilters: "Réinitialiser les filtres",
  questions: [
    ['Quels formats sont acceptés ?', 'CSV et XLSX. La première ligne sert d’en-tête. Pour un classeur comportant plusieurs feuilles, choisissez celle à importer.', 'home', 'import'],
    ['Quelle est la taille maximale d’un fichier ?', 'Le fichier peut peser jusqu’à 10 Mo (10 000 000 octets). Les limites du tableau ci-dessous s’appliquent aussi.', 'limits', 'import'],
    ['Pourquoi mon fichier est-il refusé ?', 'Vérifiez l’extension, l’en-tête, le contenu et les limites indiquées. Un tableau sans données exploitables, un CSV dont les lignes ont des largeurs différentes ou un classeur illisible peut être refusé.', 'limits', 'import'],
    ['Comment sont détectées les lignes en double ?', 'DataLens compare toutes les cellules de chaque ligne. Le filtre affiche toutes les occurrences d’un doublon. Le nettoyage conserve la première occurrence.', 'analysis', 'analysis'],
    ['Que signifie une anomalie de type ?', 'DataLens signale les valeurs inhabituelles dans une colonne si au moins trois valeurs et 80 % des cellules renseignées suivent un type numérique ou une date. Vérifiez les valeurs signalées selon le contexte.', 'analysis', 'analysis'],
    ['Comment corriger une valeur manquante ?', 'Modifiez la cellule dans Analyse ou utilisez Remplacer les valeurs manquantes dans Nettoyage, pour une colonne ou pour tout le tableau. Une valeur absente, vide ou composée uniquement d’espaces est comptée comme manquante.', 'cleaning', 'cleaning'],
    ['Puis-je modifier une cellule sans anomalie ?', 'Oui. Double-cliquez ou touchez la cellule, ou sélectionnez-la au clavier. Entrée enregistre, Échap annule. Un clic ailleurs garde le brouillon.', 'analysis', 'analysis'],
    ['Comment annuler une correction ?', 'Dans Nettoyage, choisissez Annuler la dernière correction et confirmez. Une seule étape d’annulation est disponible.', 'cleaning', 'cleaning'],
    ['Comment restaurer le fichier original ?', 'Dans Nettoyage, choisissez Restaurer le fichier importé et confirmez. Les corrections de la session sont effacées.', 'cleaning', 'cleaning'],
    ['Comment exporter mes données ?', 'Ouvrez Export, choisissez CSV ou XLSX et téléchargez le tableau de travail. Le rapport JSON contient les statistiques et les corrections appliquées.', 'export', 'export'],
    ['Mes données sont-elles conservées après fermeture ?', 'Vos données sont envoyées au serveur DataLens pour être traitées. Le tableau importé, sa version de travail et une version d’annulation sont conservés temporairement en mémoire. En fermant ou en rechargeant l’onglet, vous perdez l’accès à la session. Le serveur la supprime après environ 30 minutes d’inactivité ou au redémarrage. Téléchargez les résultats que vous voulez garder.', '', 'data'],
    ['Que se passe-t-il si une opération échoue ?', 'Un message indique le problème. Une correction refusée laisse intact le tableau de travail. Si la session a expiré, importez de nouveau votre fichier.', '', 'data'],
  ] satisfies Question[],
  limitsTitle: 'Limites d’import',
  limits: [
    '10 Mo par fichier (10 000 000 octets).',
    '100 000 lignes de données, hors en-tête.',
    '256 colonnes.',
    '500 000 cellules, cellules vides comprises (lignes × colonnes).',
    '32 767 caractères par cellule.',
    '10 millions de caractères par tableau, en-têtes compris.',
    'XLSX : 2 000 éléments internes et 40 Mo décompressés au maximum. Une seule feuille est importée à la fois.',
  ],
};

const en: typeof fr = {
  exampleIntro: 'Load a fictional dataset to explore analysis and cleaning.',
  loadExample: 'Load this example',
  loadingExample: 'Loading example…',
  exampleLoaded: 'Example loaded.',
  expected: 'Expected issues',
  examples: {
    clean: ['Clean Dataset', 'A small office supplies inventory with consistent quantities and prices.', 'No anomalies expected.'],
    issues: ['Data Quality Issues', 'A few fictional orders for trying filters and corrections.', 'Exact duplicate, missing values, extra spaces, blank row and column, unusual amount.'],
    business: ['Business Dataset', 'A ledger covering several months and several fictional clients.', 'Duplicates, blank rows, missing references and clients, extra spaces, unusual dates and amounts.'],
  },
  start: 'Getting started',
  steps: [
    'Import a CSV or XLSX file, or load an example.',
    'Review the statistics and column details in Analysis.',
    'Filter anomalies, then edit cells that need attention.',
    'In Cleaning, preview a correction and confirm it.',
    'In Export, download the corrected table as CSV or XLSX.',
  ],
  faq: 'Frequently asked questions',
  search: "Search help",
  categories: "Help categories",
  category: { all: "All", import: "Import", analysis: "Analysis", cleaning: "Cleaning", export: "Export", data: "Data" },
  results: (count: number) => `${count} ${count === 1 ? 'result' : 'results'}`,
  noResults: "No questions match your search or selected category.",
  resetFilters: "Reset filters",
  questions: [
    ['Which formats are supported?', 'CSV and XLSX. The first row supplies the headers. If a workbook has multiple sheets, choose the sheet to import.', 'home', 'import'],
    ['What is the maximum file size?', 'Files can be up to 10 MB (10,000,000 bytes). The table limits below also apply.', 'limits', 'import'],
    ['Why was my file rejected?', 'Check the extension, headers, contents, and limits. Tables without usable data, CSV files with inconsistent row widths, and unreadable workbooks can be rejected.', 'limits', 'import'],
    ['How are duplicate rows detected?', 'DataLens compares every cell in each row. The filter shows all occurrences of a duplicate. Cleaning keeps the first occurrence.', 'analysis', 'analysis'],
    ['What is a type anomaly?', 'DataLens flags unusual values when at least three values and 80% of filled cells in a column match a numeric or date pattern. Review flagged values in context.', 'analysis', 'analysis'],
    ['How do I fix a missing value?', 'Edit the cell in Analysis or use Replace missing values in Cleaning for one column or the whole table. Null, empty, and whitespace-only values are counted as missing.', 'cleaning', 'cleaning'],
    ['Can I edit a cell without an anomaly?', 'Yes. Double-click or tap the cell, or select it with the keyboard. Enter saves and Escape cancels. Clicking elsewhere keeps the draft.', 'analysis', 'analysis'],
    ['How do I undo a correction?', 'In Cleaning, choose Undo last correction and confirm. One undo step is available.', 'cleaning', 'cleaning'],
    ['How do I restore the original file?', 'In Cleaning, choose Restore imported data and confirm. The corrections made in this session are cleared.', 'cleaning', 'cleaning'],
    ['How do I export my data?', 'Open Export, choose CSV or XLSX, and download the working table. The JSON report includes statistics and applied corrections.', 'export', 'export'],
    ['Is my data kept after I close the tab?', 'Your data is sent to the DataLens server for processing. The imported table, its working version, and one undo version are kept temporarily in memory. Closing or refreshing the tab loses access to the session. The server removes it after about 30 minutes of inactivity or on restart. Download any results you want to keep.', '', 'data'],
    ['What happens if an operation fails?', 'A message explains the problem. A rejected correction leaves the working table intact. If the session has expired, import the file again.', '', 'data'],
  ] satisfies Question[],
  limitsTitle: 'Import limits',
  limits: [
    '10 MB per file (10,000,000 bytes).',
    '100,000 data rows, excluding the header.',
    '256 columns.',
    '500,000 cells, including blanks (rows × columns).',
    '32,767 characters per cell.',
    '10 million text characters per table, including headers.',
    'XLSX: up to 2,000 internal entries and 40 MB uncompressed. One worksheet is imported at a time.',
  ],
};

export const resourceMessages: Record<Language, typeof fr> = { fr, en };
export type ResourceMessages = typeof fr;
