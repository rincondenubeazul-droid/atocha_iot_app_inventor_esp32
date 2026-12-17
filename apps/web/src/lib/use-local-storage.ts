"use client";

import { useCallback, useSyncExternalStore } from "react";

// `storage` events only fire in *other* tabs, so same-tab writes notify these listeners.
const listeners = new Set<() => void>();
// Fallback when localStorage is unavailable (blocked by the browser, quota exceeded…).
const memory = new Map<string, string>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string | null) {
  if (read(key) === value) return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    if (value === null) memory.delete(key);
    else memory.set(key, value);
  }
  for (const listener of listeners) listener();
}

/** Storage adapter that keeps every `useLocalStorage` reader in sync. */
export const syncedStorage: Pick<Storage, "getItem" | "setItem"> = {
  getItem: read,
  setItem: (key, value) => write(key, value),
};

type Update = string | null | ((previous: string | null) => string | null);

/**
 * A localStorage entry as external state. It is `undefined` on the server and
 * during hydration, so the first client render matches the server HTML.
 */
export function useLocalStorage(
  key: string,
): [string | null | undefined, (update: Update) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => undefined,
  );
  const setValue = useCallback(
    (update: Update) => write(key, typeof update === "function" ? update(read(key)) : update),
    [key],
  );
  return [value, setValue];
}
