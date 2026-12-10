import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { BrandMark } from './BrandMark';

type NavItem = { to: string; label: string; icon: string; roles: Array<'admin'|'garcom'|'cozinha'|'entregador'> };
const ITEMS: NavItem[] = [
  { to: '/', label: 'Visão geral', icon: '⌂', roles: ['admin', 'garcom', 'cozinha', 'entregador'] },
  { to: '/pedidos/novo', label: 'Nova comanda', icon: '+', roles: ['admin', 'garcom'] },
  { to: '/cozinha', label: 'Cozinha', icon: '≋', roles: ['admin', 'cozinha'] },
  { to: '/entregas', label: 'Entregas', icon: '↗', roles: ['admin', 'entregador'] },
  { to: '/produtos', label: 'Produtos', icon: '▤', roles: ['admin', 'garcom'] },
  { to: '/clientes', label: 'Clientes', icon: '◎', roles: ['admin', 'garcom'] },
  { to: '/caixa', label: 'Caixa', icon: '$', roles: ['admin'] },
];

const ROLE: Record<string, string> = { admin: 'Administração', garcom: 'Garçom', cozinha: 'Cozinha', entregador: 'Entregas' };

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenu, setMobileMenu] = useState(false);
  if (!user) return null;
  const nav = ITEMS.filter((item) => item.roles.includes(user.role));

  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[238px] flex-col bg-brand-deep text-white lg:flex">
        <Link aria-label="Comandim, início" className="flex h-[76px] items-center gap-3 border-b border-white/10 px-6" to="/">
          <BrandMark /><span><span className="block text-[15px] font-semibold tracking-tight">Comandim</span><span className="mt-0.5 block text-[11px] text-white/60">Do pedido ao pagamento, tudo na mão.</span></span>
        </Link>
        <div className="px-4 pt-6">
          <p className="mb-2 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">Turno de hoje</p>
          <nav aria-label="Navegação principal" className="space-y-1">
            {nav.map((item) => <NavigationLink item={item} key={item.to} />)}
          </nav>
        </div>
        <div className="mt-auto border-t border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-white/10 font-mono text-sm">{user.name.slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{user.name}</span><span className="mt-0.5 block text-[11px] text-white/50">{ROLE[user.role]}</span></span>
            <button aria-label="Sair" className="grid h-9 w-9 place-items-center rounded-sm text-white/60 transition hover:bg-white/10 hover:text-white" onClick={signOut} title="Sair" type="button">
              <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 18 18" width="18"><path d="M10.5 3H4.75a1.75 1.75 0 00-1.75 1.75v8.5A1.75 1.75 0 004.75 15h5.75M12 5.5l3.5 3.5-3.5 3.5M15 9H7.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4" /></svg>
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-[62px] items-center justify-between border-b border-line bg-paper/95 px-4 backdrop-blur-sm lg:hidden">
        <Link aria-label="Comandim, início" className="flex items-center gap-2.5" to="/"><BrandMark small /><span className="text-sm font-semibold">Comandim</span></Link>
        <button aria-expanded={mobileMenu} aria-label="Abrir navegação" className="grid h-10 w-10 place-items-center rounded-sm border border-line bg-surface text-ink" onClick={() => setMobileMenu((open) => !open)} type="button">
          <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 18 18" width="18"><path d="M3 5h12M3 9h12M3 13h12" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" /></svg>
        </button>
        {mobileMenu && <nav aria-label="Navegação principal" className="absolute left-0 right-0 top-[62px] border-b border-line bg-surface px-3 py-2 shadow-lg">{nav.map((item) => <NavigationLink item={item} key={item.to} onClick={() => setMobileMenu(false)} />)}<button className="mt-1 flex h-11 w-full items-center px-3 text-left text-sm font-medium text-alert" onClick={signOut} type="button">Sair da conta</button></nav>}
      </header>

      <main className="min-h-dvh px-4 pb-24 pt-6 sm:px-6 lg:ml-[238px] lg:px-8 lg:pb-10 lg:pt-8 xl:px-10">
        {children}
      </main>

      <nav aria-label="Atalhos móveis" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-surface/95 px-1 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur lg:hidden">
        {nav.slice(0, 4).map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-sm px-1 text-[10px] font-medium ${isActive ? 'text-brand' : 'text-muted'}`}>
            <span aria-hidden="true" className="font-mono text-lg leading-5">{item.icon}</span><span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function NavigationLink({ item, onClick }: { item: NavItem; onClick?: () => void }) {
  return (
    <NavLink end={item.to === '/'} onClick={onClick} to={item.to} className={({ isActive }) => `group flex h-11 items-center gap-3 rounded-sm px-3 text-sm transition ${isActive ? 'bg-white/10 font-medium text-white' : 'text-white/65 hover:bg-white/5 hover:text-white'}`}>
      {({ isActive }) => <><span aria-hidden="true" className={`grid h-6 w-6 place-items-center font-mono text-base ${isActive ? 'text-signal' : 'text-white/45 group-hover:text-white/75'}`}>{item.icon}</span>{item.label}{item.to === '/pedidos/novo' && <span className="ml-auto font-mono text-[10px] text-white/40">+</span>}</>}
    </NavLink>
  );
}
