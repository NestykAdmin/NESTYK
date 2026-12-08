import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import type {
  AgentContractStatus,
  LeadStatus,
  SelfOwnerDealDocument,
  SelfOwnerDealDocumentKind,
  SelfOwnerDealNextAction,
  SelfOwnerDealOverview,
  SelfOwnerDealStep,
  SelfOwnerDealStepKey,
} from '@nestyk/types';
import { isDatabaseId } from '../../common/database-id.pipe';
import { DealOfferEntity } from '../../entities/deal-offer.entity';
import { LeadEntity } from '../../entities/lead.entity';
import { LeadViewingEntity } from '../../entities/lead-viewing.entity';
import { LeaseContractEntity } from '../../entities/lease-contract.entity';
import { MasterContractTypeEntity } from '../../entities/master-contract-type.entity';
import { SelfOwnerRoomEntity } from '../../entities/self-owner-room.entity';
import { SelfOwnerRoomMediaEntity } from '../../entities/self-owner-room-media.entity';
import { SelfOwnerRoomPriceEntity } from '../../entities/self-owner-room-price.entity';
import { TenantEntity } from '../../entities/tenant.entity';
import { UserEntity } from '../../entities/user.entity';
import { ViewingRequestEntity } from '../../entities/viewing-request.entity';
import { isRequestViewingNote, requestViewingNote } from '../../viewing-requests/request-deal-sync';

/**
 * C2 (admin web, Jom 1 Dec 2026): the admin's page of one self owner deal. The steps follow the self owner flow
 * QA reviews (Self owner flow ทั้งหมดสำหรับ QA ตรวจทาน.pdf): viewing → booking → broker appointment → reservation
 * letter → lease → NESTYK's review, deposit and handover. The rules that block a document stay where they are
 * (agent-contracts.service.ts); this only reads the deal and says which step is next, so the page never guesses.
 */

export const SELF_OWNER_DEAL_STEPS: SelfOwnerDealStepKey[] = [
  'viewing', 'booking', 'broker_appointment', 'reservation', 'lease', 'nestyk_review',
];

/** What the steps are worked out from (loaded rows, already narrowed to this deal). */
export type DealStepInput = {
  leadStatus: LeadStatus;
  tenant: { id: number; email: string | null; identityNumber: string | null } | null;
  viewingStatuses: string[];
  /** Latest document per kind that is not cancelled. */
  documents: Partial<Record<SelfOwnerDealDocumentKind, { id: number; status: AgentContractStatus }>>;
};

/** A signed lease is NESTYK's to review, take the deposit and hand over (C3), then it runs. */
const LEASE_SIGNED: AgentContractStatus[] = ['awaiting_agent_review', 'awaiting_deposit', 'awaiting_handover', 'active', 'expired', 'terminated'];
const LEASE_RUNNING: AgentContractStatus[] = ['active', 'expired', 'terminated'];
/** A reservation letter its lease took over ends (reservation_fulfilled): it still counts as done. */
const RESERVATION_DONE: AgentContractStatus[] = ['active', 'expired', 'terminated'];

const BLOCKED_BY: Record<SelfOwnerDealStepKey, SelfOwnerDealStep['reason']> = {
  viewing: null,
  booking: 'needs_viewing',
  broker_appointment: 'needs_booking',
  reservation: 'needs_broker_appointment',
  lease: 'needs_reservation',
  nestyk_review: 'needs_lease',
};

