import type { AgentLead, SelfOwnerDealNextAction, SelfOwnerDealOverview } from '@nestyk/types';

export type AdminSelfOwnerDealPageProps = {
  lead: AgentLead;
  menuRequest: number;
  onLeadChange: (lead: AgentLead) => void;
  onOpenInfo: () => void;
  onAction: (
    action: Exclude<SelfOwnerDealNextAction, { kind: 'schedule_viewing' }>,
    room: SelfOwnerDealOverview['room'],
  ) => void;
};
