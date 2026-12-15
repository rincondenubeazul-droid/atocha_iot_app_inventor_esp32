"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";

import type { SaveState } from "@/features/editor/autosave";

export type { SaveState };

/** What the editor exposes to the page header (save status, export). */
export type EditorHandle = {
  saveNow: () => void;
  /** Markdown of the current document, or null while the editor is not ready. */
  toMarkdown: () => string | null;
};

type EditorSession = {
  saveState: SaveState;
  setSaveState: (state: SaveState) => void;
  setHandle: (handle: EditorHandle | null) => void;
  getHandle: () => EditorHandle | null;
};

const EditorSessionContext = createContext<EditorSession | null>(null);

/** Shares the editor's save state and handle between the page body and its header. */
export function EditorSessionProvider({ children }: { children: ReactNode }) {
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const handle = useRef<EditorHandle | null>(null);
  const setHandle = useCallback((next: EditorHandle | null) => {
    handle.current = next;
  }, []);
  const getHandle = useCallback(() => handle.current, []);
  const value = useMemo(
    () => ({ saveState, setSaveState, setHandle, getHandle }),
    [saveState, setHandle, getHandle],
  );
  return <EditorSessionContext value={value}>{children}</EditorSessionContext>;
}

export function useEditorSession(): EditorSession {
  const session = useContext(EditorSessionContext);
  if (!session) throw new Error("useEditorSession must be used inside EditorSessionProvider");
  return session;
}
