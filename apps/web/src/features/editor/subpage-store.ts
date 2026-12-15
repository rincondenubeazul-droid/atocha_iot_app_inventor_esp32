import { useSyncExternalStore } from "react";

export type SubpageEntry = {
  id: string;
  title: string;
  icon: string | null;
  kind: "page" | "database";
  archived: boolean;
  href: string;
};

/**
 * Titles and icons of the pages that "subpage" blocks link to. Kept outside
 * React state because BlockNote renders blocks (and their Markdown export) in
 * its own subtrees; components subscribe with `useSubpage`.
 */
const entries = new Map<string, SubpageEntry>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function upsertSubpages(list: SubpageEntry[]) {
  let changed = false;
  for (const entry of list) {
    const current = entries.get(entry.id);
    if (
      !current ||
      current.title !== entry.title ||
      current.icon !== entry.icon ||
      current.kind !== entry.kind ||
      current.archived !== entry.archived ||
      current.href !== entry.href
    ) {
      entries.set(entry.id, entry);
      changed = true;
    }
  }
  if (changed) emit();
}

export function getSubpage(id: string): SubpageEntry | undefined {
  return entries.get(id);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSubpage(id: string): SubpageEntry | undefined {
  return useSyncExternalStore(
    subscribe,
    () => entries.get(id),
    () => undefined,
  );
}
