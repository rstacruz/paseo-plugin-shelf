import {
  extensionOf,
  localMentionTargets,
  normalizeLinkTarget,
  normalizeMentionTarget,
} from "./mentions";

/** Image extensions Paseo's builtin image file panel opens, with data URL MIME types. */
export const IMAGE_MIME_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

/** Image MIME type for a path or path-like token, or null for any other extension. */
export function imageMimeType(value: string) {
  const normalized = normalizeMentionTarget(value);
  if (!normalized) return null;
  return IMAGE_MIME_TYPES[extensionOf(normalized)] ?? null;
}

export function isImagePath(value: string) {
  return imageMimeType(value) !== null;
}

/** Local image targets of `![alt](target)` spans, in order, deduped. */
export function extractInlineImages(text: string) {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(/!\[[^\]]*\]\(([^)\n]+)\)/g)) {
    const normalized = normalizeLinkTarget(match[1] ?? "");
    if (!normalized || !isImagePath(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

/** Local image path tokens outside markdown-image spans: links, inline code, bare tokens. */
export function extractImageMentions(text: string) {
  const stripped = text.replace(/!\[[^\]]*\]\([^)\n]+\)/g, " ");
  const out: string[] = [];
  const seen = new Set<string>();
  for (const normalized of localMentionTargets(stripped, { bareFilenames: true })) {
    if (!isImagePath(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}
