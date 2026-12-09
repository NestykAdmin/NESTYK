import { useRoomListingActions } from '../../lib/room-listing-actions';
import { canToggleListing, selfOwnerRoomStore, setListingVisibility, type SelfOwnerRoom } from '../../lib/self-owner-rooms';

export function useSelfOwnerRoomListingActions({
  room, photoCount, onEdit, onCancelEdit,
}: {
  room: SelfOwnerRoom | null;
  photoCount: number;
  onEdit: () => void;
  onCancelEdit: () => void;
}) {
  const actions = useRoomListingActions({
    room: room && {
      id: room.id,
      title: room.title,
      published: room.visibility ? room.visibility === 'published' : room.state === 'listed',
      occupied: !canToggleListing(room),
    },
    onEdit,
    hasRequiredPhotos: !selfOwnerRoomStore.backend() || photoCount >= 5,
    setVisibility: async (visibility) => {
      if (!room) return;
      const result = await setListingVisibility(room.id, visibility);
      if (!result.ok) throw result.error;
    },
    onRented: () => {
      if (room) selfOwnerRoomStore.update(room.id, { state: 'occupied' });
      void selfOwnerRoomStore.refresh();
    },
  });

  return {
    ...actions,
    onPublishedLocked: () => {
      if (!room) return;
      selfOwnerRoomStore.update(room.id, {
        state: room.state === 'occupied' ? 'occupied' : 'listed',
        visibility: 'published',
      });
      actions.requestLockedEdit(onCancelEdit);
    },
  };
}
