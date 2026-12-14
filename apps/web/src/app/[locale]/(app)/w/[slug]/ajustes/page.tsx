import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { DangerZone } from "@/features/workspaces/components/danger-zone";
import { GeneralSettingsForm } from "@/features/workspaces/components/general-settings-form";
import { InviteDialog } from "@/features/workspaces/components/invite-dialog";
import { MembersList } from "@/features/workspaces/components/members-list";
import { PlanUsage } from "@/features/workspaces/components/plan-usage";
import {
  getMembers,
  getPendingInvitations,
  getWorkspaceBySlug,
  getWorkspaceUsage,
} from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function SettingsPage({ params }: PageProps<"/[locale]/w/[slug]/ajustes">) {
  const t = await getTranslations("settings");
  return (
    <>
      <PageHeader>
        <span className="font-medium">{t("metaTitle")}</span>
      </PageHeader>
      <div className="mx-auto grid w-full max-w-3xl gap-10 px-6 py-12">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <Suspense fallback={<ContentSkeleton />}>
          <SettingsContent params={params} />
        </Suspense>
      </div>
    </>
  );
}

async function SettingsContent({
  params,
}: Pick<PageProps<"/[locale]/w/[slug]/ajustes">, "params">) {
  const { slug } = await params;
  const user = await requireAppUser(routes.settings(slug));
  const workspace = await getWorkspaceBySlug(slug);
  if (!workspace) notFound();

  const t = await getTranslations("settings");
  const isOwner = workspace.role === "owner";
  const isAdmin = isOwner || workspace.role === "admin";
  const [members, invitations, usage] = await Promise.all([
    getMembers(workspace.id),
    isAdmin ? getPendingInvitations(workspace.id) : Promise.resolve([]),
    getWorkspaceUsage(workspace.id),
  ]);

  return (
    <>
      <Section
        id="general"
        title={t("general")}
        description={isAdmin ? undefined : t("onlyAdmins")}
      >
        <GeneralSettingsForm workspace={workspace} canEdit={isAdmin} />
      </Section>

      <Section id="plan" title={t("planUsage")}>
        <PlanUsage usage={usage} />
      </Section>

      <Section
        id="members"
        title={t("members")}
        description={t("membersDescription")}
        action={
          isAdmin ? <InviteDialog workspaceId={workspace.id} canInviteAdmins={isOwner} /> : null
        }
      >
        <MembersList
          workspaceId={workspace.id}
          members={members}
          invitations={invitations}
          myRole={workspace.role}
          myUserId={user.id}
        />
      </Section>

      <Section id="danger" title={t("dangerZone")} tone="danger">
        <DangerZone workspace={workspace} isOwner={isOwner} />
      </Section>
    </>
  );
}

function Section({
  id,
  title,
  description,
  action,
  tone,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  action?: ReactNode;
  tone?: "danger";
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={
        tone === "danger" ? "grid gap-4 rounded-lg border border-destructive/40 p-4" : "grid gap-4"
      }
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2
            id={`${id}-title`}
            className={
              tone === "danger" ? "text-lg font-semibold text-destructive" : "text-lg font-semibold"
            }
          >
            {title}
          </h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
