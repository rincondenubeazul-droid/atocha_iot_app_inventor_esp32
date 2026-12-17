"use client";

import {
  type FrimousseEmoji,
  type FrimousseEmojiData,
  loadFrimousseData,
  searchEmojis,
} from "@blocknote/core/emoji-data";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, Suspense, use, useId, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const COLUMNS = 8;
const MAX_RESULTS = 160;

let emojiData: Promise<FrimousseEmojiData> | undefined;
/** Spanish emoji names and keywords, bundled with BlockNote and loaded on first use. */
function getEmojiData() {
  emojiData ??= loadFrimousseData("es");
  return emojiData;
}

export function EmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  return (
    <Suspense
      fallback={
        <div className="grid gap-3" aria-hidden>
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <EmojiPickerContent onSelect={onSelect} />
    </Suspense>
  );
}

function EmojiPickerContent({ onSelect }: { onSelect: (emoji: string) => void }) {
  const t = useTranslations("editor.icon");
  const data = use(getEmojiData());
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(data.categories[0]?.index ?? 0);
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const emojis = useMemo<FrimousseEmoji[]>(() => {
    const trimmed = query.trim();
    if (trimmed) return searchEmojis(data.emojis, trimmed, data.locale).slice(0, MAX_RESULTS);
    return data.emojis.filter((emoji) => emoji.category === category);
  }, [data, query, category]);

  const focusIndex = (index: number) => {
    const next = Math.max(0, Math.min(emojis.length - 1, index));
    setActive(next);
    buttons.current[next]?.focus();
  };

  // One tab stop for the whole grid; arrow keys move inside it.
  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
    };
    if (event.key in moves) {
      event.preventDefault();
      focusIndex(active + moves[event.key]!);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusIndex(emojis.length - 1);
    }
  };

  const current = Math.min(active, Math.max(0, emojis.length - 1));

  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={searchId}>{t("search")}</Label>
        <Input
          id={searchId}
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
        />
      </div>
      {query.trim() ? null : (
        <div role="group" aria-label={t("categories")} className="flex flex-wrap gap-1">
          {data.categories.map((item) => (
            <button
              key={item.index}
              type="button"
              aria-pressed={item.index === category}
              onClick={() => {
                setCategory(item.index);
                setActive(0);
              }}
              className={cn(
                "rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                item.index === category && "bg-accent font-medium text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {emojis.length === 0 ? (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          {t("noResults")}
        </p>
      ) : (
        <div
          role="group"
          aria-label={t("emojis")}
          onKeyDown={onGridKeyDown}
          className="grid max-h-72 grid-cols-8 gap-0.5 overflow-y-auto pr-1"
        >
          {emojis.map((emoji, index) => (
            <button
              key={emoji.emoji}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              type="button"
              tabIndex={index === current ? 0 : -1}
              onFocus={() => setActive(index)}
              onClick={() => onSelect(emoji.emoji)}
              title={emoji.label}
              className="flex aspect-square items-center justify-center rounded-md text-2xl hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span aria-hidden>{emoji.emoji}</span>
              <span className="sr-only">{emoji.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
