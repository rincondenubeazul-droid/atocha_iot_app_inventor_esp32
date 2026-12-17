"use client";

import {
  type BlockNoteEditor,
  BlockNoteSchema,
  createExtension,
  defaultBlockSpecs,
} from "@blocknote/core";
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

type RenderArgs = Parameters<NonNullable<typeof checkListItem.implementation.render>>;

/**
 * BlockNote's task checkbox has no accessible name: name it after the task's
 * text, falling back to a generic label while the task is empty. It is not
 * reachable with Tab (Tab nests blocks), so it also announces `toggleTaskShortcut`.
 */
function accessibleCheckListItem(fallbackLabel: string): typeof checkListItem {
  const render = checkListItem.implementation.render;
  if (!render) return checkListItem;
  return {
    ...checkListItem,
    implementation: {
      ...checkListItem.implementation,
      render(this: ThisParameterType<typeof render>, ...args: RenderArgs) {
        const rendered = render.apply(this, args);
        const [block] = args;
        const checkbox = rendered.dom.querySelector?.('input[type="checkbox"]');
        if (checkbox && rendered.contentDOM) {
          const id = `bn-task-${block.id}`;
          rendered.contentDOM.id = id;
          checkbox.setAttribute("aria-labelledby", id);
          checkbox.setAttribute("aria-label", fallbackLabel);
          checkbox.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
        }
        return rendered;
      },
    },
  };
}

/** Ctrl+Enter (Cmd+Enter on Mac) ticks or unticks the task where the cursor is. */
export const toggleTaskShortcut = createExtension({
  key: "orbiToggleTask",
  keyboardShortcuts: {
    "Mod-Enter": ({ editor }) => {
      if (!editor.isEditable) return false;
      const { block } = editor.getTextCursorPosition();
      if (block.type !== "checkListItem") return false;
      editor.updateBlock(block, { props: { checked: !block.props.checked } });
      return true;
    },
  },
});

/**
 * Adds an empty paragraph below the block under the cursor when that block has
 * no text (subpage card, image, divider) and the cursor is not inside text, and
 * moves the cursor there. `onlyLast` limits it to the document's last block.
 */
function addParagraphBelow(editor: BlockNoteEditor, onlyLast: boolean): boolean {
  if (!editor.isEditable) return false;
  if (editor.prosemirrorState.selection.$from.parent.isTextblock) return false;
  const { block, nextBlock } = editor.getTextCursorPosition();
  if (onlyLast && nextBlock) return false;
  if (editor.schema.blockSchema[block.type]?.content !== "none") return false;
  editor.transact(() => {
    const [paragraph] = editor.insertBlocks([{ type: "paragraph" }], block, "after");
    if (paragraph) editor.setTextCursorPosition(paragraph, "start");
  });
  return true;
}

/**
 * Keyboard path out of a block without text. With the cursor on a subpage card,
 * image or divider (Ctrl+End when the page ends in one), BlockNote ignores Enter
 * and ArrowDown, or inserts a bare node that the Yjs binding drops: Enter now adds
 * a paragraph below, and so does ArrowDown on the last block.
 */
export const paragraphBelowBlock = createExtension({
  key: "orbiParagraphBelowBlock",
  runsBefore: ["nodeSelectionKeyboard", "trailingNode"],
  keyboardShortcuts: {
    Enter: ({ editor }) => addParagraphBelow(editor, false),
    ArrowDown: ({ editor }) => addParagraphBelow(editor, true),
  },
});

/**
 * The blocks the editor offers: the same list as `EDITOR_BLOCK_TYPES`, which the
 * server enforces. Tables, video, audio and generic files are left out of the MVP.
 */
export function createEditorSchema(labels: { task: string }) {
  return BlockNoteSchema.create({
    blockSpecs: {
      paragraph,
      heading,
      bulletListItem,
      numberedListItem,
      checkListItem: accessibleCheckListItem(labels.task),
      toggleListItem,
      quote,
      codeBlock,
      image,
      divider,
      subpage: SubpageBlock(),
    },
  });
}

export type EditorSchema = ReturnType<typeof createEditorSchema>;
export type EditorPartialBlock = EditorSchema["PartialBlock"];
export type EditorInstance = EditorSchema["BlockNoteEditor"];
export type EditorBlock = EditorSchema["Block"];
