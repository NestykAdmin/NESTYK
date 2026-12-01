'use client';

import React, { useMemo } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import type { SupportedLocale, TranslationSchema } from '@nestyk/i18n';
import { LocaleContext, useLocale as useCopyContext } from '@nestyk/i18n/src/locale-context-core';
import type { GuestClientCopy } from '../../lib/guest-copy';

export interface GuestLocaleValue {
  locale: SupportedLocale;
  t: GuestClientCopy;
}

/** The language is in the URL: a new language is a new page with its own copy, so nothing changes it in place. */
const keepLocale = () => {};

/**
 * Copy for the guest pages: the server passes only this language's guest copy (lib/guest-copy.ts, Mos 30 Nov 2026),
 * so the browser does not load @nestyk/i18n's every language. It goes into @nestyk/i18n's own context (the file
 * without copy), so shared package pieces that read that context (feature-listing's maps) get it too.
 * next-intl only needs the locale for its language-aware links, so it gets no messages.
 */
export function GuestLocaleProvider({ locale, copy, children }: { locale: SupportedLocale; copy: GuestClientCopy; children: React.ReactNode }) {
  // Only the keys in GuestClientCopy exist: package pieces that read the context are listed there (guest-copy.ts).
  const value = useMemo(() => ({ locale, setLocale: keepLocale, t: copy as unknown as TranslationSchema }), [locale, copy]);
  return (
    <NextIntlClientProvider locale={locale}>
      <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
    </NextIntlClientProvider>
  );
}

/** The guest pages' copy and language: @nestyk/i18n's context, typed as the guest copy the server passed. */
export function useLocale(): GuestLocaleValue {
  const { locale, t } = useCopyContext();
  return { locale, t: t as unknown as GuestClientCopy };
}
