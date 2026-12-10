import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { useRole } from '../lib/auth';
import { formatCents, formatTime, orderTitle, paymentLabel, statusLabel } from '../lib/format';
import type { Order, OrderStatus, PaymentMethod } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { StatusStamp } from '../components/StatusStamp';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';

const FILTERS: Array<{ value: 'todas' | OrderStatus; label: string }> = [
  { value: 'todas', label: 'Todas' },
  { value: 'aberto', label: 'Abertas' },
  { value: 'em_preparo', label: 'Em preparo' },
  { value: 'pronto', label: 'Prontas' },
  { value: 'entregue', label: 'Entregues' },
  { value: 'finalizado', label: 'Finalizadas' },
  { value: 'cancelado', label: 'Canceladas' },
];

export function OrdersPage() {
  const role = useRole();
  const [filter, setFilter] = useState<'todas' | OrderStatus>('todas');
  const query = filter === 'todas' ? '/pedidos?limit=100' : `/pedidos?limit=100&status=${filter}`;
  const { data: orders, loading, error, reload } = useResource<Order[]>(() => request<Order[]>(query), [query]);
  const [selected, setSelected] = useState<Order | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>('dinheiro');
  const [changeFrom, setChangeFrom] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  const canFinalizeAsWaiter = role === 'garcom';

  const visible = useMemo(() => orders ?? [], [orders]);

  async function changeStatus(next: OrderStatus) {
    if (!selected) return;
    setBusy(true);
    setActionError('');
    try {
      const body: Record<string, unknown> = { status: next };
      if (next === 'finalizado') {
        body.paymentMethod = payment;
        const receivedCents = Number(changeFrom.replace(/\D/g, '')) || 0;
        body.changeCents = payment === 'dinheiro' ? Math.max(0, receivedCents - selected.totalCents) : 0;
      }
      await request<void>(`/pedidos/${selected.id}/status`, { method: 'PATCH', body: JSON.stringify(body) });
      setSelected(null);
      reload();
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : 'Não foi possível atualizar a comanda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        actions={<Link className="inline-flex h-11 items-center rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep" to="/pedidos/novo">Nova comanda</Link>}
        description="Acompanhe o andamento e finalize quando receber."
        eyebrow="Salão"
        title="Comandas"
      />

      <div className="mb-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Filtrar comandas por status">
        {FILTERS.map((item) => (
          <button aria-pressed={filter === item.value} className={`shrink-0 rounded-sm border px-3 py-1.5 text-xs font-medium transition ${filter === item.value ? 'border-brand bg-brand-soft text-brand-deep' : 'border-line bg-surface text-ink-soft hover:border-line-strong'}`} key={item.value} onClick={() => setFilter(item.value)} type="button">
            {item.label}
          </button>
        ))}
      </div>

      <StateView error={error} loading={loading} onRetry={reload} label="Carregando comandas…" />
      {orders && visible.length === 0 && !loading ? (
        <EmptyState actionLabel={role === 'garcom' || role === 'admin' ? 'Lançar primeira comanda' : undefined} description={filter === 'todas' ? 'Nenhuma comanda registrada ainda neste turno.' : 'Nenhuma comanda neste status. Troque o filtro ou aguarde novos pedidos.'} onAction={role === 'garcom' || role === 'admin' ? () => window.location.assign('/pedidos/novo') : undefined} title="Sem comandas aqui" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((order) => (
            <li key={order.id}>
              <button className="ticket-edge h-full w-full rounded-sm border border-line bg-surface p-4 text-left transition hover:border-line-strong hover:shadow-sm" onClick={() => { setSelected(order); setActionError(''); setChangeFrom(''); }} type="button">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-[11px] text-muted">#{String(order.id).padStart(4, '0')} · {formatTime(order.createdAt)}</span>
                    <h2 className="mt-1 font-semibold">{orderTitle(order)}</h2>
                    <p className="mt-0.5 text-xs text-muted">{order.items.length} item(ns){order.customerName ? ` · ${order.customerName}` : ''}</p>
                  </div>
                  <StatusStamp label={statusLabel(order.status)} status={order.status} />
                </div>
                <div className="mt-4 space-y-1 border-t border-dashed border-line pt-3 text-sm">
                  {order.items.slice(0, 3).map((item) => (
                    <p className="flex justify-between gap-3" key={item.id}><span className="min-w-0 truncate">{item.quantity}× {item.productName}</span><span className="font-mono tabular">{formatCents(item.quantity * item.unitPriceCents)}</span></p>
                  ))}
                </div>
                <p className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm"><span className="text-ink-soft">{order.paymentMethod ? paymentLabel(order.paymentMethod) : 'A receber'}</span><span className="font-mono font-semibold tabular">{formatCents(order.totalCents)}</span></p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        footer={selected ? (
          <>
            <button className="h-10 rounded-sm border border-line bg-white px-4 text-sm font-medium" onClick={() => setSelected(null)} type="button">Fechar</button>
            {canCancel(selected, role) && <button className="h-10 rounded-sm border border-alert/40 px-4 text-sm font-medium text-alert transition hover:bg-alert-soft" disabled={busy} onClick={() => changeStatus('cancelado')} type="button">{busy ? 'Cancelando…' : 'Cancelar comanda'}</button>}
            {selected.status === 'em_preparo' && (role === 'garcom' || role === 'admin') && <button className="h-10 rounded-sm bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={busy} onClick={() => changeStatus('pronto')} type="button">Marcar pronto</button>}
          </>
        ) : undefined}
        onClose={() => setSelected(null)}
        open={Boolean(selected)}
        title={selected ? `Comanda #${String(selected.id).padStart(4, '0')}` : 'Comanda'}
      >
        {selected && (
          <div className="space-y-4">
            {actionError && <p className="rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{actionError}</p>}
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">{orderTitle(selected)}</h3>
                <p className="mt-0.5 text-xs text-muted">{formatTime(selected.createdAt)} · Garçom #{selected.waiterId}{selected.customerName ? ` · ${selected.customerName}` : ''}</p>
              </div>
              <StatusStamp label={statusLabel(selected.status)} status={selected.status} />
            </div>
            <ul className="space-y-1.5 text-sm">
              {selected.items.map((item) => (
                <li className="flex justify-between gap-3" key={item.id}>
                  <span className="min-w-0">{item.quantity}× {item.productName}{item.note && <span className="block truncate text-xs text-muted">{item.note}</span>}</span>
                  <span className="font-mono tabular">{formatCents(item.quantity * item.unitPriceCents)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd className="font-mono tabular">{formatCents(selected.subtotalCents)}</dd></div>
              {selected.deliveryFeeCents > 0 && <div className="flex justify-between"><dt className="text-ink-soft">Entrega</dt><dd className="font-mono tabular">{formatCents(selected.deliveryFeeCents)}</dd></div>}
              <div className="flex justify-between font-semibold"><dt>Total</dt><dd className="font-mono tabular">{formatCents(selected.totalCents)}</dd></div>
            </dl>

            {selected.status === 'entregue' && (canFinalizeAsWaiter || role === 'admin') && (
              <fieldset className="rounded-sm border border-line bg-paper p-3">
                <legend className="px-1 text-sm font-medium">Recebimento</legend>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {(['dinheiro', 'cartao', 'pix'] as PaymentMethod[]).map((method) => (
                    <button aria-pressed={payment === method} className={`h-10 rounded-sm border text-sm font-medium capitalize transition ${payment === method ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white hover:border-brand'}`} key={method} onClick={() => setPayment(method)} type="button">{paymentLabel(method)}</button>
                  ))}
                </div>
                {payment === 'dinheiro' && (
                  <label className="mt-3 block">
                    <span className="mb-1 block text-xs font-medium text-ink-soft">Valor recebido (R$)</span>
                    <input className="h-10 w-full rounded-sm border border-line-strong bg-white px-3 font-mono outline-none focus:border-brand" inputMode="numeric" onChange={(event) => setChangeFrom(event.target.value)} placeholder="0,00" value={changeFrom} />
                    <span className="mt-1 block text-xs text-muted">Troco: {formatCents(Math.max(0, (Number(changeFrom.replace(/\D/g, '')) || 0) - selected.totalCents))}</span>
                  </label>
                )}
                <button className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-sm bg-brand text-sm font-semibold text-white disabled:opacity-60" disabled={busy} onClick={() => changeStatus('finalizado')} type="button">{busy ? 'Finalizando…' : 'Finalizar comanda'}</button>
              </fieldset>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}

function canCancel(order: Order, role: string | undefined) {
  return (role === 'admin' || role === 'garcom') && ['aberto', 'em_preparo'].includes(order.status);
}
