import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { RentRoomEntity } from '../entities/rent-room.entity';
import { SelfOwnerRoomEntity } from '../entities/self-owner-room.entity';
import { UserEntity } from '../entities/user.entity';
import { PropertyEntity } from '../entities/property.entity';
import { isNestyk, userIdOf, type DealActor } from './deal-scope';

/**
 * The room a deal is on (C2.2, Project plans/2026-11-30-self-owner-admin-deals-c2.md): an agent's rent room, or a
 * self owner room that NESTYK (an admin) works. Rows of the deal (lead, offer, viewing, lease, tenancy, cancellation)
 * keep it in rent_room_id or self_owner_room_id; the CHECKs allow one of them.
 */
export type DealRoomKind = 'agent' | 'self_owner';
export type DealRoomRef = { kind: DealRoomKind; id: number };
type RoomColumns = { rent_room_id: number | null; self_owner_room_id?: number | null };

/** The room a row points at, or null when it has none yet (an agent lead before booking). */
export function dealRoomRef(row: RoomColumns): DealRoomRef | null {
  if (row.self_owner_room_id != null) return { kind: 'self_owner', id: row.self_owner_room_id };
  if (row.rent_room_id != null) return { kind: 'agent', id: row.rent_room_id };
  return null;
}

/** For rows that always have a room (offers, viewings, leases): a row with none is a bug upstream, so it fails loudly. */
export function requireDealRoomRef(row: RoomColumns): DealRoomRef {
  const ref = dealRoomRef(row);
  if (!ref) throw new InternalServerErrorException('รายการนี้ไม่มีห้อง');
  return ref;
}

/** Both columns, for a row being written: the other one is cleared. */
export function roomColumns(ref: DealRoomRef): { rent_room_id: number | null; self_owner_room_id: number | null } {
  return ref.kind === 'self_owner' ? { rent_room_id: null, self_owner_room_id: ref.id } : { rent_room_id: ref.id, self_owner_room_id: null };
}

/** find() condition for rows on this room: spread it into `where`. */
export function roomWhere(ref: DealRoomRef): { rent_room_id: number } | { self_owner_room_id: number } {
  return ref.kind === 'self_owner' ? { self_owner_room_id: ref.id } : { rent_room_id: ref.id };
}

/** The same for a query builder: `.andWhere(s.sql, s.params)`. */
export function roomColumnSql(ref: DealRoomRef, alias: string, param = 'roomId'): { sql: string; params: Record<string, number> } {
  const column = ref.kind === 'self_owner' ? 'self_owner_room_id' : 'rent_room_id';
  return { sql: `${alias}.${column} = :${param}`, params: { [param]: ref.id } };
}

export function sameDealRoom(a: DealRoomRef | null, b: DealRoomRef | null): boolean {
  return !!a && !!b && a.kind === b.kind && a.id === b.id;
}

/** A room id typed by the actor: an agent names its rent rooms, NESTYK names self owner rooms (same `rentRoomId` field). */
export function actorRoomRef(actor: DealActor | number, id: number): DealRoomRef {
  return { kind: isNestyk(actor) ? 'self_owner' : 'agent', id };
}

/** The actor's room as the deal code reads a rent room: landlord account, owner block, labels, money defaults. */
export type DealRoom = DealRoomRef & {
  owner_id: number | null;
  property_owner_id: number | null;
  owner_identity_number: string | null;
  owner_bank_name: string | null;
  owner_bank_account: string | null;
  room_id: string | null;
  listing_title: string | null;
  properties_id: number;
  property: PropertyEntity | null;
  advance_rent_months: number;
  deposit_months: number;
  is_scout_room: boolean;
  /** A self owner room's contact on its listing (agent rooms keep theirs in rent_room_contacts). */
  contact: { name: string; phone: string; email: string | null } | null;
  rentRoom: RentRoomEntity | null;
};

/**
 * Loads (and locks, when asked) a room the actor works: an agent's own rent room, or any self owner room for NESTYK.
 * Null when the actor may not use it, so callers keep their own 404 message. The property is read after the lock
 * (FOR UPDATE cannot lock the outer side of a join).
 */
