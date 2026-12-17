import type { Metadata } from "next";
import { APP_NAME } from "@/lib/env";

const OG_IMAGE = "/api/og";

/** Canonical URL, Open Graph and Twitter card for an indexable marketing page. */
export function marketingMetadata({
  path,
  title,
  description,
}: {
  path: string;
  title?: string;
  description: string;
}): Metadata {
  const fullTitle = title ? `${title} · ${APP_NAME}` : APP_NAME;
  return {
    ...(title ? { title } : { title: { absolute: APP_NAME } }),
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: APP_NAME,
      locale: "es_ES",
      url: path,
      title: fullTitle,
      description,
      images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: APP_NAME }],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [OG_IMAGE] },
  };
}
