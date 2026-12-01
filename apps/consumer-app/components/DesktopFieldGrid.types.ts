import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export type DesktopFieldGridProps = {
  children: ReactNode;
  /** Keep the existing view with this style when the desktop layout is off. */
  legacyStyle?: StyleProp<ViewStyle>;
};

export type DesktopGridFieldProps = DesktopFieldGridProps & {
  full?: boolean;
  /** Keep the following pair together when the preceding row has an odd field. */
  startRow?: boolean;
};
