import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Providers } from "@/components/providers/providers";
import { CONSENT_DECIDED_SCRIPT } from "@/features/consent/consent";
import { ANDROID_APP_SCRIPT } from "@/features/pwa/android-app";
import { routing } from "@/i18n/routing";
import { APP_NAME, env } from "@/lib/env";
import "../globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");
  return {
    metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: t("description"),
    applicationName: APP_NAME,
    icons: { apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  // The on-screen keyboard resizes the page, so the editor's floating menus stay visible.
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfa" },
    { media: "(prefers-color-scheme: dark)", color: "#1f1e1c" },
  ],
};

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: CONSENT_DECIDED_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: ANDROID_APP_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <NextIntlClientProvider>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
