"use client";

import { MessageSquarePlusIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import {
  type ChatMessage,
  deleteConversationAction,
  getConversationAction,
} from "@/features/ai/actions";
import { streamAi } from "@/features/ai/client";
import { AiMarkdown } from "@/features/ai/components/markdown";
import { ReportDialog } from "@/features/reports/components/report-dialog";
import type { ConversationSummary } from "@/features/ai/queries";
import { CHAT_MAX_CHARS, type ChatSource } from "@/features/ai/schemas";
import { PageIcon } from "@/features/pages/components/page-icon";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

type Props = {
  workspaceId: string;
  workspaceSlug: string;
  initialConversations: ConversationSummary[];
  /** AI is configured on the server. */
  available: boolean;
};

type Pending = { id: string; status: "streaming" | "error"; error?: string };

/**
 * Chat with the workspace's pages: answers cite the pages they come from, and
 * the search only reaches pages the user can read.
 */
export function AiChat({ workspaceId, workspaceSlug, initialConversations, available }: Props) {
  const t = useTranslations("aiChat");
  const message = useMessage();
  const [conversations, setConversations] = useState(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, startLoading] = useTransition();
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const busy = pending?.status === "streaming";

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function openConversation(id: string | null) {
    abortRef.current?.abort();
    setPending(null);
    setActiveId(id);
    setMessages([]);
    if (!id) {
      inputRef.current?.focus();
      return;
    }
    startLoading(async () => {
      const result = await getConversationAction(id);
      if (!result.ok) {
        toast.error(message(result.error));
        return;
      }
      setMessages(result.data);
    });
  }

  async function removeConversation(id: string) {
    const result = await deleteConversationAction(id);
    if (!result.ok) {
      toast.error(message(result.error));
      return;
    }
    setConversations((list) => list.filter((c) => c.id !== id));
    if (activeId === id) openConversation(null);
    setStatus(t("deleted"));
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const question = draft.trim();
    if (!question || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const assistantId = crypto.randomUUID();
    setDraft("");
    setStatus(t("thinking"));
    setPending({ id: assistantId, status: "streaming" });
    setMessages((list) => [
      ...list,
      { id: crypto.randomUUID(), role: "user", content: question, sources: [] },
      { id: assistantId, role: "assistant", content: "", sources: [] },
    ]);
    const patch = (change: (m: ChatMessage) => ChatMessage) =>
      setMessages((list) => list.map((m) => (m.id === assistantId ? change(m) : m)));

    let failed: string | null = null;
    const result = await streamAi(
      "/api/ai/chat",
      { workspaceId, conversationId: activeId, message: question },
      (aiEvent) => {
        if (aiEvent.type === "meta") {
          patch((m) => ({ ...m, sources: aiEvent.sources }));
          if (!activeId) {
            setActiveId(aiEvent.conversationId);
            setConversations((list) => [
              {
                id: aiEvent.conversationId,
                title: question.slice(0, 80),
                updatedAt: new Date().toISOString(),
              },
              ...list,
            ]);
          }
        } else if (aiEvent.type === "text") {
          patch((m) => ({ ...m, content: m.content + aiEvent.text }));
        } else if (aiEvent.type === "error") {
          failed = aiEvent.error;
        }
      },
      controller.signal,
    );
    if (!result.ok && result.error !== "aborted") failed = result.error;
    if (failed) {
      setPending({ id: assistantId, status: "error", error: failed });
      setStatus("");
      // Give the question back so it can be sent again.
      setDraft((current) => current || question);
    } else {
      setPending(null);
      setStatus(t("answered"));
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-4 sm:px-6 md:grid-cols-[14rem_1fr] md:gap-6 md:py-8">
      <nav
        aria-label={t("history")}
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2"
      >
        <Button variant="outline" className="justify-start" onClick={() => openConversation(null)}>
          <MessageSquarePlusIcon aria-hidden />
          {t("newChat")}
        </Button>
        {conversations.length > 0 ? (
          // On phones the history sits above the chat: keep it short and scrollable.
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5 max-md:max-h-28 max-md:overflow-y-auto">
            {conversations.map((c) => (
              <li key={c.id} className="group flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openConversation(c.id)}
                  aria-current={c.id === activeId ? "true" : undefined}
                  className={cn(
                    "min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent",
                    c.id === activeId && "bg-accent font-medium",
                  )}
                >
                  {c.title.trim() || t("untitledChat")}
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => void removeConversation(c.id)}
                  className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Trash2Icon aria-hidden />
                  <span className="sr-only">
                    {t("deleteChat", { title: c.title.trim() || t("untitledChat") })}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </nav>

      <section aria-labelledby={`${inputId}-title`} className="grid min-w-0 content-start gap-4">
        <div className="grid gap-1">
          <h1 id={`${inputId}-title`} className="flex items-center gap-2 text-2xl font-bold">
            <SparklesIcon aria-hidden className="size-5" />
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>

        {!available ? (
          <p role="alert" className="rounded-md border p-4 text-sm">
            {message("errors.ai_not_configured")}
          </p>
        ) : null}

        <div aria-busy={loading || busy} className="grid gap-4">
          {messages.length === 0 && !loading ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : null}
          {messages.map((m) =>
            m.role === "user" ? (
              <div
                key={m.id}
                className="ml-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground"
              >
                <span className="sr-only">{t("you")}: </span>
                {m.content}
              </div>
            ) : (
              <AssistantMessage
                key={m.id}
                message={m}
                workspaceId={workspaceId}
                workspaceSlug={workspaceSlug}
                pending={pending?.id === m.id ? pending : null}
              />
            ),
          )}
          <div ref={endRef} />
        </div>

        <p role="status" className="sr-only">
          {status}
        </p>

        <form onSubmit={send} className="sticky bottom-0 grid gap-2 bg-background pt-2 pb-4">
          <label htmlFor={inputId} className="text-sm font-medium">
            {t("questionLabel")}
          </label>
          <textarea
            id={inputId}
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            maxLength={CHAT_MAX_CHARS}
            rows={2}
            disabled={!available}
            placeholder={t("placeholder")}
            aria-describedby={`${inputId}-hint`}
            className="w-full resize-y rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs md:min-h-22 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
          />
          <div className="flex items-center justify-between gap-2">
            <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
              {t("hint")}
            </p>
            {busy ? (
              <Button type="button" variant="outline" onClick={() => abortRef.current?.abort()}>
                {t("stop")}
              </Button>
            ) : (
              <Button type="submit" disabled={!available || !draft.trim()}>
                {t("send")}
              </Button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}

function AssistantMessage({
  message: m,
  workspaceId,
  workspaceSlug,
  pending,
}: {
  message: ChatMessage;
  workspaceId: string;
  workspaceSlug: string;
  pending: Pending | null;
}) {
  const t = useTranslations("aiChat");
  const toMessage = useMessage();
  const byNumber = new Map(m.sources.map((s) => [s.n, s]));
  const citation = (n: number) => {
    const source = byNumber.get(n);
    if (!source) return `[${n}]`;
    return (
      <Link
        href={routes.page(workspaceSlug, source.pageId)}
        className="mx-0.5 rounded-sm text-xs font-medium text-primary underline-offset-2 hover:underline"
      >
        [{n}]<span className="sr-only">: {source.title.trim() || t("untitledPage")}</span>
      </Link>
    );
  };

  return (
    <article className="grid gap-2 rounded-lg border p-3">
      <span className="sr-only">{t("assistant")}:</span>
      {m.content ? <AiMarkdown text={m.content} renderCite={citation} /> : null}
      {pending?.status === "streaming" && !m.content ? (
        <p className="text-sm text-muted-foreground">{t("thinking")}</p>
      ) : null}
      {pending?.status === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          {toMessage(pending.error)}
          {pending.error === "errors.plan_limit_ai" ? ` ${t("limitHint")}` : null}
        </p>
      ) : null}
      {m.sources.length > 0 && m.content ? (
        <Sources sources={m.sources} slug={workspaceSlug} />
      ) : null}
      {m.content && pending?.status !== "streaming" ? (
        <ReportDialog
          className="justify-self-end"
          target={{ kind: "ai_response", workspaceId, excerpt: m.content }}
        />
      ) : null}
    </article>
  );
}

function Sources({ sources, slug }: { sources: ChatSource[]; slug: string }) {
  const t = useTranslations("aiChat");
  return (
    <div className="grid gap-1 border-t pt-2">
      <h2 className="text-xs font-medium text-muted-foreground">{t("sources")}</h2>
      <ol className="flex flex-wrap gap-1.5">
        {sources.map((s) => (
          <li key={s.n}>
            <Link
              href={routes.page(slug, s.pageId)}
              className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs hover:bg-accent"
            >
              <span className="text-muted-foreground">[{s.n}]</span>
              <PageIcon icon={s.icon} />
              <span className="max-w-48 truncate">{s.title.trim() || t("untitledPage")}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
