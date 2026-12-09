interface StateViewProps {
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  label?: string;
}

export function StateView({ loading, error, onRetry, label = 'Carregando…' }: StateViewProps) {
  if (loading) {
    return (
      <div aria-live="polite" className="flex items-center gap-3 rounded-sm border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
        <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
        {label}
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-alert/25 bg-alert-soft px-4 py-3 text-sm text-alert" role="alert">
        <span>{error}</span>
        {onRetry && (
          <button className="h-9 rounded-sm border border-alert/40 bg-white px-3 text-sm font-medium text-alert transition hover:bg-alert/5" onClick={onRetry} type="button">
            Tentar de novo
          </button>
        )}
      </div>
    );
  }
  return null;
}
