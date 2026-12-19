import { z } from "zod";

export type DocKind = "markdown" | "html";

const DOC_EXTENSIONS: Record<string, DocKind> = {
  md: "markdown",
  mdx: "markdown",
  markdown: "markdown",
  html: "html",
  htm: "html",
};

const LINE_SUFFIX = /^(.+?):\d+(?::\d+)?(?:-\d+(?::\d+)?)?$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const WINDOWS_DRIVE = /^[a-z]:[\\/]/i;

export const assistantMessageSchema = z.object({
  type: z.literal("assistant_message"),
  text: z.string(),
});
export type AssistantMessageItem = z.output<typeof assistantMessageSchema>;

export const toolCallSchema = z.object({
  type: z.literal("tool_call"),
  status: z.string().optional(),
  detail: z
    .object({
      type: z.string().optional(),
      filePath: z.string().optional(),
    })
    .optional(),
});
export type ToolCallItem = z.output<typeof toolCallSchema>;

function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function trimToken(raw: string) {
  return raw
    .trim()
    .replace(/^[([{<"'`]+/, "")
    .replace(/[.,;:!?)\]}>"'`]+$/, "");
}

function stripLocation(value: string) {
  let out = value;
  const hashIndex = out.indexOf("#");
  if (hashIndex >= 0) out = out.slice(0, hashIndex);
  const lineMatch = LINE_SUFFIX.exec(out);
  if (lineMatch?.[1]) out = lineMatch[1];
  return out;
}

function extensionOf(value: string) {
  const base = value.replace(/\\/g, "/").split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** Convert a raw token or href to a local path candidate; null when it is not a local path. */
export function normalizeMentionTarget(raw: string) {
  let value = trimToken(raw);
  if (!value) return null;

  if (/^sandbox:\//i.test(value)) {
    value = value.slice("sandbox:".length);
  } else if (/^file:\/\//i.test(value)) {
    value = decode(value.replace(/^file:\/\/(?:localhost)?/i, ""));
    if (!value) return null;
  }

  value = stripLocation(value);
  const queryIndex = value.indexOf("?");
  if (queryIndex >= 0) value = value.slice(0, queryIndex);
  value = trimToken(value);
  if (!value) return null;
  if (value.includes("://")) return null;
  if (SCHEME.test(value) && !WINDOWS_DRIVE.test(value)) return null;
  return value;
}

/** Markdown/HTML kind for a path or path-like token, or null for any other extension. */
export function docKind(value: string) {
  const candidate = stripLocation(trimToken(value));
  if (!candidate) return null;
  return DOC_EXTENSIONS[extensionOf(candidate)] ?? null;
}

export function isDocPath(value: string) {
  return docKind(value) !== null;
}

/** Pull Markdown/HTML path candidates out of one assistant message's Markdown text. */
export function extractDocMentions(text: string) {
  const out: string[] = [];
  const seen = new Set<string>();

  const add = (raw: string, decodeHref = false) => {
    const normalized = normalizeMentionTarget(decodeHref ? decode(raw) : raw);
    if (!normalized || !docKind(normalized)) return;
    if (seen.has(normalized)) return;
    seen.add(normalized);
    out.push(normalized);
  };

  // Markdown links: [label](target) or [label](<target with spaces>)
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\n]+)\)/g)) {
    let target = match[1]?.trim() ?? "";
    if (!target) continue;
    if (target.startsWith("<")) {
      const end = target.indexOf(">");
      if (end > 0) target = target.slice(1, end);
    } else {
      target = target.replace(/\s+["'][^"']*["']\s*$/, "");
      target = target.split(/\s+/)[0] ?? "";
    }
    if (!target || target.startsWith("#")) continue;
    add(target, true);
  }

  // Inline code spans: `path/to/file.md` (also bare `README.md`)
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    add(match[1] ?? "");
  }

  // Bare prose tokens that look path-like: must contain "/" or a local scheme.
  for (const rawToken of text.split(/\s+/)) {
    const token = trimToken(rawToken);
    if (!token) continue;
    if (/[`()\[\]<>]/.test(token)) continue;
    if (!token.includes("/") && !/^(?:file:|sandbox:)/i.test(token)) continue;
    add(token);
  }

  return out;
}

/** Path written/edited by a completed write or edit tool call, when it names a Markdown/HTML file. */
export function writtenDocPath(item: ToolCallItem) {
  if (item.status !== "completed") return null;
  const detail = item.detail;
  if (!detail || (detail.type !== "write" && detail.type !== "edit")) return null;
  if (!detail.filePath) return null;
  const normalized = normalizeMentionTarget(detail.filePath);
  if (!normalized || !docKind(normalized)) return null;
  return normalized;
}
