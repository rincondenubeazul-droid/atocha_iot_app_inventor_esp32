import { parseCover } from "@repo/editor-schema";
import { uuidSchema } from "@repo/shared";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { COVER_PRESET_CLASSES } from "@/features/editor/cover-presets";
import { PageIcon } from "@/features/pages/components/page-icon";
import { StaticBlocks } from "@/features/public-page/components/static-blocks";
import { ReportDialog } from "@/features/reports/components/report-dialog";
import { getPublishedPage, type PublishedPage } from "@/features/public-page/queries";
import { shareTokenSchema } from "@/features/public-page/schemas";
import { RedeemLinkForm } from "@/features/sharing/components/redeem-link-form";
import { Link } from "@/i18n/navigation";
import { requireAppUser } from "@/lib/auth";
import { APP_NAME } from "@/lib/env";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";
import { cn } from "@/lib/utils";

type Props = PageProps<"/[locale]/s/[token]">;

async function load({ params, searchParams }: Props) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  if (!shareTokenSchema.safeParse(token).success) return { token: null, page: null };
  const requested = firstParam(query, "p");
  const pageId = requested && uuidSchema.safeParse(requested).success ? requested : null;
  return { token, page: await getPublishedPage(token, pageId) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const [{ page }, t] = await Promise.all([load(props), getTranslations()]);
  return {
    title: page ? page.title.trim() || t("common.untitled") : t("publicPage.invite.metaTitle"),
    // Published pages are for people with the link: search engines do not index them.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/**
 * Share links: a page published on the web is shown to anyone with the link,
 * without the editor; an invite link asks the signed-in user to confirm before
 * granting the access (never on a plain GET).
 */
export default function ShareLinkPage(props: Props) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ShareLinkContent {...props} />
    </Suspense>
  );
}

async function ShareLinkContent(props: Props) {
  const { token, page } = await load(props);
  if (!token) notFound();
  if (page) return <PublishedView token={token} page={page} />;

  await requireAppUser(routes.shareLink(token));
  const t = await getTranslations("publicPage.invite");
  return (
    <div className="flex justify-center px-4 py-16">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <RedeemLinkForm token={token} />
        </CardContent>
      </Card>
    </div>
  );
}

async function PublishedView({ token, page }: { token: string; page: PublishedPage }) {
  const [t, format] = await Promise.all([getTranslations(), getFormatter()]);
  const untitled = t("common.untitled");
  const href = (pageId: string) =>
    pageId === page.rootId
      ? routes.shareLink(token)
      : `${routes.shareLink(token)}?p=${encodeURIComponent(pageId)}`;
  const fileHref = (fileId: string) => `/api/files/${fileId}?s=${encodeURIComponent(token)}`;
  const children = new Map(page.children.map((child) => [child.id, child]));
  const cover = parseCover(page.cover);

  return (
    <article className="pb-16">
      {cover ? (
        <div className="h-40 w-full overflow-hidden bg-muted md:h-56">
          {cover.kind === "file" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileHref(cover.fileId)} alt="" className="size-full object-cover" />
          ) : (
            <div aria-hidden className={cn("size-full", COVER_PRESET_CLASSES[cover.preset])} />
          )}
        </div>
      ) : null}
      <div className="mx-auto w-full max-w-3xl px-6 pt-10">
        {page.ancestors.length > 0 ? (
          <nav aria-label={t("page.breadcrumbs")} className="mb-6 text-sm text-muted-foreground">
            <ol className="flex flex-wrap items-center gap-1">
              {page.ancestors.map((ancestor) => (
                <Fragment key={ancestor.id}>
                  <li>
                    <a href={href(ancestor.id)} className="hover:text-foreground hover:underline">
                      {ancestor.title.trim() || untitled}
                    </a>
                  </li>
                  <li aria-hidden>/</li>
                </Fragment>
              ))}
              <li aria-current="page" className="text-foreground">
                {page.title.trim() || untitled}
              </li>
            </ol>
          </nav>
        ) : null}
        {page.icon ? (
          <p aria-hidden className="mb-2 text-5xl leading-none">
            {page.icon}
          </p>
        ) : null}
        <h1 className="text-4xl font-bold tracking-tight">{page.title.trim() || untitled}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("publicPage.updated", {
            date: format.dateTime(new Date(page.updatedAt), { dateStyle: "long" }),
          })}
        </p>
        <div className="mt-8">
          {page.blocks === null ? (
            <p role="alert" className="rounded-md border p-4 text-sm">
              {t("publicPage.unreadable")}
            </p>
          ) : (
            <StaticBlocks
              blocks={page.blocks}
              ctx={{
                fileHref,
                subpage: (id) => {
                  const child = children.get(id);
                  return child ? { href: href(id), title: child.title, kind: child.kind } : null;
                },
                labels: {
                  done: t("publicPage.done"),
                  pending: t("publicPage.pending"),
                  untitled,
                },
              }}
            />
          )}
        </div>
        {page.kind === "database" && page.children.length > 0 ? (
          <section aria-labelledby="public-rows" className="mt-8">
            <h2 id="public-rows" className="mb-2 text-lg font-semibold">
              {t("publicPage.rows")}
            </h2>
            <ul className="divide-y rounded-md border">
              {page.children.map((row) => (
                <li key={row.id}>
                  <a
                    href={href(row.id)}
                    className="flex items-center gap-2 px-4 py-2 hover:bg-muted"
                  >
                    <PageIcon icon={row.icon} kind={row.kind} />
                    {row.title.trim() || untitled}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <aside className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t pt-6 text-sm text-muted-foreground">
          <div className="grid gap-1">
            <p>{t("publicPage.madeWith", { appName: APP_NAME })}</p>
            <ReportDialog
              variant="link"
              className="justify-self-start text-xs"
              target={{
                kind: "published_page",
                token,
                pageId: page.id === page.rootId ? undefined : page.id,
              }}
            />
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href={routes.signUp}>{t("publicPage.cta")}</Link>
          </Button>
        </aside>
      </div>
    </article>
  );
}
