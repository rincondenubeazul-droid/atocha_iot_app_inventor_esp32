import type { MetadataRoute } from "next";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { APP_NAME } from "@/lib/env";
import { routes } from "@/lib/routes";

/**
 * Web app manifest: makes the app installable and is the source of the Android app (TWA).
 * The Android app opens `routes.workspaces` with `?app=android` (see `apps/android`).
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getTranslations({ locale: routing.defaultLocale, namespace: "metadata" });
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: t("description"),
    lang: routing.defaultLocale,
    dir: "ltr",
    start_url: routes.workspaces,
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#fcfcfa",
    theme_color: "#fcfcfa",
    categories: ["productivity", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
