import { useCallback, useEffect, useState } from 'react';

export async function api<T = any>(url: string, method = 'GET', body?: object | FormData): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(`/api${url}`, {
    method,
    headers: { 'x-requested-with': 'erms-app', ...(body && !form ? { 'content-type': 'application/json' } : {}) },
    body: form ? body : body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('signed-out'));
    throw new Error(data.error ?? 'Request failed.');
  }
  return data;
}

/** Loads a resource and exposes a reload function. */
export function useData<T = any>(url: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    api<T>(url).then((d) => { setData(d); setError(''); }, (e) => setError(e.message));
  }, [url]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}
