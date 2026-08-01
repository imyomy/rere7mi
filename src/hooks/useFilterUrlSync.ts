import { useEffect } from 'react';
import { useAppStore } from '../store/appStore';
import type { Filters, SortBy } from '../types';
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
 * Serialize non-default filters onto an existing URLSearchParams (stale
 * filter keys are removed first). Shared by the store->URL effect and the
 * record links so navigating to the watch page keeps the list context
 * (search/page/sort) for the back button and deep links.
 */
export function applyFiltersToParams(params: URLSearchParams, filters: Filters): void {
  for (const key of FILTER_KEYS) params.delete(key);
  if (filters.search) params.set('search', filters.search);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.sortBy !== 'date') params.set('sortBy', filters.sortBy);
  if (filters.sortOrder !== 'desc') params.set('sortOrder', filters.sortOrder);
  if (filters.page > 1) params.set('page', String(filters.page));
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
    applyFiltersToParams(next, liveFilters);

    const current = getUrlParams();
    if (current.toString() !== next.toString()) setUrlParams(next, 'replace');
  }, [filters]);
}
