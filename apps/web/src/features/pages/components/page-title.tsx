"use client";

import { useTranslations } from "next-intl";
import { type KeyboardEvent, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { renamePageAction } from "@/features/pages/actions";

/** Editable page title: saves while typing (debounced) and on blur. */
export function PageTitle({
  pageId,
  title,
  readOnly,
}: {
  pageId: string;
  title: string;
  readOnly?: boolean;
}) {
  const t = useTranslations("page");
  const message = useMessage();
  const [value, setValue] = useState(title);
  const saved = useRef(title);
  const ref = useRef<HTMLTextAreaElement>(null);
  const [, startTransition] = useTransition();

  // Follow remote renames unless the user is editing.
  useEffect(() => {
    if (document.activeElement !== ref.current) {
      setValue(title);
      saved.current = title;
    }
  }, [title]);

  // New pages start with the cursor in the title.
  useEffect(() => {
    if (!title && !readOnly) ref.current?.focus();
  }, [pageId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  const save = (next: string) => {
    if (next === saved.current) return;
    saved.current = next;
    startTransition(async () => {
      const result = await renamePageAction({ pageId, title: next });
      if (!result.ok) toast.error(message(result.error));
    });
  };

  useEffect(() => {
    if (value === saved.current) return;
    const timer = setTimeout(() => save(value), 700);
    return () => clearTimeout(timer);
  });

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      save(value);
    }
  };

  return (
    <textarea
      ref={ref}
      aria-label={t("titleLabel")}
      placeholder={t("titlePlaceholder")}
      value={value}
      readOnly={readOnly}
      rows={1}
      maxLength={2000}
      onChange={(event) => setValue(event.target.value.replace(/\n/g, " "))}
      onBlur={() => save(value)}
      onKeyDown={onKeyDown}
      className="w-full resize-none overflow-hidden bg-transparent text-4xl leading-tight font-bold tracking-tight outline-none placeholder:text-muted-foreground/60"
    />
  );
}
