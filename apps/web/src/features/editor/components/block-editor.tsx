"use client";

import "@blocknote/shadcn/style.css";
import { filterSuggestionItems } from "@blocknote/core";
import * as locales from "@blocknote/core/locales";
import { withCollaboration } from "@blocknote/core/yjs";
import {
  type DefaultReactSuggestionItem,
  type FilePanelProps,
  FilePanelController,
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  SuggestionMenuController,
  UploadTab,
  useComponentsContext,
  useCreateBlockNote,
  useDictionary,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { isSafeHref } from "@repo/editor-schema";
import { DatabaseIcon, FileTextIcon, ListCollapseIcon, PenLineIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { AiResultPanel, AiToolbarMenu, useEditorAi } from "@/features/ai/components/editor-ai";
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
  /** AI writing actions are available (configured, and the user is a workspace member). */
  ai: boolean;
  /** Page title when it opened, for "continue writing". */
  title: string;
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
  ai,
  title,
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

  const assistant = useEditorAi(editor, pageId, title);
  const runAi = assistant.run;
  const tAi = useTranslations("ai.slash");
  const aiItems = useMemo<DefaultReactSuggestionItem[]>(
    () =>
      ai
        ? [
            {
              title: tAi("continue"),
              subtext: tAi("continueHint"),
              aliases: tAi("continueAliases").split(","),
              group: tAi("group"),
              icon: <PenLineIcon size={18} aria-hidden />,
              onItemClick: () => void runAi({ action: "continue" }),
            },
            {
              title: tAi("summarize"),
              subtext: tAi("summarizeHint"),
              aliases: tAi("summarizeAliases").split(","),
              group: tAi("group"),
              icon: <ListCollapseIcon size={18} aria-hidden />,
              onItemClick: () => void runAi({ action: "summarize", scope: "page" }),
            },
          ]
        : [],
    [ai, tAi, runAi],
  );

  const getSlashItems = useCallback(
    async (query: string) =>
      filterSuggestionItems(
        [...getDefaultReactSlashMenuItems(editor), ...pageItems, ...aiItems],
        query,
      ),
    [editor, pageItems, aiItems],
  );

  const Toolbar = useCallback(
    () => (
      <FormattingToolbar>
        {ai ? <AiToolbarMenu key="ai" onRun={(request) => void runAi(request)} /> : null}
        {getFormattingToolbarItems()}
      </FormattingToolbar>
    ),
    [ai, runAi],
  );

  return (
    <div className="grid gap-3">
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme={resolvedTheme === "dark" ? "dark" : "light"}
        slashMenu={false}
        filePanel={false}
        formattingToolbar={false}
        className="orbi-editor md:-mx-[54px]"
      >
        <SuggestionMenuController triggerCharacter="/" getItems={getSlashItems} />
        <FilePanelController filePanel={ImageUploadPanel} />
        <FormattingToolbarController formattingToolbar={Toolbar} />
      </BlockNoteView>
      {assistant.state ? (
        <AiResultPanel
          pageId={pageId}
          state={assistant.state}
          onApply={assistant.apply}
          onStop={assistant.stop}
          onDiscard={assistant.discard}
          onRetry={assistant.retry}
        />
      ) : null}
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
