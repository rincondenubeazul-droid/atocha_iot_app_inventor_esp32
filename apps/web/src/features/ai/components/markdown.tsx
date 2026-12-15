import { Fragment, type ReactNode } from "react";
import { type Inline, parseMarkdown } from "@/features/ai/markdown";

function InlineContent({
  content,
  renderCite,
}: {
  content: Inline[];
  renderCite?: (n: number) => ReactNode;
}) {
  return content.map((part, i) => {
    switch (part.type) {
      case "strong":
        return <strong key={i}>{part.text}</strong>;
      case "em":
        return <em key={i}>{part.text}</em>;
      case "code":
        return (
          <code key={i} className="rounded bg-muted px-1 font-mono text-[0.9em]">
            {part.text}
          </code>
        );
      case "cite":
        return <Fragment key={i}>{renderCite ? renderCite(part.n) : `[${part.n}]`}</Fragment>;
      default:
        return <Fragment key={i}>{part.text}</Fragment>;
    }
  });
}

/** Renders the AI's Markdown subset as React elements (never as HTML). */
export function AiMarkdown({
  text,
  renderCite,
}: {
  text: string;
  renderCite?: (n: number) => ReactNode;
}) {
  return (
    <div className="grid gap-2 text-sm leading-relaxed">
      {parseMarkdown(text).map((block, i) => {
        if (block.type === "heading") {
          const Tag = block.level === 2 ? "h3" : "h4";
          return (
            <Tag key={i} className="font-semibold">
              <InlineContent content={block.content} renderCite={renderCite} />
            </Tag>
          );
        }
        if (block.type === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List
              key={i}
              className={block.ordered ? "list-decimal space-y-1 pl-5" : "list-disc space-y-1 pl-5"}
            >
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineContent content={item} renderCite={renderCite} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={i}>
            <InlineContent content={block.content} renderCite={renderCite} />
          </p>
        );
      })}
    </div>
  );
}
