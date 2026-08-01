import { useEffect } from 'react';
import { useAppStore } from '../store/appStore';
import type { SortBy } from '../types';
import { getUrlParams, setUrlParams, useUrlParams } from './useUrlState';

const FILTER_KEYS = ['search', 'startDate', 'endDate', 'sortBy', 'sortOrder', 'page'] as const;
const SORT_BYS: SortBy[] = ['date', 'title', 'size'];

function isSortBy(value: string | null): value is SortBy {
  return value !== null && (SORT_BYS as string[]).includes(value);
}

function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
}

/**
 * Two-way sync between the filter store and URL query params.
 * Unknown params (e.g. `record` on the watch page) are preserved.
 */
export function useFilterUrlSync(): void {
  const params = useUrlParams();
  const filters = useAppStore((state) => state.filters);
  const setFilters = useAppStore((state) => state.setFilters);

  // URL -> store (popstate / back / manual edits)
  useEffect(() => {
    setFilters({
      search: params.get('search') ?? '',
      startDate: params.get('startDate') ?? '',
      endDate: params.get('endDate') ?? '',
      sortBy: (() => {
        const sortByParam = params.get('sortBy');
        return isSortBy(sortByParam) ? sortByParam : 'date';
      })(),
      sortOrder: params.get('sortOrder') === 'asc' ? 'asc' : 'desc',
      page: readPage(params.get('page')),
    });
  }, [params, setFilters]);

  // store -> URL
  useEffect(() => {
    // Read the live store state instead of the render closure: child effects
    // (e.g. HomePage's out-of-range page clamp) may have already updated
    // filters during this commit, and writing the stale value back to the URL
    // would ping-pong with the URL -> store effect forever.
    const liveFilters = useAppStore.getState().filters;
    const next = new URLSearchParams(getUrlParams());
    for (const key of FILTER_KEYS) next.delete(key);
    if (liveFilters.search) next.set('search', liveFilters.search);
    if (liveFilters.startDate) next.set('startDate', liveFilters.startDate);
    if (liveFilters.endDate) next.set('endDate', liveFilters.endDate);
    if (liveFilters.sortBy !== 'date') next.set('sortBy', liveFilters.sortBy);
    if (liveFilters.sortOrder !== 'desc') next.set('sortOrder', liveFilters.sortOrder);
    if (liveFilters.page > 1) next.set('page', String(liveFilters.page));

    const current = getUrlParams();
    if (current.toString() !== next.toString()) setUrlParams(next, 'replace');
  }, [filters]);
}
