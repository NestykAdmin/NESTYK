import type { AgentContractStatus, DealOfferStatus } from "./agent-contracts";
import type { LeadStatus, LeadViewingStatus } from "./leads";
import type { ViewingRequestStatus } from "./viewing-requests";

/**
 * C2 (admin web, Jom 1 Dec 2026): one self owner deal as the admin's deal page shows it
 * (GET /admin/self-owner/leads/:id/overview). The steps follow the self owner flow QA reviews:
 * viewing → booking (the owner's confirmed offer makes the tenant) → broker appointment (NESTYK) →
 * reservation letter → lease → NESTYK's review, deposit and handover (C3).
 */
export type SelfOwnerDealStepKey =
  | "viewing"
  | "booking"
  | "broker_appointment"
  | "reservation"
  | "lease"
  | "nestyk_review";

/** done; current = the step to work on now; blocked = waits for an earlier step; todo = later. */
export type SelfOwnerDealStepState = "done" | "current" | "blocked" | "todo";

export type SelfOwnerDealStep = {
  key: SelfOwnerDealStepKey;
  state: SelfOwnerDealStepState;
  /** Why a blocked or current step cannot go on yet (machine code; the screen words it). */
  reason: SelfOwnerDealBlockReason | null;
};

export type SelfOwnerDealBlockReason =
  | "needs_viewing"
  | "needs_booking"
  | "needs_broker_appointment"
  | "needs_tenant_profile"
  | "needs_reservation"
  | "needs_lease"
  | "deal_closed";

/** What the page's main button does. */
export type SelfOwnerDealNextAction =
  | { kind: "schedule_viewing" }
  | { kind: "book" }
  | { kind: "complete_tenant_profile"; tenantId: number }
  /** Create the document for the deal's tenant (opens the tenant's contracts on that form). */
  | { kind: "create_document"; formKind: SelfOwnerDealDocumentKind; tenantId: number }
  /** Follow up a document already made: signatures, review, deposit or handover. */
  | { kind: "open_document"; formKind: SelfOwnerDealDocumentKind; tenantId: number; contractId: number };

export type SelfOwnerDealDocumentKind = "broker_appointment" | "reservation" | "lease" | "renewal";

export type SelfOwnerDealDocument = {
  kind: SelfOwnerDealDocumentKind;
  /** The latest document of that kind that is not cancelled; null = not made yet. */
  contract: {
    id: number;
    contractNo: string;
    status: AgentContractStatus;
    createdAt: string;
    ownerSignedAt: string | null;
    tenantSignedAt: string | null;
    agentSignedAt: string | null;
  } | null;
};

export type SelfOwnerDealOverview = {
  /** Recorded names for admin-only display. Null means the action has no verified name. */
  actors: {
    requestHandler: string | null;
    dealCreator: string | null;
    offerCreator: string | null;
    offerConfirmationRecorder: string | null;
    bookingCreator: string | null;
    documentCreators: Record<SelfOwnerDealDocumentKind, string | null>;
  };
  lead: {
    id: number;
    status: LeadStatus;
    name: string;
    phone: string | null;
    email: string | null;
    notes: string | null;
    createdAt: string;
    tenantId: number | null;
  };
  room: {
    id: number;
    /** Public listing page, `/rooms/so-<id>` (only open while the room is published). */
    publicPath: string;
    published: boolean;
    project: string;
    title: string | null;
    roomNumber: string | null;
    building: string | null;
    floor: string | null;
    sizeSqm: number | null;
    bedrooms: number | null;
    bathrooms: number | null;
    /** The 12-month price, else the first price; null when the room has none. */
    monthlyRent: number | null;
    depositMonths: number | null;
    advanceRentMonths: number | null;
    waterRatePerUnit: number | null;
    electricRatePerUnit: number | null;
    availableFrom: string | null;
    coverUrl: string | null;
  };
  owner: { userId: number; name: string; phone: string | null; email: string | null };
  tenant: {
    id: number;
    name: string;
    phone: string | null;
    email: string | null;
    hasIdentityNumber: boolean;
  } | null;
  viewings: { id: number; scheduledAt: string; status: LeadViewingStatus; note: string | null }[];
  /**
   * QA Aof 2 Dec 2026: the person's latest viewing request on this room (same room and phone). While it is not
   * confirmed, `preferredAt` is only what the tenant asked for: the admin confirms it in the request queue.
   */
  request: {
    id: number;
    status: ViewingRequestStatus;
    preferredAt: string;
    scheduledAt: string | null;
  } | null;
  /** The deal's latest offer that is not cancelled; null when none was made. */
  offer: {
    id: number;
    status: DealOfferStatus;
    monthlyRent: number;
    termMonths: number;
    startDate: string;
    depositAmount: number;
    confirmedAt: string | null;
  } | null;
  documents: SelfOwnerDealDocument[];
  steps: SelfOwnerDealStep[];
  next: SelfOwnerDealNextAction | null;
};
