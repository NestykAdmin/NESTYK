import React, { createContext, useContext } from "react";
import { C4_INTENT_TONES, STATUS_INTENT_TONES, type StatusIntent, type StatusIntentTone } from "./statusIntent";

/**
 * Which status colours badges, filter chips and calendar dots use.
 * "app" = colour system v1.2, the same as the mobile app (default) · "c4" = design C4 (agent web, Mos 8 Dec 2026).
 * The agent shell (AgentWorkspace.web.tsx) sets "c4" for the agent role only, so the mobile app and admin /
 * self_owner pages keep "app".
 */
export type StatusPalette = "app" | "c4";

const StatusPaletteContext = createContext<StatusPalette>("app");

export function StatusPaletteProvider({ value, children }: { value: StatusPalette; children?: React.ReactNode }) {
  return <StatusPaletteContext.Provider value={value}>{children}</StatusPaletteContext.Provider>;
}

/** The palette in force, for pages that swap a shared app badge for the web one (agent leads). */
export function useStatusPalette(): StatusPalette {
  return useContext(StatusPaletteContext);
}

/** The tone table of the palette in force. */
export function useIntentTones(): Record<StatusIntent, StatusIntentTone> {
  return useContext(StatusPaletteContext) === "c4" ? C4_INTENT_TONES : STATUS_INTENT_TONES;
}
