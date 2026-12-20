import type { TicketProvider } from "./contract";

export interface TicketRef {
  provider: TicketProvider;
  url: string;
  identifier: string;
}

function trimUrl(raw: string) {
  return raw
    .trim()
    .replace(/^[<("'`]+/, "")
    .replace(/[>.,;:!?'"`)\]]+$/, "");
}

function positiveInt(value: string | undefined) {
  if (!value || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function decodeSegments(pathname: string) {
  const segments: string[] = [];
  for (const part of pathname.split("/")) {
    if (!part) continue;
    try {
      segments.push(decodeURIComponent(part));
    } catch {
      return null;
    }
  }
  return segments;
}

function parseLinearUrl(segments: readonly string[]) {
  if (segments.length < 3 || segments.length > 4) return null;
  if (segments[1] !== "issue") return null;
  const key = segments[2] ?? "";
  const match = /^([A-Za-z][A-Za-z0-9]*)-([0-9]+)$/.exec(key);
  if (!match) return null;
  const number = positiveInt(match[2]);
  if (number === null) return null;
  const workspace = segments[0] ?? "";
  if (!workspace) return null;
  const identifier = `${match[1]!.toUpperCase()}-${number}`;
  const ref: TicketRef = {
    provider: "linear",
    url: `https://linear.app/${workspace}/issue/${identifier}`,
    identifier,
  };
  return ref;
}

function parseGithubIssueUrl(segments: readonly string[]) {
  if (segments.length !== 4 || segments[2] !== "issues") return null;
  const owner = segments[0] ?? "";
  const repo = segments[1] ?? "";
  if (!owner || !repo) return null;
  const number = positiveInt(segments[3]);
  if (number === null) return null;
  const ref: TicketRef = {
    provider: "github",
    url: `https://github.com/${owner}/${repo}/issues/${number}`,
    identifier: `${owner}/${repo} #${number}`,
  };
  return ref;
}

/** Canonicalize a Linear or GitHub issue URL; null for PRs and other links. */
export function parseTicketUrl(raw: string) {
  const value = trimUrl(raw);
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const segments = decodeSegments(url.pathname);
  if (!segments) return null;
  const host = url.hostname.toLowerCase();
  if (host === "linear.app") return parseLinearUrl(segments);
  if (host === "github.com") return parseGithubIssueUrl(segments);
  return null;
}

/** Extract canonical Linear ticket and GitHub issue links from one assistant message's Markdown text. */
export function extractTicketMentions(text: string) {
  const out: TicketRef[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    const ref = parseTicketUrl(match[0]);
    if (!ref || seen.has(ref.url)) continue;
    seen.add(ref.url);
    out.push(ref);
  }
  return out;
}
