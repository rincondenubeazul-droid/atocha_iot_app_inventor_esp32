/**
 * Builds the Markdown file of a page: its title as a level-1 heading and the
 * body produced by the editor. App-relative links (uploaded images, subpages)
 * become absolute so the file keeps working outside the app.
 */
export function buildMarkdownExport({
  title,
  icon,
  body,
  origin,
}: {
  title: string;
  icon: string | null;
  body: string;
  origin: string;
}): string {
  const heading = `# ${icon ? `${icon} ` : ""}${title.trim()}`.trimEnd();
  const absolute = body.replace(/\]\((\/(?!\/)[^)\s]*)\)/g, (_match, path: string) => {
    return `](${origin}${path})`;
  });
  return `${heading}\n\n${absolute.trim()}\n`;
}

/** File name for an exported page: the title in lowercase ASCII with dashes. */
export function markdownFileName(title: string, fallback: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return `${base || fallback}.md`;
}
