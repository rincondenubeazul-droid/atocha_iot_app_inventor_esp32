import { z } from "zod";
import {
  EDITOR_BLOCK_TYPES,
  type EditorBlockType,
  MAX_CONTENT_BYTES,
  MAX_NESTING_DEPTH,
  MAX_PLAIN_TEXT_CHARS,
} from "./constants";
import { normalizeHref, parseFileUrl } from "./urls";

export type StyledText = { type: "text"; text: string; styles: Record<string, boolean | string> };
export type LinkNode = { type: "link"; href: string; content: StyledText[] };
export type InlineNode = StyledText | LinkNode;
export type PropValue = string | number | boolean;

/** A block as BlockNote serializes it (`editor.document`), restricted to our block types. */
export type StoredBlock = {
  id: string;
  type: EditorBlockType;
  props: Record<string, PropValue>;
  content?: InlineNode[];
  children: StoredBlock[];
};

const MAX_BLOCKS = 20_000;
/**
 * Compact JSON budget checked before calling the database, which measures the
 * jsonb text form (it adds a space after every `:` and `,`). Keeping a margin
 * means a document accepted here is almost never rejected there.
 */
const MAX_COMPACT_JSON_BYTES = Math.floor(MAX_CONTENT_BYTES * 0.75);

const styledTextSchema = z.object({
  type: z.literal("text"),
  text: z.string().max(100_000),
  styles: z.record(z.string().max(32), z.union([z.boolean(), z.string().max(64)])).default({}),
});

const linkSchema = z.object({
  type: z.literal("link"),
  href: z.string().max(4096),
  content: z.array(styledTextSchema).max(1000),
});

const inlineSchema = z.discriminatedUnion("type", [styledTextSchema, linkSchema]);

const blockSchema: z.ZodType<StoredBlock, unknown> = z.lazy(() =>
  z.object({
    id: z.string().min(1).max(64),
    type: z.enum(EDITOR_BLOCK_TYPES),
    props: z
      .record(z.string().max(64), z.union([z.string().max(10_000), z.number(), z.boolean()]))
      .default({}),
    content: z.array(inlineSchema).max(10_000).optional(),
    children: z.array(blockSchema).max(MAX_BLOCKS).default([]),
  }),
);

const documentSchema = z.array(blockSchema).max(MAX_BLOCKS);

/** Nesting depth of `children`, walked iteratively so hostile input cannot overflow the stack. */
function nestingDepth(value: unknown): number {
  let max = 0;
  const stack: Array<[unknown, number]> = [[value, 1]];
  while (stack.length > 0) {
    const [node, depth] = stack.pop()!;
    if (!Array.isArray(node)) continue;
    max = Math.max(max, depth);
    if (max > MAX_NESTING_DEPTH) return max;
    for (const item of node) {
      if (item && typeof item === "object" && "children" in item) {
        stack.push([(item as { children: unknown }).children, depth + 1]);
      }
    }
  }
  return max;
}

function countBlocks(blocks: StoredBlock[]): number {
  let count = 0;
  const stack = [...blocks];
  while (stack.length > 0) {
    const block = stack.pop()!;
    count += 1;
    stack.push(...block.children);
  }
  return count;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function sanitizeInline(nodes: InlineNode[]): InlineNode[] {
  const result: InlineNode[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      result.push(node);
      continue;
    }
    const href = normalizeHref(node.href);
    // An unsafe link keeps its text and loses the link.
    if (href) result.push({ ...node, href });
    else result.push(...node.content);
  }
  return result;
}

/**
 * Makes a document safe to store: unsafe links become plain text, file URLs that
 * are not served by the app are cleared and subpage references must be uuids.
 * Mirrors (and stays stricter than) `private.content_urls_are_safe`.
 */
export function sanitizeBlocks(blocks: StoredBlock[]): StoredBlock[] {
  return blocks.map((block) => {
    const props = { ...block.props };
    if ("url" in props) {
      const url = props.url;
      props.url = typeof url === "string" && (url === "" || parseFileUrl(url)) ? url : "";
    }
    if (block.type === "subpage") {
      const pageId = props.pageId;
      props.pageId = typeof pageId === "string" && UUID.test(pageId) ? pageId : "";
    }
    return {
      ...block,
      props,
      ...(block.content ? { content: sanitizeInline(block.content) } : {}),
      children: sanitizeBlocks(block.children),
    };
  });
}

function inlineText(nodes: InlineNode[] | undefined): string {
  if (!nodes) return "";
  return nodes
    .map((node) => (node.type === "text" ? node.text : node.content.map((t) => t.text).join("")))
    .join("");
}

/** One line per block (image captions included), for search, AI and previews. */
export function blocksToPlainText(blocks: StoredBlock[]): string {
  const lines: string[] = [];
  const visit = (list: StoredBlock[]) => {
    for (const block of list) {
      const text =
        block.type === "image" && typeof block.props.caption === "string"
          ? block.props.caption
          : inlineText(block.content);
      if (text.trim()) lines.push(text);
      visit(block.children);
    }
  };
  visit(blocks);
  return lines.join("\n").slice(0, MAX_PLAIN_TEXT_CHARS);
}

export type PreparedContent =
  | { ok: true; blocks: StoredBlock[]; plainText: string }
  | { ok: false; error: "invalid_content" | "content_too_large" };

/**
 * Validates an editor document received from the client and returns the
 * sanitized blocks and their plain text, ready for `save_page_content`.
 */
export function prepareContent(input: unknown): PreparedContent {
  let size: number;
  try {
    size = new TextEncoder().encode(JSON.stringify(input) ?? "").byteLength;
  } catch {
    return { ok: false, error: "invalid_content" };
  }
  if (size > MAX_COMPACT_JSON_BYTES) return { ok: false, error: "content_too_large" };
  if (nestingDepth(input) > MAX_NESTING_DEPTH) return { ok: false, error: "invalid_content" };

  const parsed = documentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid_content" };
  if (countBlocks(parsed.data) > MAX_BLOCKS) return { ok: false, error: "content_too_large" };

  const blocks = sanitizeBlocks(parsed.data);
  return { ok: true, blocks, plainText: blocksToPlainText(blocks) };
}

/**
 * Parses stored content for the editor. Returns null when it does not match the
 * schema, so the caller can open the page read-only instead of overwriting it
 * with an empty document.
 */
export function parseStoredBlocks(value: unknown): StoredBlock[] | null {
  const parsed = documentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
