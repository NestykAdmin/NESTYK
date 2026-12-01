import { getTranslations } from '@nestyk/i18n/src/translations';
import type { SupportedLocale, TranslationSchema } from '@nestyk/i18n';

/**
 * The copy a guest page needs in the browser (Mos 30 Nov 2026): the guest copy of the page's own language and the few
 * other keys the account menu and role switcher read. The server builds it (getTranslations holds every language of
 * the whole system) and hands it to GuestLocaleProvider, so the browser never loads the rest.
 * Add a key here when guest client code needs one: GuestClientCopy is the type useLocale() gives, so tsc points out
 * any key that is not passed.
 */
export interface GuestClientCopy {
  guest: TranslationSchema['guest'];
  roles: TranslationSchema['roles'];
  mobile: { profile: Pick<TranslationSchema['mobile']['profile'], 'role' | 'roleDescriptions'> };
  agent: {
    dashboard: Pick<TranslationSchema['agent']['dashboard'], 'webWorkspace'>;
    /** Read by feature-listing's PublicRoomAreaMap (room page map). */
    createRoom: Pick<TranslationSchema['agent']['createRoom'], 'mapUnavailable'>;
  };
  webSession: Pick<TranslationSchema['webSession'], 'otherSite'>;
  /** Read by PublicRoomAreaMap. */
  common: Pick<TranslationSchema['common'], 'loading'>;
  /** Read by feature-listing's MapConsentGate (room and search maps). */
  legal: Pick<TranslationSchema['legal'], 'cookieNotice'>;
}

export function guestClientCopy(locale: SupportedLocale): GuestClientCopy {
  const all = getTranslations(locale);
  return {
    guest: all.guest,
    roles: all.roles,
    mobile: { profile: { role: all.mobile.profile.role, roleDescriptions: all.mobile.profile.roleDescriptions } },
    agent: { dashboard: { webWorkspace: all.agent.dashboard.webWorkspace }, createRoom: { mapUnavailable: all.agent.createRoom.mapUnavailable } },
    webSession: { otherSite: all.webSession.otherSite },
    common: { loading: all.common.loading },
    legal: { cookieNotice: all.legal.cookieNotice },
  };
}
