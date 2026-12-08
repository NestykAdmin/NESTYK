import React from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useDesktopLayout } from "@nestyk/ui/native";

/**
 * Buttons as a row of content-width buttons on the desktop shells (agent desktop, 8 Dec 2026), like the self owner
 * web, instead of the app's full-width stack. Elsewhere the children render as they are (no wrapper), so phones keep
 * the app layout exactly.
 */
export function DesktopActions({
  children,
  align = "start",
  style,
}: {
  children: React.ReactNode;
  align?: "start" | "end";
  style?: StyleProp<ViewStyle>;
}) {
  const desktop = useDesktopLayout() && Platform.OS === "web";
  if (!desktop) return <>{children}</>;
  // Nothing to show (every button hidden): no empty padded row.
  if (!React.Children.toArray(children).length) return null;
  return <View style={[styles.row, align === "end" && styles.end, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  end: { justifyContent: "flex-end" },
});
