import type { Language } from './i18n';

export function formatFileSize(bytes: number, language: Language): string {
  const exponent = bytes >= 1_000_000 ? 2 : bytes >= 1_000 ? 1 : 0;
  const unit = (language === 'fr' ? ['o', 'Ko', 'Mo'] : ['B', 'KB', 'MB'])[exponent];
  const amount = new Intl.NumberFormat(language, { maximumFractionDigits: exponent ? 1 : 0 })
    .format(bytes / 1000 ** exponent);
  return amount + '\u00a0' + unit;
}
