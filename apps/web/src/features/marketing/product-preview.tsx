import { useTranslations } from "next-intl";

/**
 * A lightweight picture of the app made with HTML and CSS (no image to load).
 * Screen readers get a one-line description instead of the fake interface.
 */
export function ProductPreview() {
  const t = useTranslations("marketing");
  const sidebar = [
    t("previewSidebar1"),
    t("previewSidebar2"),
    t("previewSidebar3"),
    t("previewSidebar4"),
  ];
  return (
    <figure className="relative mx-auto w-full max-w-4xl">
      <figcaption className="sr-only">{t("previewLabel")}</figcaption>
      <div
        aria-hidden
        className="overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-primary/10"
      >
        <div className="flex items-center gap-1.5 border-b bg-muted/50 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
        </div>
        <div className="grid grid-cols-[6.5rem_1fr] sm:grid-cols-[12rem_1fr]">
          <div className="grid content-start gap-1 border-r bg-sidebar p-3 text-xs text-sidebar-foreground">
            {sidebar.map((item, index) => (
              <span
                key={item}
                className={
                  index === 1
                    ? "rounded-md bg-sidebar-accent px-2 py-1.5 font-medium"
                    : "px-2 py-1.5"
                }
              >
                {item}
              </span>
            ))}
          </div>
          <div className="grid content-start gap-4 p-5 text-left sm:p-8">
            <p className="text-lg font-bold sm:text-2xl">🚀 {t("previewTitle")}</p>
            <ul className="grid gap-2 text-sm">
              {[t("previewTask1"), t("previewTask2"), t("previewTask3")].map((task, index) => (
                <li key={task} className="flex items-center gap-2">
                  <span
                    className={
                      index === 0
                        ? "flex size-4 items-center justify-center rounded border border-primary bg-primary text-[10px] text-primary-foreground"
                        : "size-4 rounded border border-input"
                    }
                  >
                    {index === 0 ? "✓" : null}
                  </span>
                  <span className={index === 0 ? "text-muted-foreground line-through" : undefined}>
                    {task}
                  </span>
                </li>
              ))}
            </ul>
            <div className="overflow-hidden rounded-lg border text-xs sm:text-sm">
              <div className="grid grid-cols-2 bg-muted/60 font-medium">
                <span className="px-3 py-2">{t("previewColName")}</span>
                <span className="px-3 py-2">{t("previewColStatus")}</span>
              </div>
              {[
                [
                  t("previewRow1"),
                  t("previewStatus1"),
                  "bg-amber-500/15 text-amber-800 dark:text-amber-200",
                ],
                [
                  t("previewRow2"),
                  t("previewStatus2"),
                  "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
                ],
              ].map(([name, status, color]) => (
                <div key={name} className="grid grid-cols-2 border-t">
                  <span className="px-3 py-2">{name}</span>
                  <span className="px-3 py-2">
                    <span className={`rounded px-1.5 py-0.5 ${color}`}>{status}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
