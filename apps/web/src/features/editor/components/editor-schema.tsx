"use client";

import { BlockNoteSchema, defaultBlockSpecs } from "@blocknote/core";
import { createReactBlockSpec } from "@blocknote/react";
import { subpageBlockConfig } from "@repo/editor-schema";
import { SubpageCard, SubpageExport } from "@/features/editor/components/subpage-card";

const SubpageBlock = createReactBlockSpec(subpageBlockConfig, {
  render: ({ block }) => <SubpageCard pageId={block.props.pageId} />,
  toExternalHTML: ({ block }) => <SubpageExport pageId={block.props.pageId} />,
});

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
 * The blocks the editor offers: the same list as `EDITOR_BLOCK_TYPES`, which the
 * server enforces. Tables, video, audio and generic files are left out of the MVP.
 */
export const editorSchema = BlockNoteSchema.create({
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

export type EditorSchema = typeof editorSchema;
export type EditorPartialBlock = EditorSchema["PartialBlock"];
