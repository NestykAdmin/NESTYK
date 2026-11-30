/**
 * Public room ids (round A, Jom 30 Nov 2026): agent rooms are a number ("6"), self owner rooms "so-6" (the API's
 * apps/api/src/public-listings/public-room-ref.ts). Saving and viewing requests take agent ids only until round B.
 */
const SELF_OWNER_ID = /^so-([1-9]\d{0,9})$/;
const MAX_ID = 2147483647;

export function isSelfOwnerRoomId(id: string): boolean {
  const match = SELF_OWNER_ID.exec(id);
  return !!match && Number(match[1]) <= MAX_ID;
}
