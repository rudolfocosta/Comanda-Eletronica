import { useState, type FormEvent } from 'react';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';
import type { Role } from '../lib/types';

interface ManagedUser {
  id: number;
  name: string;
  login: string;
  role: Role;
  active: boolean;
  createdAt?: string;
}

const ROLES: Array<{ value: Role; label: string; hint: string }> = [
  { value: 'admin', label: 'Administração', hint: 'Acesso total ao sistema' },
  { value: 'garcom', label: 'Garçom', hint: 'Lança e acompanha as próprias comandas' },
  { value: 'cozinha', label: 'Cozinha', hint: 'Vê a fila e muda o preparo' },
  { value: 'entregador', label: 'Entregas', hint: 'Confirma as entregas' },
];

interface UserForm {
  name: string;
  login: string;
  password: string;
  role: Role;
}

const EMPTY_FORM: UserForm = { name: '', login: '', password: '', role: 'garcom' };

export function UsersPage() {
  const { data: users, loading, error, reload } = useResource<ManagedUser[]>(() => request<ManagedUser[]>('/usuarios?limit=100'));
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  function create() {
    setForm(EMPTY_FORM);
    setFormError('');
    setOpen(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      await request<ManagedUser>('/usuarios', { method: 'POST', body: JSON.stringify({ ...form, name: form.name.trim(), login: form.login.trim() }) });
      setOpen(false);
      setNotice(`Usuário ${form.login} criado. Passe a senha inicial para a pessoa e peça que troque depois.`);
      reload();
    } catch (cause) {
      setFormError(cause instanceof ApiError ? cause.message : 'Não foi possível criar o usuário.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(user: ManagedUser) {
    if (!window.confirm(`${user.active ? 'Desativar' : 'Reativar'} o acesso de ${user.name}?`)) return;
    try {
      await request<ManagedUser>(`/usuarios/${user.id}`, { method: 'PATCH', body: JSON.stringify({ active: !user.active }) });
      reload();
    } catch (cause) {
      window.alert(cause instanceof ApiError ? cause.message : 'Não foi possível alterar o acesso.');
    }
  }

  return (
    <>
      <PageHeader
        actions={<button className="inline-flex h-11 items-center rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep" onClick={create} type="button">Novo usuário</button>}
        description="Contas e perfis de acesso. Cada perfil vê apenas o que precisa para trabalhar."
        eyebrow="Equipe"
        title="Usuários"
      />
      {notice && <p className="mb-4 rounded-sm border border-brand/25 bg-brand-soft px-3 py-2 text-sm text-brand-deep" role="status">{notice}</p>}
      <StateView error={error} loading={loading} onRetry={reload} />
      {users && users.length === 0 && !loading ? (
        <EmptyState actionLabel="Criar primeiro usuário" description="Crie contas para a equipe. O administrador inicial já existe." onAction={create} title="Nenhum usuário além de você" />
      ) : (
        <ul className="space-y-2.5">
          {users?.map((user) => (
            <li className={`ticket-edge flex flex-wrap items-center justify-between gap-3 rounded-sm border bg-surface px-4 py-3.5 ${user.active ? 'border-line' : 'border-line bg-paper'}`} key={user.id}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className={`font-semibold ${user.active ? '' : 'text-muted line-through'}`}>{user.name}</h2>
                  <span className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-muted">{ROLES.find((role) => role.value === user.role)?.label ?? user.role}</span>
                  {!user.active && <span className="rounded-sm bg-alert-soft px-1.5 py-0.5 font-mono text-[10px] text-alert">Inativo</span>}
                </div>
                <p className="mt-1 font-mono text-xs text-muted">{user.login}</p>
              </div>
              <button className={`h-9 rounded-sm border px-3 text-xs font-medium transition ${user.active ? 'border-line text-alert hover:border-alert/50 hover:bg-alert-soft' : 'border-line text-brand hover:border-brand hover:bg-brand-soft'}`} onClick={() => toggleActive(user)} type="button">
                {user.active ? 'Desativar' : 'Reativar'}
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        footer={<><button className="h-10 rounded-sm border border-line bg-white px-4 text-sm font-medium" onClick={() => setOpen(false)} type="button">Cancelar</button><button className="h-10 rounded-sm bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={busy} form="user-form" type="submit">{busy ? 'Criando…' : 'Criar usuário'}</button></>}
        onClose={() => setOpen(false)}
        open={open}
        title="Novo usuário"
        description="A senha inicial deve ser forte e trocada no primeiro acesso."
      >
        <form className="space-y-4" id="user-form" onSubmit={submit}>
          {formError && <p className="rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-sm text-alert" role="alert">{formError}</p>}
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Nome</span><input autoFocus className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={120} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required value={form.name} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Login</span><input autoComplete="off" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 font-mono text-base outline-none focus:border-brand focus:bg-white" maxLength={100} minLength={3} onChange={(event) => setForm((current) => ({ ...current, login: event.target.value }))} pattern="[a-zA-Z0-9._\-]+" required value={form.login} /></label>
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Senha inicial</span><input autoComplete="new-password" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" minLength={10} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} required type="password" value={form.password} /></label>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Perfil de acesso</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {ROLES.map((role) => (
                <button aria-pressed={form.role === role.value} className={`rounded-sm border px-3 py-2.5 text-left transition ${form.role === role.value ? 'border-brand bg-brand-soft' : 'border-line-strong bg-white hover:border-brand'}`} key={role.value} onClick={() => setForm((current) => ({ ...current, role: role.value }))} type="button">
                  <span className="block text-sm font-semibold">{role.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-muted">{role.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>
        </form>
      </Dialog>
    </>
  );
}
