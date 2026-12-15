/**
 * Block types the editor offers. The database does not check them, but the server
 * rejects documents with other types so the stored JSON stays predictable for the
 * collaboration server (Phase 4), search, AI and export.
 */
export const EDITOR_BLOCK_TYPES = [
  "paragraph",
  "heading",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  "quote",
  "codeBlock",
  "image",
  "divider",
  "subpage",
] as const;

export type EditorBlockType = (typeof EDITOR_BLOCK_TYPES)[number];

/** Same limits as `public.save_page_content`. */
export const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
export const MAX_PLAIN_TEXT_CHARS = 500_000;
export const MAX_NESTING_DEPTH = 32;

/** Same list as `private.allowed_upload_mime_types()` and the bucket configuration. */
export const ALLOWED_UPLOAD_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
] as const;

export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export function isAllowedUploadMimeType(value: string): value is AllowedUploadMimeType {
  return (ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(value);
}

/** Configuration of the custom "subpage" block (a link card to a child page). */
export const subpageBlockConfig = {
  type: "subpage",
  propSchema: { pageId: { default: "" } },
  content: "none",
} as const;

/** Preset page covers (`preset:<name>` in `pages.cover_url`). */
export const COVER_PRESETS = ["aurora", "dusk", "ocean", "meadow", "sand", "graphite"] as const;
export type CoverPreset = (typeof COVER_PRESETS)[number];
