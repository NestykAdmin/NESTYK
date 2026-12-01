// Map pieces for the guest web (room area map, search map, the cookie gate), without desktop.ts's agent screens:
// these files load no copy of every language, so the guest pages stay light (Mos 30 Nov 2026).
export { PublicRoomAreaMap, ROOM_AREA_RADIUS_METERS } from "./components/PublicRoomAreaMap";
export { MapConsentGate, useMapsConsent } from "./components/MapConsentGate";
export {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  Circle,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
  type MapCameraChangedEvent,
  type MapEvent,
  type MapMouseEvent,
} from "@vis.gl/react-google-maps";
