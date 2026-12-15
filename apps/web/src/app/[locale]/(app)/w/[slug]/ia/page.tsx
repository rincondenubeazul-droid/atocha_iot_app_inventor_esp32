import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { AiChat } from "@/features/ai/components/ai-chat";
import { aiMode } from "@/features/ai/provider";
import { getConversations } from "@/features/ai/queries";
import { getWorkspaceBySlug } from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

type Props = PageProps<"/[locale]/w/[slug]/ia">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("aiChat");
  return { title: t("title"), robots: { index: false } };
}

export default async function AiChatPage({ params }: Props) {
  const t = await getTranslations("aiChat");
  return (
    <>
      <PageHeader>
        <span className="font-medium">{t("title")}</span>
      </PageHeader>
      <Suspense fallback={<ContentSkeleton />}>
        <ChatContent params={params} />
      </Suspense>
    </>
  );
}

async function ChatContent({ params }: Pick<Props, "params">) {
  const { slug } = await params;
  await requireAppUser(routes.ai(slug));
  const workspace = await getWorkspaceBySlug(slug);
  if (!workspace) notFound();
  const conversations = await getConversations(workspace.id);
  return (
    <AiChat
      workspaceId={workspace.id}
      workspaceSlug={workspace.slug}
      initialConversations={conversations}
      available={aiMode() !== null}
    />
  );
}
