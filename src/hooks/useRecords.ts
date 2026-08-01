import { useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { applyFilters, sortRecords } from '../utils/records';
import type { ManifestFile } from '../types';

/** Filtered + sorted records (no pagination) derived from manifest + filters. */
export function useSortedRecords(): ManifestFile[] {
  const manifest = useAppStore((state) => state.manifest);
  const filters = useAppStore((state) => state.filters);
  return useMemo(() => {
    if (!manifest) return [];
    return sortRecords(applyFilters(manifest.files, filters), filters.sortBy, filters.sortOrder);
  }, [manifest, filters]);
}
