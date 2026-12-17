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

/** Name of the Yjs XmlFragment that holds a page's blocks (client and collaboration server). */
export const COLLAB_FRAGMENT = "document-store";

/** Size limit of a page's Yjs state, the same as `public.collab_store_document`. */
export const MAX_YDOC_BYTES = 16 * 1024 * 1024;

const DOCUMENT_NAME = /^page:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Collaboration document of a page: `page:<uuid>`. */
export function collabDocumentName(pageId: string): string {
  return `page:${pageId}`;
}

/** Page id of a collaboration document name, or null when the name is not valid. */
export function pageIdFromDocumentName(name: string): string | null {
  return DOCUMENT_NAME.exec(name)?.[1] ?? null;
}
