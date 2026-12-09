import type { MobileStatusPillTone } from "@nestyk/ui/native";
import type {
  AgentTenantBillStatus,
  LeadDisplayStatus,
  LeadViewingStatus,
  ViewingRequestStatus,
} from "@nestyk/types";
import type { TenantWorkKind } from "../../../lib/tenant-work";

/**
 * Six status levels shared by every agent web page.
 * attn = you must act · prog = in progress / waiting on others · done = ready / complete
 * neutral = nothing to do / closed · crit = overdue, error or must fix (red only for these)
 * appt = a viewing (C4, 8 Dec 2026: ink in the "c4" palette, the same as "prog" in the "app" palette)
 * Rule: a badge always carries text; at most one coloured badge per row.
 */
export type StatusIntent = "attn" | "prog" | "done" | "neutral" | "crit" | "appt";

export type StatusIntentTone = MobileStatusPillTone & { dot: string; border: string };

export const STATUS_INTENTS: readonly StatusIntent[] = ["attn", "prog", "done", "neutral", "crit", "appt"];

export const STATUS_INTENT_TONES: Record<StatusIntent, StatusIntentTone> = {
  // Colour system v1.2 (12 Nov 2026): same values as the app's STATUS_PILL_TONES (rose, purple, green, slate, red);
  // badges have no border (`border` is kept for filter chips and outlines). Dark mode comes from `pillToneFor`.
  attn: { bg: "#FFF0C4", fg: "#211E1E", dot: "#F8B615", border: "#FCDE96" },
  prog: { bg: "#211E1E", fg: "#FFFFFF", dot: "#F8B615", border: "#211E1E" },
  done: { bg: "#DCFCE7", fg: "#166534", dot: "#15803D", border: "#BBF7D0" },
  neutral: { bg: "#E2E8F0", fg: "#334155", dot: "#64748B", border: "#CBD5E1" },
  crit: { bg: "#FEE2E2", fg: "#991B1B", dot: "#B91C1C", border: "#FECACA" },
  // appt = a viewing (นัดดูห้อง / นัดแล้ว). In this palette it looks the same as "prog".
  appt: { bg: "#211E1E", fg: "#FFFFFF", dot: "#F8B615", border: "#211E1E" },
};

/**
 * Design C4 (Mos, 8 Dec 2026): status colours of the agent web. Same light values as the app's STATUS_PILL_TONES
 * (yellow, blue, green, slate, red, purple), so `pillToneFor` gives each its dark tone. Waiting on others is blue;
 * only viewings stay ink. Used through `useIntentTones()` (StatusPalette.tsx) where the agent shell sets "c4";
 * the mobile app and the other roles keep STATUS_INTENT_TONES.
 */
export const C4_INTENT_TONES: Record<StatusIntent, StatusIntentTone> = {
  attn: { bg: "#FEF3C7", fg: "#92400E", dot: "#B45309", border: "#FDE68A" },
  prog: { bg: "#DBEAFE", fg: "#1E3A8A", dot: "#1D4ED8", border: "#BFDBFE" },
  done: { bg: "#DCFCE7", fg: "#166534", dot: "#15803D", border: "#BBF7D0" },
  neutral: { bg: "#E2E8F0", fg: "#334155", dot: "#64748B", border: "#CBD5E1" },
  crit: { bg: "#FEE2E2", fg: "#991B1B", dot: "#B91C1C", border: "#FECACA" },
  appt: { bg: "#211E1E", fg: "#FFFFFF", dot: "#F8B615", border: "#211E1E" },
};

const ROOM: Record<string, StatusIntent> = {
  available: "done",
  booked: "prog",
  rented: "neutral",
  needs_edit: "crit",
};

const LEAD: Record<LeadDisplayStatus, StatusIntent> = {
  // "ปกติ" is slate in C4 (Mos, 8 Dec 2026); the separate "ใหม่" badge carries the call to act.
  new: "neutral",
  inprogress: "prog",
  viewing: "appt",
  booked: "done",
  lost: "neutral",
};

const BILL: Record<AgentTenantBillStatus, StatusIntent> = {
  pending: "prog",
  awaiting_review: "attn",
  overdue: "crit",
  paid: "done",
};

const WORK: Record<TenantWorkKind, StatusIntent> = {
  slip: "attn",
  overdue: "crit",
  signing: "prog",
  // C4 (Mos, 8 Dec 2026): slate like the dashboard's renewal row; a lease past its end turns red per row (below).
  renewal: "neutral",
};

/** Room listing status code (`available`, `booked`, `rented`, `needs_edit`). Unknown → neutral. */
export function roomStatusIntent(code: string | null | undefined): StatusIntent {
  return (code && ROOM[code]) || "neutral";
}

export function leadStatusIntent(status: LeadDisplayStatus | string | null | undefined): StatusIntent {
  return (status && LEAD[status as LeadDisplayStatus]) || "neutral";
}

export function billStatusIntent(status: AgentTenantBillStatus | string | null | undefined): StatusIntent {
  return (status && BILL[status as AgentTenantBillStatus]) || "neutral";
}

export function tenantWorkIntent(kind: TenantWorkKind | string | null | undefined): StatusIntent {
  return (kind && WORK[kind as TenantWorkKind]) || "neutral";
}

/**
 * One row of the tenants "To do" list (C4, 8 Dec 2026): a document everyone signed that waits for the agent is done
 * (green "ลงนามครบ รอคุณยืนยัน", as in the C4 board Mos approved: the signing part is complete, the button names the
 * one step left); a renewal past the lease end is critical; otherwise the kind's intent.
 */
export function tenantWorkItemIntent(item: { kind: TenantWorkKind | string; contract?: { status?: string | null }; daysLeft?: number }): StatusIntent {
  if (item.kind === "signing" && item.contract?.status === "awaiting_agent_review") return "done";
  if (item.kind === "renewal" && typeof item.daysLeft === "number" && item.daysLeft < 0) return "crit";
  return tenantWorkIntent(item.kind);
}

/** Admin viewing request queue: admin must act on new ones and on the ones NESTYK handles; agents' work is in progress. */
export function viewingRequestIntent(status: ViewingRequestStatus): StatusIntent {
  if (status === "new" || status === "admin_handling") return "attn";
  if (status === "awaiting_agent" || status === "agent_handling" || status === "scheduled") return "prog";
  if (status === "viewed") return "done";
  return "neutral";
}

/** A scheduled viewing is "appt"; once its time has passed it reads as "attn" (เลยเวลานัด). */
export function viewingIntent(
  status: LeadViewingStatus | string | null | undefined,
  scheduledAt?: string | null,
  now: Date = new Date(),
): StatusIntent {
  if (status === "done") return "done";
  if (status === "cancelled") return "neutral";
  if (status === "scheduled") {
    const at = scheduledAt ? Date.parse(scheduledAt) : NaN;
    return Number.isFinite(at) && at < now.getTime() ? "attn" : "appt";
  }
  return "neutral";
}
