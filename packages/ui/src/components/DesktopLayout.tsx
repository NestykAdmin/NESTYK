import React, { createContext, useContext } from 'react';

/**
 * Desktop layout switch (Jom 1 Dec 2026): on the admin, self owner and agent web shells (agent from 8 Dec 2026) the
 * app's own screens (contracts, signing, forms) show as desktop pages: sheets open as centred dialogs, documents in a
 * large viewer, forms in columns. Off everywhere else (phones), so those keep the app layout unchanged. The agent's
 * contract documents turn it off again around themselves (AgentTenantsScreen `legacyDocuments`).
 */
const DesktopLayoutContext = createContext(false);

export function DesktopLayoutProvider({ desktop, children }: { desktop: boolean; children: React.ReactNode }) {
  return <DesktopLayoutContext.Provider value={desktop}>{children}</DesktopLayoutContext.Provider>;
}

/** True inside a desktop shell (admin, self owner or agent web). */
export function useDesktopLayout(): boolean {
  return useContext(DesktopLayoutContext);
}
