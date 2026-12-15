import "server-only";
import type { BusinessErrorKey } from "@repo/shared";
import type { Reservation } from "@/features/ai/credits";
import { estimateTokens } from "@/features/ai/pricing";
import { AiError, type Completion, type CompletionResult } from "@/features/ai/provider";
import type { AiEvent } from "@/features/ai/schemas";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** An error before the stream starts: JSON `{ error: "errors.<key>" }`. */
export function aiErrorResponse(key: BusinessErrorKey, status: number): Response {
  return Response.json({ error: `errors.${key}` }, { status, headers: NO_STORE });
}

export function statusFor(key: BusinessErrorKey): number {
  switch (key) {
    case "not_authenticated":
      return 401;
    case "forbidden":
    case "page_not_found":
      return 403;
    case "plan_limit_ai":
      return 402;
    case "rate_limited":
      return 429;
    case "ai_not_configured":
    case "ai_unavailable":
      return 503;
    case "validation":
      return 400;
    default:
      return 500;
  }
}

export type Send = (event: AiEvent) => void;

/**
 * A streamed NDJSON response. Errors thrown by `produce` become a final
 * `error` event (the status is already 200 once streaming started).
 */
export function aiStreamResponse(produce: (send: Send) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send: Send = (event) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The client went away; the producer still settles the credits.
        }
      };
      try {
        await produce(send);
      } catch (error) {
        const key = error instanceof AiError ? error.key : "unexpected";
        if (!(error instanceof AiError)) console.error("[ai] stream failed", error);
        send({ type: "error", error: `errors.${key}` });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by a cancel.
        }
      }
    },
  });
  return new Response(body, {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * Forwards a completion's text to the client and settles the credits with the
 * real usage. If it stops early, the cost is estimated from what was sent (a
 * call that failed before writing anything is free). Returns the full text,
 * the model that answered and its usage.
 */
export async function relayCompletion({
  start,
  reservation,
  send,
  model,
  promptChars,
}: {
  start: () => Completion;
  reservation: Reservation;
  send: Send;
  model: string;
  promptChars: number;
}): Promise<CompletionResult & { text: string }> {
  let output = "";
  try {
    const completion = start();
    for await (const text of completion.text) {
      output += text;
      send({ type: "text", text });
    }
    const result = await completion.result;
    const credits = await reservation.settle(result.model, result.usage);
    send({ type: "done", credits });
    return { ...result, text: output };
  } catch (error) {
    const wroteNothing = output.length === 0;
    await reservation.settle(model, {
      inputTokens: wroteNothing ? 0 : Math.ceil(promptChars / 3),
      outputTokens: estimateTokens(output),
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    throw error;
  }
}
