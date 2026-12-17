import type { InlineNode, StoredBlock, StyledText } from "./blocks";
import { normalizeHref } from "./urls";

export type MarkdownLinks = {
  /** Href for a subpage block (e.g. a relative path in an export), or null to omit the link. */
  page?: (pageId: string) => string | null;
  /** Rewrites a stored href (e.g. `/api/files/<id>` → a file inside the export). */
  href?: (href: string) => string;
};

const escapeText = (text: string) => text.replace(/([\\`*_[\]<>#|])/g, "\\$1");

function styled(node: StyledText): string {
  const { text, styles } = node;
  if (!text) return "";
  if (styles.code) {
    const fence = text.includes("`") ? "``" : "`";
    return `${fence}${text}${fence}`;
  }
  // Markdown emphasis cannot start or end with spaces: keep them outside.
  const lead = /^\s*/.exec(text)![0];
  const trail = /\s*$/.exec(text.slice(lead.length))![0];
  const core = text.slice(lead.length, text.length - trail.length);
  if (!core) return text;
  let out = escapeText(core);
  if (styles.strike) out = `~~${out}~~`;
  if (styles.italic) out = `*${out}*`;
  if (styles.bold) out = `**${out}**`;
  return `${lead}${out}${trail}`;
}

function inline(content: InlineNode[] | undefined, links: MarkdownLinks): string {
  if (!content) return "";
  return content
    .map((node) => {
      if (node.type === "text") return styled(node);
      const label = node.content.map(styled).join("") || escapeText(node.href);
      const safe = normalizeHref(node.href);
      if (!safe) return label;
      const href = links.href ? links.href(safe) : safe;
      return `[${label}](<${href}>)`;
    })
    .join("")
    .replace(/\n/g, "  \n");
}

function render(
  blocks: StoredBlock[],
  links: MarkdownLinks,
  titles: Map<string, string>,
  indent: string,
): string[] {
  const out: string[] = [];
  let number = 0;
  for (const block of blocks) {
    number = block.type === "numberedListItem" ? number + 1 : 0;
    const text = inline(block.content, links);
    let line: string;
    let childIndent = indent;
    switch (block.type) {
      case "heading": {
        const level = Math.min(Math.max(Number(block.props.level) || 1, 1), 3);
        // The page title is the H1 of the file, so headings start one level down.
        line = `${"#".repeat(level + 1)} ${text}`;
        break;
      }
      case "bulletListItem":
      case "toggleListItem":
        line = `- ${text}`;
        childIndent = `${indent}  `;
        break;
      case "numberedListItem":
        line = `${number}. ${text}`;
        childIndent = `${indent}   `;
        break;
      case "checkListItem":
        line = `- [${block.props.checked === true ? "x" : " "}] ${text}`;
        childIndent = `${indent}  `;
        break;
      case "quote":
        line = `> ${text}`;
        break;
      case "codeBlock": {
        const code = (block.content ?? [])
          .map((node) => (node.type === "text" ? node.text : ""))
          .join("");
        const language = typeof block.props.language === "string" ? block.props.language : "";
        const fence = code.includes("```") ? "````" : "```";
        line = [`${fence}${language === "text" ? "" : language}`, ...code.split("\n"), fence]
          .map((part, index) => (index === 0 ? part : `${indent}${part}`))
          .join("\n");
        break;
      }
      case "image": {
        const url = typeof block.props.url === "string" ? normalizeHref(block.props.url) : null;
        const caption = typeof block.props.caption === "string" ? block.props.caption : "";
        const name = typeof block.props.name === "string" ? block.props.name : "";
        line = url
          ? `![${escapeText(caption || name)}](<${links.href ? links.href(url) : url}>)`
          : "";
        if (url && caption) line += `\n${indent}${escapeText(caption)}`;
        break;
      }
      case "divider":
        line = "---";
        break;
      case "subpage": {
        const pageId = typeof block.props.pageId === "string" ? block.props.pageId : "";
        const title = escapeText(titles.get(pageId) ?? "");
        const href = pageId && links.page ? links.page(pageId) : null;
        line = href ? `📄 [${title || "…"}](<${href}>)` : title ? `📄 ${title}` : "";
        break;
      }
      default:
        line = text;
    }
    if (line) out.push(`${indent}${line}`);
    if (block.children.length) out.push(...render(block.children, links, titles, childIndent));
  }
  return out;
}

/**
 * Converts stored blocks to CommonMark (+ GFM task lists and strikethrough) on the
 * server, without an editor instance. Colors and underline are dropped; links go
 * through `normalizeHref`, so unsafe URLs become plain text.
 */
export function blocksToMarkdown(
  blocks: StoredBlock[],
  options: { links?: MarkdownLinks; titles?: Map<string, string> } = {},
): string {
  const lines = render(blocks, options.links ?? {}, options.titles ?? new Map(), "");
  const joined: string[] = [];
  lines.forEach((line, index) => {
    const isListItem = /^\s*(- |\d+\. )/.test(line);
    const previousIsListItem = index > 0 && /^\s*(- |\d+\. )/.test(lines[index - 1]!);
    if (index > 0) joined.push(isListItem && previousIsListItem ? "\n" : "\n\n");
    joined.push(line);
  });
  return joined.join("").trim() + "\n";
}
