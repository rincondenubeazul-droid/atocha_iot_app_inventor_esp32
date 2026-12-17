"use client";

import { createContext, use } from "react";
import type { DropZone, PageLocation, TreePage } from "@/features/pages/tree";

export type DropIndicator = { targetId: string; zone: DropZone } | null;

export type TreeActions = {
  workspaceSlug: string;
  currentPageId: string | null;
  draggingId: string | null;
  dropIndicator: DropIndicator;
  isExpanded: (id: string) => boolean;
  setExpanded: (id: string, expanded: boolean) => void;
  renamingId: string | null;
  startRename: (id: string | null) => void;
  rename: (page: TreePage, title: string) => void;
  create: (location: PageLocation, kind?: "page" | "database") => void;
  archive: (page: TreePage) => void;
  openMoveDialog: (page: TreePage) => void;
};

export const TreeContext = createContext<TreeActions | null>(null);

export function useTree() {
  const value = use(TreeContext);
  if (!value) throw new Error("useTree must be used inside <PageTree>");
  return value;
}
