import React from "react";
import { View } from "react-native";
import { useDesktopLayout } from "@nestyk/ui/native";
import type { DesktopFieldGridProps, DesktopGridFieldProps } from "./DesktopFieldGrid.types";
import "./desktop-field-grid.css";

export function DesktopFieldGrid({ children, legacyStyle }: DesktopFieldGridProps) {
  const desktop = useDesktopLayout();
  if (!desktop) return legacyStyle ? <View style={legacyStyle}>{children}</View> : <>{children}</>;
  return <div className="desktop-field-grid">{children}</div>;
}

export function DesktopGridField({ children, legacyStyle, full, startRow }: DesktopGridFieldProps) {
  const desktop = useDesktopLayout();
  if (!desktop) return legacyStyle ? <View style={legacyStyle}>{children}</View> : <>{children}</>;
  return <div className={`desktop-grid-field${full ? " is-full" : startRow ? " is-row-start" : ""}`}>{children}</div>;
}
