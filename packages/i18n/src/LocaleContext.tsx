'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { th } from './locales/th';
import { en } from './locales/en';
import { zh } from './locales/zh';
import { ja } from './locales/ja';
import { SupportedLocale, TranslationSchema } from './types';
import { LocaleContext, useLocale, type LocaleContextValue } from './locale-context-core';

export { useLocale, type LocaleContextValue };

const localeMap: Record<SupportedLocale, TranslationSchema> = { th, en, zh, ja };

export interface LocaleProviderProps {
  children: React.ReactNode;
  defaultLocale?: SupportedLocale;
  /** Persist / sync when the user changes language. */
  onLocaleChange?: (locale: SupportedLocale) => void;
}

export const LocaleProvider: React.FC<LocaleProviderProps> = ({
  children,
  defaultLocale = 'en',
  onLocaleChange,
}) => {
  const [locale, setLocaleState] = useState<SupportedLocale>(defaultLocale);
  const t = useMemo(() => localeMap[locale] || th, [locale]);

  const setLocale = useCallback(
    (next: SupportedLocale) => {
      setLocaleState(next);
      onLocaleChange?.(next);
    },
    [onLocaleChange],
  );

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      t,
    }),
    [locale, setLocale, t],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};
