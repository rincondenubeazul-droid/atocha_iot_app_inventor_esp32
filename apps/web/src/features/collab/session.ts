import { HocuspocusProvider } from "@hocuspocus/provider";
import { COLLAB_FRAGMENT, collabDocumentName } from "@repo/editor-schema";
import * as Y from "yjs";

export type CollabUser = { id: string; name: string; color: string };

export type Peer = { clientId: number; name: string; color: string };

/**
 * What the page shows about the connection:
 * - `connecting`: first connection, before the document has loaded.
 * - `denied`: the server refused access (no permission or expired session).
 * - `offline`: the connection dropped; edits stay in memory and sync on reconnect.
 * - `saving` / `saved` / `error`: whether the server has stored the latest edits.
 */
export type CollabStatus = "connecting" | "denied" | "offline" | "saving" | "saved" | "error";

export type CollabSnapshot = {
  status: CollabStatus;
  /** The document has loaded from the server at least once. */
  synced: boolean;
  /** The server opened the document read-only (view or comment access). */
  readOnly: boolean;
  /** Business error key of the last failed save (`errors.<key>`). */
  error: string | null;
  peers: Peer[];
};

/** Notices sent by the collaboration server (see apps/collab `ServerNotice`). */
type ServerNotice = { type: "saved"; at: string } | { type: "save_failed"; error: string };

function parseNotice(payload: string): ServerNotice | null {
  try {
    const value = JSON.parse(payload) as Partial<ServerNotice>;
    if (value.type === "saved") return value as ServerNotice;
    if (value.type === "save_failed" && typeof value.error === "string") {
      return value as ServerNotice;
    }
  } catch {
    // Not one of ours.
  }
  return null;
}

let nextId = 0;

/**
 * One page's live document: a Y.Doc synced through the collaboration server.
 * Framework-agnostic; React reads it with `useSyncExternalStore`.
 */
export class CollabSession {
  readonly id = ++nextId;
  readonly doc = new Y.Doc();
  readonly fragment = this.doc.getXmlFragment(COLLAB_FRAGMENT);
  readonly provider: HocuspocusProvider;

  private snapshot: CollabSnapshot = {
    status: "connecting",
    synced: false,
    readOnly: false,
    error: null,
    peers: [],
  };
  private listeners = new Set<() => void>();
  private pendingLocalChanges = false;

  constructor(
    pageId: string,
    url: string,
    getToken: () => Promise<string>,
    private readonly user: CollabUser,
  ) {
    this.provider = new HocuspocusProvider({
      url,
      name: collabDocumentName(pageId),
      document: this.doc,
      token: getToken,
      onSynced: ({ state }) => {
        if (state) this.update({ synced: true, status: this.settledStatus() });
      },
      onAuthenticated: ({ scope }) => this.update({ readOnly: scope === "readonly" }),
      onAuthenticationFailed: () => this.update({ status: "denied" }),
      onStatus: ({ status }) => {
        if (status === "disconnected" && this.snapshot.status !== "denied") {
          this.update({ status: "offline" });
        }
      },
      onStateless: ({ payload }) => this.handleNotice(payload),
      onAwarenessChange: ({ states }) => this.updatePeers(states),
    });
    this.doc.on("update", this.handleDocUpdate);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  /** Name and color shown on this user's cursor. */
  get cursorUser() {
    return { name: this.user.name, color: this.user.color };
  }

  /** Reconnects now instead of waiting for the next automatic attempt. */
  reconnect() {
    void this.provider.configuration.websocketProvider.connect();
  }

  /** Whether some edits may not have reached the server yet. */
  get hasPendingChanges() {
    return this.provider.hasUnsyncedChanges || this.snapshot.status === "saving";
  }

  destroy() {
    this.doc.off("update", this.handleDocUpdate);
    this.provider.destroy();
    this.doc.destroy();
    this.listeners.clear();
  }

  private handleDocUpdate = (_update: Uint8Array, origin: unknown) => {
    // Updates applied by the provider come from other people (or the server).
    if (origin === this.provider || this.snapshot.readOnly) return;
    this.pendingLocalChanges = true;
    if (this.snapshot.status !== "offline" && this.snapshot.status !== "denied") {
      this.update({ status: "saving", error: null });
    }
  };

  private handleNotice(payload: string) {
    const notice = parseNotice(payload);
    if (!notice) return;
    if (notice.type === "save_failed") {
      this.update({ status: "error", error: notice.error });
      return;
    }
    if (this.provider.hasUnsyncedChanges) return;
    this.pendingLocalChanges = false;
    this.update({ status: "saved", error: null });
  }

  /** Status once connected and synced: saved unless local edits are still pending. */
  private settledStatus(): CollabStatus {
    return this.pendingLocalChanges ? "saving" : "saved";
  }

  private updatePeers(states: { clientId: number; [key: string]: unknown }[]) {
    const own = this.doc.clientID;
    const peers: Peer[] = [];
    for (const state of states) {
      const user = state.user as { name?: unknown; color?: unknown } | undefined;
      if (state.clientId === own || !user || typeof user.name !== "string") continue;
      peers.push({
        clientId: state.clientId,
        name: user.name,
        color: typeof user.color === "string" ? user.color : "#64748b",
      });
    }
    this.update({ peers });
  }

  private update(patch: Partial<CollabSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }
}

/**
 * Holder for the session of one mounted editor: effects open and close it, and
 * React subscribes to it, so no state is set inside effects. Closing destroys the
 * session; opening again (Strict Mode, or a page shown again by `<Activity>`)
 * starts a fresh one that resyncs from the server.
 */
export class CollabSessionHolder {
  private session: CollabSession | null = null;
  private listeners = new Set<() => void>();

  constructor(private readonly create: () => CollabSession) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSession = () => this.session;

  open() {
    this.session?.destroy();
    this.session = this.create();
    this.emit();
  }

  close() {
    this.session?.destroy();
    this.session = null;
    this.emit();
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }
}
