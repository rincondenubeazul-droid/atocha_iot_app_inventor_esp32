import { WifiOffIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { AuthCard } from "@/features/auth/components/auth-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("offline");
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * Cached by the service worker (`public/sw.js`) and shown when a navigation fails.
 * It may load without JavaScript, so retrying is a plain GET form to the current address.
 */
export default async function OfflinePage() {
  const t = await getTranslations("offline");
  return (
    <AuthCard
      title={
        <span className="flex items-center gap-2">
          <WifiOffIcon aria-hidden className="size-5 text-primary" />
          {t("title")}
        </span>
      }
    >
      <div className="grid gap-4 text-sm">
        <p>{t("body")}</p>
        <form method="get">
          <button type="submit" className={buttonVariants({ className: "w-full" })}>
            {t("retry")}
          </button>
        </form>
      </div>
    </AuthCard>
  );
}
