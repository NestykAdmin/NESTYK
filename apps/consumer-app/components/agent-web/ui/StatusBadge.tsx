import React from "react";
import {
  MobileFilterChip,
  MobileStatusPill,
  type MobileFilterChipProps,
} from "@nestyk/ui/native";
import type { StatusIntent } from "./statusIntent";
import { useIntentTones } from "./StatusPalette";

/** Read-only status capsule — the app's `MobileStatusPill` coloured by intent in the palette in force (StatusPalette.tsx; no border; dark mode via the pill). */
export function StatusBadge({ label, intent, wrap }: { label: string; intent: StatusIntent; wrap?: boolean }) {
  const { bg, fg, dot } = useIntentTones()[intent];
  return <MobileStatusPill label={label} tone={{ bg, fg, dot }} wrap={wrap} />;
}

export type StatusFilterChipProps = Omit<MobileFilterChipProps, "tone"> & {
  /** The "All" chip: omit it for the brand look, or pass "neutral" for the slate chip (agent leads, like the app chip). */
  intent?: StatusIntent;
};

/** Filter chip above a list — the app's `MobileFilterChip` coloured by intent. */
export function StatusFilterChip({ intent, ...rest }: StatusFilterChipProps) {
  const tones = useIntentTones();
  return (
    <MobileFilterChip
      {...rest}
      tone={intent ? tones[intent] : undefined}
    />
  );
}
