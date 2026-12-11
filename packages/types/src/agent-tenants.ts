import type { AgentContract } from "./agent-contracts";
import type { BillLateFee, BillReservationCredit } from "./contracts";
export interface AgentTenant {
  id: number;
  leadId: number;
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  /** The tenant already has a login (made when a reservation letter was saved); the email can no longer change. */
  hasAccount: boolean;
  /** The tenant's room has an active broker appointment, so a reservation letter can start (D1, AC-3.2). */
  brokerAppointmentReady: boolean;
  /** Q13 (QA SIT 8 Dec 2026): the room is no longer held for this tenant (deal cancelled, or the stay ended). */
  bookingReleased?: boolean;
  note: string | null;
  identityNumber: string | null;
  nationality: string | null;
  createdAt: string;
  property: string;
  room: string | null;
  fullAddress: string | null;
  /** QA item 8: the self owner room of a NESTYK tenant's lead (its broker appointment must name a commission). */
  selfOwnerRoomId?: number | null;
  contracts: AgentContract[];
}
/** `awaiting_review`: the tenant attached a slip the agent has not confirmed or rejected yet. */
export type AgentTenantBillStatus = "pending" | "awaiting_review" | "overdue" | "paid";
export interface AgentTenantBill {
  id: number;
  /** `YYYY-MM` of the due date. */
  period: string;
  documentNo: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  /** Set on the first bill of a new lease when the reservation was taken off it; null otherwise. */
  reservationCredit: BillReservationCredit | null;
  lateDays: number;
  lateFeePerDay: number | null;
  lateFee: BillLateFee | null;
  status: AgentTenantBillStatus;
  slipSubmittedAt: string | null;
  paidAt: string | null;
}
export interface AgentTenantPayment {
  id: string;
  /** S25 (QA SIT 8 Dec 2026): the security deposit received with a receipt is a payment too. */
  kind: "rent" | "reservation" | "deposit";
  /** Rent period (`YYYY-MM`); null for the reservation fee and the deposit. */
  period: string | null;
  amount: number;
  paidAt: string;
  hasSlip: boolean;
  receiptIssued: boolean;
}
/** One tenant's persisted rent billing (`GET /bills/agent/tenants/:tenantId`). */
export interface AgentTenantBilling {
  bills: AgentTenantBill[];
  /** Next period whose bill is not issued yet. */
  upcoming: { period: string; issueDate: string; dueDate: string; amount: number } | null;
  /** Periods paid in advance at signing, so they never get a bill. */
  advancePeriods: string[];
  payments: AgentTenantPayment[];
}
export interface TenantLeadOption {
  id: number;
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  nationality: string | null;
}
export interface TenantRoomOption {
  id: number;
  property: string;
  room: string | null;
  /** The lead asked about (`leadId`) has a viewing of this room that was not cancelled. */
  viewed?: boolean;
  /** Name of the lead that already booked this room; null while it is free. */
  bookedBy?: string | null;
}
export interface UpdateAgentTenant {
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  note?: string;
  identityNumber?: string;
  nationality?: string;
}
export interface CreateAgentTenant extends UpdateAgentTenant {
  leadId: number;
  rentRoomId: number;
}
