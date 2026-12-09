import { useMemo, useState } from 'react';
import { request } from '../lib/api';
import { useResource } from '../lib/useResource';
import { formatCents, paymentLabel, statusLabel } from '../lib/format';
import type { OrderStatus, PaymentMethod } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { EmptyState } from '../components/EmptyState';

interface Summary {
  date: string;
  ordersCount: number;
  totalCents: number;
  openOrders: number;
  byStatus: Array<{ status: string; count: number; totalCents: number }>;
  byPayment: Array<{ method: string | null; count: number; totalCents: number }>;
}

interface OrderRow {
  id: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  totalCents: number;
  subtotalCents: number;
  createdAt: string;
  type: string;
  tableNumber: number | null;
}

const STATUS_COLORS: Record<string, string> = {
  aberto: 'bg-signal', em_preparo: 'bg-[#bf8120]', pronto: 'bg-ok', entregue: 'bg-brand', finalizado: 'bg-brand-deep', cancelado: 'bg-alert',
};

export function CashierPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const { data: summary, loading, error, reload } = useResource<Summary>(() => request<Summary>(`/caixa/resumo?date=${date}`), [date]);
  const { data: orders, loading: ordersLoading, error: ordersError, reload: reloadOrders } = useResource<OrderRow[]>(() => request<OrderRow[]>(`/caixa/pedidos?limit=100`));


  const statuses = useMemo(() => summary?.byStatus ?? [], [summary]);
  const paymentRows = summary?.byPayment ?? [];
  const totalStatusCount = statuses.reduce((sum, row) => sum + row.count, 0);

  return (
    <>
      <PageHeader
        actions={<label className="flex h-11 items-center gap-2 rounded-sm border border-line-strong bg-surface px-3"><span className="text-xs font-medium text-ink-soft">Data</span><input aria-label="Data do caixa" className="min-w-0 bg-transparent font-mono text-sm outline-none" max={today} onChange={(event) => setDate(event.target.value)} type="date" value={date} /></label>}
        description="Resumo dos pedidos e valores recebidos por forma de pagamento."
        eyebrow="Fechamento"
        title="Caixa"
      />

      <StateView error={error} loading={loading} onRetry={reload} />

      {summary && (
        <>
          <section aria-label="Indicadores do caixa" className="mb-6 grid gap-3 sm:grid-cols-3">
            <Metric label="Pedidos no dia" value={String(summary.ordersCount)} detail={`${summary.openOrders} ainda em andamento`} />
            <Metric label="Recebido" value={formatCents(summary.totalCents)} detail="Pedidos finalizados" strong />
            <Metric label="Aguardando" value={String(summary.openOrders)} detail="Ainda não finalizados" />
          </section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            <section>
              <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Movimento por status</h2><span className="font-mono text-xs text-muted">{totalStatusCount} pedidos</span></div>
              {statuses.length === 0 ? <EmptyState description="Nenhum movimento registrado nesta data." title="Sem movimento" /> : (
                <div className="rounded-sm border border-line bg-surface p-4 sm:p-5">
                  <div aria-label="Distribuição de pedidos por status" className="flex h-3 overflow-hidden rounded-full bg-paper" role="img">
                    {statuses.map((row) => <span className={STATUS_COLORS[row.status] ?? 'bg-muted'} key={row.status} style={{ width: `${totalStatusCount ? (row.count / totalStatusCount) * 100 : 0}%` }} title={`${statusLabel(row.status)}: ${row.count}`} />)}
                  </div>
                  <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                    {statuses.map((row) => (
                      <li className="flex items-start gap-2.5" key={row.status}>
                        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_COLORS[row.status] ?? 'bg-muted'}`} />
                        <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{statusLabel(row.status)}</span><span className="mt-0.5 block font-mono text-xs text-muted">{row.count} · {formatCents(row.totalCents)}</span></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section>
              <h2 className="mb-3 text-sm font-semibold">Recebimentos</h2>
              <div className="rounded-sm border border-line bg-surface">
                {paymentRows.length === 0 ? <p className="px-4 py-8 text-center text-sm text-ink-soft">Nenhum pedido finalizado nesta data.</p> : (
                  <ul className="divide-y divide-line">
                    {paymentRows.map((row) => (
                      <li className="flex items-center justify-between px-4 py-3.5" key={row.method ?? 'sem-forma'}>
                        <span><span className="block text-sm font-medium">{paymentLabel(row.method)}</span><span className="mt-0.5 block text-xs text-muted">{row.count} pedido(s)</span></span>
                        <span className="font-mono text-base font-semibold tabular">{formatCents(row.totalCents)}</span>
                      </li>
                    ))}
                    <li className="flex items-center justify-between bg-paper px-4 py-3.5"><span className="text-sm font-semibold">Total recebido</span><span className="font-mono font-semibold tabular">{formatCents(summary.totalCents)}</span></li>
                  </ul>
                )}
              </div>
            </section>
          </div>

          <section className="mt-7">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Comandas do dia</h2><button className="text-xs font-medium text-brand hover:underline" onClick={reloadOrders} type="button">Atualizar</button></div>
            <StateView error={ordersError} loading={ordersLoading} onRetry={reloadOrders} />
            {orders && orders.length === 0 && !ordersLoading ? (
              <p className="rounded-sm border border-dashed border-line-strong bg-surface px-4 py-8 text-center text-sm text-ink-soft">Nenhum pedido encontrado.</p>
            ) : (
              <div className="overflow-x-auto rounded-sm border border-line bg-surface">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead><tr className="border-b border-line bg-paper text-xs text-muted"><th className="px-4 py-3 font-medium">Comanda</th><th className="px-4 py-3 font-medium">Horário</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Pagamento</th><th className="px-4 py-3 text-right font-medium">Total</th></tr></thead>
                  <tbody>{orders?.filter((order) => order.createdAt.slice(0, 10) === date).map((order) => <tr className="border-b border-line last:border-0" key={order.id}><td className="px-4 py-3 font-mono">#{String(order.id).padStart(4, '0')} {order.type === 'local' && order.tableNumber ? `· Mesa ${order.tableNumber}` : ''}</td><td className="px-4 py-3 font-mono text-xs text-muted">{new Date(order.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</td><td className="px-4 py-3">{statusLabel(order.status)}</td><td className="px-4 py-3">{paymentLabel(order.paymentMethod)}</td><td className="px-4 py-3 text-right font-mono tabular">{formatCents(order.totalCents)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}

function Metric({ label, value, detail, strong = false }: { label: string; value: string; detail: string; strong?: boolean }) {
  return (
    <article className={`rounded-sm border p-4 ${strong ? 'border-brand bg-brand text-white' : 'border-line bg-surface'}`}>
      <p className={`text-xs font-medium ${strong ? 'text-white/70' : 'text-ink-soft'}`}>{label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tabular">{value}</p>
      <p className={`mt-1 text-xs ${strong ? 'text-white/60' : 'text-muted'}`}>{detail}</p>
    </article>
  );
}
