"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  CollabSession,
  CollabSessionHolder,
  type CollabSnapshot,
  type CollabUser,
} from "@/features/collab/session";
import { env } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";

/** What the editor exposes to the page header (export). */
export type EditorHandle = {
  /** Markdown of the current document, or null while the editor is not ready. */
  toMarkdown: () => string | null;
};

type EditorSession = {
  holder: CollabSessionHolder;
  setHandle: (handle: EditorHandle | null) => void;
  getHandle: () => EditorHandle | null;
};

const EditorSessionContext = createContext<EditorSession | null>(null);

async function getAccessToken(): Promise<string> {
  const { data } = await getBrowserClient().auth.getSession();
  return data.session?.access_token ?? "";
}

/**
 * Shares a page's live document (collaboration session) and the editor handle
 * between the page body and its header (save status, presence, export).
 */
export function EditorSessionProvider({
  pageId,
  user,
  children,
}: {
  pageId: string;
  user: CollabUser;
  children: ReactNode;
}) {
  const [holder] = useState(
    () =>
      new CollabSessionHolder(
        () => new CollabSession(pageId, env.NEXT_PUBLIC_COLLAB_URL, getAccessToken, user),
      ),
  );
  const handle = useRef<EditorHandle | null>(null);
  const setHandle = useCallback((next: EditorHandle | null) => {
    handle.current = next;
  }, []);
  const getHandle = useCallback(() => handle.current, []);
  const value = useMemo(() => ({ holder, setHandle, getHandle }), [holder, setHandle, getHandle]);
  return <EditorSessionContext value={value}>{children}</EditorSessionContext>;
}

export function useEditorSession(): EditorSession {
  const session = useContext(EditorSessionContext);
  if (!session) throw new Error("useEditorSession must be used inside EditorSessionProvider");
  return session;
}

const noSubscription = () => () => {};
const noSnapshot = () => null;

/** The open collaboration session of the page, or null while the editor is not mounted. */
export function useCollabSession(): CollabSession | null {
  const { holder } = useEditorSession();
  return useSyncExternalStore(holder.subscribe, holder.getSession, noSnapshot);
}

export function useCollabSnapshot(session: CollabSession | null): CollabSnapshot | null {
  return useSyncExternalStore(
    session ? session.subscribe : noSubscription,
    session ? session.getSnapshot : noSnapshot,
    noSnapshot,
  );
}
