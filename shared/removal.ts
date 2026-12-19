export function withoutRemoved<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  removed: readonly string[],
) {
  if (removed.length === 0) return items;
  const hidden = new Set(removed);
  return items.filter((item) => !hidden.has(keyOf(item)));
}

export function addRemovedId(removed: readonly string[], id: string) {
  return removed.includes(id) ? removed : [...removed, id];
}

export function mergeRemoved(stored: readonly string[], pending: readonly string[]) {
  if (pending.length === 0) return stored;
  if (stored.length === 0) return pending;
  return [...new Set([...stored, ...pending])];
}
