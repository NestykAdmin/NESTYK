import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useLocale } from "@nestyk/i18n";
import { isPdfDocumentUrl, pdfViewerHtml } from "../lib/pdf-viewer/html";
export { isPdfDocumentUrl } from "../lib/pdf-viewer/html";

export function ContractDocumentPreview({ url }: { url: string }) {
  const { t } = useLocale();
  const html = useMemo(
    () => (isPdfDocumentUrl(url) ? pdfViewerHtml(url) : null),
    [url],
  );
  return (
    <View style={styles.box}>
      {html ? (
        React.createElement("iframe", {
          key: url,
          srcDoc: html,
          title: t.contracts.party.viewContractDocument,
          sandbox: "allow-scripts",
          referrerPolicy: "no-referrer",
          // N5 (QA dev 9 Dec 2026): pinned to the box's edges, so the viewer is exactly the box (never 0 or 150 px).
          style: {
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            width: "100%",
            height: "100%",
            border: "none",
            display: "block",
          },
        })
      ) : (
        <Image
          source={{ uri: url }}
          style={styles.image}
          contentFit="contain"
        />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  box: {
    flex: 1,
    minHeight: 0,
    position: "relative",
    backgroundColor: "#F1F5F9",
    overflow: "hidden",
  },
  image: { width: "100%", height: "100%" },
});
