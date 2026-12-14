/** Pure helpers for the sidebar page tree (no React, unit-tested). */

export type Section = "workspace" | "private";

export type TreePage = {
  id: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  position: string;
  privateOwnerId: string | null;
  kind: "page" | "database";
};

export type TreeNode = TreePage & { children: TreeNode[] };

export type PageLocation = { kind: "root"; section: Section } | { kind: "child"; parentId: string };

const byPosition = (a: TreePage, b: TreePage) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1;

export function sectionOf(page: Pick<TreePage, "privateOwnerId">): Section {
  return page.privateOwnerId ? "private" : "workspace";
}

/**
 * Builds both sections of the tree. Pages whose parent is not visible (e.g. pages
 * shared from someone else's private section) are left out until sharing lands.
 */
export function buildTree(pages: TreePage[], userId: string): Record<Section, TreeNode[]> {
  const nodes = new Map<string, TreeNode>();
  for (const page of pages) {
    if (page.privateOwnerId && page.privateOwnerId !== userId) continue;
    nodes.set(page.id, { ...page, children: [] });
  }
  const roots: Record<Section, TreeNode[]> = { workspace: [], private: [] };
  for (const node of nodes.values()) {
    if (node.parentId === null) roots[sectionOf(node)].push(node);
    else nodes.get(node.parentId)?.children.push(node);
  }
  const sort = (list: TreeNode[]) => {
    list.sort(byPosition);
    for (const node of list) sort(node.children);
  };
  sort(roots.workspace);
  sort(roots.private);
  return roots;
}

/** Siblings (sorted) that share a location. */
export function siblingsAt(pages: TreePage[], location: PageLocation, userId: string): TreePage[] {
  return pages
    .filter((p) =>
      location.kind === "child"
        ? p.parentId === location.parentId
        : p.parentId === null &&
          (location.section === "private"
            ? p.privateOwnerId === userId
            : p.privateOwnerId === null),
    )
    .sort(byPosition);
}

export function locationOf(page: TreePage): PageLocation {
  return page.parentId
    ? { kind: "child", parentId: page.parentId }
    : { kind: "root", section: sectionOf(page) };
}

export function descendantIds(pages: TreePage[], id: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const p of pages) {
    if (p.parentId) children.set(p.parentId, [...(children.get(p.parentId) ?? []), p.id]);
  }
  const out = new Set<string>();
  const stack = [...(children.get(id) ?? [])];
  while (stack.length) {
    const next = stack.pop()!;
    if (out.has(next)) continue;
    out.add(next);
    stack.push(...(children.get(next) ?? []));
  }
  return out;
}

/** Ancestors from the root down to (excluding) the page. */
export function ancestorsOf(pages: TreePage[], id: string): TreePage[] {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const out: TreePage[] = [];
  let current = byId.get(id)?.parentId ?? null;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    seen.add(current);
    const page = byId.get(current);
    if (!page) break;
    out.unshift(page);
    current = page.parentId;
  }
  return out;
}

export type DropZone = "before" | "inside" | "after";

export type MoveTarget = {
  location: PageLocation;
  /** Sibling that will sit right above the moved page (null = first). */
  beforeId: string | null;
  /** Sibling that will sit right below the moved page (null = last). */
  afterId: string | null;
};

/**
 * Translates "dropped on <targetId> at <zone>" into a location plus neighbours.
 * Returns null for invalid drops (onto itself or into its own subtree).
 */
export function resolveDrop(
  pages: TreePage[],
  userId: string,
  movingId: string,
  targetId: string,
  zone: DropZone,
): MoveTarget | null {
  if (movingId === targetId || descendantIds(pages, movingId).has(targetId)) return null;
  const target = pages.find((p) => p.id === targetId);
  if (!target) return null;

  if (zone === "inside") {
    const children = siblingsAt(pages, { kind: "child", parentId: targetId }, userId).filter(
      (p) => p.id !== movingId,
    );
    return {
      location: { kind: "child", parentId: targetId },
      beforeId: children.at(-1)?.id ?? null,
      afterId: null,
    };
  }

  const location = locationOf(target);
  const siblings = siblingsAt(pages, location, userId).filter((p) => p.id !== movingId);
  const index = siblings.findIndex((p) => p.id === targetId);
  return zone === "before"
    ? { location, beforeId: siblings[index - 1]?.id ?? null, afterId: targetId }
    : { location, beforeId: targetId, afterId: siblings[index + 1]?.id ?? null };
}

/** Destination at the end of a location (used by "Move to…" and section drops). */
export function appendTarget(
  pages: TreePage[],
  userId: string,
  movingId: string,
  location: PageLocation,
): MoveTarget | null {
  if (
    location.kind === "child" &&
    (location.parentId === movingId || descendantIds(pages, movingId).has(location.parentId))
  ) {
    return null;
  }
  const siblings = siblingsAt(pages, location, userId).filter((p) => p.id !== movingId);
  return { location, beforeId: siblings.at(-1)?.id ?? null, afterId: null };
}

/** Optimistic version of a move, so the tree updates before the server answers. */
export function applyMove(
  pages: TreePage[],
  userId: string,
  movingId: string,
  target: MoveTarget,
  position: string,
): TreePage[] {
  const parentId = target.location.kind === "child" ? target.location.parentId : null;
  const parent = parentId ? pages.find((p) => p.id === parentId) : undefined;
  const privateOwnerId =
    target.location.kind === "root"
      ? target.location.section === "private"
        ? userId
        : null
      : (parent?.privateOwnerId ?? null);
  const moved = new Set([movingId, ...descendantIds(pages, movingId)]);
  return pages.map((p) => {
    if (p.id === movingId) return { ...p, parentId, privateOwnerId, position };
    if (moved.has(p.id)) return { ...p, privateOwnerId };
    return p;
  });
}
