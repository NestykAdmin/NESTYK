import type { EntityManager } from 'typeorm';
import { PropertyEntity } from '../entities/property.entity';
import { RentRoomEntity } from '../entities/rent-room.entity';
import { SelfOwnerRoomEntity } from '../entities/self-owner-room.entity';

/**
 * QA item 12 / addendum 3: a property row holds a building's address and coordinates. One no room points at any more
 * (address changed, room or account deleted) goes, so it cannot be read or reused later. Rooms reference it ON DELETE
 * RESTRICT, so a row another room still uses is never removed.
 */
export async function dropPropertyIfUnused(m: EntityManager, propertyId: number | null | undefined) {
  if (propertyId == null) return;
  if (await m.findOne(RentRoomEntity, { where: { properties_id: propertyId } })) return;
  if (await m.findOne(SelfOwnerRoomEntity, { where: { properties_id: propertyId } })) return;
  await m.delete(PropertyEntity, { id: propertyId });
}

/** SQL form for a set of properties (account deletion). */
export async function deleteUnusedProperties(m: Pick<EntityManager, 'query'>, propertyIds: number[]) {
  if (!propertyIds.length) return;
  await m.query(
    `DELETE FROM public.properties p
      WHERE p.id = ANY($1::int[])
        AND NOT EXISTS (SELECT 1 FROM public.rent_rooms x WHERE x.properties_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM public.self_owner_rooms o WHERE o.properties_id = p.id)`,
    [propertyIds],
  );
}
