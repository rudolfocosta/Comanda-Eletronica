import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { useAuth } from '../lib/auth';
import { formatCents, formatTime, statusLabel, typeLabel } from '../lib/format';
import type { Order } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { StatusStamp } from '../components/StatusStamp';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';

interface CashierSummary {
  date: string;
  ordersCount: number;
  totalCents: number;
  openOrders: number;
  byStatus: Array<{ status: string; count: number; totalCents: number }>;
  byPayment: Array<{ method: string | null; count: number; totalCents: number }>;
}

const ROLE_LABEL: Record<string, string> = { admin: 'Administração', garcom: 'Garçom', cozinha: 'Cozinha', entregador: 'Entregas' };

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: orders, loading, error, reload } = useResource<Order[]>(() => request<Order[]>('/pedidos?limit=100'));
  const { data: cashier } = useResource<CashierSummary>(() => request<CashierSummary>('/caixa/resumo'), [], user?.role === 'admin');
  const [selected, setSelected] = useState<Order | null>(null);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  const active = (orders ?? []).filter((order) => !['finalizado', 'cancelado'].includes(order.status));
  const ready = active.filter((order) => order.status === 'pronto').length;

  async function finish() {
    if (!selected) return;
    setBusy(true);
    setActionError('');
    try {
      await request<void>(`/pedidos/${selected.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'finalizado', paymentMethod: 'pix', changeCents: 0 }) });
      setSelected(null);
      reload();
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : 'Não foi possível finalizar o pedido.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        actions={user?.role !== 'cozinha' && user?.role !== 'entregador' ? <Link className="inline-flex h-11 items-center rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep" to="/pedidos/novo">Nova comanda</Link> : undefined}
        description={user ? `Bem-vindo, ${user.name}. ${ROLE_LABEL[user.role] ?? ''} · Operação de hoje.` : 'Operação de hoje.'}
        eyebrow="Visão geral"
        title="Turno em andamento"
      />

      <StateView error={error} loading={loading} onRetry={reload} />
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_360px]">
        <section aria-label="Comandas recentes" className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Comandas recentes</h2>
            <Link className="text-sm font-medium text-brand hover:underline" to="/pedidos">Ver todas</Link>
          </div>
          {orders && orders.length === 0 && !loading ? (
            <EmptyState actionLabel="Criar nova comanda" description="Nenhum pedido foi lançado ainda. Crie a primeira comanda para começar a operar." onAction={() => navigate('/pedidos/novo')} title="Nenhuma comanda lançada" />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {(orders ?? []).slice(0, 8).map((order) => (
                <button className="ticket-edge rounded-sm border border-line bg-surface p-4 text-left transition hover:border-line-strong hover:shadow-sm" key={order.id} onClick={() => setSelected(order)} type="button">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-xs text-muted">#{String(order.id).padStart(4, '0')}</span>
                      <h3 className="mt-1 font-semibold">
                        {order.type === 'local' && order.tableNumber ? `Mesa ${order.tableNumber}` : typeLabel(order.type)}
                      </h3>
                      <p className="mt-1 text-xs text-muted">{formatTime(order.createdAt)} · {order.items.length} item(ns)</p>
                    </div>
                    <StatusStamp label={statusLabel(order.status)} status={order.status} />
                  </div>
                  <div className="mt-4 space-y-1 border-t border-dashed border-line pt-3 text-sm">
                    {order.items.slice(0, 3).map((item) => (
                      <p className="flex justify-between gap-3" key={item.id}><span className="min-w-0 truncate">{item.quantity}× {item.productName}</span><span className="font-mono tabular">{formatCents(item.quantity * item.unitPriceCents)}</span></p>
                    ))}
                  </div>
                  <p className="mt-3 flex justify-between border-t border-line pt-3 text-sm font-semibold"><span>Total</span><span className="font-mono tabular">{formatCents(order.totalCents)}</span></p>
                </button>
              ))}
            </div>
          )}
        </section>

        <aside aria-label="Resumo do caixa" className="space-y-4">
          <section className="overflow-hidden rounded-sm border border-line bg-surface">
            <header className="ticket-edge flex items-center justify-between px-4 py-3"><h2 className="text-sm font-semibold">Caixa do dia</h2><span className="font-mono text-xs text-muted">{cashier?.date ?? '—'}</span></header>
            <dl className="space-y-3 px-4 pb-4 pt-2">
              <Row label="Pedidos hoje" value={String(cashier?.ordersCount ?? 0)} />
              <Row label="Em aberto" value={String(cashier?.openOrders ?? active.length)} />
              <Row label="Prontos" value={String(ready)} />
              <div className="border-t border-dashed border-line pt-3"><Row label="Total finalizado" strong value={formatCents(cashier?.totalCents ?? 0)} /></div>
            </dl>
          </section>
          <section className="rounded-sm border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold">Atalhos</h2>
            <nav aria-label="Atalhos rápidos" className="mt-3 grid grid-cols-2 gap-2">
              <Shortcut to="/cozinha">Cozinha</Shortcut>
              <Shortcut to="/entregas">Entregas</Shortcut>
              <Shortcut to="/produtos">Produtos</Shortcut>
              <Shortcut to="/clientes">Clientes</Shortcut>
            </nav>
          </section>
        </aside>
      </div>

      <Dialog
        footer={<>
          <button className="h-10 rounded-sm border border-line bg-white px-4 text-sm font-medium" onClick={() => setSelected(null)} type="button">Fechar</button>
          {selected?.status === 'entregue' && <button className="h-10 rounded-sm bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={busy} onClick={finish} type="button">{busy ? 'Finalizando…' : 'Finalizar com Pix'}</button>}
        </>}
        onClose={() => setSelected(null)}
        open={Boolean(selected)}
        title={selected ? `Comanda #${String(selected.id).padStart(4, '0')}` : 'Comanda'}
      >
        {selected && (
          <div>
            {actionError && <p className="mb-3 rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{actionError}</p>}
            <div className="flex items-center justify-between"><p className="font-semibold">{selected.type === 'local' && selected.tableNumber ? `Mesa ${selected.tableNumber}` : typeLabel(selected.type)}</p><StatusStamp label={statusLabel(selected.status)} status={selected.status} /></div>
            <ul className="mt-4 space-y-2 text-sm">{selected.items.map((item) => <li className="flex justify-between gap-3" key={item.id}><span>{item.quantity}× {item.productName}</span><span className="font-mono tabular">{formatCents(item.quantity * item.unitPriceCents)}</span></li>)}</ul>
            <p className="mt-4 flex justify-between border-t border-line pt-3 font-semibold"><span>Total</span><span className="font-mono tabular">{formatCents(selected.totalCents)}</span></p>
          </div>
        )}
      </Dialog>
    </>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex items-center justify-between text-sm"><dt className="text-ink-soft">{label}</dt><dd className={`font-mono tabular ${strong ? 'text-base font-semibold' : ''}`}>{value}</dd></div>;
}

function Shortcut({ to, children }: { to: string; children: string }) {
  return <Link className="flex h-10 items-center justify-center rounded-sm border border-line bg-paper text-sm font-medium transition hover:border-brand hover:text-brand" to={to}>{children}</Link>;
}
