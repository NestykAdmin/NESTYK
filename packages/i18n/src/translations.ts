import { th } from './locales/th';
import { en } from './locales/en';
import { zh } from './locales/zh';
import { ja } from './locales/ja';
import type { SupportedLocale, TranslationSchema } from './types';

// Every language, for server code. Not a client file: the Next.js guest pages import this instead of the package root,
// whose 'use client' provider would otherwise land in each page's browser bundle (Mos 30 Nov 2026).
export const locales: Record<SupportedLocale, TranslationSchema> = {
  th,
  en,
  zh,
  ja,
};

export function getTranslations(locale: SupportedLocale = 'th'): TranslationSchema {
  return locales[locale] || locales.th;
}
