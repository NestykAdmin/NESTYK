import type { AgentContract, AgentTenant } from "@nestyk/types";
import { canCancelDeal } from "./deal-cancellation";
import { tenantStage } from "./tenant-detail";

const ENDED = ["cancelled", "expired", "terminated"];
const DEAL_FORMS = ["reservation", "lease", "renewal"];
const newestFirst = (a: AgentContract, b: AgentContract) => b.id - a.id;

export type TenantDealCancelTarget =
  // A booking letter or lease to cancel the deal from (fault, evidence, money), or one already cancelled (its refund).
  | { kind: "contract"; contract: AgentContract }
  // S41/Q12: booked, but no letter or lease yet: cancel with a reason only (POST /agent/tenants/:id/cancel-booking).
  | { kind: "booking" }
  | null;

/**
 * S41/Q12 (QA SIT 8 Dec 2026): what the tenant and lead pages offer to cancel the deal. An open lease comes before the
 * booking letter (cancelling it ends the letter too, deal-cancellation.ts); the API checks the same rules again.
 */
export function tenantDealCancelTarget(tenant: AgentTenant, today = new Date()): TenantDealCancelTarget {
  const open = tenant.contracts.filter(canCancelDeal).sort(newestFirst);
  const lease = open.find((c) => c.formKind === "lease");
  if (lease ?? open[0]) return { kind: "contract", contract: (lease ?? open[0])! };
  const cancelled = tenant.contracts.filter((c) => !!c.cancellation).sort(newestFirst)[0];
  if (cancelled) return { kind: "contract", contract: cancelled };
  if (tenantStage(tenant, today) !== "signing") return null;
  const dealDocument = tenant.contracts.some((c) => DEAL_FORMS.includes(c.formKind) && !ENDED.includes(c.status));
  return dealDocument ? null : { kind: "booking" };
}
