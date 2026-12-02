import React, { createContext, useContext } from 'react';

/**
 * Desktop layout switch (Jom 1 Dec 2026): on the admin and self owner web shells the app's own screens (contracts,
 * signing, forms) show as desktop pages: sheets open as centred dialogs, documents in a large viewer, forms in columns.
 * Off everywhere else (phones, the agent web), so those keep the app layout unchanged.
 */
const DesktopLayoutContext = createContext(false);

export function DesktopLayoutProvider({ desktop, children }: { desktop: boolean; children: React.ReactNode }) {
  return <DesktopLayoutContext.Provider value={desktop}>{children}</DesktopLayoutContext.Provider>;
}

/** True inside a desktop shell (admin or self owner web). */
export function useDesktopLayout(): boolean {
  return useContext(DesktopLayoutContext);
}
