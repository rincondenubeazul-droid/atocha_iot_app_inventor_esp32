"use client";

import { useBlockNoteEditor, useComponentsContext, usePortalElement } from "@blocknote/react";
import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { streamAi } from "@/features/ai/client";
import { ReportDialog } from "@/features/reports/components/report-dialog";
import { AiMarkdown } from "@/features/ai/components/markdown";
import { INLINE_MAX_CHARS, REWRITE_STYLES, type RewriteStyle } from "@/features/ai/schemas";
import type {
  EditorBlock,
  EditorInstance,
  EditorPartialBlock,
} from "@/features/editor/components/editor-schema";

export type AiRequest =
  | { action: "rewrite"; style: RewriteStyle }
  | { action: "summarize"; scope: "selection" | "page" }
  | { action: "continue" };

type Running = {
  request: AiRequest;
  /** Blocks the result replaces, or goes below. */
  targetIds: string[];
  text: string;
  credits: number | null;
  error: string | null;
  status: "running" | "done" | "error";
};

function selectedBlocks(editor: EditorInstance): EditorBlock[] {
  return editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
}

/** Top-level blocks up to the one that holds the cursor. */
function blocksBeforeCursor(editor: EditorInstance): EditorBlock[] {
  const cursor = editor.getTextCursorPosition().block;
  const index = editor.document.findIndex((block) => block.id === cursor.id);
  return index === -1 ? editor.document : editor.document.slice(0, index + 1);
}

/**
 * AI writing actions in the editor: runs a request against the page's text,
 * streams the answer into a panel and applies it (replace or insert below) only
 * when the user chooses to.
 */
