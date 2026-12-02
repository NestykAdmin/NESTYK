import React from "react";
import { StyleSheet, View } from "react-native";

export type DesktopColumn = "main" | "side";

/**
 * Two columns on the desktop shells (admin and self owner web, Jom 1 Dec 2026): the document and its details on the
 * left, signing and the next action on the right. Elsewhere the segments render in the given order as plain siblings
 * (no wrapper), so the phone and agent layouts stay exactly as they were.
 */
export function DesktopColumns({ desktop, segments }: { desktop: boolean; segments: Array<[DesktopColumn, React.ReactNode]> }) {
  if (!desktop) return <>{segments.map(([, node], i) => <React.Fragment key={i}>{node}</React.Fragment>)}</>;
  const column = (which: DesktopColumn) =>
    segments.filter(([col]) => col === which).map(([, node], i) => <React.Fragment key={i}>{node}</React.Fragment>);
  return (
    <View style={styles.row} testID="contract-detail.columns">
      <View style={styles.main}>{column("main")}</View>
      <View style={styles.side}>{column("side")}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
  main: { flex: 3, minWidth: 0, gap: 16 },
  side: { flex: 2, minWidth: 0, gap: 16 },
});
