import type { AgentLead, LeadViewing, TenantRoomOption } from '@nestyk/types';

export type AdminDealRoomCardProps = {
  lead: AgentLead;
  room: TenantRoomOption;
  /** This room's scheduled viewing, from `useLeadRoomViewing`. */
  viewing: LeadViewing | null;
  /** False while the viewings load, so the buttons don't flip. */
  ready: boolean;
  onViewingSaved: (viewing: LeadViewing) => void;
  /** «จองห้อง»: the web booking page with this lead and room. */
  onBook: () => void;
  onOpenTenant: (tenantId: number) => void;
};
