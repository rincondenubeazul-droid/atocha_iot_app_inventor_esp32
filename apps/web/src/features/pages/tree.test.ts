import { generateKeyBetween } from "fractional-indexing";
import { describe, expect, it } from "vitest";
import {
  ancestorsOf,
  appendTarget,
  applyMove,
  buildTree,
  descendantIds,
  resolveDrop,
  type TreePage,
} from "./tree";

const me = "user-me";
const other = "user-other";

function page(
  id: string,
  parentId: string | null,
  position: string,
  privateOwnerId: string | null = null,
): TreePage {
  return { id, parentId, title: id, icon: null, position, privateOwnerId, kind: "page" };
}

// Workspace: A (a0) [A1 (a0), A2 (a1) [A2x (a0)]], B (a1)
// Private (me): P (a0); someone else's private page: Q
const pages: TreePage[] = [
  page("B", null, "a1"),
  page("A", null, "a0"),
  page("A2", "A", "a1"),
  page("A1", "A", "a0"),
  page("A2x", "A2", "a0"),
  page("P", null, "a0", me),
  page("Q", null, "a0", other),
];

describe("buildTree", () => {
  it("groups roots by section, sorts by position and nests children", () => {
    const tree = buildTree(pages, me);
    expect(tree.workspace.map((n) => n.id)).toEqual(["A", "B"]);
    expect(tree.workspace[0]!.children.map((n) => n.id)).toEqual(["A1", "A2"]);
    expect(tree.workspace[0]!.children[1]!.children.map((n) => n.id)).toEqual(["A2x"]);
    expect(tree.private.map((n) => n.id)).toEqual(["P"]);
  });

  it("never shows other people's private pages", () => {
    const tree = buildTree(pages, me);
    expect(JSON.stringify(tree)).not.toContain('"Q"');
  });
});

describe("descendantIds / ancestorsOf", () => {
  it("walks the subtree and the ancestor chain", () => {
    expect([...descendantIds(pages, "A")].sort()).toEqual(["A1", "A2", "A2x"]);
    expect(ancestorsOf(pages, "A2x").map((p) => p.id)).toEqual(["A", "A2"]);
    expect(ancestorsOf(pages, "A")).toEqual([]);
  });
});

describe("resolveDrop", () => {
  it("drops before and after siblings", () => {
    expect(resolveDrop(pages, me, "B", "A", "before")).toEqual({
      location: { kind: "root", section: "workspace" },
      beforeId: null,
      afterId: "A",
    });
    expect(resolveDrop(pages, me, "A1", "A2", "after")).toEqual({
      location: { kind: "child", parentId: "A" },
      beforeId: "A2",
      afterId: null,
    });
  });

  it("drops inside a page at the end of its children", () => {
    expect(resolveDrop(pages, me, "B", "A", "inside")).toEqual({
      location: { kind: "child", parentId: "A" },
      beforeId: "A2",
      afterId: null,
    });
  });

  it("rejects drops onto itself or into its own subtree", () => {
    expect(resolveDrop(pages, me, "A", "A", "inside")).toBeNull();
    expect(resolveDrop(pages, me, "A", "A2x", "after")).toBeNull();
  });

  it("ignores the moving page when finding neighbours", () => {
    expect(resolveDrop(pages, me, "A1", "A2", "before")).toEqual({
      location: { kind: "child", parentId: "A" },
      beforeId: null,
      afterId: "A2",
    });
  });
});

describe("appendTarget", () => {
  it("appends to a section or a parent and refuses cycles", () => {
    expect(appendTarget(pages, me, "A", { kind: "root", section: "private" })).toEqual({
      location: { kind: "root", section: "private" },
      beforeId: "P",
      afterId: null,
    });
    expect(appendTarget(pages, me, "A", { kind: "child", parentId: "A2" })).toBeNull();
  });
});

describe("applyMove", () => {
  it("moves a subtree to the private section optimistically", () => {
    const target = appendTarget(pages, me, "A", { kind: "root", section: "private" })!;
    const position = generateKeyBetween("a0", null);
    const next = applyMove(pages, me, "A", target, position);
    const tree = buildTree(next, me);
    expect(tree.workspace.map((n) => n.id)).toEqual(["B"]);
    expect(tree.private.map((n) => n.id)).toEqual(["P", "A"]);
    expect(next.find((p) => p.id === "A2x")!.privateOwnerId).toBe(me);
  });
});
