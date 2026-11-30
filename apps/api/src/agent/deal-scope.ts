// eslint-disable-next-line @typescript-eslint/no-explicit-any -- FindOperator must fit every entity's column type
import { IsNull, Not, type FindOperator } from 'typeorm';

/**
 * Who works a deal (C1, Jom 30 Nov 2026, Project plans/2026-11-30-self-owner-admin-deals-design.md):
 * an agent works its own deals on agent rooms; "nestyk" is any admin, working the deals on self owner rooms for NESTYK.
 * Every lookup of a lead, deal offer, viewing, contract or tenant goes through the helpers below instead of
 * `created_by_user_id = agentId`, so an agent never reaches self owner work (Mos review 27 Nov 2026, item 2) and an
 * admin never reaches an agent's work. Rows an admin creates still record that admin in created_by_user_id.
 */
export type DealActor = { kind: 'agent'; userId: number } | { kind: 'nestyk'; userId: number };

export const agentActor = (userId: number): DealActor => ({ kind: 'agent', userId });
export const nestykActor = (userId: number): DealActor => ({ kind: 'nestyk', userId });

/** Agent callers still pass their id; a number is always an agent. */
export function toActor(actor: DealActor | number): DealActor {
  return typeof actor === 'number' ? agentActor(actor) : actor;
}

export function isNestyk(actor: DealActor | number): boolean {
  return toActor(actor).kind === 'nestyk';
}

/**
 * find() conditions for a table that has created_by_user_id and self_owner_room_id
 * (lease_contracts, leads, deal_offers, lead_viewings): spread it into `where`.
 */
export function roomRowScope(actor: DealActor | number): { created_by_user_id?: number; self_owner_room_id: FindOperator<any> } {
  const who = toActor(actor);
  return who.kind === 'agent'
    ? { created_by_user_id: who.userId, self_owner_room_id: IsNull() }
    : { self_owner_room_id: Not(IsNull()) };
}

export type ScopeSql = { sql: string; params: Record<string, number> };

/** The same rule for a query builder: `.andWhere(s.sql, s.params)`. */
export function roomRowScopeSql(actor: DealActor | number, alias: string): ScopeSql {
  const who = toActor(actor);
  return who.kind === 'agent'
    ? { sql: `(${alias}.created_by_user_id = :agentId AND ${alias}.self_owner_room_id IS NULL)`, params: { agentId: who.userId } }
    : { sql: `(${alias}.self_owner_room_id IS NOT NULL)`, params: {} };
}

/** A tenant belongs to the scope of its lead: NESTYK work when the lead is on a self owner room. */
export function tenantScopeSql(actor: DealActor | number, alias: string): ScopeSql {
  const who = toActor(actor);
  const onSelfOwnerRoom = `EXISTS (SELECT 1 FROM leads dsl WHERE dsl.id = ${alias}.lead_id AND dsl.self_owner_room_id IS NOT NULL)`;
  return who.kind === 'agent'
    ? { sql: `(${alias}.created_by_user_id = :agentId AND NOT ${onSelfOwnerRoom})`, params: { agentId: who.userId } }
    : { sql: `(${onSelfOwnerRoom})`, params: {} };
}

/**
 * For tables keyed only by their creator (tenancies, tenants, invoices, owners), reached through a deal row already
 * scoped: an agent's own rows; for NESTYK no creator filter, since another admin may have made the row (C2.2).
 * Never use it alone to find NESTYK rows.
 */
export function creatorOf(actor: DealActor | number): { created_by_user_id?: number } {
  const who = toActor(actor);
  return who.kind === 'agent' ? { created_by_user_id: who.userId } : {};
}
/** In-memory form of roomRowScope, for a row already loaded (a late fee needs the deal's own agent, or NESTYK on a self owner lease). */
export function ownsDealRow(actor: DealActor | number, row: { created_by_user_id: number; self_owner_room_id?: number | null }): boolean {
  const who = toActor(actor);
  return who.kind === 'agent'
    ? row.created_by_user_id === who.userId && row.self_owner_room_id == null
    : row.self_owner_room_id != null;
}
/** The user id behind an actor: the creator written on new rows, storage folders, signatures (C2). */
export function userIdOf(actor: DealActor | number): number {
  // Anything that is not an actor object (a number, or a bad value a guard rejects next) passes through unchanged.
  return actor !== null && typeof actor === 'object' ? actor.userId : (actor as number);
}
