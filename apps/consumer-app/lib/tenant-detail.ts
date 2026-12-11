import type { AgentContract, AgentTenant, AgentTenantBill, AgentTenantBilling, TenantBill } from "@nestyk/types";

export type TenantSection = "profile" | "room" | "contracts" | "bills" | "payments" | "attachments";
export type TenantProfileField = "phone" | "email" | "identityNumber" | "nationality";

const DAY_MS = 86_400_000;

export function dateKey(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(at);
}

function dayNumber(key: string): number {
  const [y, m, d] = key.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

const newestFirst = (a: AgentContract, b: AgentContract) =>
  b.startDate.localeCompare(a.startDate) || b.id - a.id;

/** The stay that drives rent: the active lease or renewal covering today, else the newest that was not cancelled. */
export function tenantLease(tenant: AgentTenant, today = new Date()): AgentContract | null {
  const stays = tenant.contracts
    .filter(
      (c) =>
        (c.formKind === "lease" || c.formKind === "renewal") &&
        c.status !== "cancelled",
    )
    .sort(newestFirst);
  const todayKey = dateKey(today);
  const covering = stays.filter(
    (c) =>
      c.status === "active" &&
      c.startDate.slice(0, 10) <= todayKey &&
      (!c.endDate || c.endDate.slice(0, 10) >= todayKey),
  );
  return covering[0] ?? stays.find((c) => c.status === "active") ?? stays[0] ?? null;
}

export function tenantReservation(tenant: AgentTenant): AgentContract | null {
  return (
    tenant.contracts
      .filter((c) => c.formKind === "reservation" && c.status !== "cancelled")
      .sort(newestFirst)[0] ?? null
  );
}

export function missingProfileFields(tenant: AgentTenant): TenantProfileField[] {
  const fields: TenantProfileField[] = ["phone", "email", "identityNumber", "nationality"];
  return fields.filter((field) => !tenant[field]?.trim());
}

function leaseForm(lease: AgentContract): Record<string, unknown> {
  const saved = lease.data?.leaseAgreement;
  return saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
}

/** Day of month rent is due, from the lease form; null when the lease leaves it blank. */
export function rentDueDay(lease: AgentContract): number | null {
  const renewal = lease.data?.leaseRenewal;
  const renewalDue =
    renewal && typeof renewal === "object"
      ? (renewal as { dueDay?: unknown }).dueDay
      : undefined;
  const raw = renewalDue || leaseForm(lease).rentDueDay;
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!/^\d{1,2}$/.test(text)) return null;
  const day = Number(text);
  return day >= 1 && day <= 31 ? day : null;
}

/** Months paid in advance at signing (lease form `advanceMonths`); those periods never get a bill. */
export function advanceMonths(lease: AgentContract): number {
  const raw = leaseForm(lease).advanceMonths;
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  return /^\d{1,2}$/.test(text) ? Number(text) : 0;
}

export function leaseProgress(lease: AgentContract, today = new Date()) {
  if (!lease.endDate) return null;
  const start = dayNumber(lease.startDate);
  const end = dayNumber(lease.endDate);
  const now = dayNumber(dateKey(today));
  const total = Math.max(end - start, 1);
  return {
    start: lease.startDate,
    end: lease.endDate,
    daysLeft: Math.max(end - now, 0),
    ratio: Math.min(Math.max((now - start) / total, 0), 1),
  };
}

export function billingTotals(billing: AgentTenantBilling | null) {
  const bills = billing?.bills ?? [];
  const sum = (rows: AgentTenantBill[]) => rows.reduce((total, bill) => total + bill.amount, 0);
  const outstanding = bills.filter((b) => b.status === "pending" || b.status === "overdue");
  const awaiting = bills.filter((b) => b.status === "awaiting_review");
  const payments = billing?.payments ?? [];
  return {
    outstandingAmount: sum(outstanding),
    outstandingCount: outstanding.length,
    overdueCount: bills.filter((b) => b.status === "overdue").length,
    awaiting,
    awaitingAmount: sum(awaiting),
    paidCount: bills.filter((b) => b.status === "paid").length,
    receivedAmount: payments.reduce((total, p) => total + p.amount, 0),
    latestPayment: payments.reduce<string | null>(
      (latest, p) => (!latest || p.paidAt > latest ? p.paidAt : latest),
      null,
    ),
  };
}

/** Documents that still count for this tenant: everything except cancelled ones, newest first. */
export function tenantDocuments(tenant: AgentTenant): AgentContract[] {
  return tenant.contracts.filter((c) => c.status !== "cancelled").sort(newestFirst);
}

// Statuses where nothing is left to sign or confirm; anything else counts as a document still in progress.
const SETTLED_STATUSES = new Set<AgentContract["status"]>(["active", "cancelled", "expired", "terminated"]);

export type TenantStage = "active" | "ended" | "signing" | "cancelled";

/**
 * Where the tenant's stay is: an active lease, a lease that has ended, still being drawn up, or a deal that was
 * cancelled before any lease ran (S41/Q13: it no longer reads «กำลังทำสัญญา»).
 * An ended lease counts as "signing" again once any new document for this tenant is in progress.
 */
