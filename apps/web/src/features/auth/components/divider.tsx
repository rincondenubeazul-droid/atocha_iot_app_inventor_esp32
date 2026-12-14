export function OrDivider({ label }: { label: string }) {
  return (
    <div
      className="flex items-center gap-3 text-xs text-muted-foreground uppercase"
      role="separator"
      aria-label={label}
    >
      <span className="h-px flex-1 bg-border" />
      <span aria-hidden>{label}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
