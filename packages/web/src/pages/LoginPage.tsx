import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { ApiError, getApiBase, request, setApiBase } from '../lib/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);
  const [showServer, setShowServer] = useState(false);
  const [server, setServer] = useState(getApiBase());

  useEffect(() => {
    let active = true;
    request<{ needsSetup: boolean }>('/setup/status')
      .then((status) => { if (active && status.needsSetup) navigate('/setup', { replace: true }); })
      .catch(() => { /* sem servidor: mantém login visível para configurar endereço */ });
    return () => { active = false; };
  }, [navigate]);

  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = window.setTimeout(() => setRetryAfter((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [retryAfter]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (retryAfter > 0 || loading) return;
    setError('');
    setLoading(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (cause) {
      if (cause instanceof ApiError) {
        setError(cause.message);
        if (cause.status === 429) setRetryAfter(cause.retryAfterSeconds ?? 60);
      } else {
        setError('Não foi possível entrar. Tente novamente.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-paper px-4 py-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 hidden w-[42%] bg-brand-deep lg:block">
        <div className="absolute -right-16 top-[17%] h-40 w-40 rounded-full border border-white/10" />
        <div className="absolute -right-5 top-[22%] h-28 w-28 rounded-full border border-white/10" />
        <div className="absolute bottom-[14%] left-12 font-mono text-[11px] leading-6 text-white/35">
          {['COZINHA', 'SALÃO', 'CAIXA'].map((line) => <span className="block" key={line}>{line} / LOCAL</span>)}
        </div>
      </div>

      <section className="relative w-full max-w-[410px] rounded-sm border border-line bg-surface px-7 py-8 shadow-[0_16px_48px_rgba(45,8,37,0.12)] sm:px-10 sm:py-10 lg:ml-[21%]">
        <div className="mb-8">
          <img alt="Comandim" className="h-auto w-[190px] max-w-full" src="/comanda-logo.png" />
          <p className="mt-3 text-sm font-medium text-brand">Do pedido ao pagamento, tudo na mão.</p>
        </div>

        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.04em] text-ink">Entre para operar</h1>
        <p className="mt-2 max-w-[32ch] text-sm leading-6 text-ink-soft">Acesse seu turno para acompanhar pedidos e mesas.</p>

        <form className="mt-8 space-y-5" onSubmit={submit}>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Usuário</span>
            <input
              autoComplete="username"
              autoFocus
              className="h-12 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none transition focus:border-brand focus:bg-white"
              maxLength={100}
              onChange={(event) => setUsername(event.target.value)}
              required
              value={username}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Senha</span>
            <input
              autoComplete="current-password"
              className="h-12 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none transition focus:border-brand focus:bg-white"
              maxLength={200}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {error && <p className="rounded-sm border border-alert/25 bg-alert-soft px-3 py-2.5 text-sm text-alert" role="alert">{error}{retryAfter > 0 && <span aria-live="polite" className="mt-1 block font-semibold">Tente novamente em {retryAfter} {retryAfter === 1 ? 'segundo' : 'segundos'}.</span>}</p>}
          <button className="inline-flex h-12 w-full items-center justify-center rounded-sm bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-65" disabled={loading || retryAfter > 0} type="submit">
            {loading ? 'Verificando acesso…' : retryAfter > 0 ? `Aguarde ${retryAfter}s` : 'Entrar'}
          </button>
        </form>
        <p className="mt-7 border-t border-line pt-4 text-xs leading-5 text-muted">O sistema funciona na rede local do restaurante. Se não conseguir entrar, fale com o administrador. Primeira instalação? <button className="font-medium text-brand hover:underline" onClick={() => navigate('/setup')} type="button">Criar administrador</button></p>

        <button className="mt-4 text-sm font-medium text-brand hover:underline" onClick={() => setShowServer((value) => !value)} type="button">
          {showServer ? 'Ocultar endereço do servidor' : 'Alterar endereço do servidor'}
        </button>
        {showServer && (
          <form className="mt-3 space-y-2 rounded-sm border border-line bg-paper p-3" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); setApiBase(server); window.location.reload(); }}>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink">Endereço do PC do caixa (IP:8787)</span>
              <input className="h-10 w-full rounded-sm border border-line-strong bg-white px-3 font-mono text-sm outline-none focus:border-brand" onChange={(event) => setServer(event.target.value)} placeholder="http://192.168.0.10:8787" value={server} />
            </label>
            <button className="h-10 w-full rounded-sm bg-brand text-sm font-semibold text-white" type="submit">Salvar servidor</button>
            <p className="text-[11px] leading-4 text-muted">No APK dos garçons, use o IP do PC do caixa na mesma rede Wi-Fi.</p>
          </form>
        )}
      </section>
    </main>
  );
}