export function tenantStage(tenant: AgentTenant, today = new Date()): TenantStage {
  const status = tenantLease(tenant, today)?.status;
  if (status === "active") return "active";
  const ended = status === "expired" || status === "terminated";
  const settled = !tenant.contracts.some((c) => !SETTLED_STATUSES.has(c.status));
  if (ended && settled) return "ended";
  if (tenant.bookingReleased && settled) return "cancelled";
  return "signing";
}

export type TenantNextAction =
  | { kind: "review_slip"; bill: AgentTenantBill }
  | { kind: "broker_appointment"; contract: AgentContract | null }
  | { kind: "reservation" }
  | { kind: "confirm"; contract: AgentContract }
  // D3 (AC-3.6): late = a reservation letter past its 3-day signing due day (a warning only).
  | { kind: "sign"; contract: AgentContract; late?: boolean }
  // D7: a generated lease waits for its deposit receipt, then for the handover.
  | { kind: "deposit"; contract: AgentContract }
  | { kind: "handover"; contract: AgentContract };

/** The one thing the agent should do next for this tenant, most urgent first. */
export function tenantNextAction(tenant: AgentTenant, billing: AgentTenantBilling | null, today = new Date()): TenantNextAction | null {
  const slip = billing?.bills
    .filter((b) => b.status === "awaiting_review")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  if (slip) return { kind: "review_slip", bill: slip };
  // Q13: a cancelled deal has nothing left to do (no new reservation for the released booking).
  if (tenantStage(tenant, today) === "cancelled") return null;
  const open = tenant.contracts.filter((c) => c.status !== "cancelled");
  const signed = open.find((c) => c.status === "awaiting_agent_review");
  if (signed) return { kind: "confirm", contract: signed };
  // Same rule as reservationSigningOverdue (lib/contract-signing.ts): past the due day, Bangkok time.
  const late = open.find((c) => c.formKind === "reservation" && !!c.signDueDate && dateKey(today) > c.signDueDate);
  if (late) return { kind: "sign", contract: late, late: true };
  const signing = open.find((c) => c.status === "awaiting_signatures");
  if (signing) return { kind: "sign", contract: signing };
  const deposit = open.find((c) => c.status === "awaiting_deposit");
  if (deposit) return { kind: "deposit", contract: deposit };
  const handover = open.find((c) => c.status === "awaiting_handover");
  if (handover) return { kind: "handover", contract: handover };
  // Nothing booked yet. D1 (AC-3.2): the room needs an active broker appointment before the reservation letter.
  if (open.every((c) => c.formKind === "broker_appointment")) {
    if (tenant.brokerAppointmentReady) return { kind: "reservation" };
    const draft = open.find((c) => c.formKind === "broker_appointment" && c.status === "draft") ?? null;
    return { kind: "broker_appointment", contract: draft };
  }
  return null;
}

/** This tenant's real slips waiting for review (`GET /bills/agent`), matched by lease contract. */
export function tenantSlips(tenant: AgentTenant, slips: TenantBill[]): TenantBill[] {
  const ids = new Set(tenant.contracts.map((c) => c.id));
  return slips.filter((bill) => ids.has(bill.leaseContractId));
}

/** Real slips replace whatever the billing had for the same period. */
export function withLiveSlips(billing: AgentTenantBilling | null, slips: TenantBill[]): AgentTenantBilling | null {
  if (!slips.length) return billing;
  const base = billing ?? { bills: [], upcoming: null, advancePeriods: [], payments: [] };
  const periods = new Set(slips.map((bill) => bill.period));
  const live: AgentTenantBill[] = slips.map((bill) => ({
    id: bill.id,
    period: bill.period,
    documentNo: bill.documentNo,
    issueDate: bill.issueDate,
    dueDate: bill.dueDate,
    amount: bill.amount,
    reservationCredit: bill.reservationCredit ?? null,
    lateDays: bill.lateDays ?? 0,
    lateFeePerDay: bill.lateFeePerDay ?? null,
    lateFee: bill.lateFee ?? null,
    status: "awaiting_review",
    slipSubmittedAt: null,
    paidAt: null,
  }));
  return {
    ...base,
    bills: [...live, ...base.bills.filter((b) => !periods.has(b.period))].sort((a, b) =>
      b.period.localeCompare(a.period),
    ),
    payments: base.payments.filter((p) => !p.period || !periods.has(p.period)),
    upcoming: base.upcoming && periods.has(base.upcoming.period) ? null : base.upcoming,
  };
}

export function confirmBill(billing: AgentTenantBilling, id: number, at = new Date()): AgentTenantBilling {
  const bill = billing.bills.find((b) => b.id === id);
  if (!bill || bill.status === "paid") return billing;
  const paidAt = at.toISOString();
  return {
    ...billing,
    bills: billing.bills.map((b) => (b.id === id ? { ...b, status: "paid", paidAt } : b)),
    payments: [
      { id: `bill-${id}`, kind: "rent", period: bill.period, amount: bill.amount, paidAt, hasSlip: true, receiptIssued: false },
      ...billing.payments,
    ],
  };
}
