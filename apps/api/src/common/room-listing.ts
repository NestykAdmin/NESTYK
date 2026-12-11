import { ConflictException } from '@nestjs/common';

/**
 * S56 (agent and self owner rooms): a listed (published) room is read-only. The owner unlists it,
 * edits it, then lists it again. The apps show "unlist first" for this code.
 */
export function publishedRoomLocked() {
  return new ConflictException({ code: 'ROOM_PUBLISHED_LOCKED', message: 'Unlist the room before editing it' });
}
