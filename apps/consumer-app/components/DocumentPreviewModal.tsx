import React from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from "react-native-safe-area-context";
import { useDesktopLayout, useMobileTheme } from "@nestyk/ui/native";
import { ContractDocumentPreview } from "./ContractDocumentPreview";

export type DocumentPreviewModalProps = {
  /** The document shown; null closes the viewer. */
  url: string | null;
  title: string;
  closeLabel: string;
  closeAccessibilityLabel: string;
  onClose: () => void;
  /** Buttons under the document (open externally, edit); `desktop` is true in the desktop window. */
  actions?: (desktop: boolean) => React.ReactNode;
  titleStyle?: StyleProp<TextStyle>;
  headingStyle?: StyleProp<TextStyle>;
  actionsStyle?: StyleProp<ViewStyle>;
};

/**
 * A contract document in a viewer. Phones and the agent web: the app's full-screen page (unchanged). Desktop shells
 * (admin and self owner web, Jom 1 Dec 2026): a large centred window whose document fills its height, with the
 * actions on the right of the footer instead of full-width buttons.
 */
export function DocumentPreviewModal({
  url, title, closeLabel, closeAccessibilityLabel, onClose, actions, titleStyle, headingStyle, actionsStyle,
}: DocumentPreviewModalProps) {
  const { theme } = useMobileTheme();
  const desktop = useDesktopLayout() && Platform.OS === "web";
  const web = Platform.OS === "web";
  // N5 (QA dev 9 Dec 2026): the lease opened from «View final document» got a document area 0 px high (S18 was a
  // 190 px strip). On the web the document never shrinks below half the window, whatever the flex chain resolves to.
  const { height: windowHeight } = useWindowDimensions();
  const webDocumentFloor = web ? { minHeight: Math.max(240, Math.round(windowHeight * 0.5)) } : null;

  if (desktop) {
    return (
      <Modal visible={url != null} transparent animationType="fade" onRequestClose={onClose}>
        <View style={[styles.scrim, { backgroundColor: theme.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeAccessibilityLabel} />
          <View style={[styles.window, { backgroundColor: theme.card, borderColor: theme.border }]} accessibilityViewIsModal testID="document-preview.desktop">
            <View style={[styles.windowHead, { borderBottomColor: theme.border }]}>
              <Text style={[styles.windowTitle, headingStyle, titleStyle]} numberOfLines={1}>{title}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={closeAccessibilityLabel}
                onPress={onClose}
                style={({ pressed }) => [styles.closeButton, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}
              >
                <Text style={titleStyle}>{closeLabel}</Text>
              </Pressable>
            </View>
            <View style={[styles.document, webDocumentFloor]} testID="document-preview.document">
              {url ? <ContractDocumentPreview key={url} url={url} /> : null}
            </View>
            {url && actions ? <View style={[styles.windowActions, { borderTopColor: theme.border }]}>{actions(true)}</View> : null}
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={url != null} onRequestClose={onClose} animationType="slide" presentationStyle="fullScreen">
      <SafeAreaProvider initialMetrics={initialWindowMetrics} style={web ? styles.webViewport : styles.safeArea}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
          <View style={styles.mobileHead}>
            <Pressable accessibilityRole="button" accessibilityLabel={closeAccessibilityLabel} onPress={onClose} style={{ padding: 8 }}>
              <Text style={titleStyle}>{closeLabel}</Text>
            </Pressable>
            <Text style={[headingStyle, titleStyle]}>{title}</Text>
          </View>
          <View style={[styles.document, webDocumentFloor]} testID="document-preview.document">
            {url ? <ContractDocumentPreview key={url} url={url} /> : null}
          </View>
          {url && actions ? <View style={[actionsStyle, { padding: 12 }]}>{actions(false)}</View> : null}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  webViewport: { height: "100dvh" as unknown as number, width: "100%", flexShrink: 0 },
  mobileHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, gap: 12 },
  scrim: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  window: {
    width: "100%",
    maxWidth: 1100,
    height: "92%",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  windowHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  windowTitle: { flex: 1, fontSize: 17, fontWeight: "700" },
  closeButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  document: { flex: 1, minHeight: 0 },
  windowActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
