interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <section className="rounded-sm border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <div aria-hidden="true" className="mx-auto mb-5 grid h-12 w-12 place-items-center rounded-full border border-line bg-paper font-mono text-lg text-muted">·</div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mx-auto mt-2 max-w-[38ch] text-sm leading-6 text-ink-soft">{description}</p>
      {actionLabel && onAction && (
        <button className="mt-6 inline-flex h-11 items-center rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep" onClick={onAction} type="button">
          {actionLabel}
        </button>
      )}
    </section>
  );
}
