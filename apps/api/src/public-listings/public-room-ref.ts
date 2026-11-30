/**
 * Public room ids (round A, Jom 30 Nov 2026): agent rooms keep their number ("6"), self owner rooms are "so-6".
 * The two tables number their rooms on their own, so the prefix says which one a link means. Anything else is not a
 * room (the caller answers 404, the same as for a hidden room).
 */
export type PublicRoomRef = { kind: 'agent' | 'self_owner'; id: number };

const MAX_ID = 2147483647;
const AGENT_ID = /^[1-9]\d{0,9}$/;
const SELF_OWNER_ID = /^so-([1-9]\d{0,9})$/;

export const SELF_OWNER_ID_PREFIX = 'so-';

export function publicRoomRef(value: unknown): PublicRoomRef | null {
  if (typeof value !== 'string') return null;
  if (AGENT_ID.test(value)) {
    const id = Number(value);
    return id <= MAX_ID ? { kind: 'agent', id } : null;
  }
  const match = SELF_OWNER_ID.exec(value);
  if (!match) return null;
  const id = Number(match[1]);
  return id <= MAX_ID ? { kind: 'self_owner', id } : null;
}

export function selfOwnerPublicId(id: number): string {
  return `${SELF_OWNER_ID_PREFIX}${id}`;
}
