import { COVER_PRESETS, type CoverPreset } from "./constants";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FILE_URL = new RegExp(`^/api/files/(${UUID})$`);

/** URL under which the app serves an uploaded file (permission check + signed URL). */
export function fileUrl(fileId: string): string {
  return `/api/files/${fileId}`;
}

/** Returns the file id of an app file URL, or null for anything else. */
export function parseFileUrl(url: string): string | null {
  return FILE_URL.exec(url)?.[1] ?? null;
}

/**
 * Mirrors the link rule of `private.content_urls_are_safe`: http(s) with a host,
 * mailto, app-relative paths (not protocol-relative) and in-page anchors.
 */
const SAFE_HREF = /^(https?:\/\/[^/\s]|mailto:\S|\/(?![/\\])|#)/i;

export function isSafeHref(href: string): boolean {
  return SAFE_HREF.test(href);
}

/**
 * Best-effort repair of links typed without a scheme ("example.com/a" becomes
 * "https://example.com/a"). Returns null when the link cannot be made safe.
 */
export function normalizeHref(href: string): string | null {
  const trimmed = href.trim();
  if (isSafeHref(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]\S*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export type CoverValue = { kind: "file"; fileId: string } | { kind: "preset"; preset: CoverPreset };

/** Parses `pages.cover_url` (same rule as the `pages_cover_url_format` constraint). */
export function parseCover(value: string | null | undefined): CoverValue | null {
  if (!value) return null;
  const fileId = parseFileUrl(value);
  if (fileId) return { kind: "file", fileId };
  if (value.startsWith("preset:")) {
    const preset = value.slice("preset:".length);
    if ((COVER_PRESETS as readonly string[]).includes(preset)) {
      return { kind: "preset", preset: preset as CoverPreset };
    }
  }
  return null;
}

export function coverValue(cover: CoverValue): string {
  return cover.kind === "file" ? fileUrl(cover.fileId) : `preset:${cover.preset}`;
}
