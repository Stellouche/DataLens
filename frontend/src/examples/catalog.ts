import clean from './clean.csv?raw';
import issues from './quality-issues.csv?raw';
import business from './business.csv?raw';

export const examples = [
  { id: 'clean', filename: 'clean.csv', content: clean, rows: 8, columns: 4 },
  { id: 'issues', filename: 'quality-issues.csv', content: issues, rows: 10, columns: 5 },
  { id: 'business', filename: 'business.csv', content: business, rows: 360, columns: 6 },
] as const;

export type Example = typeof examples[number];
