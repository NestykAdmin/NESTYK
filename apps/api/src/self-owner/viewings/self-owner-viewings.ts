import { Controller, Get, Injectable, UseGuards } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import type { SelfOwnerViewing } from '@nestyk/types';
import { AuthGuard } from '../../auth/guards/auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CurrentUser, AuthRequestUser } from '../../auth/decorators/current-user.decorator';
import { LeadViewingEntity } from '../../entities/lead-viewing.entity';
import { PropertyEntity } from '../../entities/property.entity';
import { SelfOwnerRoomEntity } from '../../entities/self-owner-room.entity';
import { ViewingRequestEntity } from '../../entities/viewing-request.entity';

/**
 * Self owner «นัดดูห้อง» (Jom 2 Dec 2026): who comes to see the owner's rooms, read only.
 * A viewing lives in the request queue until an admin makes a deal from it; the deal then holds the viewing
 * (createFromViewingRequest finds the person's deal by room and phone). So a person with a deal that has viewings
 * is read from the deal, else from their request. Only confirmed (scheduled) and done viewings, first names only.
 */

type RoomRef = { id: number; title: string; roomNumber: string | null };
type DealViewingRow = { id: number; roomId: number; leadPhone: string; leadFirstName: string; leadName: string; scheduledAt: Date; status: string };
type RequestRow = { id: number; roomId: number; contactPhone: string; contactName: string; scheduledAt: Date | null; status: string };

/** First word of a name ("QA Super Admin" → "QA"); the visitor's surname is not the owner's to see. */
export function firstNameOf(firstName: string | null | undefined, fullName: string | null | undefined): string {
  const first = (firstName ?? '').trim();
  if (first) return first.split(/\s+/)[0];
  return (fullName ?? '').trim().split(/\s+/)[0] ?? '';
}

const phoneKey = (roomId: number, phone: string) => `${roomId}:${phone.replace(/\D/g, '')}`;

export function mergeOwnerViewings(rooms: RoomRef[], deals: DealViewingRow[], requests: RequestRow[]): SelfOwnerViewing[] {
  const room = new Map(rooms.map((r) => [r.id, r]));
  // Every person that has a deal viewing on the room (any status: a cancelled one in the deal wins over the queue).
  const inDeal = new Set(deals.map((d) => phoneKey(d.roomId, d.leadPhone)));
  const out: SelfOwnerViewing[] = [];
  for (const d of deals) {
    const r = room.get(d.roomId);
    if (!r || (d.status !== 'scheduled' && d.status !== 'done')) continue;
    out.push({
      key: `deal-${d.id}`, roomId: r.id, roomTitle: r.title, roomNumber: r.roomNumber,
      scheduledAt: d.scheduledAt.toISOString(), status: d.status, visitorFirstName: firstNameOf(d.leadFirstName, d.leadName),
    });
  }
  for (const q of requests) {
    const r = room.get(q.roomId);
    if (!r || !q.scheduledAt || (q.status !== 'scheduled' && q.status !== 'viewed')) continue;
    if (inDeal.has(phoneKey(q.roomId, q.contactPhone))) continue;
    out.push({
      key: `request-${q.id}`, roomId: r.id, roomTitle: r.title, roomNumber: r.roomNumber,
      scheduledAt: q.scheduledAt.toISOString(), status: q.status === 'viewed' ? 'done' : 'scheduled',
      visitorFirstName: firstNameOf(null, q.contactName),
    });
  }
  return out.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.key.localeCompare(b.key));
}

@Injectable()
export class SelfOwnerViewingsService {
  constructor(private readonly db: DataSource) {}

  async list(owner: { id: number }): Promise<SelfOwnerViewing[]> {
    const m = this.db.manager;
    const rooms = await m.find(SelfOwnerRoomEntity, { where: { owner_user_id: owner.id }, select: { id: true, room_name: true, room_number: true, properties_id: true } });
    if (!rooms.length) return [];
    const ids = rooms.map((r) => r.id);
    const [properties, dealRows, requestRows] = await Promise.all([
      m.find(PropertyEntity, { where: { id: In([...new Set(rooms.map((r) => r.properties_id))]) }, select: { id: true, name: true } }),
      m.find(LeadViewingEntity, { where: { self_owner_room_id: In(ids) }, relations: { lead: true } }),
      m.find(ViewingRequestEntity, { where: { self_owner_room_id: In(ids), status: In(['scheduled', 'viewed']) } }),
    ]);
    const roomRefs: RoomRef[] = rooms.map((r) => ({
      id: r.id,
      title: properties.find((p) => p.id === r.properties_id)?.name || r.room_name || '',
      roomNumber: r.room_number ?? null,
    }));
    return mergeOwnerViewings(
      roomRefs,
      dealRows.filter((v) => v.lead && v.self_owner_room_id != null).map((v) => ({
        id: v.id, roomId: v.self_owner_room_id!, leadPhone: v.lead.phone ?? '', leadFirstName: v.lead.first_name ?? '',
        leadName: v.lead.name ?? '', scheduledAt: v.scheduled_at, status: v.status,
      })),
      requestRows.filter((q) => q.self_owner_room_id != null).map((q) => ({
        id: q.id, roomId: q.self_owner_room_id!, contactPhone: q.contact_phone ?? '', contactName: q.contact_name ?? '',
        scheduledAt: q.scheduled_at, status: q.status,
      })),
    );
  }
}

/** The owner's viewings, read only (no create, move or cancel here: NESTYK books them). */
@Controller('self-owner/viewings')
@UseGuards(AuthGuard, RolesGuard)
@Roles('self_owner')
export class SelfOwnerViewingsController {
  constructor(private readonly viewings: SelfOwnerViewingsService) {}

  @Get()
  list(@CurrentUser() user: AuthRequestUser) {
    return this.viewings.list(user);
  }
}
