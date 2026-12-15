"use client";

import "@blocknote/shadcn/style.css";
import { filterSuggestionItems } from "@blocknote/core";
import * as locales from "@blocknote/core/locales";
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
import { isSafeHref, type StoredBlock } from "@repo/editor-schema";
import { DatabaseIcon, FileTextIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { createDatabaseAction } from "@/features/databases/actions";
import { getLatestContentAction, saveContentAction } from "@/features/editor/actions";
import { Autosaver } from "@/features/editor/autosave";
import { useEditorSession } from "@/features/editor/components/editor-session";
import {
  createEditorSchema,
  type EditorPartialBlock,
  toggleTaskShortcut,
} from "@/features/editor/components/editor-schema";
import { upsertSubpages } from "@/features/editor/subpage-store";
import { uploadImage } from "@/features/files/upload";
import { createPageAction } from "@/features/pages/actions";
import { routes } from "@/lib/routes";

export type BlockEditorProps = {
  pageId: string;
  workspaceId: string;
  workspaceSlug: string;
  initialBlocks: StoredBlock[];
  initialVersion: number;
  editable: boolean;
};

const toEditorBlocks = (blocks: StoredBlock[]) => blocks as unknown as EditorPartialBlock[];

/** BlockNote editor of a page, with autosave and version-conflict handling. */
export default function BlockEditor({
  pageId,
  workspaceId,
  workspaceSlug,
  initialBlocks,
  initialVersion,
  editable,
}: BlockEditorProps) {
  const t = useTranslations("editor");
  const locale = useLocale();
  const message = useMessage();
  const { resolvedTheme } = useTheme();
  const { saveState, setSaveState, setHandle } = useEditorSession();
  const [schema] = useState(() => createEditorSchema({ task: t("task") }));

  const editor = useCreateBlockNote({
    schema,
    extensions: [toggleTaskShortcut],
    domAttributes: { editor: { "aria-label": t("contentLabel") } },
    dictionary: locales[locale as keyof typeof locales] ?? locales.es,
    initialContent: initialBlocks.length > 0 ? toEditorBlocks(initialBlocks) : undefined,
    // Same rule as the server: http(s), mailto, app paths and anchors only.
    links: { isValidLink: isSafeHref },
    uploadFile: async (file) => {
      const result = await uploadImage(pageId, file);
      if (!result.ok) {
        toast.error(message(result.error));
        throw new Error(result.error);
      }
      return result.data;
    },
  });

  const [autosaver] = useState(
    () =>
      new Autosaver(initialVersion, {
        getDocument: () => editor.document,
        persist: (baseVersion, blocks) => saveContentAction({ pageId, baseVersion, blocks }),
        onStateChange: setSaveState,
        onError: () => {},
      }),
  );

  useEffect(() => {
    autosaver.setCallbacks({
      getDocument: () => editor.document,
      persist: (baseVersion, blocks) => saveContentAction({ pageId, baseVersion, blocks }),
      onStateChange: setSaveState,
      onError: (error) => toast.error(message(error)),
    });
  }, [autosaver, editor, pageId, setSaveState, message]);

  // Save when the tab is hidden or the page is left; warn before closing with pending edits.
  useEffect(() => {
    const flush = () => void autosaver.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!autosaver.dirty && !autosaver.busy) return;
      flush();
      event.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush();
    };
  }, [autosaver]);

  useEffect(() => {
    setHandle({
      saveNow: () => void autosaver.flush(),
      toMarkdown: () => editor.blocksToMarkdownLossy(editor.document),
    });
    return () => setHandle(null);
  }, [autosaver, editor, setHandle]);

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
        { id, title: "", icon: null, kind, archived: false, href: routes.page(workspaceSlug, id) },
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
    [editor, message, pageId, workspaceId, workspaceSlug],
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

  const [resolving, setResolving] = useState(false);
  const resolveConflict = async (keep: "stored" | "mine") => {
    setResolving(true);
    const latest = await getLatestContentAction({ pageId });
    setResolving(false);
    if (!latest.ok) {
      toast.error(message(latest.error));
      return;
    }
    if (keep === "mine") {
      await autosaver.overwrite(latest.data.version);
      return;
    }
    if (!latest.data.blocks) {
      toast.error(message("errors.invalid_content"));
      return;
    }
    const blocks: EditorPartialBlock[] =
      latest.data.blocks.length > 0 ? toEditorBlocks(latest.data.blocks) : [{ type: "paragraph" }];
    editor.replaceBlocks(editor.document, blocks);
    autosaver.acceptRemote(latest.data.version);
  };

  return (
    <div className="grid gap-3">
      {saveState === "conflict" ? (
        <div
          role="alert"
          className="grid gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <p className="font-medium">{t("conflict.title")}</p>
          <p className="text-muted-foreground">{t("conflict.description")}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={resolving}
              onClick={() => void resolveConflict("stored")}
            >
              {t("conflict.loadLatest")}
            </Button>
            <Button size="sm" disabled={resolving} onClick={() => void resolveConflict("mine")}>
              {t("conflict.keepMine")}
            </Button>
          </div>
        </div>
      ) : null}
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme={resolvedTheme === "dark" ? "dark" : "light"}
        onChange={() => autosaver.change()}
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
