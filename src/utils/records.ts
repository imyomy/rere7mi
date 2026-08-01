import type { Filters, ManifestFile, SortBy, SortOrder } from '../types';

/** Drops upstream leftovers (.deleted/ folders, non-flv partials). */
export function isVisibleRecord(file: ManifestFile): boolean {
  if (file.relative_path.split('/').includes('.deleted')) return false;
  if (!file.relative_path.toLowerCase().endsWith('.flv')) return false;
  if (file.filename.endsWith('_partial.mp4')) return false;
  return true;
}

export function applyFilters(files: ManifestFile[], filters: Filters): ManifestFile[] {
  const query = filters.search.trim().toLowerCase();
  const start = filters.startDate ? filters.startDate.replaceAll('-', '') : '';
  const end = filters.endDate ? filters.endDate.replaceAll('-', '') : '';
  const hasRange = Boolean(start || end);

  return files.filter((file) => {
    if (!isVisibleRecord(file)) return false;
    if (query && !`${file.title} ${file.filename}`.toLowerCase().includes(query)) return false;
    if (hasRange) {
      if (file.date === '00000000') return false; // no date to compare against
      if (start && file.date < start) return false;
      if (end && file.date > end) return false;
    }
    return true;
  });
}

export function sortRecords(
  files: ManifestFile[],
  sortBy: SortBy,
  order: SortOrder,
): ManifestFile[] {
  const dir = order === 'asc' ? 1 : -1;
  return [...files].sort((a, b) => {
    switch (sortBy) {
      case 'title':
        return a.title.localeCompare(b.title, 'zh-CN') * dir;
      case 'size':
        return (a.file_size - b.file_size) * dir;
      case 'date':
      default: {
        // Unknown dates sort to the very end regardless of direction.
        const keyA = `${a.date === '00000000' ? '99999999' : a.date}${a.time}`;
        const keyB = `${b.date === '00000000' ? '99999999' : b.date}${b.time}`;
        return keyA.localeCompare(keyB) * dir;
      }
    }
  });
}
