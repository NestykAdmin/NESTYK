import React from "react";
import { View } from "react-native";
import type { DesktopFieldGridProps, DesktopGridFieldProps } from "./DesktopFieldGrid.types";

export function DesktopFieldGrid({ children, legacyStyle }: DesktopFieldGridProps) {
  return legacyStyle ? <View style={legacyStyle}>{children}</View> : <>{children}</>;
}

export function DesktopGridField(props: DesktopGridFieldProps) {
  return <DesktopFieldGrid {...props} />;
}
