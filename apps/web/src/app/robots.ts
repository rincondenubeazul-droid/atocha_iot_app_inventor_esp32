import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

/** Only the marketing and legal pages are for search engines. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/auth/",
        "/w",
        "/p/",
        "/s/",
        "/compartido",
        "/cuenta",
        "/invitacion/",
        "/onboarding",
        "/aceptar-condiciones",
        "/sin-conexion",
      ],
    },
    sitemap: new URL("/sitemap.xml", env.NEXT_PUBLIC_SITE_URL).toString(),
  };
}
