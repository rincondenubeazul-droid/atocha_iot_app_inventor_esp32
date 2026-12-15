import {
  type InlineNode,
  isSafeHref,
  parseFileUrl,
  type StoredBlock,
  type StyledText,
} from "@repo/editor-schema";
import { FileTextIcon, TableIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StaticBlocksContext = {
  /** URL of an uploaded file for this reader (e.g. signed with the share token). */
  fileHref: (fileId: string) => string;
  /** Link to a subpage, or null when the reader cannot open it. */
  subpage: (pageId: string) => { href: string; title: string; kind: "page" | "database" } | null;
  labels: { done: string; pending: string; untitled: string };
};

const ALIGN: Record<string, string> = {
  center: "text-center",
  right: "text-right",
  justify: "text-justify",
};

function Styled({ node }: { node: StyledText }) {
  const { styles } = node;
  let out: ReactNode = node.text;
  if (styles.code)
    out = <code className="rounded bg-muted px-1 font-mono text-[0.9em]">{out}</code>;
  if (styles.bold) out = <strong>{out}</strong>;
  if (styles.italic) out = <em>{out}</em>;
  if (styles.underline) out = <u>{out}</u>;
  if (styles.strike) out = <s>{out}</s>;
  return out;
}

function Inline({ content }: { content: InlineNode[] | undefined }) {
  return (content ?? []).map((node, index) =>
    node.type === "link" ? (
      isSafeHref(node.href) ? (
        <a
          key={index}
          href={node.href}
          rel="nofollow noopener noreferrer"
          className="underline underline-offset-2"
        >
          {node.content.map((part, i) => (
            <Styled key={i} node={part} />
          ))}
        </a>
      ) : (
        node.content.map((part, i) => <Styled key={`${index}-${i}`} node={part} />)
      )
    ) : (
      <Styled key={index} node={node} />
    ),
  );
}

const textProp = (block: StoredBlock, name: string) =>
  typeof block.props[name] === "string" ? (block.props[name] as string) : "";

function Children({ blocks, ctx }: { blocks: StoredBlock[]; ctx: StaticBlocksContext }) {
  if (blocks.length === 0) return null;
  return (
    <div className="pl-6">
      <StaticBlocks blocks={blocks} ctx={ctx} />
    </div>
  );
}

function ListItem({ block, ctx }: { block: StoredBlock; ctx: StaticBlocksContext }) {
  const align = ALIGN[textProp(block, "textAlignment")];
  if (block.type === "checkListItem") {
    const checked = block.props.checked === true;
    return (
      <li className="flex list-none flex-col">
        <span className={cn("flex items-start gap-2", align)}>
          <span
            aria-hidden
            className={cn(
              "mt-1 flex size-4 shrink-0 items-center justify-center rounded-sm border text-[10px]",
              checked && "bg-primary text-primary-foreground",
            )}
          >
            {checked ? "✓" : null}
          </span>
          <span className={cn(checked && "text-muted-foreground line-through")}>
            <span className="sr-only">{checked ? ctx.labels.done : ctx.labels.pending}: </span>
            <Inline content={block.content} />
          </span>
        </span>
        <Children blocks={block.children} ctx={ctx} />
      </li>
    );
  }
  return (
    <li className={align}>
      <Inline content={block.content} />
      <Children blocks={block.children} ctx={ctx} />
    </li>
  );
}

function Block({ block, ctx }: { block: StoredBlock; ctx: StaticBlocksContext }) {
  const align = ALIGN[textProp(block, "textAlignment")];
  switch (block.type) {
    case "heading": {
      const level = Math.min(Math.max(Number(block.props.level) || 1, 1), 5) + 1;
      const Tag = `h${level}` as "h2" | "h3" | "h4" | "h5" | "h6";
      const size = level === 2 ? "text-2xl" : level === 3 ? "text-xl" : "text-lg";
      return (
        <>
          <Tag className={cn("mt-6 mb-1 font-semibold", size, align)}>
            <Inline content={block.content} />
          </Tag>
          <Children blocks={block.children} ctx={ctx} />
        </>
      );
    }
    case "quote":
      return (
        <>
          <blockquote className={cn("border-l-4 pl-4 text-muted-foreground", align)}>
            <Inline content={block.content} />
          </blockquote>
          <Children blocks={block.children} ctx={ctx} />
        </>
      );
    case "codeBlock":
      return (
        <pre className="overflow-x-auto rounded-md bg-muted p-4 text-sm">
          <code>
            {(block.content ?? []).map((node) => (node.type === "text" ? node.text : ""))}
          </code>
        </pre>
      );
    case "toggleListItem":
      return (
        <details className="group">
          <summary className={cn("cursor-pointer", align)}>
            <Inline content={block.content} />
          </summary>
          <Children blocks={block.children} ctx={ctx} />
        </details>
      );
    case "divider":
      return <hr className="my-4" />;
    case "image": {
      const fileId = parseFileUrl(textProp(block, "url"));
      if (!fileId) return null;
      const caption = textProp(block, "caption");
      return (
        <figure className="my-2">
          {/* Signed, short-lived URLs: next/image cannot optimize them. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ctx.fileHref(fileId)}
            alt={caption || textProp(block, "name")}
            loading="lazy"
            className="max-w-full rounded-md"
          />
          {caption ? (
            <figcaption className="mt-1 text-sm text-muted-foreground">{caption}</figcaption>
          ) : null}
        </figure>
      );
    }
    case "subpage": {
      const target = ctx.subpage(textProp(block, "pageId"));
      if (!target) return null;
      const Icon = target.kind === "database" ? TableIcon : FileTextIcon;
      return (
        <p>
          <a
            href={target.href}
            className="inline-flex items-center gap-2 rounded-md px-1 py-0.5 underline-offset-2 hover:bg-muted hover:underline"
          >
            <Icon aria-hidden className="size-4 text-muted-foreground" />
            {target.title || ctx.labels.untitled}
          </a>
        </p>
      );
    }
    default:
      return (
        <>
          <p className={cn("min-h-[1.5em]", align)}>
            <Inline content={block.content} />
          </p>
          <Children blocks={block.children} ctx={ctx} />
        </>
      );
  }
}

const LIST_TAG = { bulletListItem: "ul", numberedListItem: "ol", checkListItem: "ul" } as const;
type ListType = keyof typeof LIST_TAG;
const isListType = (type: string): type is ListType => type in LIST_TAG;

/**
 * Read-only HTML for stored editor blocks, rendered on the server without the
 * editor: published pages ship no editor JavaScript. Consecutive list items of
 * the same type are grouped in one list.
 */
export function StaticBlocks({ blocks, ctx }: { blocks: StoredBlock[]; ctx: StaticBlocksContext }) {
  const out: ReactNode[] = [];
  for (let i = 0; i < blocks.length;) {
    const block = blocks[i]!;
    if (isListType(block.type)) {
      const type = block.type;
      const items: StoredBlock[] = [];
      while (i < blocks.length && blocks[i]!.type === type) items.push(blocks[i++]!);
      const Tag = LIST_TAG[type];
      out.push(
        <Tag
          key={block.id}
          className={cn(
            "grid gap-1 pl-6",
            type === "bulletListItem" && "list-disc",
            type === "numberedListItem" && "list-decimal",
            type === "checkListItem" && "pl-0",
          )}
        >
          {items.map((item) => (
            <ListItem key={item.id} block={item} ctx={ctx} />
          ))}
        </Tag>,
      );
      continue;
    }
    out.push(<Block key={block.id} block={block} ctx={ctx} />);
    i += 1;
  }
  return <div className="grid gap-2 leading-relaxed">{out}</div>;
}
