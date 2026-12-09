import { useState, type FormEvent } from 'react';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { useRole } from '../lib/auth';
import { formatCents } from '../lib/format';
import type { Product } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';

interface ProductForm {
  name: string;
  description: string;
  category: string;
  price: string;
}

const EMPTY_FORM: ProductForm = { name: '', description: '', category: 'Geral', price: '' };

export function ProductsPage() {
  const role = useRole();
  const isAdmin = role === 'admin';
  const { data: products, loading, error, reload } = useResource<Product[]>(() => request<Product[]>('/produtos?limit=100&includeInactive=true'));
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const visible = (products ?? [])
    .filter((product) => isAdmin || product.active)
    .filter((product) => {
      const term = search.trim().toLowerCase();
      if (!term) return true;
      return product.name.toLowerCase().includes(term) || product.category.toLowerCase().includes(term);
    });

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(product: Product) {
    setEditingId(product.id);
    setForm({ name: product.name, description: product.description, category: product.category, price: (product.priceCents / 100).toFixed(2).replace('.', ',') });
    setFormError('');
    setFormOpen(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceCents = Math.round(Number(form.price.replace(/\./g, '').replace(',', '.')) * 100);
    if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
      setFormError('Informe um preço válido, como 12,50.');
      return;
    }
    if (!form.name.trim()) {
      setFormError('Informe o nome do produto.');
      return;
    }
    const payload = { name: form.name.trim(), description: form.description.trim(), category: form.category.trim() || 'Geral', priceCents };
    setBusy(true);
    setFormError('');
    try {
      if (editingId === null) await request<Product>('/produtos', { method: 'POST', body: JSON.stringify(payload) });
      else await request<Product>(`/produtos/${editingId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setFormOpen(false);
      reload();
    } catch (cause) {
      setFormError(cause instanceof ApiError ? cause.message : 'Não foi possível salvar o produto.');
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(product: Product) {
    if (!window.confirm(`Desativar "${product.name}"? Ele deixa de aparecer nas novas comandas.`)) return;
    try {
      await request<void>(`/produtos/${product.id}`, { method: 'DELETE' });
      reload();
    } catch (cause) {
      window.alert(cause instanceof ApiError ? cause.message : 'Não foi possível desativar o produto.');
    }
  }

  return (
    <>
      <PageHeader
        actions={isAdmin ? <button className="inline-flex h-11 items-center rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep" onClick={openCreate} type="button">Novo produto</button> : undefined}
        description={isAdmin ? 'Itens do cardápio, preços e disponibilidade.' : 'Itens disponíveis para lançar nas comandas.'}
        eyebrow="Catálogo"
        title="Produtos"
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative flex-1 sm:max-w-xs">
          <span className="sr-only">Buscar produto</span>
          <input className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3.5 text-sm outline-none transition focus:border-brand" onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nome ou categoria" type="search" value={search} />
        </label>
        <p className="font-mono text-xs text-muted">{visible.length} item(ns)</p>
      </div>

      <StateView error={error} loading={loading} onRetry={reload} />

      {products && visible.length === 0 && !loading ? (
        search ? (
          <EmptyState description="Nenhum produto corresponde à busca. Tente outro termo." onAction={() => setSearch('')} title="Nada encontrado" actionLabel="Limpar busca" />
        ) : (
          <EmptyState actionLabel={isAdmin ? 'Cadastrar primeiro produto' : undefined} description={isAdmin ? 'Adicione o primeiro item do cardápio para começar.' : 'O catálogo ainda não tem itens ativos. Fale com o administrador.'} onAction={isAdmin ? openCreate : undefined} title="Catálogo vazio" />
        )
      ) : (
        <ul className="space-y-2.5">
          {visible.map((product) => (
            <li className="ticket-edge flex flex-wrap items-center justify-between gap-3 rounded-sm border border-line bg-surface px-4 py-3.5" key={product.id}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <span className="font-mono text-[11px] text-muted">#{String(product.id).padStart(4, '0')}</span>
                  <h2 className="font-semibold">{product.name}</h2>
                  <span className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-muted">{product.category}</span>
                  {!product.active && <span className="rounded-sm bg-alert-soft px-1.5 py-0.5 font-mono text-[10px] text-alert">Inativo</span>}
                </div>
                <p className="mt-1 truncate text-sm text-ink-soft">{product.description || 'Sem descrição'}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-base font-medium tabular">{formatCents(product.priceCents)}</span>
                {isAdmin && (
                  <div className="flex gap-1.5">
                    <button className="h-9 rounded-sm border border-line px-3 text-xs font-medium text-ink transition hover:border-brand hover:text-brand" onClick={() => openEdit(product)} type="button">Editar</button>
                    {product.active && <button className="h-9 rounded-sm border border-line px-3 text-xs font-medium text-alert transition hover:border-alert/50 hover:bg-alert-soft" onClick={() => deactivate(product)} type="button">Desativar</button>}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        footer={
          <>
            <button className="h-10 rounded-sm border border-line bg-white px-4 text-sm font-medium" onClick={() => setFormOpen(false)} type="button">Cancelar</button>
            <button className="h-10 rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep disabled:opacity-60" disabled={busy} form="product-form" type="submit">{busy ? 'Salvando…' : 'Salvar produto'}</button>
          </>
        }
        onClose={() => setFormOpen(false)}
        open={formOpen}
        title={editingId === null ? 'Novo produto' : 'Editar produto'}
      >
        <form className="space-y-4" id="product-form" onSubmit={submit}>
          {formError && <p className="rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{formError}</p>}
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Nome</span>
            <input autoFocus className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none transition focus:border-brand focus:bg-white" maxLength={160} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required value={form.name} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Descrição</span>
            <textarea className="h-20 w-full resize-none rounded-sm border border-line-strong bg-paper px-3.5 py-2.5 text-base outline-none transition focus:border-brand focus:bg-white" maxLength={1000} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} value={form.description} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Categoria</span>
              <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none transition focus:border-brand focus:bg-white" maxLength={80} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} required value={form.category} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Preço (R$)</span>
              <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 font-mono text-base outline-none transition focus:border-brand focus:bg-white" inputMode="decimal" onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))} placeholder="0,00" required value={form.price} />
            </label>
          </div>
        </form>
      </Dialog>
    </>
  );
}
