import React from 'react';
import { notFound } from 'next/navigation';
import { getTranslations } from '@nestyk/i18n/src/translations';
import { PublicContractSigning } from '../../../components/PublicContractSigning';

export const metadata = { robots: { index: false, follow: false } };

export default async function LocalizedSignPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  if (locale !== 'en' && locale !== 'zh' && locale !== 'ja') notFound();
  const { publicSign, owner, tenant } = getTranslations(locale).agent.contracts;
  return <PublicContractSigning key={token} token={token} locale={locale} copy={publicSign} owner={owner} tenant={tenant} />;
}
