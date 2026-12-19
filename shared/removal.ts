import type { DocEntry } from "./contract";

export function withoutRemoved(files: readonly DocEntry[], removed: readonly string[]) {
  if (removed.length === 0) return files;
  const hidden = new Set(removed);
  return files.filter((file) => !hidden.has(file.path));
}

export function addRemovedPath(removed: readonly string[], filePath: string) {
  return removed.includes(filePath) ? removed : [...removed, filePath];
}

export function mergeRemoved(stored: readonly string[], pending: readonly string[]) {
  if (pending.length === 0) return stored;
  if (stored.length === 0) return pending;
  return [...new Set([...stored, ...pending])];
}
