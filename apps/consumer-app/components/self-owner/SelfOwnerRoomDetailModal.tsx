import React, { useCallback, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { MobileSkeletonCards } from './MobileSkeletonCards';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { MobileRoomDetailBody } from '@nestyk/feature-listing';
import { MobileSectionHeader, tokens, useMobileTheme } from '@nestyk/ui/native';
import { useLocale } from '@nestyk/i18n';
import { useSelfOwnerRooms } from '../../lib/self-owner-rooms';
import { RoomListingDialog } from '../RoomListingDialog';
import { useSelfOwnerRoomListingActions } from './useSelfOwnerRoomListingActions';
import { useSelfOwnerRoomDetail } from './useSelfOwnerRoomDetail';
import { SelfOwnerListingEditor } from './SelfOwnerListingEditor';
import type { SelfOwnerRoomDetailModalProps } from './SelfOwnerRoomDetailModal.types';
import { selfOwnerMapsApiKey } from './self-owner-maps-key';

/**
 * Self owner room detail on the phone (Jom 20 Nov 2026), like the agent's AgentRoomDetailModal.tsx: full-screen,
 * header with back and edit, the agent room detail without sharing, publish / unpublish under the header.
 */
export function SelfOwnerRoomDetailModal({ roomId, onClose, ownerContact }: SelfOwnerRoomDetailModalProps) {
  const { t } = useLocale();
  const { theme } = useMobileTheme();
  const copy = t.agent.listings;
  const so = t.selfOwnerRooms;
  // The detail's internal card in the owner's words (no team, no share page; Jom 23 Nov 2026).
  const ownerInternalCopy = {
    hint: so.internalHint,
    titleLabel: so.titleField,
    visibilityLabel: so.internalVisibility,
    publishedLabel: t.selfOwnerDashboard.roomState.listed,
    privateLabel: t.selfOwnerDashboard.roomState.unlisted,
  };
  const { rooms } = useSelfOwnerRooms();
  const room = roomId ? rooms.find((item) => item.id === roomId) ?? null : null;
  const { status, detail, photoCount } = useSelfOwnerRoomDetail(room);

  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const editing = roomId !== null && editingRoomId === roomId;
  const [editHeaderTitle, setEditHeaderTitle] = useState('');
  const editBackRef = useRef<(() => boolean) | null>(null);

  const stopEditing = useCallback(() => {
    setEditingRoomId(null);
    setEditHeaderTitle('');
  }, []);
  const listing = useSelfOwnerRoomListingActions({
    room: status === 'ready' ? room : null,
    photoCount,
    onEdit: () => setEditingRoomId(roomId),
    onCancelEdit: stopEditing,
  });
  const handleBack = useCallback(() => {
    if (listing.dialog) {
      listing.dialog.onClose();
      return;
    }
    if (editing) {
      if (editBackRef.current?.()) return;
      stopEditing();
      return;
    }
    onClose();
  }, [listing.dialog, editing, stopEditing, onClose]);

  return (
    <Modal visible={roomId !== null} animationType="slide" onRequestClose={handleBack}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
          <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, backgroundColor: theme.surface, borderBottomWidth: 1, borderBottomColor: theme.border }}>
            <MobileSectionHeader
              title={editing ? editHeaderTitle || copy.editRoom : copy.details}
              leading="back"
              onBackPress={handleBack}
              onActionPress={room && !editing && status === 'ready' ? listing.requestEdit : undefined}
              actionLabel={room && !editing && status === 'ready' ? copy.edit : undefined}
              actionVariant="icon"
              actionIcon="note"
            />
            {room && !editing && status === 'ready' && listing.canToggle ? (
              <Pressable
                testID="sord-toggle"
                accessibilityRole="button"
                onPress={listing.requestToggle}
                style={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', marginTop: 4, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: theme.border }}
              >
                <Text style={{ fontFamily: tokens.typography.native.body, fontSize: 13, lineHeight: 19, color: theme.screenTitle }}>{listing.toggleLabel}</Text>
              </Pressable>
            ) : null}
          </View>
          {room && status === 'loading' ? (
            // Skeleton cards like the lists (Jom 25 Nov 2026), not a spinner.
            <View style={{ padding: 16 }}>
              <MobileSkeletonCards count={3} />
            </View>
          ) : !room || !detail ? (
            <View style={{ padding: 24 }}>
              <Text style={{ color: theme.textHeading }}>{room && status === 'error' ? so.detailLoadError : so.noMatch}</Text>
            </View>
          ) : editing ? (
            <View style={{ flex: 1, padding: 16 }}>
              <SelfOwnerListingEditor
                room={room}
                backHandlerRef={editBackRef}
                ownerContact={ownerContact}
                onHeaderTitleChange={setEditHeaderTitle}
                onCancel={stopEditing}
                onPublishedLocked={listing.onPublishedLocked}
                onDone={stopEditing}
              />
            </View>
          ) : (
            <MobileRoomDetailBody key={`${room.id}-${room.updatedAt}`} mode="agent" room={detail} ownerInternalCopy={ownerInternalCopy} mapsApiKey={selfOwnerMapsApiKey()} />
          )}
          {listing.dialog && <RoomListingDialog {...listing.dialog} testID="sord-toggle" />}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
