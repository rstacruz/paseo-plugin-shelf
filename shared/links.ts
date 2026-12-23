import { isImagePath } from "./images";
import { parsePullRequestUrl } from "./pull-requests";
import { parseTicketUrl } from "./tickets";

export interface LinkRef {
  url: string;
  host: string;
  path: string;
}

const TRACKING_PARAMS: Record<string, true> = { fbclid: true, gclid: true };

function trimUrl(raw: string) {
  return raw
    .trim()
    .replace(/^[<("'`]+/, "")
    .replace(/[>.,;:!?'"`)\]]+$/, "");
}

/** Canonical form for dedupe/display, or null for non-http(s), image, PR, or ticket URLs. */
export function canonicalLinkRef(raw: string) {
  let parsed: URL;
  try {
    parsed = new URL(trimUrl(raw));
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (isImagePath(parsed.pathname)) return null;
  if (parsePullRequestUrl(parsed.toString()) || parseTicketUrl(parsed.toString())) return null;
  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) {
    if (key.startsWith("utm_") || TRACKING_PARAMS[key] === true) parsed.searchParams.delete(key);
  }
  return {
    url: parsed.toString(),
    host: parsed.host,
    path: parsed.pathname === "/" ? "" : parsed.pathname,
  } satisfies LinkRef;
}

/** Generic http(s) links outside code spans/fences, deduped, excluding PRs, tickets, and images. */
export function extractLinkMentions(text: string) {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ");
  const out: LinkRef[] = [];
  const seen = new Set<string>();
  for (const match of plain.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    const ref = canonicalLinkRef(match[0]);
    if (!ref || seen.has(ref.url)) continue;
    seen.add(ref.url);
    out.push(ref);
  }
  return out;
}
