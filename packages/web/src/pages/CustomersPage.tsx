import { useState, type FormEvent } from 'react';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { useRole } from '../lib/auth';
import type { Customer } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';

interface CustomerForm {
  name: string;
  phone: string;
  address: string;
  complement: string;
}

const EMPTY_FORM: CustomerForm = { name: '', phone: '', address: '', complement: '' };

export function CustomersPage() {
  const role = useRole();
  const isAdmin = role === 'admin';
  const { data: customers, loading, error, reload } = useResource<Customer[]>(() => request<Customer[]>('/clientes?limit=100'));
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<CustomerForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const visible = (customers ?? []).filter((customer) => {
    const term = search.trim().toLowerCase();
    return !term || customer.name.toLowerCase().includes(term) || customer.phone.toLowerCase().includes(term);
  });

  function create() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setOpen(true);
  }

  function edit(customer: Customer) {
    setEditingId(customer.id);
    setForm({ name: customer.name, phone: customer.phone, address: customer.address, complement: customer.complement });
    setFormError('');
    setOpen(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    const payload = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));
    try {
      if (editingId === null) await request<Customer>('/clientes', { method: 'POST', body: JSON.stringify(payload) });
      else await request<Customer>(`/clientes/${editingId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setOpen(false);
      reload();
    } catch (cause) {
      setFormError(cause instanceof ApiError ? cause.message : 'Não foi possível salvar o cliente.');
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(customer: Customer) {
    if (!window.confirm(`Desativar o cadastro de ${customer.name}?`)) return;
    try {
      await request<void>(`/clientes/${customer.id}`, { method: 'DELETE' });
      reload();
    } catch (cause) {
      window.alert(cause instanceof ApiError ? cause.message : 'Não foi possível desativar o cliente.');
    }
  }

  return (
    <>
      <PageHeader
        actions={<button className="inline-flex h-11 items-center rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep" onClick={create} type="button">Novo cliente</button>}
        description="Contatos e endereços usados nos pedidos do salão e delivery."
        eyebrow="Relacionamento"
        title="Clientes"
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative flex-1 sm:max-w-xs">
          <span className="sr-only">Buscar cliente</span>
          <input className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3.5 text-sm outline-none transition focus:border-brand" onChange={(event) => setSearch(event.target.value)} placeholder="Buscar nome ou telefone" type="search" value={search} />
        </label>
        <span className="font-mono text-xs text-muted">{visible.length} cliente(s)</span>
      </div>

      <StateView error={error} loading={loading} onRetry={reload} />
      {customers && visible.length === 0 && !loading ? (
        search ? <EmptyState actionLabel="Limpar busca" description="Nenhum cliente corresponde ao filtro. Tente outro nome ou telefone." onAction={() => setSearch('')} title="Nada encontrado" />
          : <EmptyState actionLabel="Cadastrar primeiro cliente" description="Cadastre um cliente para associar pedidos de delivery e guardar os contatos." onAction={create} title="Ainda sem clientes" />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {visible.map((customer) => (
            <li className="ticket-edge rounded-sm border border-line bg-surface p-4" key={customer.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2"><span className="font-mono text-[11px] text-muted">#{String(customer.id).padStart(4, '0')}</span><h2 className="truncate font-semibold">{customer.name}</h2></div>
                  <p className="mt-1 font-mono text-sm text-ink-soft">{customer.phone}</p>
                  <p className="mt-3 text-sm leading-5 text-ink-soft">{customer.address || 'Endereço não informado'}{customer.complement ? ` · ${customer.complement}` : ''}</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button className="h-9 rounded-sm border border-line px-3 text-xs font-medium transition hover:border-brand hover:text-brand" onClick={() => edit(customer)} type="button">Editar</button>
                  {isAdmin && <button className="h-9 rounded-sm border border-line px-3 text-xs font-medium text-alert transition hover:border-alert/50 hover:bg-alert-soft" onClick={() => deactivate(customer)} type="button">Desativar</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        footer={<><button className="h-10 rounded-sm border border-line bg-white px-4 text-sm font-medium" onClick={() => setOpen(false)} type="button">Cancelar</button><button className="h-10 rounded-sm bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={busy} form="customer-form" type="submit">{busy ? 'Salvando…' : 'Salvar cliente'}</button></>}
        onClose={() => setOpen(false)} open={open} title={editingId === null ? 'Novo cliente' : 'Editar cliente'}
      >
        <form className="space-y-4" id="customer-form" onSubmit={submit}>
          {formError && <p className="rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{formError}</p>}
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Nome</span><input autoFocus className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={160} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required value={form.name} /></label>
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Telefone</span><input autoComplete="tel" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={30} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder="(11) 99999-9999" required value={form.phone} /></label>
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Endereço</span><input autoComplete="street-address" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={300} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} value={form.address} /></label>
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Complemento</span><input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={200} onChange={(event) => setForm((current) => ({ ...current, complement: event.target.value }))} value={form.complement} /></label>
        </form>
      </Dialog>
    </>
  );
}