export function useEditorAi(editor: EditorInstance, pageId: string, title: string) {
  const [state, setState] = useState<Running | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastRequest = useRef<AiRequest | null>(null);

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const discard = useCallback(() => {
    abortRef.current?.abort();
    setState(null);
    editor.focus();
  }, [editor]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const run = useCallback(
    async (request: AiRequest) => {
      abortRef.current?.abort();
      lastRequest.current = request;
      const cursor = editor.getTextCursorPosition().block;
      let targets: EditorBlock[];
      let text: string;
      if (request.action === "continue") {
        targets = [cursor];
        text = editor.blocksToMarkdownLossy(blocksBeforeCursor(editor)).slice(-INLINE_MAX_CHARS);
      } else if (request.action === "summarize" && request.scope === "page") {
        targets = [cursor];
        text = editor.blocksToMarkdownLossy(editor.document).slice(0, INLINE_MAX_CHARS);
      } else {
        targets = selectedBlocks(editor);
        text = editor.blocksToMarkdownLossy(targets);
      }
      const base: Running = {
        request,
        targetIds: targets.map((block) => block.id),
        text: "",
        credits: null,
        error: null,
        status: "running",
      };
      if (request.action !== "continue" && !text.trim()) {
        setState({ ...base, status: "error", error: "ai.emptySelection" });
        return;
      }
      if (text.length > INLINE_MAX_CHARS) {
        setState({ ...base, status: "error", error: "ai.tooLong" });
        return;
      }
      setState(base);

      const controller = new AbortController();
      abortRef.current = controller;
      const body =
        request.action === "rewrite"
          ? { action: "rewrite", pageId, style: request.style, text }
          : request.action === "summarize"
            ? { action: "summarize", pageId, text }
            : { action: "continue", pageId, text, title };
      const update = (change: (current: Running) => Running) =>
        setState((current) => (current && !controller.signal.aborted ? change(current) : current));

      const result = await streamAi(
        "/api/ai/inline",
        body,
        (event) => {
          if (event.type === "text") update((s) => ({ ...s, text: s.text + event.text }));
          else if (event.type === "done") {
            update((s) => ({ ...s, status: "done", credits: event.credits }));
          } else if (event.type === "error") {
            update((s) => ({ ...s, status: "error", error: event.error }));
          }
        },
        controller.signal,
      );
      if (controller.signal.aborted) {
        // Stopped by the user: keep what was written so far.
        setState((s) => (s && s.status === "running" ? { ...s, status: "done" } : s));
      } else if (!result.ok) {
        setState((s) => (s ? { ...s, status: "error", error: result.error } : s));
      }
    },
    [editor, pageId, title],
  );

  const retry = useCallback(() => {
    if (lastRequest.current) void run(lastRequest.current);
  }, [run]);

  const apply = useCallback(
    (mode: "replace" | "below") => {
      if (!state?.text.trim()) return;
      const known = editor.schema.blockSchema;
      let blocks: EditorPartialBlock[] = editor
        .tryParseMarkdownToBlocks(state.text)
        .filter((block) => block.type in known);
      if (blocks.length === 0) blocks = [{ type: "paragraph", content: state.text }];
      const targets = state.targetIds
        .map((id) => editor.getBlock(id))
        .filter((block): block is EditorBlock => block !== undefined);
      if (mode === "replace" && targets.length > 0) {
        editor.replaceBlocks(targets, blocks);
      } else {
        // The blocks may have been deleted meanwhile (by anyone): add at the end.
        const reference = targets.at(-1) ?? editor.document.at(-1);
        if (reference) editor.insertBlocks(blocks, reference, "after");
      }
      setState(null);
      editor.focus();
    },
    [editor, state],
  );

  return { state, run, stop, discard, retry, apply };
}

/** "AI" menu of the formatting toolbar (rewrite or summarize the selection). */
export function AiToolbarMenu({ onRun }: { onRun: (request: AiRequest) => void }) {
  const t = useTranslations("ai");
  const Components = useComponentsContext();
  const portalElement = usePortalElement();
  const editor = useBlockNoteEditor();
  if (!Components || !editor.isEditable) return null;
  return (
    <Components.Generic.Menu.Root portalElement={portalElement}>
      <Components.Generic.Menu.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-toolbar-button"
          label={t("toolbarLabel")}
          mainTooltip={t("toolbarLabel")}
          icon={<SparklesIcon size={16} aria-hidden />}
        >
          {t("toolbar")}
        </Components.FormattingToolbar.Button>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown className="bn-menu-dropdown">
        {REWRITE_STYLES.map((style) => (
          <Components.Generic.Menu.Item
            key={style}
            onClick={() => onRun({ action: "rewrite", style })}
          >
            {t(`styles.${style}`)}
          </Components.Generic.Menu.Item>
        ))}
        <Components.Generic.Menu.Divider />
        <Components.Generic.Menu.Item
          onClick={() => onRun({ action: "summarize", scope: "selection" })}
        >
          {t("summarizeSelection")}
        </Components.Generic.Menu.Item>
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
}

/** Panel with the streamed answer and what to do with it. */
export function AiResultPanel({
  pageId,
  state,
  onApply,
  onStop,
  onDiscard,
  onRetry,
}: {
  pageId: string;
  state: Running;
  onApply: (mode: "replace" | "below") => void;
  onStop: () => void;
  onDiscard: () => void;
  onRetry: () => void;
}) {
  const t = useTranslations("ai.panel");
  const tAi = useTranslations("ai");
  const message = useMessage();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const running = state.status === "running";
  const canReplace = state.request.action === "rewrite";
  const errorText = state.error?.startsWith("ai.")
    ? tAi(state.error.slice(3) as "emptySelection" | "tooLong")
    : message(state.error);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return createPortal(
    <section
      aria-labelledby={headingId}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onDiscard();
        }
      }}
      className="fixed inset-x-3 bottom-3 z-40 mx-auto grid max-h-[50vh] max-w-xl gap-3 overflow-y-auto rounded-lg border bg-popover p-4 text-popover-foreground shadow-lg"
    >
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-sm font-semibold outline-none"
      >
        <SparklesIcon aria-hidden className="size-4" />
        {t("title")}
        <span className="font-normal text-muted-foreground">
          · {t(`actions.${state.request.action}`)}
        </span>
      </h2>

      <div aria-busy={running} className="min-h-6">
        {state.text ? <AiMarkdown text={state.text} /> : null}
        {running && !state.text ? (
          <p className="text-sm text-muted-foreground">{t("writing")}</p>
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {running ? t("writing") : state.status === "done" ? t("ready") : ""}
      </p>
      {state.status === "error" && errorText ? (
        <p role="alert" className="text-sm text-destructive">
          {errorText}
          {state.error === "errors.plan_limit_ai" ? ` ${tAi("limitHint")}` : null}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <Button size="sm" variant="outline" onClick={onStop}>
            {t("stop")}
          </Button>
        ) : null}
        {!running && state.text.trim() ? (
          <>
            {canReplace ? (
              <Button size="sm" onClick={() => onApply("replace")}>
                {t("replace")}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={canReplace ? "outline" : "default"}
              onClick={() => onApply("below")}
            >
              {t("insertBelow")}
            </Button>
          </>
        ) : null}
        {state.status === "error" && !state.error?.startsWith("ai.") ? (
          <Button size="sm" variant="outline" onClick={onRetry}>
            {t("retry")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={onDiscard}>
          {t("discard")}
        </Button>
        {!running && state.text.trim() ? (
          <ReportDialog target={{ kind: "ai_response", pageId, excerpt: state.text }} />
        ) : null}
        {state.credits !== null ? (
          <span className="ml-auto text-xs text-muted-foreground">
            {t("credits", { credits: state.credits })}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">{t("disclaimer")}</p>
    </section>,
    document.body,
  );
}
