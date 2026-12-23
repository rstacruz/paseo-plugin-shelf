import { isImagePath } from "./images";
import { parsePullRequestUrl } from "./pull-requests";
import { parseTicketUrl } from "./tickets";
import { trimUrl } from "./url";

export interface LinkRef {
  url: string;
  host: string;
  path: string;
  title: string | null;
}

const TRACKING_PARAMS: Record<string, true> = { fbclid: true, gclid: true };
const MAX_LINK_TITLE_LENGTH = 80;
const GENERIC_LINK_TITLES: Record<string, true> = {
  here: true,
  link: true,
  this: true,
  "this link": true,
  "click here": true,
  "read more": true,
  more: true,
  open: true,
  "open link": true,
  url: true,
};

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
  const ref: LinkRef = {
    url: parsed.toString(),
    host: parsed.host,
    path: parsed.pathname === "/" ? "" : parsed.pathname,
    title: null,
  };
  return ref;
}

/** Host + path for row subtitles; scheme, query, and fragment are omitted. */
export function simplifiedLinkUrl(entry: Pick<LinkRef, "host" | "path">) {
  return `${entry.host}${entry.path}`;
}

function markdownLinkDestination(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  if (value.startsWith("<")) {
    const end = value.indexOf(">");
    return end > 1 ? value.slice(1, end) : "";
  }
  return (value.replace(/\s+["'][^"']*["']\s*$/, "").split(/\s+/)[0] ?? "").trim();
}

function cleanLinkTitle(label: string, url: string) {
  const plain = label
    .replace(/`([^`\n]*)`/g, "$1")
    .replace(/`/g, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/(^|[\s([{])_([^_\n]+)_(?=$|[\s.,;:!?)\]}])/g, "$1$2")
    .replace(/\*+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return null;
  if (/^https?:\/\//i.test(plain)) return null;
  if (plain.toLowerCase() === url.toLowerCase()) return null;
  if (GENERIC_LINK_TITLES[plain.toLowerCase()] === true) return null;
  if (plain.length <= MAX_LINK_TITLE_LENGTH) return plain;
  return `${plain.slice(0, MAX_LINK_TITLE_LENGTH - 1).trimEnd()}…`;
}

/** Generic http(s) links outside code spans/fences, deduped, excluding PRs, tickets, and images. */
export function extractLinkMentions(text: string) {
  const plain = text.replace(/```[\s\S]*?```/g, " ");
  const byUrl = new Map<string, LinkRef>();
  const out: LinkRef[] = [];
  const add = (raw: string, rawLabel?: string) => {
    const ref = canonicalLinkRef(raw);
    if (!ref) return;
    const title = rawLabel === undefined ? null : cleanLinkTitle(rawLabel, ref.url);
    const existing = byUrl.get(ref.url);
    if (existing) {
      if (existing.title === null && title !== null) existing.title = title;
      return;
    }
    ref.title = title;
    byUrl.set(ref.url, ref);
    out.push(ref);
  };

  let remaining = "";
  let cursor = 0;
  for (const match of plain.matchAll(/`[^`\n]*`|(!?)\[([^\]\n]*)\]\(([^)\n]+)\)/g)) {
    const index = match.index ?? 0;
    remaining += plain.slice(cursor, index);
    cursor = index + match[0].length;
    const imageMarker = match[1];
    const label = match[2];
    const destination = match[3];
    if (destination !== undefined && label !== undefined) {
      if (imageMarker === "!") {
        remaining += match[0];
      } else {
        add(markdownLinkDestination(destination), label);
        remaining += " ";
      }
    } else {
      remaining += " ";
    }
  }
  remaining += plain.slice(cursor);

  for (const match of remaining.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    add(match[0]);
  }
  return out;
}
