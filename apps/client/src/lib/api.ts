import { tr } from './tr';
import { validationText } from './validation';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useAuth } from '../store/auth';

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';

export const api = axios.create({ baseURL: API_BASE, timeout: 30_000 });

api.interceptors.request.use((cfg) => {
  const t = useAuth.getState().accessToken;
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

let refreshing: Promise<string | null> | null = null;
async function refreshToken(): Promise<string | null> {
  const { refreshToken: rt, setSession, logout } = useAuth.getState();
  if (!rt) return null;
  try {
    const r = await axios.post(`${API_BASE}/auth/refresh`, { refreshToken: rt });
    setSession(r.data);
    return r.data.accessToken as string;
  } catch {
    logout();
    return null;
  }
}

api.interceptors.response.use(
  (r) => r,
  async (err: AxiosError) => {
    const orig = err.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (err.response?.status === 401 && orig && !orig._retried && !orig.url?.includes('/auth/')) {
      orig._retried = true;
      refreshing ??= refreshToken().finally(() => (refreshing = null));
      const t = await refreshing;
      if (t) {
        orig.headers.Authorization = `Bearer ${t}`;
        return api(orig);
      }
    }
    return Promise.reject(err);
  },
);

export function errMsg(e: unknown): string {
  const d = (e as AxiosError<any>)?.response?.data;
  const m = d?.message;
  if (Array.isArray(d?.errors) && d.errors.length) return validationText(d.errors);
  if (Array.isArray(m)) return m.join(', ');
  return (typeof m === 'string' && tr(m)) || (e as Error)?.message || 'Something went wrong';
}

export const jod = (v: number | string | null | undefined) => (v == null ? '—' : `${Number(v).toFixed(3)} ${tr('JOD')}`);
export const fils = (v: number) => jod(v / 1000);
