import { EntityManager, In } from 'typeorm';
import { LeadEntity } from '../entities/lead.entity';
import { LeadViewingEntity } from '../entities/lead-viewing.entity';
import type { ViewingRequestStatus } from '@nestyk/types';

/**
 * QA Aof 2 Dec 2026 (known issues #1): a self owner request keeps its deal's viewing in step. The deal made from a
 * request (createFromViewingRequest) copies the viewing once; when the admin later confirms the time, marks it viewed
 * or the request is cancelled, the deal's viewing follows in the same transaction as the request.
 * The deal is the person's open or booked lead on the room (same room and phone, as createFromViewingRequest finds it);
 * its viewing is the one carrying the request's note. No deal yet: nothing to do (the deal copies it when made).
 */

/** The note on the deal viewing that came from request #id (written by createFromViewingRequest). */
export const requestViewingNote = (requestId: number) => `จากคำร้องนัดดูห้อง #${requestId}`;

export type DealViewingSync = { kind: 'schedule'; at: Date } | { kind: 'done'; at: Date | null } | { kind: 'cancel' };

type RequestState = { self_owner_room_id: number | null; status: ViewingRequestStatus; scheduled_at: Date | null };
type RequestPatch = { status?: ViewingRequestStatus; scheduled_at?: Date | null };

/** What the request's change means for the deal's viewing; null when it means nothing (agent rooms, take, notes…). */
export function dealViewingSyncFor(before: RequestState, patch: RequestPatch): DealViewingSync | null {
  if (before.self_owner_room_id == null || !patch.status) return null;
  if (patch.status === 'scheduled' && patch.scheduled_at) return { kind: 'schedule', at: patch.scheduled_at };
  if (patch.status === 'viewed') return { kind: 'done', at: before.scheduled_at };
  if (patch.status === 'cancelled') return { kind: 'cancel' };
  return null;
}

/** Applies `sync` to the deal of request `request` inside `em` (the request's own transaction). */
export async function syncDealViewing(
  em: EntityManager,
  request: { id: number; self_owner_room_id: number | null; contact_phone: string },
  sync: DealViewingSync,
  actorUserId: number,
): Promise<'updated' | 'inserted' | 'none'> {
  const roomId = request.self_owner_room_id;
  if (roomId == null) return 'none';
  const lead = await em.findOne(LeadEntity, {
    where: { self_owner_room_id: roomId, phone: request.contact_phone, status: In(['new', 'inprogress', 'booked']) },
    order: { id: 'DESC' },
  });
  if (!lead) return 'none';
  const note = requestViewingNote(request.id);
  const viewings = em.getRepository(LeadViewingEntity);
  const viewing = await viewings.findOne({ where: { lead_id: lead.id, self_owner_room_id: roomId, note }, order: { id: 'DESC' } });
  const now = new Date();

  if (sync.kind === 'cancel') {
    // A viewing already done stays done; only one still on the calendar is called off.
    if (!viewing || viewing.status !== 'scheduled') return 'none';
    await viewings.update({ id: viewing.id }, { status: 'cancelled', updated_at: now });
    return 'updated';
  }
  const status = sync.kind === 'schedule' ? 'scheduled' : 'done';
  const at = sync.at ?? viewing?.scheduled_at ?? null;
  if (viewing) {
    await viewings.update({ id: viewing.id }, { status, ...(at ? { scheduled_at: at } : {}), updated_at: now });
    return 'updated';
  }
  if (!at) return 'none';
  await viewings.insert({
    lead_id: lead.id,
    rent_room_id: null,
    self_owner_room_id: roomId,
    created_by_user_id: actorUserId,
    scheduled_at: at,
    status,
    note,
  });
  return 'inserted';
}
