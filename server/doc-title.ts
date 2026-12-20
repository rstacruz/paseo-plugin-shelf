import { promises as fs } from "node:fs";
import type { DocKind } from "../shared/mentions";

const MAX_TITLE_BYTES = 64 * 1024;
const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const SETEXT_H1_UNDERLINE = /^ {0,3}=+[ \t]*$/;
const PARAGRAPH_BREAK_PATTERN =
  /^ {0,3}(?:>|[-+*](?:[ \t]|$)|\d{1,9}[.)](?:[ \t]|$)|([-*_])(?:[ \t]*\1){2,}[ \t]*$)/;
const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  copy: "©",
  reg: "®",
  trade: "™",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  middot: "·",
  bull: "•",
};

function frontmatterEndLine(lines: readonly string[]) {
  if (!/^---[ \t]*$/.test(lines[0] ?? "")) return 0;
  for (let i = 1; i < lines.length; i++) {
    if (/^(?:---|\.\.\.)[ \t]*$/.test(lines[i] ?? "")) return i + 1;
  }
  return 0;
}

/** Extract the first Markdown H1 (ATX or Setext) outside frontmatter and fenced code blocks. */
export function extractMarkdownTitle(markdown: string) {
  const lines = markdown.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const start = frontmatterEndLine(lines);
  let fenceChar: string | null = null;
  let fenceLength = 0;
  let paragraphLine: string | null = null;

  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = FENCE_PATTERN.exec(line);
    if (fence) {
      const marker = fence[1] ?? "";
      const rest = fence[2] ?? "";
      if (fenceChar === null) {
        fenceChar = marker[0] ?? "`";
        fenceLength = marker.length;
        paragraphLine = null;
        continue;
      }
      if ((marker[0] ?? "") === fenceChar && marker.length >= fenceLength && rest.trim() === "") {
        fenceChar = null;
        fenceLength = 0;
        paragraphLine = null;
        continue;
      }
    }
    if (fenceChar !== null) {
      paragraphLine = null;
      continue;
    }

    if (SETEXT_H1_UNDERLINE.test(line)) {
      const title = paragraphLine?.replace(/\s+/g, " ").trim();
      if (title) return title;
      paragraphLine = null;
      continue;
    }

    const atx = /^ {0,3}(#+)(?:[ \t]+(.*))?[ \t]*$/.exec(line);
    if (atx) {
      if (atx[1] === "#") {
        const normalized = (atx[2] ?? "").replace(/\s+/g, " ").trim();
        const title = normalized.replace(/ +#+$/, "").trim();
        if (title) return title;
      }
      paragraphLine = null;
      continue;
    }

    if (line.trim() === "" || /^ {4}/.test(line) || line.startsWith("\t")) {
      paragraphLine = null;
      continue;
    }
    if (PARAGRAPH_BREAK_PATTERN.test(line)) {
      paragraphLine = null;
      continue;
    }
    paragraphLine = line;
  }

  return null;
}

function normalizeHtmlText(raw: string) {
  const decoded = raw
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, entity: string) => {
      if (entity.startsWith("#")) {
        const code =
          entity[1]?.toLowerCase() === "x"
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? match;
    });
  const title = decoded.replace(/\s+/g, " ").trim();
  return title || null;
}

/** Extract an HTML document title from <title>, falling back to the first <h1>. */
export function extractHtmlTitle(html: string) {
  const cleaned = html
    .replace(/^\uFEFF/, "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|template|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(cleaned);
  if (title) {
    const text = normalizeHtmlText(title[1] ?? "");
    if (text) return text;
  }
  for (const match of cleaned.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/gi)) {
    const text = normalizeHtmlText(match[1] ?? "");
    if (text) return text;
  }
  return null;
}

/** Read at most the first 64 KiB of a document and extract its title. */
export async function readDocTitle(filePath: string, kind: DocKind) {
  try {
    const handle = await fs.open(filePath, "r");
    try {
      const buffer = Buffer.allocUnsafe(MAX_TITLE_BYTES);
      const { bytesRead } = await handle.read(buffer, 0, MAX_TITLE_BYTES, 0);
      const content = buffer.toString("utf8", 0, bytesRead);
      return kind === "markdown" ? extractMarkdownTitle(content) : extractHtmlTitle(content);
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}
