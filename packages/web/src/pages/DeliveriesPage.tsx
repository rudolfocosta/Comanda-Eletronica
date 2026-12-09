import { useEffect, useState } from 'react';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { formatCents, formatTime, statusLabel, typeLabel } from '../lib/format';
import type { DeliveryEntry } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { EmptyState } from '../components/EmptyState';

export function DeliveriesPage() {
  const { data: deliveries, loading, error, reload } = useResource<DeliveryEntry[]>(() => request<DeliveryEntry[]>('/entregas'));
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function markDelivered(orderId: number) {
    setBusyId(orderId);
    setNotice('');
    try {
      await request<void>(`/pedidos/${orderId}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'entregue' }) });
      reload();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Não foi possível marcar como entregue.');
    } finally {
      setBusyId(null);
    }
  }

  const pending = (deliveries ?? []).filter((entry) => entry.status === 'pronto');
  const done = (deliveries ?? []).filter((entry) => entry.status === 'entregue');

  return (
    <>
      <PageHeader description="Pedidos prontos na cozinha e em rota. Atualiza a cada 5s." eyebrow="Rota" title="Entregas" />
      {notice && <p className="mb-4 rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{notice}</p>}
      <StateView error={error} loading={loading} onRetry={reload} />
      {deliveries && deliveries.length === 0 && !loading ? (
        <EmptyState description="Nenhum pedido pronto para sair agora. Assim que a cozinha liberar, ele aparece aqui." title="Nada para entregar" />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">Para sair <span className="rounded-sm bg-signal-soft px-1.5 py-0.5 font-mono text-[11px] text-[#7a5609]">{pending.length}</span></h2>
            {pending.length === 0 ? <p className="rounded-sm border border-dashed border-line-strong bg-surface px-4 py-8 text-center text-sm text-ink-soft">Nada pronto no momento.</p> : (
              <ul className="space-y-3">
                {pending.map((entry) => (
                  <li className="ticket-edge rounded-sm border border-line bg-surface p-4" key={entry.orderId}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] text-muted">#{String(entry.orderId).padStart(4, '0')} · {formatTime(entry.createdAt)}</span>
                        <h3 className="mt-1 truncate font-semibold">{entry.customerName ?? typeLabel(entry.type)}</h3>
                        <p className="mt-0.5 font-mono text-sm text-ink-soft">{entry.phone ?? 'Sem telefone'}</p>
                      </div>
                      <span className="font-mono text-base font-medium tabular">{formatCents(entry.totalCents)}</span>
                    </div>
                    <p className="mt-3 border-t border-dashed border-line pt-3 text-sm leading-5 text-ink-soft">{entry.address || `${typeLabel(entry.type)} · entrega no local`}{entry.complement ? ` · ${entry.complement}` : ''}</p>
                    <button className="mt-3 h-12 w-full rounded-sm bg-brand text-sm font-semibold text-white transition hover:bg-brand-deep disabled:opacity-60" disabled={busyId === entry.orderId} onClick={() => markDelivered(entry.orderId)} type="button">{busyId === entry.orderId ? 'Registrando…' : 'Confirmar entrega'}</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">Em fechamento <span className="rounded-sm bg-paper px-1.5 py-0.5 font-mono text-[11px] text-muted">{done.length}</span></h2>
            {done.length === 0 ? <p className="rounded-sm border border-dashed border-line-strong bg-surface px-4 py-8 text-center text-sm text-ink-soft">Ainda sem entregas confirmadas hoje.</p> : (
              <ul className="space-y-2">
                {done.map((entry) => (
                  <li className="flex items-center justify-between gap-3 rounded-sm border border-line bg-surface px-4 py-3" key={entry.orderId}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{entry.customerName ?? typeLabel(entry.type)}</p>
                      <p className="mt-0.5 font-mono text-xs text-muted">#{String(entry.orderId).padStart(4, '0')} · {statusLabel(entry.status)}</p>
                    </div>
                    <span className="font-mono text-sm tabular">{formatCents(entry.totalCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
