/** Trim wrapping Markdown emphasis/brackets and trailing punctuation from a URL token. */
export function trimUrl(raw: string) {
  return raw
    .trim()
    .replace(/^[<("'`*_~]+/, "")
    .replace(/[>.,;:!?'"`)\]*_~]+$/, "");
}
