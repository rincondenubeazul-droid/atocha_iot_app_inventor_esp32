"use client";

import type { StoredBlock } from "@repo/editor-schema";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { BlockEditorProps } from "@/features/editor/components/block-editor";
import { upsertSubpages } from "@/features/editor/subpage-store";
import type { SubpageInfo } from "@/features/editor/queries";
import { routes } from "@/lib/routes";

function EditorLoading() {
  const t = useTranslations("editor");
  return (
    <div className="grid gap-3 py-1">
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
      <Skeleton className="h-5 w-11/12" />
      <Skeleton className="h-5 w-9/12" />
      <Skeleton className="h-5 w-10/12" />
    </div>
  );
}

// BlockNote needs the DOM: it is loaded on the client only, in its own chunk.
const BlockEditor = dynamic(() => import("@/features/editor/components/block-editor"), {
  ssr: false,
  loading: EditorLoading,
});

type Props = Omit<BlockEditorProps, "initialBlocks"> & {
  initialBlocks: StoredBlock[] | null;
  subpages: SubpageInfo[];
};

export function PageEditor({ subpages, initialBlocks, ...props }: Props) {
  const t = useTranslations("editor");
  const { workspaceSlug } = props;

  useEffect(() => {
    upsertSubpages(
      subpages.map((page) => ({ ...page, href: routes.page(workspaceSlug, page.id) })),
    );
  }, [subpages, workspaceSlug]);

  if (!initialBlocks) {
    // Never open (and overwrite) a document the editor cannot represent.
    return (
      <p role="alert" className="rounded-md border border-destructive/40 p-4 text-sm">
        {t("unreadable")}
      </p>
    );
  }
  return <BlockEditor {...props} initialBlocks={initialBlocks} />;
}
