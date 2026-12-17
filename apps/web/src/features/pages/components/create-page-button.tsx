"use client";

import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { createPageAction } from "@/features/pages/actions";
import { useRouter } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

export function CreatePageButton({
  workspaceId,
  workspaceSlug,
}: {
  workspaceId: string;
  workspaceSlug: string;
}) {
  const t = useTranslations("workspace");
  const message = useMessage();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await createPageAction({
            workspaceId,
            location: { kind: "root", section: "workspace" },
          });
          if (!result.ok) toast.error(message(result.error));
          else router.push(routes.page(workspaceSlug, result.data.id));
        })
      }
    >
      <PlusIcon aria-hidden />
      {t("createFirstPage")}
    </Button>
  );
}
