import React from 'react';
import { getTranslations } from '@nestyk/i18n/src/translations';
import { PublicContractSigning } from '../../../components/PublicContractSigning';

export default async function SignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { publicSign, owner, tenant } = getTranslations('th').agent.contracts;
  return <PublicContractSigning key={token} token={token} locale="th" copy={publicSign} owner={owner} tenant={tenant} />;
}
