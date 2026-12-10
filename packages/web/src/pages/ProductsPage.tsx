import { useMemo, useState, type FormEvent } from 'react';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { useRole } from '../lib/auth';
import { formatCents } from '../lib/format';
import type { Category, Product } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';

interface ProductForm {
  name: string;
  description: string;
  categoryId: string;
  price: string;
}

const EMPTY_FORM: ProductForm = { name: '', description: '', categoryId: '', price: '' };

type FormMode = 'create' | 'edit' | 'clone';

export function ProductsPage() {
  const role = useRole();
  const isAdmin = role === 'admin';
  const { data: products, loading, error, reload } = useResource<Product[]>(() => request<Product[]>('/produtos?limit=100&includeInactive=true'));
  const { data: categories, reload: reloadCategories } = useResource<Category[]>(() => request<Category[]>(isAdmin ? '/categorias?includeInactive=true' : '/categorias'));
  const [formOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<FormMode>('create');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [categoryError, setCategoryError] = useState('');

  const availableCategories = useMemo(() => (categories ?? []).filter((category) => category.active), [categories]);
  const visible = (products ?? [])
    .filter((product) => isAdmin || product.active)
    .filter((product) => !categoryFilter || String(product.categoryId) === categoryFilter || product.category === categoryFilter)
    .filter((product) => {
      const term = search.trim().toLowerCase();
      if (!term) return true;
      return product.name.toLowerCase().includes(term) || product.category.toLowerCase().includes(term);
    });

  function defaultCategoryValue() {
    const active = (categories ?? []).filter((category) => category.active);
    return active[0] ? String(active[0].id) : '';
  }

  function openCreate() {
    setMode('create');
    setEditingId(null);
    setForm({ ...EMPTY_FORM, categoryId: defaultCategoryValue() });
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(product: Product) {
    setMode('edit');
    setEditingId(product.id);
    setForm({ name: product.name, description: product.description, categoryId: product.categoryId ? String(product.categoryId) : '', price: (product.priceCents / 100).toFixed(2).replace('.', ',') });
    setFormError('');
    setFormOpen(true);
  }

  function openClone(product: Product) {
    setMode('clone');
    setEditingId(product.id);
    setForm({ name: `${product.name} (cópia)`, description: product.description, categoryId: product.categoryId ? String(product.categoryId) : defaultCategoryValue(), price: (product.priceCents / 100).toFixed(2).replace('.', ',') });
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
    if (!form.categoryId) {
      setFormError('Selecione uma categoria. Cadastre uma categoria antes de criar produtos.');
      return;
    }
    const payload = { name: form.name.trim(), description: form.description.trim(), categoryId: Number(form.categoryId), priceCents };
    setBusy(true);
    setFormError('');
    try {
      if (mode === 'edit' && editingId !== null) await request<Product>(`/produtos/${editingId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      else if (mode === 'clone' && editingId !== null) await request<Product>(`/produtos/${editingId}/duplicar`, { method: 'POST', body: JSON.stringify(payload) });
      else await request<Product>('/produtos', { method: 'POST', body: JSON.stringify(payload) });
      setFormOpen(false);
      reload();
    } catch (cause) {
      setFormError(cause instanceof ApiError ? cause.message : 'Não foi possível salvar o produto.');
    } finally {
      setBusy(false);
    }
  }

  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name) return;
    setCategoryBusy(true);
    setCategoryError('');
    try {
      const created = await request<Category>('/categorias', { method: 'POST', body: JSON.stringify({ name }) });
      setCategoryName('');
      await reloadCategories();
      setForm((current) => ({ ...current, categoryId: String(created.id) }));
    } catch (cause) {
      setCategoryError(cause instanceof ApiError ? cause.message : 'Não foi possível cadastrar a categoria.');
    } finally {
      setCategoryBusy(false);
    }
  }

  async function renameCategory(category: Category) {
    const name = window.prompt('Novo nome da categoria', category.name)?.trim();
    if (!name || name === category.name) return;
    try {
      await request<Category>(`/categorias/${category.id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
      await reloadCategories();
      reload();
    } catch (cause) {
      window.alert(cause instanceof ApiError ? cause.message : 'Não foi possível renomear a categoria.');
    }
  }

  async function deactivateCategory(category: Category) {
    if (!window.confirm(`Desativar a categoria "${category.name}"? Ela precisa estar sem produtos vinculados.`)) return;
    try {
      await request<void>(`/categorias/${category.id}`, { method: 'DELETE' });
      await reloadCategories();
    } catch (cause) {
      window.alert(cause instanceof ApiError ? cause.message : 'Não foi possível desativar a categoria.');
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
        <select aria-label="Filtrar por categoria" className="h-11 rounded-sm border border-line-strong bg-surface px-3 text-sm outline-none focus:border-brand" onChange={(event) => setCategoryFilter(event.target.value)} value={categoryFilter}>
          <option value="">Todas as categorias</option>
          {(categories ?? []).filter((category) => category.active).map((category) => <option key={category.id} value={String(category.id)}>{category.name}</option>)}
        </select>
        <p className="font-mono text-xs text-muted">{visible.length} item(ns)</p>
      </div>

      {isAdmin && (
        <section aria-label="Categorias" className="mb-5 rounded-sm border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Categorias</h2>
              <p className="mt-0.5 text-xs text-muted">Cadastre, busque e organize os grupos do cardápio.</p>
            </div>
            <form className="flex flex-wrap items-center gap-2" onSubmit={createCategory}>
              <label className="sr-only" htmlFor="nova-categoria">Nome da nova categoria</label>
              <input className="h-10 w-48 rounded-sm border border-line-strong bg-paper px-3 text-sm outline-none focus:border-brand" id="nova-categoria" maxLength={80} onChange={(event) => setCategoryName(event.target.value)} placeholder="Nome da categoria" value={categoryName} />
              <button className="h-10 rounded-sm bg-brand px-3.5 text-sm font-semibold text-white transition hover:bg-brand-deep disabled:opacity-60" disabled={categoryBusy || !categoryName.trim()} type="submit">{categoryBusy ? 'Cadastrando…' : 'Cadastrar categoria'}</button>
            </form>
          </div>
          {categoryError && <p className="mt-3 rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{categoryError}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(categories ?? []).map((category) => (
              <span className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium ${category.active ? 'border-line bg-paper text-ink-soft' : 'border-line bg-surface text-muted line-through'}`} key={category.id}>
                {category.name} ({(products ?? []).filter((product) => product.categoryId === category.id).length})
                {category.active && <><button className="font-medium text-brand hover:underline" onClick={() => renameCategory(category)} type="button">Renomear</button><button className="font-medium text-alert hover:underline" onClick={() => deactivateCategory(category)} type="button">Desativar</button></>}
              </span>
            ))}
            {(categories ?? []).length === 0 && <p className="text-xs text-muted">Nenhuma categoria cadastrada ainda.</p>}
          </div>
        </section>
      )}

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
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <button className="h-9 rounded-sm border border-line px-3 text-xs font-medium text-ink transition hover:border-brand hover:text-brand" onClick={() => openEdit(product)} type="button">Editar</button>
                    <button className="h-9 rounded-sm border border-line px-3 text-xs font-medium text-ink transition hover:border-brand hover:text-brand" onClick={() => openClone(product)} type="button">Duplicar</button>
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
            <button className="h-10 rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep disabled:opacity-60" disabled={busy} form="product-form" type="submit">{busy ? 'Salvando…' : mode === 'clone' ? 'Criar cópia' : 'Salvar produto'}</button>
          </>
        }
        onClose={() => setFormOpen(false)}
        open={formOpen}
        title={mode === 'clone' ? 'Duplicar produto' : mode === 'edit' ? 'Editar produto' : 'Novo produto'}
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
              <select className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3 text-base outline-none transition focus:border-brand focus:bg-white" onChange={(event) => setForm((current) => ({ ...current, categoryId: event.target.value }))} required value={form.categoryId}>
                <option value="">Selecione…</option>
                {availableCategories.map((category) => <option key={category.id} value={String(category.id)}>{category.name}</option>)}
              </select>
              {availableCategories.length === 0 && <span className="mt-1 block text-xs text-muted">Cadastre uma categoria na tela de produtos para continuar.</span>}
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Preço (R$)</span>
              <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 font-mono text-base outline-none transition focus:border-brand focus:bg-white" inputMode="decimal" onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))} placeholder="0,00" required value={form.price} />
            </label>
          </div>
          {mode === 'clone' && <p className="rounded-sm border border-line bg-paper px-3 py-2 text-xs leading-5 text-muted">Os campos abaixo já vêm da cópia. Ajuste nome, preço ou categoria e confirme para criar um novo produto — o original não muda.</p>}
        </form>
      </Dialog>
    </>
  );
}
