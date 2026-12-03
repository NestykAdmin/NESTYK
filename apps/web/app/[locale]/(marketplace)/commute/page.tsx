import React from 'react';
import type { Metadata } from 'next';
import { getTranslations } from '@nestyk/i18n/src/translations';
import type { SupportedLocale } from '@nestyk/i18n';
import { GuestComingSoon } from '../../../components/guest/GuestComingSoon';
import { guestPageMetadata } from '../../../../lib/guest-seo';

type Props = { params: Promise<{ locale: string }> };

/** A page that is not built yet is noindex and is not in the sitemap (INDEXABLE_PATHS): nothing here for search engines. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = getTranslations(locale as SupportedLocale).guest;
  return guestPageMetadata({ locale, path: '/commute', title: `${t.nav.commute} · NESTYK`, description: t.soonPage.commuteBody, index: false });
}

/** /commute: coming soon (Mos 3 Dec 2026). Replace with the real page when it is built. */
export default async function Page({ params }: Props) {
  const { locale } = await params;
  const t = getTranslations(locale as SupportedLocale).guest;
  const copy = {
    tag: t.nav.comingSoon,
    title: t.soonPage.commuteTitle,
    body: t.soonPage.commuteBody,
    backHome: t.soonPage.backHome,
    seeAreas: t.soonPage.seeAreas,
  };
  return <GuestComingSoon locale={locale} page="commute" copy={copy} showTag={false} />;
}
