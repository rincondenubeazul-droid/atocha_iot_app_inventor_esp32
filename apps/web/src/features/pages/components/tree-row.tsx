"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import {
  ChevronRightIcon,
  FolderInputIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  Table2Icon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useCallback, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageIcon } from "@/features/pages/components/page-icon";
import { useTree } from "@/features/pages/components/tree-context";
import type { TreeNode } from "@/features/pages/tree";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

const iconButton =
  "inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function TreeRow({ node, depth }: { node: TreeNode; depth: number }) {
  const t = useTranslations();
  const tree = useTree();
  const title = node.title.trim() || t("common.untitled");
  const expanded = tree.isExpanded(node.id);
  const hasChildren = node.children.length > 0;
  const active = tree.currentPageId === node.id;
  const renaming = tree.renamingId === node.id;

  const drag = useDraggable({ id: node.id, data: { title }, disabled: renaming });
  const drop = useDroppable({ id: node.id, disabled: tree.draggingId === node.id });
  const setRefs = useCallback(
    (element: HTMLDivElement | null) => {
      drag.setNodeRef(element);
      drop.setNodeRef(element);
    },
    [drag, drop],
  );
  const indicator = tree.dropIndicator?.targetId === node.id ? tree.dropIndicator.zone : null;

  return (
    <li>
      <div
        ref={setRefs}
        {...drag.listeners}
        data-dragging={drag.isDragging || undefined}
        className={cn(
          "group relative flex h-8 items-center gap-0.5 rounded-md pr-1 text-sm hover:bg-sidebar-accent data-dragging:opacity-40",
          active && "bg-sidebar-accent font-medium",
          indicator === "inside" && "bg-primary/15 ring-1 ring-primary/40",
        )}
        style={{ paddingLeft: depth * 12 + 4 }}
      >
        {indicator === "before" || indicator === "after" ? (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute right-1 left-1 h-0.5 rounded bg-primary",
              indicator === "before" ? "-top-px" : "-bottom-px",
            )}
            style={{ left: depth * 12 + 4 }}
          />
        ) : null}
        {hasChildren ? (
          <button
            type="button"
            className={iconButton}
            aria-expanded={expanded}
            aria-label={
              expanded ? t("sidebar.collapsePage", { title }) : t("sidebar.expandPage", { title })
            }
            onClick={() => tree.setExpanded(node.id, !expanded)}
          >
            <ChevronRightIcon
              aria-hidden
              className={cn(
                "size-3.5 transition-transform motion-reduce:transition-none",
                expanded && "rotate-90",
              )}
            />
          </button>
        ) : (
          <span aria-hidden className="size-6 shrink-0" />
        )}

        {renaming ? (
          <RenameInput
            title={node.title}
            label={t("sidebar.renameLabel", { title })}
            onDone={(value) => {
              tree.startRename(null);
              if (value !== null && value.trim() !== node.title.trim()) tree.rename(node, value);
            }}
          />
        ) : (
          <Link
            href={routes.page(tree.workspaceSlug, node.id)}
            aria-current={active ? "page" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-sm px-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            draggable={false}
          >
            <PageIcon icon={node.icon} kind={node.kind} />
            <span className={cn("truncate", !node.title.trim() && "text-muted-foreground")}>
              {title}
            </span>
          </Link>
        )}

        <div className="flex shrink-0 items-center opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
          <DropdownMenu>
            <DropdownMenuTrigger
              className={iconButton}
              aria-label={t("sidebar.actionsFor", { title })}
            >
              <MoreHorizontalIcon aria-hidden className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuItem onSelect={() => tree.startRename(node.id)}>
                <PencilIcon aria-hidden className="size-4" />
                {t("sidebar.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => tree.openMoveDialog(node)}>
                <FolderInputIcon aria-hidden className="size-4" />
                {t("sidebar.moveTo")}
              </DropdownMenuItem>
              {node.kind === "database" ? null : (
                <DropdownMenuItem
                  onSelect={() => {
                    tree.setExpanded(node.id, true);
                    tree.create({ kind: "child", parentId: node.id }, "database");
                  }}
                >
                  <Table2Icon aria-hidden className="size-4" />
                  {t("sidebar.newDatabaseInside")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => tree.archive(node)}>
                <Trash2Icon aria-hidden className="size-4" />
                {t("sidebar.moveToTrash")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            className={iconButton}
            aria-label={t("sidebar.addSubpageIn", { title })}
            onClick={() => {
              tree.setExpanded(node.id, true);
              tree.create({ kind: "child", parentId: node.id });
            }}
          >
            <PlusIcon aria-hidden className="size-4" />
          </button>
        </div>
      </div>
      {hasChildren && expanded ? (
        <ul>
          {node.children.map((child) => (
            <TreeRow key={child.id} node={child} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function RenameInput({
  title,
  label,
  onDone,
}: {
  title: string;
  label: string;
  onDone: (value: string | null) => void;
}) {
  const [value, setValue] = useState(title);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") onDone(value);
    if (event.key === "Escape") onDone(null);
  };
  return (
    <input
      aria-label={label}
      autoFocus
      value={value}
      maxLength={2000}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => onDone(value)}
      onFocus={(event) => event.currentTarget.select()}
      className="mx-1 h-6 min-w-0 flex-1 rounded-sm border border-input bg-background px-1.5 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}
