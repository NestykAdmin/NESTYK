import { createContext, useContext } from 'react';
import type { SupportedLocale, TranslationSchema } from './types';

/**
 * The copy context alone, without the copy of any language (Mos 30 Nov 2026). LocaleProvider (LocaleContext.tsx)
 * fills it with every language for the app; the guest web fills it with the guest copy of one language only, so
 * shared components that read it (feature-listing's map pieces) import useLocale from here and stay light on the web.
 */
export interface LocaleContextValue {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: TranslationSchema;
}

export const LocaleContext = createContext<LocaleContextValue | null>(null);

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used within LocaleProvider');
  }
  return ctx;
}