export async function findDealRoom(
  manager: EntityManager, actor: DealActor | number, ref: DealRoomRef, lock = false, withProperty = false,
): Promise<DealRoom | null> {
  // Unlocked reads stay findOneBy, as the agent paths made them before C2.2.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- one reader for both room tables
  const read = (entity: any, where: Record<string, number>): Promise<any> =>
    lock ? manager.findOne(entity, { where, lock: { mode: 'pessimistic_write' as const } }) : manager.findOneBy(entity, where);
  const property = (id: number) => (withProperty ? manager.findOneBy(PropertyEntity, { id }) : Promise.resolve(null));
  if (ref.kind === 'agent') {
    if (isNestyk(actor)) return null;
    // The same read the agent paths made before C2.2 (one locked find of the agent's own room).
    const room: RentRoomEntity | null = await read(RentRoomEntity, { id: ref.id, created_by_user_id: userIdOf(actor) });
    if (!room) return null;
    return { ...fromRentRoom(room), property: room.property ?? (await property(room.properties_id)) };
  }
  if (!isNestyk(actor)) return null;
  const room: SelfOwnerRoomEntity | null = await read(SelfOwnerRoomEntity, { id: ref.id });
  if (!room) return null;
  const owner = await manager.findOneBy(UserEntity, { id: room.owner_user_id });
  return {
    kind: 'self_owner', id: room.id, owner_id: room.owner_user_id, property_owner_id: null,
    owner_identity_number: owner?.identity_number ?? null, owner_bank_name: null, owner_bank_account: null,
    room_id: room.room_number, listing_title: room.room_name, properties_id: room.properties_id,
    property: await property(room.properties_id), advance_rent_months: room.advance_rent_months,
    deposit_months: room.deposit_months, is_scout_room: false,
    contact: { name: room.contact_name, phone: room.contact_phone, email: null }, rentRoom: null,
  };
}

export function fromRentRoom(room: RentRoomEntity): DealRoom {
  return {
    kind: 'agent', id: room.id, owner_id: room.owner_id, property_owner_id: room.property_owner_id,
    owner_identity_number: room.owner_identity_number, owner_bank_name: room.owner_bank_name,
    owner_bank_account: room.owner_bank_account, room_id: room.room_id, listing_title: room.listing_title,
    properties_id: room.properties_id, property: room.property ?? null, advance_rent_months: room.advance_rent_months,
    deposit_months: room.deposit_months, is_scout_room: room.is_scout_room, contact: null, rentRoom: room,
  };
}

/** NESTYK leads are opened for one self owner room; a booking or offer must stay on it. */
export function assertLeadRoom(lead: RoomColumns, ref: DealRoomRef) {
  if (ref.kind === 'self_owner' && !sameDealRoom(dealRoomRef(lead), ref))
    throw new BadRequestException({ code: 'LEAD_ROOM_MISMATCH', message: 'Lead นี้เปิดไว้สำหรับห้องอื่น' });
}

type LabelledRoomRow = RoomColumns & {
  rent_room?: { property?: { name?: string | null } | null; listing_title?: string | null; room_id?: string | null } | null;
  self_owner_room?: { property?: { name?: string | null } | null; room_name?: string | null; room_number?: string | null } | null;
};
/** Project name, else the listing title (agent) or room name (self owner), else `#id`; and the room number. */
export function dealRoomLabel(row: LabelledRoomRow): { title: string; number: string | null } {
  if (row.self_owner_room_id != null) {
    const room = row.self_owner_room;
    return { title: room?.property?.name || room?.room_name || `#${row.self_owner_room_id}`, number: room?.room_number || null };
  }
  const room = row.rent_room;
  return { title: room?.property?.name || room?.listing_title || `#${row.rent_room_id}`, number: room?.room_id || null };
}

/** Helpers that predate C2.2 took a rent room id; a number still means an agent room. */
export function asRoomRef(room: DealRoomRef | number | null | undefined): DealRoomRef | null {
  if (room == null) return null;
  return typeof room === 'number' ? { kind: 'agent', id: room } : { kind: room.kind, id: room.id };
}

/** Rows of one deal: an agent's are keyed by their creator; NESTYK's by the room, whichever admin made them. */
export function dealCreatorWhere(row: { created_by_user_id: number; self_owner_room_id?: number | null }): { created_by_user_id?: number } {
  return row.self_owner_room_id != null ? {} : { created_by_user_id: row.created_by_user_id };
}
