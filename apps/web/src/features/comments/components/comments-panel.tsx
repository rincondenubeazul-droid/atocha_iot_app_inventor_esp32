"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  CheckIcon,
  MessageSquareIcon,
  PencilIcon,
  RotateCcwIcon,
  SmilePlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  createThreadAction,
  deleteCommentAction,
  editCommentAction,
  replyAction,
  resolveThreadAction,
  toggleReactionAction,
} from "@/features/comments/actions";
import { commentKeys, useComments, useCommentsRealtime } from "@/features/comments/hooks";
import {
  COMMENT_MAX_CHARS,
  type CommentThread,
  REACTIONS,
  type ThreadComment,
} from "@/features/comments/schemas";
import type { ActionResult } from "@/lib/action-state";
import { cn } from "@/lib/utils";

const textareaClass =
  "min-h-16 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Runs a comment action and refreshes the list; returns whether it worked. */
function useCommentAction(pageId: string) {
  const queryClient = useQueryClient();
  const message = useMessage();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<ActionResult<unknown>>, onDone?: () => void) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(message(result.error));
        return;
      }
      onDone?.();
      await queryClient.invalidateQueries({ queryKey: commentKeys.page(pageId) });
    });
  return { run, pending };
}

function CommentForm({
  label,
  submitLabel,
  initial = "",
  pending,
  autoFocus,
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  initial?: string;
  pending: boolean;
  autoFocus?: boolean;
  onSubmit: (text: string, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const t = useTranslations("comments");
  const id = useId();
  const [text, setText] = useState(initial);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) onSubmit(text, () => setText(""));
  };
  return (
    <form onSubmit={submit} className="grid gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        value={text}
        placeholder={label}
        maxLength={COMMENT_MAX_CHARS}
        autoFocus={autoFocus}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit(event);
          if (event.key === "Escape" && onCancel) {
            event.stopPropagation();
            onCancel();
          }
        }}
        className={textareaClass}
      />
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t("cancel")}
          </Button>
        ) : null}
        <Button type="submit" size="sm" disabled={pending || !text.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function Comment({
  comment,
  pageId,
  canComment,
}: {
  comment: ThreadComment;
  pageId: string;
  canComment: boolean;
}) {
  const t = useTranslations("comments");
  const format = useFormatter();
  const { run, pending } = useCommentAction(pageId);
  const [editing, setEditing] = useState(false);
  const author = comment.author_name || t("someone");
  const text = comment.body.map((p) => p.text).join("\n");

  const react = (emoji: (typeof REACTIONS)[number], on: boolean) =>
    run(() => toggleReactionAction({ commentId: comment.id, emoji, on }));

  return (
    <li className="grid gap-1">
      <p className="flex items-baseline gap-2 text-sm">
        <span className="font-medium">{author}</span>
        <time dateTime={comment.created_at} className="text-xs text-muted-foreground">
          {format.relativeTime(new Date(comment.created_at))}
        </time>
        {comment.edited ? (
          <span className="text-xs text-muted-foreground">{t("edited")}</span>
        ) : null}
      </p>
      {editing ? (
        <CommentForm
          label={t("editLabel")}
          submitLabel={t("save")}
          initial={text}
          pending={pending}
          autoFocus
          onCancel={() => setEditing(false)}
          onSubmit={(value) =>
            run(
              () => editCommentAction({ commentId: comment.id, text: value }),
              () => setEditing(false),
            )
          }
        />
      ) : (
        <div className="grid gap-1 text-sm break-words whitespace-pre-wrap">
          {comment.body.map((paragraph, index) => (
            <p key={index}>{paragraph.text || " "}</p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {comment.reactions.map((reaction) => (
          <button
            key={reaction.emoji}
            type="button"
            aria-pressed={reaction.mine}
            disabled={!canComment || pending}
            onClick={() => react(reaction.emoji as (typeof REACTIONS)[number], !reaction.mine)}
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              reaction.mine && "border-primary bg-primary/10",
            )}
          >
            <span aria-hidden>{reaction.emoji}</span>
            {reaction.count}
            <span className="sr-only">{t("reactionCount", { emoji: reaction.emoji })}</span>
          </button>
        ))}
        {canComment ? (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="size-6">
                <SmilePlusIcon aria-hidden className="size-3.5" />
                <span className="sr-only">{t("addReaction")}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="flex w-auto gap-1 p-1" align="start">
              {REACTIONS.map((emoji) => {
                const mine = comment.reactions.some((r) => r.emoji === emoji && r.mine);
                return (
                  <Button
                    key={emoji}
                    variant="ghost"
                    size="icon-sm"
                    aria-pressed={mine}
                    onClick={() => react(emoji, !mine)}
                  >
                    <span aria-hidden>{emoji}</span>
                    <span className="sr-only">{t("reactWith", { emoji })}</span>
                  </Button>
                );
              })}
            </PopoverContent>
          </Popover>
        ) : null}
        {comment.mine && !editing ? (
          <>
            <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => setEditing(true)}>
              <PencilIcon aria-hidden className="size-3.5" />
              {t("edit")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2"
              disabled={pending}
              onClick={() => run(() => deleteCommentAction({ commentId: comment.id }))}
            >
              <Trash2Icon aria-hidden className="size-3.5" />
              {t("delete")}
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}

function Thread({
  thread,
  pageId,
  canComment,
}: {
  thread: CommentThread;
  pageId: string;
  canComment: boolean;
}) {
  const t = useTranslations("comments");
  const { run, pending } = useCommentAction(pageId);
  const [replying, setReplying] = useState(false);
  const resolved = thread.resolved_at !== null;
  const first = thread.comments[0];

  return (
    <article
      aria-label={t("threadLabel", { author: first?.author_name || t("someone") })}
      className={cn("grid gap-3 rounded-md border p-3", resolved && "bg-muted/50")}
    >
      {resolved ? (
        <p className="text-xs text-muted-foreground">
          {t("resolvedBy", { name: thread.resolved_by || t("someone") })}
        </p>
      ) : null}
      <ul className="grid gap-3">
        {thread.comments.map((comment) => (
          <Comment key={comment.id} comment={comment} pageId={pageId} canComment={canComment} />
        ))}
      </ul>
      {canComment ? (
        replying ? (
          <CommentForm
            label={t("replyLabel")}
            submitLabel={t("reply")}
            pending={pending}
            autoFocus
            onCancel={() => setReplying(false)}
            onSubmit={(text, reset) =>
              run(
                () => replyAction({ pageId, threadId: thread.id, text }),
                () => {
                  reset();
                  setReplying(false);
                },
              )
            }
          />
        ) : (
          <div className="flex gap-2">
            {!resolved ? (
              <Button variant="outline" size="sm" onClick={() => setReplying(true)}>
                {t("reply")}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() =>
                run(() => resolveThreadAction({ threadId: thread.id, resolved: !resolved }))
              }
            >
              {resolved ? (
                <RotateCcwIcon aria-hidden className="size-3.5" />
              ) : (
                <CheckIcon aria-hidden className="size-3.5" />
              )}
              {resolved ? t("reopen") : t("resolve")}
            </Button>
          </div>
        )
      ) : null}
    </article>
  );
}

/**
 * "Comments" button of the page header and the side panel it opens: page-level
 * threads with replies, reactions and resolve/reopen. The list follows changes
 * from other people through the page's private Realtime channel.
 */
export function CommentsPanel({ pageId, canComment }: { pageId: string; canComment: boolean }) {
  const t = useTranslations("comments");
  const [open, setOpen] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelId = useId();
  const comments = useComments(pageId, open);
  useCommentsRealtime(pageId, open);
  const { run, pending } = useCommentAction(pageId);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  useEffect(() => {
    if (open) headingRef.current?.focus();
  }, [open]);

  const threads = comments.data ?? [];
  const resolvedCount = threads.filter((thread) => thread.resolved_at !== null).length;
  const visible = threads.filter((thread) => showResolved || thread.resolved_at === null);

  return (
    <>
      <Button
        ref={buttonRef}
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <MessageSquareIcon aria-hidden />
        <span className="max-sm:sr-only">{t("button")}</span>
      </Button>
      {open
        ? createPortal(
            <aside
              id={panelId}
              aria-labelledby={`${panelId}-title`}
              onKeyDown={(event) => event.key === "Escape" && close()}
              className="fixed top-12 right-0 bottom-0 z-20 flex w-full max-w-sm flex-col border-l bg-background shadow-lg"
            >
              <div className="flex items-center gap-2 border-b px-4 py-2">
                <h2
                  id={`${panelId}-title`}
                  ref={headingRef}
                  tabIndex={-1}
                  className="flex-1 font-medium outline-none"
                >
                  {t("title")}
                </h2>
                <Button variant="ghost" size="icon-sm" onClick={close}>
                  <XIcon aria-hidden />
                  <span className="sr-only">{t("close")}</span>
                </Button>
              </div>
              <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-4">
                {canComment ? (
                  <CommentForm
                    label={t("newLabel")}
                    submitLabel={t("submit")}
                    pending={pending}
                    onSubmit={(text, reset) =>
                      run(() => createThreadAction({ pageId, text }), reset)
                    }
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t("readOnly")}</p>
                )}
                {resolvedCount > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-pressed={showResolved}
                    className="justify-self-start"
                    onClick={() => setShowResolved((value) => !value)}
                  >
                    {t("showResolved", { count: resolvedCount })}
                  </Button>
                ) : null}
                {comments.isPending ? (
                  <p className="text-sm text-muted-foreground">{t("loading")}</p>
                ) : comments.isError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {t("loadError")}
                  </p>
                ) : visible.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("empty")}</p>
                ) : (
                  visible.map((thread) => (
                    <Thread
                      key={thread.id}
                      thread={thread}
                      pageId={pageId}
                      canComment={canComment}
                    />
                  ))
                )}
              </div>
            </aside>,
            document.body,
          )
        : null}
    </>
  );
}
