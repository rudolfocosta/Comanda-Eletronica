const SERVER_KEY = 'comanda.server';

export function getApiBase(): string {
  const stored = localStorage.getItem(SERVER_KEY);
  if (stored) return stored.replace(/\/$/, '');
  // No APK (Capacitor), a origem é https://localhost — sem servidor configurado, tenta o endereço padrão da LAN.
  const isCapacitor = window.location.protocol === 'https:' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && window.location.port === '';
  return isCapacitor ? 'http://192.168.0.100:8787' : '';
}

export function setApiBase(url: string) {
  const normalized = url.trim().replace(/\/$/, '');
  if (normalized) localStorage.setItem(SERVER_KEY, normalized);
  else localStorage.removeItem(SERVER_KEY);
}

const BASE = () => `${getApiBase()}/api/v1`;

const ACCESS_KEY = 'comanda.access';
const REFRESH_KEY = 'comanda.refresh';
const USER_KEY = 'comanda.user';

export class ApiError extends Error {
  code: string;
  status: number;
  retryAfterSeconds?: number;
  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface StoredUser {
  id: number;
  name: string;
  role: 'admin' | 'garcom' | 'cozinha' | 'entregador';
}

export const tokens = {
  access: () => localStorage.getItem(ACCESS_KEY),
  refresh: () => localStorage.getItem(REFRESH_KEY),
  user: (): StoredUser | null => {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredUser;
    } catch {
      return null;
    }
  },
  set(access: string, refresh: string, user: StoredUser) {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
  },
};

let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  const refreshToken = tokens.refresh();
  if (!refreshToken) return false;
  const response = await fetch(`${BASE()}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok) {
    tokens.clear();
    return false;
  }
  const data = (await response.json()) as { accessToken: string; refreshToken: string; user: StoredUser };
  tokens.set(data.accessToken, data.refreshToken, data.user);
  return true;
}

async function ensureFreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = refreshSession().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const access = tokens.access();
  // Login é público: não reaproveitar um access token expirado guardado,
  // para não gerar 401 e refresh desnecessário (e estourar o rate-limit).
  const isPublicAuth = path === '/auth/login' || path === '/auth/refresh' || path === '/setup/status' || path === '/setup' || path === '/auth/logout';
  if (access && !isPublicAuth) headers.set('authorization', `Bearer ${access}`);

  let response: Response;
  try {
    response = await fetch(`${BASE()}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'network_error', 'Sem conexão com o servidor. Verifique o Wi-Fi e tente novamente.');
  }

  if (response.status === 401 && retry && !isPublicAuth && tokens.refresh()) {
    const renewed = await ensureFreshSession();
    if (renewed) return request<T>(path, init, false);
  }

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    const retryAfterHeader = Number(response.headers.get('retry-after'));
    const retryAfter = Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? Math.ceil(retryAfterHeader) : undefined;
    throw new ApiError(response.status, error?.code ?? 'unknown', error?.message ?? 'Não foi possível concluir a operação.', retryAfter);
  }
  return payload as T;
}

export const api = {
  login: (login: string, password: string) =>
    request<{ accessToken: string; refreshToken: string; user: StoredUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ login, password }),
    }),
  logout: () => request<void>('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: tokens.refresh() }) }),
};
