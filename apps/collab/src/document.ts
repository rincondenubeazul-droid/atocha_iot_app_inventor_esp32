import {
  BlockNoteEditor,
  BlockNoteSchema,
  createBlockSpec,
  defaultBlockSpecs,
} from "@blocknote/core";
import { blocksToYDoc, yDocToBlocks } from "@blocknote/core/yjs";
import {
  COLLAB_FRAGMENT,
  parseStoredBlocks,
  prepareContent,
  subpageBlockConfig,
  type PreparedContent,
} from "@repo/editor-schema";
import * as Y from "yjs";

const {
  paragraph,
  heading,
  bulletListItem,
  numberedListItem,
  checkListItem,
  toggleListItem,
  quote,
  codeBlock,
  image,
  divider,
} = defaultBlockSpecs;

/**
 * The server never renders blocks: the subpage block only needs the same
 * ProseMirror node (type, props and content) as the web editor's React block.
 */
const SubpageBlock = createBlockSpec(subpageBlockConfig, {
  render: () => {
    throw new Error("The collaboration server does not render blocks");
  },
});

/** Same block list as the web editor and `EDITOR_BLOCK_TYPES`. */
export const serverSchema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph,
    heading,
    bulletListItem,
    numberedListItem,
    checkListItem,
    toggleListItem,
    quote,
    codeBlock,
    image,
    divider,
    subpage: SubpageBlock(),
  },
});

let editor: BlockNoteEditor<
  typeof serverSchema.blockSchema,
  typeof serverSchema.inlineContentSchema,
  typeof serverSchema.styleSchema
> | null = null;

/** A headless editor (never mounted) used only to convert between Yjs and blocks. */
function getEditor() {
  editor ??= BlockNoteEditor.create({ schema: serverSchema });
  return editor;
}

/**
 * Initial Yjs state of a page that has never been edited collaboratively,
 * built from the blocks saved before Phase 4. Null when there is nothing to
 * migrate or the stored blocks do not match the schema (the page then starts
 * empty rather than with a half-converted document).
 */
export function initialStateFromBlocks(blocks: unknown): Uint8Array | null {
  const parsed = parseStoredBlocks(blocks);
  if (!parsed || parsed.length === 0) return null;
  const doc = blocksToYDoc(getEditor(), parsed as never, COLLAB_FRAGMENT);
  try {
    return Y.encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}

/**
 * State of a page with no content: one empty paragraph. The server creates it
 * (instead of each client) so two people opening a new page at the same time
 * do not both insert the document structure.
 */
export function emptyDocumentState(): Uint8Array {
  const doc = blocksToYDoc(getEditor(), [{ type: "paragraph" }], COLLAB_FRAGMENT);
  try {
    return Y.encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}

/** Blocks and plain text derived from a page's Yjs state, validated and sanitized. */
export function contentFromYDoc(doc: Y.Doc): PreparedContent {
  let blocks: unknown;
  try {
    blocks = yDocToBlocks(getEditor(), doc, COLLAB_FRAGMENT);
  } catch {
    return { ok: false, error: "invalid_content" };
  }
  return prepareContent(blocks);
}

export function encodeState(doc: Y.Doc): Uint8Array {
  return Y.encodeStateAsUpdate(doc);
}
