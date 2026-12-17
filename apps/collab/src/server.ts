import { Throttle } from "@hocuspocus/extension-throttle";
import { Server, type Extension } from "@hocuspocus/server";
import { MAX_YDOC_BYTES, pageIdFromDocumentName } from "@repo/editor-schema";
import * as Y from "yjs";
import { contentFromYDoc, emptyDocumentState, encodeState, migrateBlocks } from "./document";
import { errorMessage, log } from "./log";
import { canEdit, type PageAccess, type PageStore } from "./store";

/** How often a connected user's access is checked again while they send messages. */
const ACCESS_RECHECK_MS = 60_000;

type Session = {
  userId: string;
  pageId: string;
  access: PageAccess;
  /** Expiry of the access token (ms); the connection is reset after it so the client reauthenticates. */
  expiresAt: number;
  checkedAt: number;
};

export type CollabContext = { session?: Session };

/**
 * Messages the server sends to the clients of a document (Hocuspocus
 * "stateless" messages). The web editor shows them in its save status.
 */
export type ServerNotice = { type: "saved"; at: string } | { type: "save_failed"; error: string };

export type CollabServerOptions = {
  store: PageStore;
  port?: number;
  host?: string;
  allowedOrigins?: string[];
  debounceMs?: number;
  maxDebounceMs?: number;
  connectionsPerMinute?: number;
  /** Clock, replaceable in tests. */
  now?: () => number;
};

/** An error whose `reason` reaches the client (`authenticationFailed`) or closes the socket. */
function rejection(reason: string, code = 4403) {
  return Object.assign(new Error(reason), { reason, code });
}

/** The IP Fly.io (or another proxy) reports, for the connection throttle. */
function clientIp(headers: Headers): string | undefined {
  const flyIp = headers.get("fly-client-ip");
  if (flyIp) return flyIp;
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip") || undefined;
}

export function createCollabServer(options: CollabServerOptions) {
  const { store, allowedOrigins = [] } = options;
  const now = options.now ?? Date.now;

  const extensions: Extension[] = [];
  if (options.connectionsPerMinute) {
    extensions.push(
      new Throttle({
        throttle: options.connectionsPerMinute,
        consideredSeconds: 60,
        banTime: 1,
        getIp: ({ requestHeaders }) => clientIp(requestHeaders),
      }),
    );
  }

  return new Server<CollabContext>({
    name: "notas-orbi-collab",
    port: options.port ?? 1234,
    address: options.host ?? "0.0.0.0",
    quiet: true,
    debounce: options.debounceMs ?? 2000,
    maxDebounce: options.maxDebounceMs ?? 10000,
    extensions,
    websocketOptions: { maxPayload: MAX_YDOC_BYTES },

    async onRequest({ request, response }) {
      const path = (request.url ?? "/").split("?")[0];
      const healthy = path === "/health";
      response.writeHead(healthy ? 200 : 404, { "Content-Type": "application/json" });
      response.end(JSON.stringify(healthy ? { status: "ok" } : { error: "not_found" }));
      // An empty rejection stops Hocuspocus from writing its default response.
      throw null;
    },

    async onUpgrade({ request, socket }) {
      const origin = request.headers.origin;
      if (allowedOrigins.length === 0 || (origin && allowedOrigins.includes(origin))) return;
      log("warn", "origin_rejected", { origin: origin ?? null });
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      throw null;
    },

    async onAuthenticate({ token, documentName, connectionConfig }) {
      const pageId = pageIdFromDocumentName(documentName);
      if (!pageId) throw rejection("invalid-document");
      const user = await store.verifyToken(token);
      if (!user) throw rejection("invalid-token", 4401);
      const access = await store.pageAccess(user.userId, pageId);
      if (!access) throw rejection("forbidden");

      connectionConfig.readOnly = !canEdit(access);
      const session: Session = {
        userId: user.userId,
        pageId,
        access,
        expiresAt: user.expiresAt,
        checkedAt: now(),
      };
      return { session };
    },

    async onLoadDocument({ documentName, document }) {
      const pageId = pageIdFromDocumentName(documentName);
      if (!pageId) throw rejection("invalid-document");
      const stored = await store.load(pageId);
      if (!stored) throw rejection("page-not-found");
      if (stored.state) {
        Y.applyUpdate(document, stored.state);
        return document;
      }
      // First collaborative load: build the state from the Phase 2 blocks (or an
      // empty paragraph) and save it at once. Rebuilding it on a later load would
      // create different Yjs items and duplicate the content of clients that
      // still hold the earlier ones.
      const migration = migrateBlocks(stored.blocks);
      if (migration.kind === "unreadable") {
        log("error", "unreadable_content", { pageId });
        throw rejection("unreadable-content");
      }
      Y.applyUpdate(document, migration.kind === "state" ? migration.state : emptyDocumentState());
      const content = contentFromYDoc(document);
      if (content.ok) {
        await store.save(pageId, {
          state: encodeState(document),
          blocks: content.blocks,
          plainText: content.plainText,
          userId: null,
        });
      }
      return document;
    },

    async beforeHandleMessage({ context }) {
      const session = context.session;
      if (!session) return;
      const time = now();
      // Reset the socket so the client reconnects with a fresh token.
      if (session.expiresAt && time >= session.expiresAt) {
        throw rejection("token-expired", 4205);
      }
      if (time - session.checkedAt < ACCESS_RECHECK_MS) return;
      session.checkedAt = time;
      const access = await store.pageAccess(session.userId, session.pageId);
      if (!access || canEdit(access) !== canEdit(session.access)) {
        throw rejection("access-changed", 4205);
      }
      session.access = access;
    },

    async onStoreDocument({ documentName, document, lastContext }) {
      const pageId = pageIdFromDocumentName(documentName);
      if (!pageId) return;
      const notify = (notice: ServerNotice) => document.broadcastStateless(JSON.stringify(notice));

      const content = contentFromYDoc(document);
      const state = encodeState(document);
      if (!content.ok || state.byteLength > MAX_YDOC_BYTES) {
        const error = content.ok ? "content_too_large" : content.error;
        log("warn", "store_rejected", { pageId, error });
        notify({ type: "save_failed", error });
        return;
      }

      try {
        await store.save(pageId, {
          state,
          blocks: content.blocks,
          plainText: content.plainText,
          userId: lastContext?.session?.userId ?? null,
        });
      } catch (error) {
        log("error", "store_failed", { pageId, error: errorMessage(error) });
        notify({ type: "save_failed", error: "unexpected" });
        // Hocuspocus keeps the document in memory and retries on the next change.
        throw error;
      }
      notify({ type: "saved", at: new Date(now()).toISOString() });
    },
  });
}
