import { aiEventSchema, type AiEvent } from "@/features/ai/schemas";

export type AiStreamResult = { ok: true } | { ok: false; error: string };

/**
 * Posts to an AI endpoint and calls `onEvent` for each NDJSON event as it
 * arrives. Errors before the stream (auth, limits…) come back as the server's
 * `errors.<key>`; a stream `error` event is passed to `onEvent` like the others.
 */
export async function streamAi(
  url: string,
  body: unknown,
  onEvent: (event: AiEvent) => void,
  signal?: AbortSignal,
): Promise<AiStreamResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    return { ok: false, error: signal?.aborted ? "aborted" : "errors.ai_unavailable" };
  }
  if (!response.ok || !response.body) {
    const data: unknown = await response.json().catch(() => null);
    const error =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : "errors.unexpected";
    return { ok: false, error };
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  const emit = (line: string) => {
    if (!line.trim()) return;
    const parsed = aiEventSchema.safeParse(JSON.parse(line));
    if (parsed.success) onEvent(parsed.data);
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(emit);
    }
    emit(buffer);
  } catch {
    return { ok: false, error: signal?.aborted ? "aborted" : "errors.ai_unavailable" };
  }
  return { ok: true };
}
