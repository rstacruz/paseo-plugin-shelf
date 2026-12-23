export type PinChanges = Readonly<Record<string, boolean>>;

export function filePinKey(filePath: string) {
  return `file:${filePath}`;
}

export function imagePinKey(imagePath: string) {
  return `image:${imagePath}`;
}

export function linkPinKey(url: string) {
  return `link:${url}`;
}

export function pullRequestPinKey(url: string) {
  return `pr:${url}`;
}

export function ticketPinKey(url: string) {
  return `ticket:${url}`;
}

/** Apply true/false pin overrides over the stored pin list without mutating it. */
export function applyPinChanges(stored: readonly string[], changes: PinChanges) {
  const entries = Object.entries(changes);
  if (entries.length === 0) return [...stored];
  const next = new Set(stored);
  for (const [key, pinned] of entries) {
    if (pinned) next.add(key);
    else next.delete(key);
  }
  return [...next];
}

/** Stable partition: pinned items first, otherwise preserve incoming order. */
export function pinnedFirst<T>(
  items: readonly T[],
  pinned: ReadonlySet<string>,
  keyOf: (item: T) => string,
) {
  const head: T[] = [];
  const tail: T[] = [];
  for (const item of items) {
    (pinned.has(keyOf(item)) ? head : tail).push(item);
  }
  return [...head, ...tail];
}
