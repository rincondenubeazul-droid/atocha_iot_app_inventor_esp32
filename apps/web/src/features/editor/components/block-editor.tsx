"use client";

import "@blocknote/shadcn/style.css";
import { filterSuggestionItems } from "@blocknote/core";
import * as locales from "@blocknote/core/locales";
import { withCollaboration } from "@blocknote/core/yjs";
import {
  type DefaultReactSuggestionItem,
  type FilePanelProps,
  FilePanelController,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  UploadTab,
  useComponentsContext,
  useCreateBlockNote,
  useDictionary,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { isSafeHref } from "@repo/editor-schema";
import { DatabaseIcon, FileTextIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import type { CollabSession } from "@/features/collab/session";
import { createDatabaseAction } from "@/features/databases/actions";
import { EditorLoading } from "@/features/editor/components/editor-loading";
import {
  useCollabSession,
  useCollabSnapshot,
  useEditorSession,
} from "@/features/editor/components/editor-session";
import {
  createEditorSchema,
  type EditorPartialBlock,
  paragraphBelowBlock,
  toggleTaskShortcut,
} from "@/features/editor/components/editor-schema";
import { upsertSubpages } from "@/features/editor/subpage-store";
import { uploadImage } from "@/features/files/upload";
import { createPageAction } from "@/features/pages/actions";

export type BlockEditorProps = {
  pageId: string;
  workspaceId: string;
  /**
   * Path prefix of page links from this editor: the workspace route for members
   * (`/w/<slug>/p/`), the shared-page route for guests (`/p/`).
   */
  pageHrefPrefix: string;
  /** The user may edit (the server may still open the document read-only). */
  editable: boolean;
};

/**
 * Opens the page's collaboration session and shows the editor once the
 * document has loaded from the server.
 */
export default function BlockEditor(props: BlockEditorProps) {
  const t = useTranslations("editor");
  const { holder } = useEditorSession();
  useEffect(() => {
    holder.open();
    return () => holder.close();
  }, [holder]);
  const session = useCollabSession();
  const snapshot = useCollabSnapshot(session);

  if (snapshot?.status === "denied") {
    return (
      <p role="alert" className="rounded-md border border-destructive/40 p-4 text-sm">
        {t("collab.denied")}
      </p>
    );
  }
  if (!session || !snapshot?.synced) return <EditorLoading />;
  return (
    <CollaborativeEditor
      key={session.id}
      {...props}
      session={session}
      editable={props.editable && !snapshot.readOnly}
    />
  );
}

/** BlockNote bound to the shared Yjs document, with cursors and presence. */
function CollaborativeEditor({
  pageId,
  workspaceId,
  pageHrefPrefix,
  editable,
  session,
}: BlockEditorProps & { session: CollabSession }) {
  const t = useTranslations("editor");
  const locale = useLocale();
  const message = useMessage();
  const { resolvedTheme } = useTheme();
  const { setHandle } = useEditorSession();
  const [schema] = useState(() => createEditorSchema({ task: t("task") }));

  const editor = useCreateBlockNote(
    withCollaboration({
      schema,
      extensions: [toggleTaskShortcut, paragraphBelowBlock],
      domAttributes: { editor: { "aria-label": t("contentLabel") } },
      dictionary: locales[locale as keyof typeof locales] ?? locales.es,
      // Same rule as the server: http(s), mailto, app paths and anchors only.
      links: { isValidLink: isSafeHref },
      uploadFile: async (file: File) => {
        const result = await uploadImage(pageId, file);
        if (!result.ok) {
          toast.error(message(result.error));
          throw new Error(result.error);
        }
        return result.data;
      },
      collaboration: {
        provider: { awareness: session.provider.awareness ?? undefined },
        fragment: session.fragment,
        user: session.cursorUser,
        showCursorLabels: "activity",
      },
    }),
  );

  // Warn before closing the tab while edits may not have reached the server.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (session.hasPendingChanges) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [session]);

  useEffect(() => {
    setHandle({ toMarkdown: () => editor.blocksToMarkdownLossy(editor.document) });
    return () => setHandle(null);
  }, [editor, setHandle]);

  const insertSubpage = useCallback(
    async (kind: "page" | "database") => {
      // The block where "/" was typed; the menu has already removed the query text.
      const anchorId = editor.getTextCursorPosition().block.id;
      const location = { kind: "child", parentId: pageId } as const;
      const result =
        kind === "database"
          ? await createDatabaseAction({ workspaceId, location })
          : await createPageAction({ workspaceId, location });
      if (!result.ok) {
        toast.error(message(result.error));
        return;
      }
      const id = result.data.id;
      upsertSubpages([
        { id, title: "", icon: null, kind, archived: false, href: `${pageHrefPrefix}${id}` },
      ]);
      const block: EditorPartialBlock = { type: "subpage", props: { pageId: id } };
      const anchor = editor.getBlock(anchorId);
      if (anchor?.type === "paragraph" && anchor.content.length === 0) {
        editor.replaceBlocks([anchor], [block]);
      } else {
        const reference = anchor ?? editor.document.at(-1);
        if (reference) editor.insertBlocks([block], reference, "after");
      }
    },
    [editor, message, pageId, workspaceId, pageHrefPrefix],
  );

  const pageItems = useMemo<DefaultReactSuggestionItem[]>(
    () => [
      {
        title: t("slash.subpage"),
        subtext: t("slash.subpageHint"),
        aliases: t("slash.subpageAliases").split(","),
        group: t("slash.group"),
        icon: <FileTextIcon size={18} aria-hidden />,
        onItemClick: () => void insertSubpage("page"),
      },
      {
        title: t("slash.database"),
        subtext: t("slash.databaseHint"),
        aliases: t("slash.databaseAliases").split(","),
        group: t("slash.group"),
        icon: <DatabaseIcon size={18} aria-hidden />,
        onItemClick: () => void insertSubpage("database"),
      },
    ],
    [t, insertSubpage],
  );

  const getSlashItems = useCallback(
    async (query: string) =>
      filterSuggestionItems([...getDefaultReactSlashMenuItems(editor), ...pageItems], query),
    [editor, pageItems],
  );

  return (
    <div className="grid gap-3">
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme={resolvedTheme === "dark" ? "dark" : "light"}
        slashMenu={false}
        filePanel={false}
        className="orbi-editor md:-mx-[54px]"
      >
        <SuggestionMenuController triggerCharacter="/" getItems={getSlashItems} />
        <FilePanelController filePanel={ImageUploadPanel} />
      </BlockNoteView>
    </div>
  );
}

/**
 * File panel with the upload tab only: images must live in the workspace's
 * storage (no external URLs, which could track readers).
 */
function ImageUploadPanel({ blockId }: FilePanelProps) {
  const Components = useComponentsContext();
  const dictionary = useDictionary();
  const [loading, setLoading] = useState(false);
  if (!Components) return null;
  const name = dictionary.file_panel.upload.title;
  return (
    <Components.FilePanel.Root
      className="bn-panel"
      tabs={[{ name, tabPanel: <UploadTab blockId={blockId} setLoading={setLoading} /> }]}
      openTab={name}
      defaultOpenTab={name}
      setOpenTab={() => {}}
      loading={loading}
    />
  );
}
