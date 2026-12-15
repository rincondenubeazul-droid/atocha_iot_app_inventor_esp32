import type { ActionMessageKey, ActionResult } from "@/lib/action-state";

export type SaveState = "idle" | "unsaved" | "saving" | "saved" | "retrying" | "error" | "conflict";

export type SaveResult = ActionResult<{ version: number }>;

export type AutosaveCallbacks = {
  /** Current document, read when a save starts. */
  getDocument: () => unknown;
  /** Stores the document if the page is still at `baseVersion`. */
  persist: (baseVersion: number, document: unknown) => Promise<SaveResult>;
  onStateChange: (state: SaveState) => void;
  /** Called once per distinct failure (not on every retry). */
  onError: (error: ActionMessageKey) => void;
};

export type AutosaveOptions = { debounceMs: number; retryMs: number; maxRetries: number };

const DEFAULT_OPTIONS: AutosaveOptions = { debounceMs: 800, retryMs: 5000, maxRetries: 6 };

/** Failures worth retrying on their own; anything else waits for the next edit or a manual retry. */
const RETRYABLE_ERRORS = new Set<ActionMessageKey>(["errors.unexpected", "errors.rate_limited"]);

/**
 * Debounced saving with optimistic concurrency. Saves never overlap, every save
 * names the version it was based on, and a `version_conflict` stops autosaving
 * until the user chooses which version to keep (`acceptRemote` / `overwrite`).
 */
export class Autosaver {
  private version: number;
  private callbacks: AutosaveCallbacks;
  private readonly options: AutosaveOptions;
  private changeSeq = 0;
  private savedSeq = 0;
  private inFlight: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private conflict = false;
  private lastError: ActionMessageKey | null = null;
  private retries = 0;

  constructor(
    version: number,
    callbacks: AutosaveCallbacks,
    options: Partial<AutosaveOptions> = {},
  ) {
    this.version = version;
    this.callbacks = callbacks;
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /** There are edits that are not stored yet. */
  get dirty(): boolean {
    return this.changeSeq !== this.savedSeq;
  }

  /** A save is in progress. */
  get busy(): boolean {
    return this.inFlight !== null;
  }

  get inConflict(): boolean {
    return this.conflict;
  }

  get baseVersion(): number {
    return this.version;
  }

  setCallbacks(callbacks: AutosaveCallbacks) {
    this.callbacks = callbacks;
  }

  /** The user edited the document. */
  change() {
    this.changeSeq += 1;
    this.retries = 0;
    if (this.conflict) return;
    this.callbacks.onStateChange("unsaved");
    this.schedule(this.options.debounceMs);
  }

  /** Saves now (pending edits only). Resolves when nothing is in flight. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    while (this.inFlight) await this.inFlight;
    if (this.conflict || !this.dirty) return;

    const seq = this.changeSeq;
    const document = this.callbacks.getDocument();
    this.callbacks.onStateChange("saving");
    const run = this.persist(seq, document);
    this.inFlight = run;
    try {
      await run;
    } finally {
      this.inFlight = null;
    }
  }

  /** Conflict resolved by loading the stored document: local edits are dropped. */
  acceptRemote(version: number) {
    clearTimeout(this.timer);
    this.version = version;
    this.savedSeq = this.changeSeq;
    this.conflict = false;
    this.lastError = null;
    this.callbacks.onStateChange("saved");
  }

  /** Conflict resolved by keeping local edits: they replace stored version `version`. */
  overwrite(version: number): Promise<void> {
    this.version = version;
    this.conflict = false;
    this.lastError = null;
    this.changeSeq += 1;
    return this.flush();
  }

  dispose() {
    clearTimeout(this.timer);
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private async persist(seq: number, document: unknown): Promise<void> {
    let result: SaveResult;
    try {
      result = await this.callbacks.persist(this.version, document);
    } catch {
      result = { ok: false, error: "errors.unexpected" };
    }

    if (result.ok) {
      this.version = result.data.version;
      this.savedSeq = seq;
      this.lastError = null;
      this.retries = 0;
      if (this.dirty) {
        this.callbacks.onStateChange("unsaved");
        this.schedule(this.options.debounceMs);
      } else {
        this.callbacks.onStateChange("saved");
      }
      return;
    }

    if (result.error === "errors.version_conflict") {
      this.conflict = true;
      this.callbacks.onStateChange("conflict");
      return;
    }

    const retry = RETRYABLE_ERRORS.has(result.error) && this.retries < this.options.maxRetries;
    this.callbacks.onStateChange(retry ? "retrying" : "error");
    if (this.lastError !== result.error) {
      this.lastError = result.error;
      this.callbacks.onError(result.error);
    }
    if (retry) {
      this.retries += 1;
      this.schedule(this.options.retryMs);
    }
  }
}
