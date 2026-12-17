/**
 * Pure helpers of the account export (file layout, CSV): no I/O, unit tested.
 */

export type ExportPage = {
  id: string;
  parent_id: string | null;
  database_id: string | null;
  private_owner_id: string | null;
  kind: "page" | "database";
  title: string;
  position: string;
};

const MAX_NAME = 80;

/** A safe file or folder name on Windows, macOS and Linux. */
export function safeName(title: string, fallback: string): string {
  const cleaned = title
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .slice(0, MAX_NAME)
    .trim();
  if (!cleaned || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned)) return fallback;
  return cleaned;
}

/** Returns `name`, or `name (2)`, `name (3)`… so it is unique in `taken` (case-insensitive). */
export function uniqueName(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = `${name} (${i})`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

export type PlannedPage = {
  /** Path of the page's file: `.md` for pages and rows, `.csv` for databases. */
  file: string;
  /** Folder that holds its children (subpages or database rows). */
  folder: string;
};

/**
 * Lays out a workspace's page tree as files: every page is `<Título>.md` and its
 * children go in the folder `<Título>/`; a database is `<Título>.csv` with its
 * rows in `<Título>/`. Root pages go under the shared or private section folder.
 */
export function planPages(
  pages: ExportPage[],
  options: { root: string; sharedFolder: string; privateFolder: string; untitled: string },
): Map<string, PlannedPage> {
  const children = new Map<string | null, ExportPage[]>();
  const ids = new Set(pages.map((page) => page.id));
  for (const page of pages) {
    // A page whose parent is not exported (archived, not visible) becomes a root.
    const parent = page.parent_id && ids.has(page.parent_id) ? page.parent_id : null;
    const list = children.get(parent) ?? [];
    list.push(page);
    children.set(parent, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  }

  const plan = new Map<string, PlannedPage>();
  const taken = new Map<string, Set<string>>();
  const place = (page: ExportPage, folder: string) => {
    const names = taken.get(folder) ?? new Set<string>();
    taken.set(folder, names);
    // Reserve the name for both the file and the folder of children.
    const name = uniqueName(safeName(page.title, options.untitled), names);
    const extension = page.kind === "database" ? "csv" : "md";
    const planned = { file: `${folder}/${name}.${extension}`, folder: `${folder}/${name}` };
    plan.set(page.id, planned);
    for (const child of children.get(page.id) ?? []) place(child, planned.folder);
  };
  for (const page of children.get(null) ?? []) {
    const section = page.private_owner_id ? options.privateFolder : options.sharedFolder;
    place(page, `${options.root}/${section}`);
  }
  return plan;
}

/** Relative link from one file of the archive to another (POSIX paths, URL-encoded). */
export function relativeLink(fromFile: string, toFile: string): string {
  const from = fromFile.split("/").slice(0, -1);
  const to = toFile.split("/");
  let common = 0;
  while (common < from.length && common < to.length - 1 && from[common] === to[common]) common++;
  const up = from.slice(common).map(() => "..");
  return [...up, ...to.slice(common)]
    .map(encodeURIComponent)
    .join("/")
    .replace(/%2E%2E/g, "..");
}

/** RFC 4180 CSV with a BOM so spreadsheets open it as UTF-8. */
export function toCsv(rows: string[][]): string {
  const cell = (value: string) => {
    // Neutralize formulas when the file is opened in a spreadsheet (CSV injection).
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `﻿${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
