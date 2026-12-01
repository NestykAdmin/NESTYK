import type { LeadViewing } from '@nestyk/types';

export type AdminDealViewingDialogProps = {
  leadId: number;
  roomId: number;
  viewing: Pick<LeadViewing, 'id' | 'scheduledAt' | 'note'> | null;
  onClose: () => void;
  onSaved: (viewing: LeadViewing) => void;
};
