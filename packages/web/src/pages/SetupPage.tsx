import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, request } from '../lib/api';
import { BrandMark } from '../components/BrandMark';

type SetupStatus = { needsSetup: boolean };

export function SetupPage({ onComplete }: { onComplete: () => void }) {
  const [status, setStatus] = useState<'loading' | 'setup' | 'complete' | 'error'>('loading');
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    request<SetupStatus>('/setup/status')
      .then((result) => { if (active) setStatus(result.needsSetup ? 'setup' : 'complete'); })
      .catch(() => { if (active) { setMessage('Não foi possível acessar a API. Verifique se o servidor está ativo e, no celular, confira o endereço do caixa.'); setStatus('error'); } });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    if (password !== confirmPassword) return setMessage('As senhas não coincidem.');
    if (password.length < 10) return setMessage('Use uma senha com pelo menos 10 caracteres.');
    setBusy(true);
    try {
      await request('/setup', { method: 'POST', body: JSON.stringify({ name, login, password }) });
      setStatus('complete');
      setMessage('Administrador criado. Agora entre com o login e a senha que acabou de definir.');
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setStatus('complete');
        setMessage('O sistema já foi configurado. Entre com sua conta.');
      } else setMessage(cause instanceof ApiError ? cause.message : 'Não foi possível criar o administrador.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-4 py-8">
      <section className="w-full max-w-[440px] rounded-sm border border-line bg-surface p-6 shadow-[0_16px_48px_rgba(45,8,37,0.12)] sm:p-9">
        <div className="mb-7 flex items-center gap-3">
          <BrandMark />
          <span><strong className="block text-sm">Comandim</strong><span className="mt-0.5 block text-xs text-muted">Configuração inicial</span></span>
        </div>
        {status === 'loading' ? (
          <p aria-live="polite" className="py-8 text-center text-sm text-ink-soft">Verificando instalação…</p>
        ) : status === 'setup' ? (
          <>
            <h1 className="text-[26px] font-semibold tracking-[-0.03em]">Criar administrador</h1>
            <p className="mt-2 text-sm leading-6 text-ink-soft">Esta instalação ainda não tem usuários. Cadastre a conta administradora para começar.</p>
            <form className="mt-6 space-y-4" onSubmit={submit}>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Seu nome</span><input autoComplete="name" autoFocus className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={120} minLength={2} onChange={(event) => setName(event.target.value)} required value={name} /></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Login</span><input autoComplete="username" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 font-mono text-base outline-none focus:border-brand focus:bg-white" maxLength={100} minLength={3} onChange={(event) => setLogin(event.target.value)} pattern="[a-zA-Z0-9._\-]+" required value={login} /></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Senha</span><input autoComplete="new-password" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" minLength={10} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /><span className="mt-1 block text-xs text-muted">Pelo menos 10 caracteres.</span></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Confirme a senha</span><input autoComplete="new-password" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" minLength={10} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} /></label>
              {message && <p className="rounded-sm border border-alert/25 bg-alert-soft px-3 py-2.5 text-sm text-alert" role="alert">{message}</p>}
              <button className="h-12 w-full rounded-sm bg-brand text-sm font-semibold text-white transition hover:bg-brand-deep disabled:opacity-60" disabled={busy} type="submit">{busy ? 'Criando conta…' : 'Criar administrador'}</button>
            </form>
            <p className="mt-5 border-t border-line pt-4 text-xs leading-5 text-muted">Esta tela só funciona enquanto não houver usuários. Após criar o administrador, a configuração inicial fica bloqueada.</p>
          </>
        ) : (
          <>
            <h1 className="text-[26px] font-semibold tracking-[-0.03em]">{status === 'error' ? 'Não foi possível conectar' : 'Sistema configurado'}</h1>
            <p aria-live="polite" className={`mt-2 text-sm leading-6 ${status === 'error' ? 'text-alert' : 'text-ink-soft'}`}>{message || 'Entre com a conta de administrador para começar.'}</p>
            {status === 'error' && <button className="mt-5 h-11 w-full rounded-sm border border-line-strong bg-paper text-sm font-semibold" onClick={() => window.location.reload()} type="button">Tentar novamente</button>}
            {status === 'complete' && <button className="mt-5 h-11 w-full rounded-sm bg-brand text-sm font-semibold text-white" onClick={onComplete} type="button">Ir para o login</button>}
          </>
        )}
      </section>
    </main>
  );
}
