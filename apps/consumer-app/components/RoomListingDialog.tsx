import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { MobileBottomSheet, MobileButton, tokens, useMobileTheme } from '@nestyk/ui/native';
import type { RoomListingDialogProps } from '../lib/room-listing-actions';

export function RoomListingDialog({
  title, paragraphs, cancelLabel, confirmLabel, busy, error, onClose, onConfirm, testID,
}: RoomListingDialogProps) {
  const { theme } = useMobileTheme();
  const textStyle = { fontFamily: tokens.typography.native.body, fontSize: 14, lineHeight: 21, color: theme.textHeading };

  return (
    <MobileBottomSheet visible onClose={onClose} showHandle={false} closeOnBackdropPress={!busy} testID={`${testID}-dialog`}>
      <ScrollView contentContainerStyle={{ gap: 12 }}>
        <Text accessibilityRole="header" style={{ ...textStyle, fontSize: 18, lineHeight: 27, fontWeight: '700' }}>
          {title}
        </Text>
        {paragraphs.map((paragraph) => <Text key={paragraph} style={textStyle}>{paragraph}</Text>)}
        {error && <Text accessibilityRole="alert" style={textStyle}>{error}</Text>}
        <View style={{ gap: 8 }}>
          {confirmLabel && (
            <MobileButton onPress={onConfirm} isLoading={busy}>
              {confirmLabel}
            </MobileButton>
          )}
          <MobileButton variant="secondary" disabled={busy} onPress={onClose}>{cancelLabel}</MobileButton>
        </View>
      </ScrollView>
    </MobileBottomSheet>
  );
}
