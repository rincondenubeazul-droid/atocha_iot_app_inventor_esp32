import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosaver, type SaveResult, type SaveState } from "@/features/editor/autosave";

function setup(results: SaveResult[] = []) {
  const states: SaveState[] = [];
  const errors: string[] = [];
  const calls: { baseVersion: number; document: unknown }[] = [];
  let doc = "a";
  let version = 1;
  const persist = vi.fn(async (baseVersion: number, document: unknown): Promise<SaveResult> => {
    calls.push({ baseVersion, document });
    const next = results.shift();
    if (next) return next;
    version = baseVersion + 1;
    return { ok: true, data: { version } };
  });
  const saver = new Autosaver(
    1,
    {
      getDocument: () => doc,
      persist,
      onStateChange: (state) => states.push(state),
      onError: (error) => errors.push(error),
    },
    { debounceMs: 800, retryMs: 5000, maxRetries: 2 },
  );
  return {
    saver,
    persist,
    states,
    errors,
    calls,
    edit(next: string) {
      doc = next;
      saver.change();
    },
  };
}

describe("Autosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("debounces edits into one save based on the current version", async () => {
    const t = setup();
    t.edit("ab");
    t.edit("abc");
    await vi.advanceTimersByTimeAsync(799);
    expect(t.persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(t.calls).toEqual([{ baseVersion: 1, document: "abc" }]);
    expect(t.saver.baseVersion).toBe(2);
    expect(t.saver.dirty).toBe(false);
    expect(t.states).toEqual(["unsaved", "unsaved", "saving", "saved"]);
  });

  it("never overlaps saves and saves edits made during a save afterwards", async () => {
    let release: (value: SaveResult) => void = () => {};
    const t = setup();
    t.persist.mockImplementationOnce(
      (baseVersion, document) =>
        new Promise((resolve) => {
          t.calls.push({ baseVersion, document });
          release = resolve;
        }),
    );
    t.edit("first");
    await vi.advanceTimersByTimeAsync(800);
    t.edit("second");
    const flushing = t.saver.flush();
    expect(t.persist).toHaveBeenCalledTimes(1);
    release({ ok: true, data: { version: 2 } });
    await flushing;
    expect(t.calls).toEqual([
      { baseVersion: 1, document: "first" },
      { baseVersion: 2, document: "second" },
    ]);
    expect(t.saver.dirty).toBe(false);
  });

  it("stops on a version conflict until the user chooses a version", async () => {
    const t = setup([{ ok: false, error: "errors.version_conflict" }]);
    t.edit("mine");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.states.at(-1)).toBe("conflict");
    expect(t.saver.inConflict).toBe(true);

    t.edit("mine 2");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.persist).toHaveBeenCalledTimes(1);

    await t.saver.overwrite(7);
    expect(t.calls.at(-1)).toEqual({ baseVersion: 7, document: "mine 2" });
    expect(t.saver.baseVersion).toBe(8);
    expect(t.states.at(-1)).toBe("saved");
  });

  it("drops local edits when the stored version is accepted", async () => {
    const t = setup([{ ok: false, error: "errors.version_conflict" }]);
    t.edit("mine");
    await vi.advanceTimersByTimeAsync(800);
    t.saver.acceptRemote(9);
    expect(t.saver.dirty).toBe(false);
    expect(t.saver.inConflict).toBe(false);
    expect(t.saver.baseVersion).toBe(9);
    t.edit("next");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.calls.at(-1)).toEqual({ baseVersion: 9, document: "next" });
  });

  it("retries transient failures a limited number of times and reports them once", async () => {
    const failure: SaveResult = { ok: false, error: "errors.unexpected" };
    const t = setup([failure, failure, failure]);
    t.edit("x");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.states.at(-1)).toBe("retrying");
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.persist).toHaveBeenCalledTimes(3);
    expect(t.states.at(-1)).toBe("error");
    expect(t.errors).toEqual(["errors.unexpected"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.persist).toHaveBeenCalledTimes(3);

    await t.saver.flush();
    expect(t.saver.dirty).toBe(false);
  });

  it("treats a thrown request as a transient failure", async () => {
    const t = setup();
    t.persist.mockRejectedValueOnce(new Error("network"));
    t.edit("x");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.states.at(-1)).toBe("retrying");
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.saver.dirty).toBe(false);
  });

  it("does not retry permanent failures until the next edit", async () => {
    const t = setup([{ ok: false, error: "errors.page_archived" }]);
    t.edit("x");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.persist).toHaveBeenCalledTimes(1);
    expect(t.states.at(-1)).toBe("error");
    expect(t.errors).toEqual(["errors.page_archived"]);
    t.edit("y");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.persist).toHaveBeenCalledTimes(2);
  });

  it("does nothing when flushed without edits", async () => {
    const t = setup();
    await t.saver.flush();
    expect(t.persist).not.toHaveBeenCalled();
    expect(t.states).toEqual([]);
  });
});
