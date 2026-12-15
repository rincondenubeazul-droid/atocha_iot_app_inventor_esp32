import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { APP_NAME } from "@/lib/env";

const size = { width: 1200, height: 630 };

/**
 * Shared preview image for links to the site (`/api/og`, outside the locale
 * routing). Referenced explicitly by `marketingMetadata`, because a page that
 * sets its own `openGraph` drops the images of the file convention.
 */
export async function GET() {
  const t = await getTranslations({ locale: routing.defaultLocale, namespace: "marketing" });
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: "linear-gradient(135deg, #f7f6f2 0%, #dff0ee 100%)",
        color: "#262522",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <svg width="72" height="72" viewBox="0 0 32 32">
          <rect x="9" y="7" width="14" height="18" rx="3" fill="#1f7a7a" />
          <path
            d="M13 13h6M13 17h6M13 21h3.5"
            stroke="#fff"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <ellipse
            cx="16"
            cy="16"
            rx="14"
            ry="6"
            transform="rotate(-24 16 16)"
            fill="none"
            stroke="#1f7a7a"
            strokeOpacity="0.6"
            strokeWidth="1.6"
          />
          <circle cx="28.2" cy="9.8" r="2.2" fill="#1f7a7a" />
        </svg>
        <span style={{ fontSize: 44, fontWeight: 700 }}>{APP_NAME}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <span style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1, maxWidth: 950 }}>
          {t("headline")}
        </span>
        <span style={{ fontSize: 30, color: "#5c5a55" }}>{t("eyebrow")}</span>
      </div>
    </div>,
    {
      ...size,
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" },
    },
  );
}
