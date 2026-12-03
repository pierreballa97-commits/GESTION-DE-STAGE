// Client HTTP unique vers le backend Node/Express.
const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'enspd-token';

let token = null;
try { token = sessionStorage.getItem(TOKEN_KEY); } catch { /* stockage indisponible */ }
let onUnauthorized = () => {};

export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
export const hasToken = () => !!token;
export function setToken(t) {
  token = t || null;
  try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

export class ApiError extends Error {
  constructor(message, status, details) { super(message); this.status = status; this.details = details; }
}

async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError('Serveur injoignable. Vérifiez que le backend est démarré.', 0);
  }
  if (res.status === 401 && token && !path.startsWith('/auth/')) { onUnauthorized(); }
  return res;
}

async function failure(res) {
  const data = await res.json().catch(() => ({}));
  const detail = Array.isArray(data.details) && data.details.length ? ` (${data.details.map((d) => `${d.champ ? `${d.champ} : ` : ''}${d.message}`).join(' ; ')})` : '';
  return new ApiError((data.erreur || `Erreur ${res.status}`) + detail, res.status, data);
}

export async function api(path, opts) {
  const res = await request(path, opts);
  if (res.status === 204) return null;
  if (!res.ok) throw await failure(res);
  return res.json();
}

/** Récupère un fichier protégé (PDF/image) avec le jeton, sous forme de Blob. */
export async function apiBlob(path) {
  const res = await request(path);
  if (!res.ok) throw await failure(res);
  return res.blob();
}

export async function downloadBlob(path, filename) {
  const blob = await apiBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function openBlob(path) {
  const url = URL.createObjectURL(await apiBlob(path));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
