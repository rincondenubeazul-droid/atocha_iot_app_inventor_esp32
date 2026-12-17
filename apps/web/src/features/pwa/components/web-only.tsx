"use client";

import { type ReactNode, useSyncExternalStore } from "react";
import { isAndroidApp } from "../android-app";

const noop = () => () => {};

/**
 * Renders `children` on the web and `inApp` inside the Android app. Nothing is rendered on
 * the server or before hydration, so the app never shows the web-only content, not even briefly.
 */
export function WebOnly({ children, inApp }: { children: ReactNode; inApp: ReactNode }) {
  const platform = useSyncExternalStore(
    noop,
    () => (isAndroidApp() ? "app" : "web"),
    () => null,
  );
  if (platform === null) return null;
  return platform === "app" ? inApp : children;
}
