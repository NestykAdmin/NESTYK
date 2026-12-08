/**
 * Review R4 (Mos 4 Dec 2026): `self_owner` and `landlord` are different roles. A landlord sees the rooms an agent
 * listed for them (rent_rooms); a self owner the rooms it listed itself (self_owner_rooms). Contracts, offers, rent
 * and bills work the same for both, so the shared owner routes take the caller's roles and read only those rooms.
 */
export type OwnerRoomScope = { agentRooms: boolean; selfOwnerRooms: boolean };

/** Both kinds of room: service callers that are not a request (jobs, tests written before R4). */
export const ALL_OWNER_ROOMS: OwnerRoomScope = { agentRooms: true, selfOwnerRooms: true };

export function ownerRoomScope(roleNames: readonly string[] | null | undefined): OwnerRoomScope {
  const roles = roleNames ?? [];
  return { agentRooms: roles.includes('landlord'), selfOwnerRooms: roles.includes('self_owner') };
}

export function ownerRoomKindAllowed(kind: 'agent' | 'self_owner', scope: OwnerRoomScope): boolean {
  return kind === 'self_owner' ? scope.selfOwnerRooms : scope.agentRooms;
}
