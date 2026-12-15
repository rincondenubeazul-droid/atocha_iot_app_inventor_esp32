"use client";

import { BlockNoteSchema, createExtension, defaultBlockSpecs } from "@blocknote/core";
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
