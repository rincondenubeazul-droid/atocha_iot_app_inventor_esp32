import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { BusinessErrorKey } from "@repo/shared";
import { estimateTokens, type TokenUsage } from "@/features/ai/pricing";
import { serverEnv } from "@/lib/env.server";

/** An AI failure the user can be told about (`errors.<key>`). */
export class AiError extends Error {
  constructor(readonly key: BusinessErrorKey) {
    super(key);
  }
}

export type CompletionRequest = {
  model: string;
  system: string;
  messages: Anthropic.MessageParam[];
  maxTokens: number;
  effort: "low" | "medium" | "high";
  signal?: AbortSignal;
};

export type CompletionResult = { model: string; usage: TokenUsage };

/**
 * A streamed completion: iterate `text` for the deltas, then await `result` for
 * the real usage. If iteration stops early (abort or error), `result` rejects.
 */
export type Completion = {
  text: AsyncIterable<string>;
  result: Promise<CompletionResult>;
};

export function aiMode(): "anthropic" | "fake" | null {
  if (serverEnv.AI_FAKE) return "fake";
  return serverEnv.ANTHROPIC_API_KEY ? "anthropic" : null;
}

let client: Anthropic | undefined;
function anthropic(): Anthropic {
  client ??= new Anthropic({ apiKey: serverEnv.ANTHROPIC_API_KEY, maxRetries: 2 });
  return client;
}

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.APIUserAbortError) return new AiError("unexpected");
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    console.error("[ai] the Anthropic API key was rejected");
    return new AiError("ai_not_configured");
  }
  if (error instanceof Anthropic.RateLimitError) return new AiError("ai_unavailable");
  if (error instanceof Anthropic.BadRequestError) {
    console.error("[ai] bad request", error.status);
    return new AiError("unexpected");
  }
  if (error instanceof Anthropic.APIError) {
    console.error("[ai] API error", error.status);
    return new AiError("ai_unavailable");
  }
  console.error("[ai] request failed", error instanceof Error ? error.name : "unknown");
  return new AiError("ai_unavailable");
}

function withDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // The caller may stop iterating without awaiting `result`.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

function anthropicCompletion(request: CompletionRequest): Completion {
  const deferred = withDeferred<CompletionResult>();
  async function* text() {
    try {
      const stream = anthropic().beta.messages.stream(
        {
          model: request.model,
          max_tokens: request.maxTokens,
          // The system prompt is the same for every request of a feature.
          system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
          messages: request.messages,
          output_config: { effort: request.effort },
          // On a policy decline, the API retries on the model's default fallback.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        { signal: request.signal },
      );
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield event.delta.text;
        }
      }
      const message = await stream.finalMessage();
      if (message.stop_reason === "refusal") throw new AiError("ai_refused");
      deferred.resolve({
        model: message.model,
        usage: {
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
        },
      });
    } catch (error) {
      const aiError = toAiError(error);
      deferred.reject(aiError);
      throw aiError;
    }
  }
  return { text: text(), result: deferred.promise };
}

/** Text the fake model writes: recognizable in tests and derived from the prompt. */
function fakeAnswer(request: CompletionRequest): string {
  const last = request.messages.at(-1);
  const prompt = typeof last?.content === "string" ? last.content : "";
  const firstSource = /<source n="(\d+)" title="([^"]*)">\n([^\n]*)/.exec(prompt);
  if (request.system.includes("espacio de trabajo")) {
    if (!firstSource) {
      return "No he encontrado nada sobre eso en tus páginas.";
    }
    const [, n, title, excerpt] = firstSource;
    return `Según la página «${title}» [${n}]: ${excerpt!.slice(0, 160)}`;
  }
  const document = /<document[^>]*>\n([\s\S]*?)\n<\/document>/.exec(prompt)?.[1] ?? "";
  const words = document.split(/\s+/).filter(Boolean);
  if (prompt.startsWith("Resume")) return `Resumen: ${words.slice(0, 12).join(" ")}.`;
  if (prompt.startsWith("Continúa")) return "Texto generado para continuar la página.";
  return `Versión mejorada: ${words.join(" ")}`;
}

function fakeCompletion(request: CompletionRequest): Completion {
  const deferred = withDeferred<CompletionResult>();
  const answer = fakeAnswer(request);
  async function* text() {
    try {
      for (const piece of answer.match(/[\s\S]{1,12}/g) ?? []) {
        if (request.signal?.aborted) throw new AiError("unexpected");
        await new Promise((resolve) => setTimeout(resolve, 15));
        yield piece;
      }
      const promptChars = request.messages.reduce(
        (sum, m) => sum + (typeof m.content === "string" ? m.content.length : 0),
        request.system.length,
      );
      deferred.resolve({
        model: request.model,
        usage: {
          inputTokens: estimateTokens(" ".repeat(promptChars)),
          outputTokens: estimateTokens(answer),
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      });
    } catch (error) {
      deferred.reject(error);
      throw error;
    }
  }
  return { text: text(), result: deferred.promise };
}

export function streamCompletion(request: CompletionRequest): Completion {
  const mode = aiMode();
  if (mode === "fake") return fakeCompletion(request);
  if (mode === "anthropic") return anthropicCompletion(request);
  throw new AiError("ai_not_configured");
}
