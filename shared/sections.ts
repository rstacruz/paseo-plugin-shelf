/** Number of entries shown per section before its "Show more" expando. */
export const SECTION_LIMIT = 6;

export type SectionKey = "pullRequests" | "tickets" | "files" | "images" | "links";

/** Items shown in a section given pinned-first ordering from the caller. */
export function sectionItems<T>(items: readonly T[], expanded: boolean) {
  return expanded ? [...items] : items.slice(0, SECTION_LIMIT);
}