export function selfOwnerDealSteps(input: DealStepInput): { steps: SelfOwnerDealStep[]; next: SelfOwnerDealNextAction | null } {
  const { documents: docs, tenant } = input;
  const booked = input.leadStatus === 'booked' && tenant != null;
  const lease = docs.lease ?? null;
  const leaseSigned = !!lease && LEASE_SIGNED.includes(lease.status);
  const reservation = docs.reservation ?? null;
  const done: Record<SelfOwnerDealStepKey, boolean> = {
    // A scheduled viewing is enough to book (AdminDealRoomCard: booking needs a viewing, scheduled or done).
    viewing: booked || input.viewingStatuses.some((s) => s !== 'cancelled'),
    booking: booked,
    // Only an active appointment lets a reservation letter be made (hasBrokerAppointment).
    broker_appointment: docs.broker_appointment?.status === 'active',
    reservation: (!!reservation && RESERVATION_DONE.includes(reservation.status)) || leaseSigned,
    lease: leaseSigned,
    nestyk_review: !!lease && LEASE_RUNNING.includes(lease.status),
  };

  if (input.leadStatus === 'lost') {
    return {
      steps: SELF_OWNER_DEAL_STEPS.map((key) => ({ key, state: done[key] ? 'done' : 'blocked', reason: done[key] ? null : 'deal_closed' })),
      next: null,
    };
  }

  // The flow only goes forward: a step the deal went past counts as done, so the page never sends the admin back to
  // make an earlier document (QA seed deals have a running lease without an appointment or a reservation letter).
  const furthest = SELF_OWNER_DEAL_STEPS.reduce((at, key, i) => (done[key] ? i : at), -1);
  for (const key of SELF_OWNER_DEAL_STEPS.slice(0, Math.max(furthest, 0))) done[key] = true;

  const current = SELF_OWNER_DEAL_STEPS.find((key) => !done[key]) ?? null;
  const currentAt = current ? SELF_OWNER_DEAL_STEPS.indexOf(current) : SELF_OWNER_DEAL_STEPS.length;
  const profileMissing = !!tenant && (!tenant.email || !tenant.identityNumber);
  const steps = SELF_OWNER_DEAL_STEPS.map((key, i): SelfOwnerDealStep => {
    if (key === current) {
      return { key, state: 'current', reason: key === 'reservation' && !reservation && profileMissing ? 'needs_tenant_profile' : null };
    }
    if (done[key]) return { key, state: 'done', reason: null };
    return { key, state: i > currentAt ? 'blocked' : 'todo', reason: i > currentAt ? BLOCKED_BY[key] : null };
  });
  return { steps, next: current ? nextAction(current, input) : openDocument(input) };
}

/** Still waiting on someone: a draft, signatures, NESTYK's review, the deposit or the handover. */
const OPEN_DOCUMENT: AgentContractStatus[] = ['draft', 'awaiting_signatures', 'awaiting_agent_review', 'awaiting_deposit', 'awaiting_handover'];

/** Every step done: a document still open (a renewal, a late appointment) is what is left to follow. */
function openDocument(input: DealStepInput): SelfOwnerDealNextAction | null {
  if (!input.tenant) return null;
  for (const kind of ['renewal', 'lease', 'reservation', 'broker_appointment'] as SelfOwnerDealDocumentKind[]) {
    const doc = input.documents[kind];
    if (doc && OPEN_DOCUMENT.includes(doc.status))
      return { kind: 'open_document', formKind: kind, tenantId: input.tenant.id, contractId: doc.id };
  }
  return null;
}

function nextAction(step: SelfOwnerDealStepKey, input: DealStepInput): SelfOwnerDealNextAction | null {
  const tenant = input.tenant;
  if (step === 'viewing') return { kind: 'schedule_viewing' };
  if (step === 'booking' || !tenant) return { kind: 'book' };
  const kind: SelfOwnerDealDocumentKind = step === 'nestyk_review' ? 'lease' : (step as SelfOwnerDealDocumentKind);
  const doc = input.documents[kind];
  if (doc) return { kind: 'open_document', formKind: kind, tenantId: tenant.id, contractId: doc.id };
  // The reservation letter needs the tenant's email and ID or passport number (C3, Aof 22 Oct 2026).
  if (kind === 'reservation' && (!tenant.email || !tenant.identityNumber)) return { kind: 'complete_tenant_profile', tenantId: tenant.id };
  return { kind: 'create_document', formKind: kind, tenantId: tenant.id };
}

const DOCUMENT_KINDS: SelfOwnerDealDocumentKind[] = ['broker_appointment', 'reservation', 'lease', 'renewal'];

const iso = (d: Date | string | null | undefined) => (d == null ? null : new Date(d).toISOString());
const num = (v: string | number | null | undefined) => (v == null || v === '' ? null : Number(v));
const fullName = (first?: string | null, last?: string | null) => [first, last].filter(Boolean).join(' ').trim();

@Injectable()
export class SelfOwnerDealOverviewService {
  constructor(private readonly db: DataSource) {}

