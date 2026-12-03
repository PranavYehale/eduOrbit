/** Thin fetch wrapper for the EduOrbit API (same-origin via Next rewrites). */
export class ApiError extends Error {
  constructor(public status: number, message: string, public fieldErrors?: Record<string, string>) {
    super(message);
  }
}

function csrfToken() {
  if (typeof document === 'undefined') return '';
  const m = /(?:^|;\s*)eo_csrf=([^;]+)/.exec(document.cookie);
  return m ? decodeURIComponent(m[1]) : '';
}

type Query = Record<string, string | number | boolean | null | undefined>;
export function qs(q?: Query) {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; query?: Query; form?: FormData } = {}): Promise<T> {
  const method = init.method ?? (init.body || init.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = csrfToken();
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}${qs(init.query)}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const msg = (data && (data.message as string)) || res.statusText || 'Request failed';
    throw new ApiError(res.status, msg, data?.fieldErrors);
  }
  return data as T;
}

export const get = <T,>(path: string, query?: Query) => api<T>(path, { query });
export const post = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body ?? {} });
export const put = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'PUT', body: body ?? {} });
export const patch = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'PATCH', body: body ?? {} });
export const del = <T,>(path: string) => api<T>(path, { method: 'DELETE' });

export async function uploadFile(file: File, fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append('file', file);
  return api<{ id: string; name: string; mimeType: string; sizeBytes: number; sha256: string; scanStatus: string }>('/files', { method: 'POST', form: fd });
}

/** Opens a stored file through a short-lived signed URL (authorization checked by the API). */
export async function openFile(fileId: string, disposition: 'inline' | 'attachment' = 'inline') {
  const { url } = await get<{ url: string }>(`/files/${fileId}/url`, { disposition });
  if (disposition === 'attachment') {
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else window.open(url, '_blank', 'noopener');
}

/** Triggers a browser download for an authenticated API export endpoint. */
export function downloadFrom(path: string) {
  const a = document.createElement('a');
  a.href = `/api/v1${path}`;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
