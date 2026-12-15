import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { routes } from "@/lib/routes";

export default function sitemap(): MetadataRoute.Sitemap {
  const url = (path: string) => new URL(path, env.NEXT_PUBLIC_SITE_URL).toString();
  return [
    { url: url(routes.home), changeFrequency: "weekly", priority: 1 },
    { url: url(routes.pricing), changeFrequency: "monthly", priority: 0.8 },
    { url: url(routes.signUp), changeFrequency: "yearly", priority: 0.5 },
    ...(["privacidad", "terminos", "cookies", "aviso-legal"] as const).map((doc) => ({
      url: url(routes.legal(doc)),
      changeFrequency: "yearly" as const,
      priority: 0.2,
    })),
  ];
}
