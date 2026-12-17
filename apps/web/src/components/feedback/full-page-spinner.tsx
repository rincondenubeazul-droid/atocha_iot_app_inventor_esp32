import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

export function FullPageSpinner() {
  const t = useTranslations("common");
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status">
      <Loader2Icon aria-hidden className="size-5 animate-spin text-muted-foreground" />
      <span className="sr-only">{t("loading")}</span>
    </div>
  );
}
