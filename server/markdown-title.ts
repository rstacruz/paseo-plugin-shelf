import { promises as fs } from "node:fs";

const MAX_TITLE_BYTES = 64 * 1024;
const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const SETEXT_H1_UNDERLINE = /^ {0,3}=+[ \t]*$/;
const PARAGRAPH_BREAK_PATTERN =
  /^ {0,3}(?:>|[-+*](?:[ \t]|$)|\d{1,9}[.)](?:[ \t]|$)|([-*_])(?:[ \t]*\1){2,}[ \t]*$)/;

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

/** Read at most the first 64 KiB of a Markdown file and extract its first H1. */
export async function readMarkdownTitle(filePath: string) {
  try {
    const handle = await fs.open(filePath, "r");
    try {
      const buffer = Buffer.allocUnsafe(MAX_TITLE_BYTES);
      const { bytesRead } = await handle.read(buffer, 0, MAX_TITLE_BYTES, 0);
      return extractMarkdownTitle(buffer.toString("utf8", 0, bytesRead));
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}
