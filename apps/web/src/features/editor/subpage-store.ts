import { useSyncExternalStore } from "react";
import { getBrowserClient } from "@/lib/supabase/browser";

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

let hrefFor: (pageId: string) => string = (pageId) => `#${pageId}`;
const requested = new Set<string>();

/** How cards link to pages on the current screen (set by the page editor). */
export function setSubpageHref(resolver: (pageId: string) => string) {
  hrefFor = resolver;
}

/**
 * Loads a page a card points to but the server did not send (for example a
 * subpage another collaborator has just inserted). Pages the user cannot see
 * stay missing, so the card keeps saying they are unavailable.
 */
export function requestSubpage(id: string) {
  if (entries.has(id) || requested.has(id)) return;
  requested.add(id);
  void getBrowserClient()
    .from("pages")
    .select("id, title, icon, kind, archived_at")
    .eq("id", id)
    .maybeSingle()
    .then(({ data }) => {
      if (!data) return;
      upsertSubpages([
        {
          id: data.id,
          title: data.title,
          icon: data.icon,
          kind: data.kind,
          archived: data.archived_at !== null,
          href: hrefFor(data.id),
        },
      ]);
    });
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
