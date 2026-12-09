import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { formatTime, orderTitle } from '../lib/format';
import type { Order } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { EmptyState } from '../components/EmptyState';

export function KitchenPage() {
  const navigate = useNavigate();
  const { data: queue, loading, error, reload } = useResource<Order[]>(() => request<Order[]>('/cozinha/fila'));
  const [updatedAt, setUpdatedAt] = useState<number>(Date.now());
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      reload();
      setUpdatedAt(Date.now());
    }, 3000);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function advance(order: Order, next: 'em_preparo' | 'pronto') {
    setBusyId(order.id);
    setNotice('');
    try {
      await request<void>(`/pedidos/${order.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      reload();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Não foi possível atualizar a comanda.');
    } finally {
      setBusyId(null);
    }
  }

  const seconds = Math.max(0, Math.round((Date.now() - updatedAt) / 1000));

  return (
    <>
      <PageHeader description={`Fila atualizada há ${seconds}s (atualiza sozinha a cada 3s).`} eyebrow="KDS" title="Cozinha" actions={<button className="h-11 rounded-sm border border-line-strong bg-surface px-4 text-sm font-medium transition hover:border-brand hover:text-brand" onClick={() => { reload(); setUpdatedAt(Date.now()); }} type="button">Atualizar</button>} />
      {notice && <p className="mb-4 rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{notice}</p>}
      <StateView error={error} loading={loading} onRetry={reload} label="Carregando a fila…" />
      {queue && queue.length === 0 && !loading ? (
        <EmptyState description="Tudo certo por aqui. As novas comandas aparecem automaticamente assim que forem lançadas." title="Fila vazia" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {queue?.map((order) => (
            <article className="ticket-edge flex flex-col rounded-sm border border-line bg-surface" key={order.id}>
              <header className="border-b border-dashed border-line px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-xs text-muted">#{String(order.id).padStart(4, '0')}</span>
                    <h2 className="mt-0.5 text-lg font-semibold leading-tight">{orderTitle(order)}</h2>
                    <p className="mt-0.5 text-xs text-muted">Entrou às {formatTime(order.createdAt)}</p>
                  </div>
                  <span className={`font-mono text-[10px] font-semibold uppercase tracking-wide ${order.status === 'em_preparo' ? 'text-ok' : 'text-[#7a4d05]'}`}>{order.status === 'em_preparo' ? 'Em preparo' : 'Novo'}</span>
                </div>
              </header>
              <ul className="flex-1 space-y-2.5 px-4 py-3.5">
                {order.items.map((item) => (
                  <li className="flex justify-between gap-3 text-sm" key={item.id}>
                    <span className="min-w-0"><span className="font-mono font-medium tabular">{item.quantity}×</span> <span>{item.productName}</span>{item.note && <span className="mt-0.5 block pl-6 text-xs text-muted">{item.note}</span>}</span>
                  </li>
                ))}
              </ul>
              {order.note && <p className="mx-4 mb-3 rounded-sm bg-signal-soft px-3 py-2 text-xs leading-5 text-[#6b4d05]">{order.note}</p>}
              <footer className="border-t border-line p-3">
                {order.status === 'aberto' ? (
                  <button className="h-12 w-full rounded-sm bg-brand text-sm font-semibold text-white transition hover:bg-brand-deep disabled:opacity-60" disabled={busyId === order.id} onClick={() => advance(order, 'em_preparo')} type="button">{busyId === order.id ? 'Atualizando…' : 'Iniciar preparo'}</button>
                ) : (
                  <button className="h-12 w-full rounded-sm bg-signal text-sm font-semibold text-ink transition hover:brightness-95 disabled:opacity-60" disabled={busyId === order.id} onClick={() => advance(order, 'pronto')} type="button">{busyId === order.id ? 'Atualizando…' : 'Marcar pronto'}</button>
                )}
              </footer>
            </article>
          ))}

          {queue && queue.length > 0 && (
            <button className="flex min-h-[180px] items-center justify-center rounded-sm border border-dashed border-line-strong bg-paper text-sm font-medium text-muted transition hover:border-brand hover:text-brand" onClick={() => navigate('/pedidos')} type="button">
              Ver todas as comandas
            </button>
          )}
        </div>
      )}
    </>
  );
}
