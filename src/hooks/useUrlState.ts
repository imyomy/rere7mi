import { useSyncExternalStore } from 'react';

type Listener = () => void;
const listeners = new Set<Listener>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', emit);
}

// useSyncExternalStore requires a stable snapshot reference: return the same
// URLSearchParams object until the query string actually changes.
let cachedUrl: string | null = null;
let cachedParams: URLSearchParams | null = null;

export function getUrlParams(): URLSearchParams {
  const url = window.location.search;
  if (url !== cachedUrl || cachedParams === null) {
    cachedUrl = url;
    cachedParams = new URLSearchParams(url);
  }
  return cachedParams;
}

export function setUrlParams(
  params: URLSearchParams,
  mode: 'push' | 'replace' = 'replace',
): void {
  const query = params.toString();
  const url = query ? `${window.location.pathname}?${query}` : window.location.pathname;
  if (mode === 'push') window.history.pushState(null, '', url);
  else window.history.replaceState(null, '', url);
  emit();
}

/** SPA navigation without a router dependency (query-param based, like upstream). */
export function navigateTo(path: string): void {
  window.history.pushState(null, '', path);
  emit();
}

/** Reactive read of the current URL query string. */
export function useUrlParams(): URLSearchParams {
  return useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    getUrlParams,
  );
}
