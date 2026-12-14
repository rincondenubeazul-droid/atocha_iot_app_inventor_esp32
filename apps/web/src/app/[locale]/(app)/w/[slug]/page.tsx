import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { CreatePageButton } from "@/features/pages/components/create-page-button";
import { PageIcon } from "@/features/pages/components/page-icon";
import { getRecentPages } from "@/features/pages/queries";
import { getWorkspaceBySlug } from "@/features/workspaces/queries";
import { Link } from "@/i18n/navigation";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("workspace");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default function WorkspaceHomePage({ params }: PageProps<"/[locale]/w/[slug]">) {
  return (
    <>
      <PageHeader />
      <Suspense fallback={<ContentSkeleton />}>
        <HomeContent params={params} />
      </Suspense>
    </>
  );
}

async function HomeContent({ params }: Pick<PageProps<"/[locale]/w/[slug]">, "params">) {
  const { slug } = await params;
  await requireAppUser(routes.workspace(slug));
  const workspace = await getWorkspaceBySlug(slug);
  if (!workspace) notFound();
  const [recent, t, format] = await Promise.all([
    getRecentPages(workspace.id),
    getTranslations(),
    getFormatter(),
  ]);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-8 px-6 py-12">
      <div className="grid gap-2">
        <h1 className="text-3xl font-bold tracking-tight">
          {t("workspace.homeTitle", { name: workspace.name })}
        </h1>
        <p className="text-muted-foreground">{t("workspace.homeDescription")}</p>
      </div>
      <section aria-labelledby="recent-pages" className="grid gap-3">
        <h2 id="recent-pages" className="text-sm font-medium text-muted-foreground">
          {t("workspace.recentPages")}
        </h2>
        {recent.length > 0 ? (
          <ul className="grid gap-1">
            {recent.map((page) => (
              <li key={page.id}>
                <Link
                  href={routes.page(workspace.slug, page.id)}
                  className="flex items-center gap-3 rounded-md px-2 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <PageIcon icon={page.icon} />
                  <span className="truncate">{page.title.trim() || t("common.untitled")}</span>
                  <time
                    dateTime={page.updatedAt}
                    className="ml-auto shrink-0 text-xs text-muted-foreground"
                  >
                    {format.relativeTime(new Date(page.updatedAt))}
                  </time>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid justify-items-start gap-3">
            <p className="text-sm text-muted-foreground">{t("workspace.noPagesYet")}</p>
            <CreatePageButton workspaceId={workspace.id} workspaceSlug={workspace.slug} />
          </div>
        )}
      </section>
    </div>
  );
}
