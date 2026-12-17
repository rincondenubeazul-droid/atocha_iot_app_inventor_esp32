import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { PageIcon } from "@/features/pages/components/page-icon";
import { getSharedWithMe } from "@/features/sharing/queries";
import { Link } from "@/i18n/navigation";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shared");
  return { title: t("title"), robots: { index: false } };
}

/** Pages other people shared with the user, outside the user's own workspaces. */
export default async function SharedWithMePage() {
  const t = await getTranslations("shared");
  return (
    <>
      <PageHeader>
        <h1 className="truncate font-medium">{t("title")}</h1>
      </PageHeader>
      <div className="mx-auto w-full max-w-3xl px-6 py-10">
        <p className="text-muted-foreground">{t("description")}</p>
        <Suspense fallback={<ContentSkeleton />}>
          <SharedList />
        </Suspense>
      </div>
    </>
  );
}

async function SharedList() {
  await requireAppUser(routes.sharedWithMe);
  const [t, pages] = await Promise.all([getTranslations(), getSharedWithMe()]);
  if (pages.length === 0) {
    return <p className="mt-8 rounded-md border p-6 text-center">{t("shared.empty")}</p>;
  }
  return (
    <ul className="mt-6 divide-y rounded-md border">
      {pages.map((page) => (
        <li key={page.id}>
          <Link
            href={routes.sharedPage(page.id)}
            className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <PageIcon icon={page.icon} kind={page.kind} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {page.title.trim() || t("common.untitled")}
              </span>
              <span className="block truncate text-sm text-muted-foreground">
                {t("shared.inWorkspace", { workspace: page.workspaceName })}
              </span>
            </span>
            <span className="shrink-0 text-sm text-muted-foreground">
              {t(`shared.access.${page.access}`)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
