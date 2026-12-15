import { request } from "node:http";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { COLLAB_FRAGMENT, collabDocumentName } from "@repo/editor-schema";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { initialStateFromBlocks } from "./document";
import { createCollabServer, type ServerNotice } from "./server";
import type { PageAccess, PageStore, SaveInput, StoredDocument } from "./store";

const PAGE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const EDITOR = "00000000-0000-4000-8000-00000000000e";
const VIEWER = "00000000-0000-4000-8000-00000000000f";

function paragraph(id: string, text: string) {
  return {
    id,
    type: "paragraph",
    props: {},
    content: [{ type: "text", text, styles: {} }],
    children: [],
  };
}

class MemoryStore implements PageStore {
  access = new Map<string, PageAccess>([
    [EDITOR, "edit"],
    [VIEWER, "view"],
  ]);
  documents = new Map<string, StoredDocument>([[PAGE, { state: null, blocks: [] }]]);
  saves: Array<{ pageId: string } & SaveInput> = [];

  async verifyToken(token: string) {
    return this.access.has(token) ? { userId: token, expiresAt: Date.now() + 3_600_000 } : null;
  }
  async pageAccess(userId: string, pageId: string) {
    return pageId === PAGE ? (this.access.get(userId) ?? null) : null;
  }
  async load(pageId: string) {
    return this.documents.get(pageId) ?? null;
  }
  async save(pageId: string, input: SaveInput) {
    this.saves.push({ pageId, ...input });
    this.documents.set(pageId, { state: input.state, blocks: input.blocks });
  }
}

async function waitFor(check: () => boolean, timeout = 5000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

let cleanup: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  for (const fn of cleanup.reverse()) await fn();
  cleanup = [];
});

async function startServer(store: PageStore, allowedOrigins: string[] = []) {
  const server = createCollabServer({
    store,
    port: 0,
    host: "127.0.0.1",
    debounceMs: 0,
    maxDebounceMs: 0,
    connectionsPerMinute: 0,
    allowedOrigins,
  });
  await server.listen();
  cleanup.push(() => server.destroy());
  return server.address.port;
}

function connect(port: number, token: string, pageId = PAGE) {
  const document = new Y.Doc();
  const notices: ServerNotice[] = [];
  const state = { synced: false, failure: null as string | null };
  const provider = new HocuspocusProvider({
    url: `ws://127.0.0.1:${port}`,
    name: collabDocumentName(pageId),
    document,
    token,
    onSynced: () => {
      state.synced = true;
    },
    onAuthenticationFailed: ({ reason }) => {
      state.failure = reason;
    },
    onStateless: ({ payload }) => {
      notices.push(JSON.parse(payload) as ServerNotice);
    },
  });
  cleanup.push(() => {
    provider.destroy();
    document.destroy();
  });
  return { provider, document, notices, state };
}

/** Writes blocks into a client's document, as the editor would. */
function write(document: Y.Doc, blocks: unknown[]) {
  const state = initialStateFromBlocks(blocks);
  if (state) Y.applyUpdate(document, state);
}

describe("collaboration server", () => {
  it("answers the health check and nothing else over HTTP", async () => {
    const port = await startServer(new MemoryStore());
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(404);
  });

  it("saves editors' changes with derived blocks and tells the clients", async () => {
    const store = new MemoryStore();
    const port = await startServer(store);
    const alice = connect(port, EDITOR);
    const bob = connect(port, VIEWER);
    await waitFor(() => alice.state.synced && bob.state.synced);
    expect(alice.provider.authorizedScope).toBe("read-write");

    write(alice.document, [paragraph("p1", "Hola equipo")]);

    await waitFor(() => store.saves.length > 0 && alice.notices.some((n) => n.type === "saved"));
    const saved = store.saves.at(-1)!;
    expect(saved).toMatchObject({ pageId: PAGE, plainText: "Hola equipo", userId: EDITOR });
    expect(saved.blocks[0]).toMatchObject({ id: "p1", type: "paragraph" });
    // The viewer receives the change live.
    await waitFor(() => bob.document.getXmlFragment(COLLAB_FRAGMENT).length > 0);
  });

  it("ignores changes from read-only connections", async () => {
    const store = new MemoryStore();
    const port = await startServer(store);
    const viewer = connect(port, VIEWER);
    const editor = connect(port, EDITOR);
    await waitFor(() => viewer.state.synced && editor.state.synced);
    expect(viewer.provider.authorizedScope).toBe("readonly");

    write(viewer.document, [paragraph("v1", "No debería guardarse")]);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(store.saves).toHaveLength(0);
    expect(editor.document.getXmlFragment(COLLAB_FRAGMENT).length).toBe(0);
  });

  it("migrates pages saved as blocks before collaboration", async () => {
    const store = new MemoryStore();
    store.documents.set(PAGE, { state: null, blocks: [paragraph("old", "Contenido de antes")] });
    const port = await startServer(store);
    const client = connect(port, VIEWER);
    await waitFor(() => client.state.synced);
    expect(client.document.getXmlFragment(COLLAB_FRAGMENT).toString()).toContain(
      "Contenido de antes",
    );
  });

  it("rejects invalid tokens and users without access", async () => {
    const store = new MemoryStore();
    const port = await startServer(store);
    const stranger = connect(port, "not-a-token");
    const otherPage = connect(port, EDITOR, "ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee");
    await waitFor(() => stranger.state.failure !== null && otherPage.state.failure !== null);
    expect(stranger.state.failure).toBe("invalid-token");
    expect(otherPage.state.failure).toBe("forbidden");
  });

  it("refuses WebSocket upgrades from other origins", async () => {
    const port = await startServer(new MemoryStore(), ["https://app.example"]);
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request({
        host: "127.0.0.1",
        port,
        headers: {
          Connection: "Upgrade",
          Upgrade: "websocket",
          Origin: "https://evil.example",
          "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
          "Sec-WebSocket-Version": "13",
        },
      });
      req.on("response", (res) => resolve(res.statusCode));
      req.on("upgrade", () => resolve(101));
      req.on("error", reject);
      req.end();
    });
    expect(status).toBe(403);
  });
});
