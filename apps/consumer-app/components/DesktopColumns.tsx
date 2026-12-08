import React from "react";
import { StyleSheet, View } from "react-native";

export type DesktopColumn = "main" | "side";

/**
 * Two columns on the desktop shells (admin and self owner web, Jom 1 Dec 2026; agent web 8 Dec 2026): the main
 * content on the left (a document and its details, a matched room), the side panel on the right (signing, the next
 * action, room facts). Elsewhere the segments render in the given order as plain siblings (no wrapper), so phones
 * stay exactly as they were.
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
