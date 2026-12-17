"use client";

import {
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { generateKeyBetween } from "fractional-indexing";
import { PlusIcon, Table2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { createDatabaseAction } from "@/features/databases/actions";
import { MovePageDialog } from "@/features/pages/components/move-page-dialog";
import { PageIcon } from "@/features/pages/components/page-icon";
import {
  type DropIndicator,
  TreeContext,
  type TreeActions,
} from "@/features/pages/components/tree-context";
import { TreeRow } from "@/features/pages/components/tree-row";
import {
  archivePageAction,
  createPageAction,
  movePageAction,
  renamePageAction,
  restorePageAction,
} from "@/features/pages/actions";
import {
  ancestorsOf,
  applyMove,
  buildTree,
  descendantIds,
  type DropZone,
  type MoveTarget,
  type PageLocation,
  resolveDrop,
  type Section,
  type TreePage,
} from "@/features/pages/tree";
import { useRealtimeRefresh } from "@/features/pages/use-realtime-refresh";
import { useParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { useLocalStorage } from "@/lib/use-local-storage";
import { cn } from "@/lib/utils";

type OptimisticChange =
  | { type: "move"; id: string; target: MoveTarget; position: string }
  | { type: "rename"; id: string; title: string }
  | { type: "archive"; id: string };

const sectionDropId = (section: Section) => `section:${section}`;

export function PageTree({
  workspaceId,
  workspaceSlug,
  userId,
  pages,
}: {
  workspaceId: string;
  workspaceSlug: string;
  userId: string;
  pages: TreePage[];
}) {
  const t = useTranslations();
  const message = useMessage();
  const router = useRouter();
  const params = useParams<{ pageId?: string }>();
  const currentPageId = params.pageId ?? null;

  useRealtimeRefresh([`ws:${workspaceId}`, `user:${userId}`]);

  const [optimisticPages, applyChange] = useOptimistic(
    pages,
    (state: TreePage[], change: OptimisticChange) => {
      switch (change.type) {
        case "move":
          return applyMove(state, userId, change.id, change.target, change.position);
        case "rename":
          return state.map((p) => (p.id === change.id ? { ...p, title: change.title } : p));
        case "archive": {
          const removed = new Set([change.id, ...descendantIds(state, change.id)]);
          return state.filter((p) => !removed.has(p.id));
        }
      }
    },
  );
  const tree = useMemo(() => buildTree(optimisticPages, userId), [optimisticPages, userId]);

  // Expanded pages, remembered per workspace.
  const [storedExpanded, setStoredExpanded] = useLocalStorage(`tree.expanded.${workspaceId}`);
  const expanded = useMemo(() => parseIds(storedExpanded), [storedExpanded]);
  const updateExpanded = useCallback(
    (update: (ids: Set<string>) => Set<string>) =>
      setStoredExpanded((previous) => {
        const ids = parseIds(previous);
        const next = update(ids);
        return next === ids ? previous : JSON.stringify([...next]);
      }),
    [setStoredExpanded],
  );
  const setExpanded = useCallback(
    (id: string, open: boolean) =>
      updateExpanded((ids) => {
        if (ids.has(id) === open) return ids;
        const next = new Set(ids);
        if (open) next.add(id);
        else next.delete(id);
        return next;
      }),
    [updateExpanded],
  );
  // Reveal the current page once per navigation (the user may collapse it again).
  const revealedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!currentPageId || revealedFor.current === currentPageId) return;
    if (!pages.some((page) => page.id === currentPageId)) return;
    revealedFor.current = currentPageId;
    const ancestors = ancestorsOf(pages, currentPageId).map((ancestor) => ancestor.id);
    updateExpanded((ids) =>
      ancestors.every((id) => ids.has(id)) ? ids : new Set([...ids, ...ancestors]),
    );
  }, [currentPageId, pages, updateExpanded]);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [movingPage, setMovingPage] = useState<TreePage | null>(null);

  const move = useCallback(
    (id: string, target: MoveTarget) => {
      // Provisional position so the optimistic tree keeps the right order.
      const positionOf = (pid: string | null) =>
        pid ? (pages.find((p) => p.id === pid)?.position ?? null) : null;
      let position: string;
      try {
        position = generateKeyBetween(positionOf(target.beforeId), positionOf(target.afterId));
      } catch {
        position = generateKeyBetween(positionOf(target.beforeId), null);
      }
      if (target.location.kind === "child") setExpanded(target.location.parentId, true);
      startTransition(async () => {
        applyChange({ type: "move", id, target, position });
        const result = await movePageAction({ pageId: id, ...target });
        if (!result.ok) toast.error(message(result.error));
      });
    },
    [applyChange, message, pages, setExpanded],
  );

  const actions: Omit<TreeActions, "draggingId" | "dropIndicator"> = useMemo(
    () => ({
      workspaceSlug,
      currentPageId,
      isExpanded: (id) => expanded.has(id),
      setExpanded,
      renamingId,
      startRename: setRenamingId,
      rename: (page, title) =>
        startTransition(async () => {
          applyChange({ type: "rename", id: page.id, title });
          const result = await renamePageAction({ pageId: page.id, title });
          if (!result.ok) toast.error(message(result.error));
        }),
      create: (location: PageLocation, kind = "page") =>
        startTransition(async () => {
          const result =
            kind === "database"
              ? await createDatabaseAction({ workspaceId, location })
              : await createPageAction({ workspaceId, location });
          if (!result.ok) {
            toast.error(message(result.error));
            return;
          }
          router.push(routes.page(workspaceSlug, result.data.id));
        }),
      archive: (page) => {
        const title = page.title.trim() || t("common.untitled");
        const affected = new Set([page.id, ...descendantIds(pages, page.id)]);
        startTransition(async () => {
          applyChange({ type: "archive", id: page.id });
          const result = await archivePageAction({ pageId: page.id });
          if (!result.ok) {
            toast.error(message(result.error));
            return;
          }
          if (currentPageId && affected.has(currentPageId))
            router.push(routes.workspace(workspaceSlug));
          toast(t("sidebar.movedToTrash", { title }), {
            action: {
              label: t("sidebar.undo"),
              onClick: () =>
                startTransition(async () => {
                  const undo = await restorePageAction({ pageId: page.id });
                  if (!undo.ok) toast.error(message(undo.error));
                }),
            },
          });
        });
      },
      openMoveDialog: setMovingPage,
    }),
    [
      applyChange,
      currentPageId,
      expanded,
      message,
      pages,
      renamingId,
      router,
      setExpanded,
      t,
      workspaceId,
      workspaceSlug,
    ],
  );

  // ---- Drag and drop (pointer/touch). Keyboard users have "Move to…" in the row menu.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator>(null);
  const [sectionTarget, setSectionTarget] = useState<Section | null>(null);
  const dragging = draggingId ? optimisticPages.find((p) => p.id === draggingId) : undefined;

  const zoneFor = (event: DragMoveEvent): DropZone | null => {
    const { over, activatorEvent, delta } = event;
    if (!over || String(over.id).startsWith("section:")) return null;
    const startY =
      activatorEvent instanceof MouseEvent || activatorEvent instanceof PointerEvent
        ? activatorEvent.clientY
        : "touches" in activatorEvent
          ? ((activatorEvent as TouchEvent).touches[0]?.clientY ?? 0)
          : 0;
    const y = startY + delta.y;
    const ratio = (y - over.rect.top) / over.rect.height;
    return ratio < 0.28 ? "before" : ratio > 0.72 ? "after" : "inside";
  };

  const onDragStart = (event: DragStartEvent) => setDraggingId(String(event.active.id));
  const onDragMove = (event: DragMoveEvent) => {
    const overId = event.over ? String(event.over.id) : null;
    if (overId?.startsWith("section:")) {
      setDropIndicator(null);
      setSectionTarget(overId.slice("section:".length) as Section);
      return;
    }
    setSectionTarget(null);
    const zone = zoneFor(event);
    const valid =
      overId && zone
        ? resolveDrop(optimisticPages, userId, String(event.active.id), overId, zone)
        : null;
    setDropIndicator(valid && overId && zone ? { targetId: overId, zone } : null);
  };
  const reset = () => {
    setDraggingId(null);
    setDropIndicator(null);
    setSectionTarget(null);
  };
  const onDragEnd = (event: DragEndEvent) => {
    const id = String(event.active.id);
    const indicator = dropIndicator;
    const section = sectionTarget;
    reset();
    if (section) {
      const siblings = tree[section].filter((n) => n.id !== id);
      move(id, {
        location: { kind: "root", section },
        beforeId: siblings.at(-1)?.id ?? null,
        afterId: null,
      });
      return;
    }
    if (!indicator) return;
    const target = resolveDrop(optimisticPages, userId, id, indicator.targetId, indicator.zone);
    if (target) move(id, target);
  };

  const context: TreeActions = { ...actions, draggingId, dropIndicator };

  return (
    <TreeContext value={context}>
      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={reset}
      >
        <div className="grid gap-4">
          {(["workspace", "private"] as const).map((section) => (
            <TreeSection
              key={section}
              section={section}
              label={
                section === "workspace"
                  ? t("sidebar.workspaceSection")
                  : t("sidebar.privateSection")
              }
              nodes={tree[section]}
              highlighted={sectionTarget === section}
              onCreate={(kind) => actions.create({ kind: "root", section }, kind)}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging ? (
            <div className="flex h-8 max-w-56 items-center gap-2 rounded-md border bg-popover px-2 text-sm shadow-md">
              <PageIcon icon={dragging.icon} kind={dragging.kind} />
              <span className="truncate">{dragging.title.trim() || t("common.untitled")}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      <MovePageDialog
        page={movingPage}
        pages={optimisticPages}
        userId={userId}
        onOpenChange={(open) => !open && setMovingPage(null)}
        onMove={(target) => {
          if (movingPage) move(movingPage.id, target);
          setMovingPage(null);
          toast.success(t("sidebar.moved"));
        }}
      />
    </TreeContext>
  );
}

const sectionButton =
  "inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";

function TreeSection({
  section,
  label,
  nodes,
  highlighted,
  onCreate,
}: {
  section: Section;
  label: string;
  nodes: ReturnType<typeof buildTree>[Section];
  highlighted: boolean;
  onCreate: (kind: "page" | "database") => void;
}) {
  const t = useTranslations("sidebar");
  const { setNodeRef } = useDroppable({ id: sectionDropId(section) });
  const headingId = `tree-section-${section}`;
  return (
    <section aria-labelledby={headingId}>
      <div
        ref={setNodeRef}
        className={cn(
          "group flex h-7 items-center justify-between rounded-md px-2",
          highlighted && "bg-primary/15 ring-1 ring-primary/40",
        )}
      >
        <h2 id={headingId} className="text-xs font-medium text-muted-foreground">
          {label}
        </h2>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onCreate("database")}
            aria-label={t("addDatabaseIn", { section: label })}
            className={sectionButton}
          >
            <Table2Icon aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onCreate("page")}
            aria-label={t("addPageIn", { section: label })}
            className={sectionButton}
          >
            <PlusIcon aria-hidden className="size-4" />
          </button>
        </div>
      </div>
      {nodes.length > 0 ? (
        <ul aria-labelledby={headingId}>
          {nodes.map((node) => (
            <TreeRow key={node.id} node={node} depth={0} />
          ))}
        </ul>
      ) : (
        <p className="px-2 py-1 text-xs text-muted-foreground">{t("emptySection")}</p>
      )}
    </section>
  );
}

function parseIds(raw: string | null | undefined): Set<string> {
  if (!raw) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    return new Set(
      Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
}
