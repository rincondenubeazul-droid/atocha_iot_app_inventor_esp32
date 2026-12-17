/**
 * The small Markdown subset the AI writes (paragraphs, "##" headings, "-" and
 * "1." lists, **bold**, *italic*, `code` and [n] citations), parsed into a tree
 * that is rendered as React elements: no HTML from the model ever reaches the DOM.
 */
export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; text: string }
  | { type: "em"; text: string }
  | { type: "code"; text: string }
  | { type: "cite"; n: number };

export type MdBlock =
  | { type: "heading"; level: 2 | 3; content: Inline[] }
  | { type: "paragraph"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] };

const INLINE = /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|`([^`]+)`|\[(\d{1,2})\]/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) out.push({ type: "text", text: text.slice(last, match.index) });
    if (match[1] !== undefined) out.push({ type: "strong", text: match[1] });
    else if (match[2] !== undefined) out.push({ type: "em", text: match[2] });
    else if (match[3] !== undefined) out.push({ type: "code", text: match[3] });
    else out.push({ type: "cite", n: Number(match[4]) });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

export function parseMarkdown(markdown: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length)
      blocks.push({ type: "paragraph", content: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (!line) {
      flush();
    } else if (heading) {
      flush();
      blocks.push({
        type: "heading",
        level: heading[1]!.length <= 2 ? 2 : 3,
        content: parseInline(heading[2]!),
      });
    } else if (item) {
      flush();
      const ordered = item[2] !== undefined;
      const previous = blocks.at(-1);
      const content = parseInline(item[3]!);
      if (previous?.type === "list" && previous.ordered === ordered) previous.items.push(content);
      else blocks.push({ type: "list", ordered, items: [content] });
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}
