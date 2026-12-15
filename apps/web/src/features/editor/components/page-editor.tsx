"use client";

import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import type { BlockEditorProps } from "@/features/editor/components/block-editor";
import { EditorLoading } from "@/features/editor/components/editor-loading";
import { setSubpageHref, upsertSubpages } from "@/features/editor/subpage-store";
import type { SubpageInfo } from "@/features/editor/queries";

// BlockNote needs the DOM: it is loaded on the client only, in its own chunk.
const BlockEditor = dynamic(() => import("@/features/editor/components/block-editor"), {
  ssr: false,
  loading: EditorLoading,
});

type Props = BlockEditorProps & {
  /** False when the stored document does not match the editor schema. */
  readable: boolean;
  subpages: SubpageInfo[];
  /**
   * Path prefix of page links from this editor: the workspace route for members
   * (`/w/<slug>/p/`), the shared-page route for guests.
   */
  pageHrefPrefix: string;
};

export function PageEditor({ subpages, readable, pageHrefPrefix, ...props }: Props) {
  const t = useTranslations("editor");

  useEffect(() => {
    const href = (pageId: string) => `${pageHrefPrefix}${pageId}`;
    setSubpageHref(href);
    upsertSubpages(subpages.map((page) => ({ ...page, href: href(page.id) })));
  }, [subpages, pageHrefPrefix]);

  if (!readable) {
    // Never open (and overwrite) a document the editor cannot represent.
    return (
      <p role="alert" className="rounded-md border border-destructive/40 p-4 text-sm">
        {t("unreadable")}
      </p>
    );
  }
  return <BlockEditor {...props} />;
}
