/**
 * Splits a page into chunks for embedding: paragraphs packed up to `maxChars`,
 * long paragraphs split at sentence (or word) boundaries, and each chunk headed
 * by the page title so it keeps its context on its own.
 */
export type PageChunk = { index: number; content: string; tokens: number };

export type ChunkOptions = { maxChars?: number; maxChunks?: number };

const DEFAULTS = { maxChars: 1500, maxChunks: 200 };

function splitLong(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const sentences = text.match(/[^.!?…]+[.!?…]*\s*/g) ?? [text];
  const parts: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) parts.push(current.trim());
      current = "";
      // A single huge "sentence": cut at word boundaries.
      let rest = sentence;
      while (rest.length > maxChars) {
        const cut = rest.lastIndexOf(" ", maxChars);
        const at = cut > maxChars / 2 ? cut : maxChars;
        parts.push(rest.slice(0, at).trim());
        rest = rest.slice(at);
      }
      current = rest;
    } else if (current.length + sentence.length > maxChars) {
      parts.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts.filter(Boolean);
}

export function chunkPage(
  title: string,
  plainText: string,
  options: ChunkOptions = {},
): PageChunk[] {
  const { maxChars, maxChunks } = { ...DEFAULTS, ...options };
  const heading = title.trim() ? `${title.trim()}\n\n` : "";
  const budget = Math.max(200, maxChars - heading.length);
  const paragraphs = plainText
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .flatMap((p) => splitLong(p, budget));

  const bodies: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    if (current && current.length + paragraph.length + 1 > budget) {
      bodies.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n${paragraph}` : paragraph;
    }
  }
  if (current) bodies.push(current);
  // A page with only a title is still findable by its title.
  if (bodies.length === 0 && heading) bodies.push("");

  return bodies.slice(0, maxChunks).map((body, index) => {
    const content = `${heading}${body}`.trim();
    return { index, content, tokens: Math.ceil(content.length / 4) };
  });
}
