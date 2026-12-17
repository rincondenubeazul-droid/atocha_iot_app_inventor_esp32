"use client";

import { useTranslations } from "next-intl";
import type { Peer } from "@/features/collab/session";

const MAX_VISIBLE = 4;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0]![0], parts.at(-1)![0]] : [name.trim()[0]];
  return letters.join("").toLocaleUpperCase() || "?";
}

/** Other people on this page right now (one entry per person, however many tabs). */
export function PresenceList({ peers }: { peers: Peer[] }) {
  const t = useTranslations("editor.presence");
  const unique = [...new Map(peers.map((peer) => [`${peer.name}|${peer.color}`, peer])).values()];
  if (unique.length === 0) return null;
  const visible = unique.slice(0, MAX_VISIBLE);
  const hidden = unique.length - visible.length;

  return (
    <ul aria-label={t("label")} className="flex items-center -space-x-1.5">
      {visible.map((peer) => (
        <li
          key={peer.clientId}
          title={peer.name}
          className="flex size-6 items-center justify-center rounded-full border-2 border-background text-[10px] font-semibold text-white"
          style={{ backgroundColor: peer.color }}
        >
          <span aria-hidden>{initials(peer.name)}</span>
          <span className="sr-only">{peer.name}</span>
        </li>
      ))}
      {hidden > 0 ? (
        <li className="flex h-6 items-center rounded-full border-2 border-background bg-muted px-1.5 text-[10px] font-semibold text-foreground">
          {t("more", { count: hidden })}
        </li>
      ) : null}
    </ul>
  );
}
