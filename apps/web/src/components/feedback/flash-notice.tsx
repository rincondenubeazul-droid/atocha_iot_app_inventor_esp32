"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";
import { usePathname, useRouter } from "@/i18n/navigation";

// One-off notices passed through a redirect as `?aviso=<code>`.
const NOTICES = {
  contrasena: "auth.passwordUpdated",
  eliminado: "settings.deleted",
  salida: "settings.left",
} as const;

export function FlashNotice() {
  const t = useTranslations();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const code = params.get("aviso");

  useEffect(() => {
    if (!code) return;
    if (code in NOTICES) toast.success(t(NOTICES[code as keyof typeof NOTICES]));
    const rest = new URLSearchParams(params);
    rest.delete("aviso");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [code, params, pathname, router, t]);

  return null;
}