  async overview(leadId: number): Promise<SelfOwnerDealOverview> {
    const m = this.db.manager;
    // NESTYK scope (deal-scope.ts): any admin, only deals on a self owner room.
    const lead = await m.findOne(LeadEntity, { where: { id: leadId, self_owner_room_id: Not(IsNull()) } });
    if (!lead || lead.self_owner_room_id == null) throw new NotFoundException('Lead not found');
    const room = await m.findOne(SelfOwnerRoomEntity, {
      where: { id: lead.self_owner_room_id },
      relations: { property: true, owner: true },
    });
    if (!room) throw new NotFoundException('Room not found');

    const [tenant, viewings, offer, contracts, prices, cover, yearTypes, request] = await Promise.all([
      lead.tenant_id != null ? m.findOne(TenantEntity, { where: { id: lead.tenant_id } }) : Promise.resolve(null),
      m.find(LeadViewingEntity, { where: { lead_id: lead.id, self_owner_room_id: room.id }, order: { scheduled_at: 'DESC', id: 'DESC' } }),
      m.findOne(DealOfferEntity, { where: { lead_id: lead.id, self_owner_room_id: room.id, status: Not('cancelled') }, order: { id: 'DESC' } }),
      m.find(LeaseContractEntity, {
        where: { lead_id: lead.id, self_owner_room_id: room.id, status: Not('cancelled') },
        relations: { template: true, agreement_type: true },
        order: { id: 'DESC' },
      }),
      m.find(SelfOwnerRoomPriceEntity, { where: { room_id: room.id }, order: { id: 'ASC' } }),
      m.findOne(SelfOwnerRoomMediaEntity, { where: { room_id: room.id, is_cover: true } }),
      m.find(MasterContractTypeEntity, { where: { term_months: 12 } }),
      // QA Aof 2 Dec 2026: the latest request supplies the requested time, independently of the deal's origin.
      lead.phone
        ? m.findOne(ViewingRequestEntity, { where: { self_owner_room_id: room.id, contact_phone: lead.phone }, order: { id: 'DESC' } })
        : Promise.resolve(null),
    ]);
    const yearIds = new Set(yearTypes.map((t) => t.id));
    const price = prices.find((p) => yearIds.has(p.contract_type_id)) ?? prices[0] ?? null;

    const latest = new Map<SelfOwnerDealDocumentKind, LeaseContractEntity>();
    for (const c of contracts) {
      const kind = c.template?.form_kind ?? c.agreement_type?.form_kind;
      if (kind && DOCUMENT_KINDS.includes(kind) && !latest.has(kind)) latest.set(kind, c);
    }
    const requestHandlerId = await this.requestHandlerId(lead, room.id, viewings, request);
    const offerRecorderId = offer?.confirmation_channel === 'agent_recorded' ? offer.confirmed_by_user_id : null;
    const bookingCreatorId = tenant?.lead_id === lead.id ? tenant.created_by_user_id : null;
    const actorIds = [...new Set([
      requestHandlerId, lead.created_by_user_id, offer?.created_by_user_id, offerRecorderId, bookingCreatorId,
      ...[...latest.values()].map((contract) => contract.created_by_user_id),
    ].filter(isDatabaseId))];
    const users = actorIds.length ? await m.find(UserEntity, {
      where: { id: In(actorIds) },
      select: { id: true, first_name: true, last_name: true },
    }) : [];
    const names = new Map(users.map((user) => [user.id, fullName(user.first_name, user.last_name)]));
    const nameOf = (id: number | null | undefined) => {
      const name = id == null ? undefined : names.get(id);
      return name && !name.includes('@') ? name : null;
    };
    const documents: SelfOwnerDealDocument[] = DOCUMENT_KINDS.map((kind) => {
      const c = latest.get(kind);
      return {
        kind,
        contract: c
          ? {
              id: c.id,
              contractNo: c.contract_no ?? '',
              status: c.status as AgentContractStatus,
              createdAt: iso(c.created_at)!,
              ownerSignedAt: iso(c.owner_signed_at),
              tenantSignedAt: iso(c.tenant_signed_at),
              agentSignedAt: iso(c.agent_signed_at),
            }
          : null,
      };
    });

    const { steps, next } = selfOwnerDealSteps({
      leadStatus: lead.status as LeadStatus,
      tenant: tenant ? { id: tenant.id, email: tenant.email, identityNumber: tenant.identity_number } : null,
      viewingStatuses: viewings.map((v) => v.status),
      documents: Object.fromEntries([...latest].map(([kind, c]) => [kind, { id: c.id, status: c.status as AgentContractStatus }])),
    });

    return {
      actors: {
        requestHandler: nameOf(requestHandlerId),
        dealCreator: nameOf(lead.created_by_user_id),
        offerCreator: nameOf(offer?.created_by_user_id),
        offerConfirmationRecorder: nameOf(offerRecorderId),
        bookingCreator: nameOf(bookingCreatorId),
        documentCreators: {
          broker_appointment: nameOf(latest.get('broker_appointment')?.created_by_user_id),
          reservation: nameOf(latest.get('reservation')?.created_by_user_id),
          lease: nameOf(latest.get('lease')?.created_by_user_id),
          renewal: nameOf(latest.get('renewal')?.created_by_user_id),
        },
      },
      lead: {
        id: lead.id,
        status: lead.status as LeadStatus,
        name: lead.name,
        phone: lead.phone ?? null,
        email: lead.email ?? null,
        notes: lead.notes ?? null,
        createdAt: iso(lead.created_at)!,
        tenantId: lead.tenant_id ?? null,
      },
      room: {
        id: room.id,
        publicPath: `/rooms/so-${room.id}`,
        published: room.visibility === 'published',
        project: room.property?.name || room.room_name || '',
        title: room.room_name || null,
        roomNumber: room.room_number,
        building: room.building,
        floor: room.floor,
        sizeSqm: num(room.size_sqm),
        bedrooms: room.bedrooms ?? null,
        bathrooms: room.bathrooms ?? null,
        monthlyRent: price ? Number(price.price) : null,
        depositMonths: price?.deposit_months ?? room.deposit_months ?? null,
        advanceRentMonths: price?.advance_rent_months ?? room.advance_rent_months ?? null,
        waterRatePerUnit: num(room.water_rate_per_unit),
        electricRatePerUnit: num(room.electric_rate_per_unit),
        availableFrom: room.available_from_date ?? null,
        coverUrl: cover?.media_url ?? null,
      },
      owner: {
        userId: room.owner_user_id,
        name: fullName(room.owner?.first_name, room.owner?.last_name) || room.owner?.email || '',
        phone: room.owner?.phone ?? null,
        email: room.owner?.email ?? null,
      },
      tenant: tenant
        ? {
            id: tenant.id,
            name: fullName(tenant.first_name, tenant.last_name) || tenant.name,
            phone: tenant.phone ?? null,
            email: tenant.email ?? null,
            hasIdentityNumber: !!tenant.identity_number,
          }
        : null,
      viewings: viewings.map((v) => ({ id: v.id, scheduledAt: iso(v.scheduled_at)!, status: v.status, note: v.note })),
      request: request
        ? { id: request.id, status: request.status, preferredAt: iso(request.preferred_at)!, scheduledAt: iso(request.scheduled_at) }
        : null,
      offer: offer
        ? {
            id: offer.id,
            status: offer.status,
            monthlyRent: Number(offer.monthly_rent),
            termMonths: offer.term_months,
            startDate: offer.start_date,
            depositAmount: Number(offer.deposit_amount),
            confirmedAt: iso(offer.confirmed_at),
          }
        : null,
      documents,
      steps,
      next,
    };
  }

  private async requestHandlerId(
    lead: LeadEntity, roomId: number, viewings: LeadViewingEntity[], latest: ViewingRequestEntity | null,
  ): Promise<number | null> {
    // createFromViewingRequest writes the origin to the lead even when it has no scheduled viewing yet.
    // A later viewing or a latest same-phone request alone cannot identify the origin of this deal.
    const note = lead.notes?.split(' · ', 1)[0];
    if (!lead.phone || !note || !isRequestViewingNote(note)) return null;
    const id = Number(note.slice(note.lastIndexOf('#') + 1));
    if (!isDatabaseId(id) || viewings.some((v) => isRequestViewingNote(v.note) && v.note !== note)) return null;
    const request = latest?.id === id ? latest : await this.db.manager.findOne(ViewingRequestEntity, {
      where: { id, self_owner_room_id: roomId, contact_phone: lead.phone },
    });
    if (request?.handled_by !== 'admin' || request.created_at > lead.created_at) return null;
    const originNotes = [requestViewingNote(id), request.message?.trim()].filter(Boolean).join(' · ').slice(0, 500).trim();
    return lead.notes === originNotes ? request.handled_by_user_id : null;
  }
}
