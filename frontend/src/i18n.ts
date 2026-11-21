export type Language = 'fr' | 'en';

const fr = {
  navigation: 'Navigation principale',
  language: 'Langue',
  skip: 'Aller au contenu',
  home: 'Accueil',
  analysis: 'Analyse',
  cleaning: 'Nettoyage',
  export: 'Export',
  example: 'Données d’exemple',
  help: 'Aide',
  tagline: 'Validation et nettoyage de vos fichiers de données',
  steps: [
    ['Importer', 'Chargez un fichier CSV ou Excel'],
    ['Analyser', 'Identifiez les anomalies et mesurez la qualité des données'],
    ['Nettoyer et exporter', 'Corrigez les données et téléchargez le fichier final'],
  ],
  checksTitle: 'Contrôles effectués',
  checks: [
    ['Doublons', 'Lignes strictement identiques'],
    ['Valeurs manquantes', 'Cellules sans valeur'],
    ['Colonnes vides', 'Colonnes sans aucune donnée'],
    ['Cohérence des types', 'Mélanges inhabituels de nombres, dates ou textes'],
  ],
  importTitle: 'Sélectionnez votre fichier',
  drop: 'Glissez-déposez un fichier ou utilisez le bouton ci-dessous.',
  choose: 'Choisir un fichier',
  formats: 'CSV ou XLSX · 10 Mo par fichier · 500 000 cellules par tableau',
  locked: 'Cette étape sera disponible après l’importation.',
  invalid: 'Sélectionnez un fichier CSV ou XLSX.',
  large: 'Le fichier dépasse la limite de 10 Mo.',
  empty: 'Le fichier est vide.',
  multiple: 'Sélectionnez un seul fichier à la fois.',
};

const en: typeof fr = {
  navigation: 'Main navigation',
  language: 'Language',
  skip: 'Skip to content',
  home: 'Home',
  analysis: 'Analysis',
  cleaning: 'Cleaning',
  export: 'Export',
  example: 'Example data',
  help: 'Help',
  tagline: 'Validate and clean your data files',
  steps: [
    ['Import', 'Select a CSV or Excel file'],
    ['Analyze', 'Identify issues and measure data quality'],
    ['Clean and export', 'Correct the data and download the finished file'],
  ],
  checksTitle: 'What DataLens checks',
  checks: [
    ['Duplicates', 'Rows with identical values'],
    ['Missing values', 'Cells without a value'],
    ['Empty columns', 'Columns with no data'],
    ['Type consistency', 'Unusual mixtures of numbers, dates or text'],
  ],
  importTitle: 'Select your data file',
  drop: 'Drag and drop a file or use the button below.',
  choose: 'Choose a file',
  formats: 'CSV or XLSX · 10 MB per file · 500,000 cells per table',
  locked: 'This step will be available after import.',
  invalid: 'Select a CSV or XLSX file.',
  large: 'The file exceeds the 10 MB limit.',
  empty: 'The file is empty.',
  multiple: 'Select one file at a time.',
};

export const translations = { fr, en };
export type Messages = typeof fr;
