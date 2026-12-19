import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { DocEntry } from "../shared/contract";
import {
  assistantMessageSchema,
  docKind,
  extractDocMentions,
  toolCallSchema,
  writtenDocPath,
  type DocKind,
} from "../shared/mentions";

type PaseoApi = PluginHandlerContext["paseo"];

export interface TimelineEntryLike {
  readonly timestamp: string;
  readonly turnId?: string;
  readonly item: unknown;
}

export interface DocCandidate {
  readonly path: string;
  readonly source: "mentioned" | "written";
  readonly timestamp: string;
}

const PAGE_SIZE = 100;
const SOURCE_ORDER = ["mentioned", "written"] as const;

export function collectCandidates(entries: readonly TimelineEntryLike[]) {
  const out: DocCandidate[] = [];
  for (const entry of entries) {
    const assistant = assistantMessageSchema.safeParse(entry.item);
    if (assistant.success) {
      for (const candidatePath of extractDocMentions(assistant.data.text)) {
        out.push({ path: candidatePath, source: "mentioned", timestamp: entry.timestamp });
      }
      continue;
    }
    const tool = toolCallSchema.safeParse(entry.item);
    if (tool.success) {
      const candidatePath = writtenDocPath(tool.data);
      if (candidatePath) out.push({ path: candidatePath, source: "written", timestamp: entry.timestamp });
    }
  }
  return out;
}

export function resolveCandidate(raw: string, cwd: string | null) {
  let value = raw.trim();
  if (!value) return null;
  if (value === "~") value = homedir();
  else if (value.startsWith("~/")) value = path.join(homedir(), value.slice(2));
  else if (/^sandbox:\//i.test(value)) value = value.slice("sandbox:".length);
  else if (/^file:\/\//i.test(value)) {
    try {
      value = decodeURIComponent(new URL(value).pathname);
    } catch {
      return null;
    }
  }
  if (!value) return null;
  if (!path.isAbsolute(value)) {
    if (!cwd) return null;
    value = path.resolve(cwd, value);
  }
  return path.normalize(value);
}

export async function materializeCandidate(candidate: DocCandidate, cwd: string | null) {
  const resolved = resolveCandidate(candidate.path, cwd);
  if (!resolved) return null;
  const kind: DocKind | null = docKind(resolved);
  if (!kind) return null;
  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) return null;
  } catch {
    return null;
  }
  return {
    path: resolved,
    name: path.basename(resolved),
    directory: path.dirname(resolved),
    kind,
    sources: [candidate.source],
    lastActivityAt: candidate.timestamp,
  };
}

export function mergeEntries(base: ReadonlyMap<string, DocEntry>, incoming: readonly DocEntry[]) {
  const next = new Map(base);
  for (const entry of incoming) {
    const existing = next.get(entry.path);
    if (!existing) {
      next.set(entry.path, { ...entry, sources: [...entry.sources] });
      continue;
    }
    const sources = [...new Set([...existing.sources, ...entry.sources])].sort(
      (a, b) => SOURCE_ORDER.indexOf(a) - SOURCE_ORDER.indexOf(b),
    );
    next.set(entry.path, {
      ...existing,
      kind: entry.kind,
      name: entry.name,
      directory: entry.directory,
      sources,
      lastActivityAt:
        entry.lastActivityAt > existing.lastActivityAt ? entry.lastActivityAt : existing.lastActivityAt,
    });
  }
  return next;
}

export function serializeEntries(entries: ReadonlyMap<string, DocEntry>) {
  return [...entries.values()]
    .map((entry) => ({ ...entry, sources: [...entry.sources] }))
    .sort((a, b) =>
      a.lastActivityAt === b.lastActivityAt
        ? a.path.localeCompare(b.path)
        : b.lastActivityAt.localeCompare(a.lastActivityAt),
    );
}

class DocIndex {
  private files = new Map<string, DocEntry>();
  private watchers = new Set<(files: DocEntry[]) => void>();
  private cwd: string | null = null;
  private ready: Promise<void>;
  private queue: Promise<void>;

  constructor(
    private readonly agentId: string,
    paseo: PaseoApi,
    private readonly onEmpty: () => void,
  ) {
    this.ready = this.load(paseo).catch((error) => {
      console.error(`[paseo-shelf] initial scan failed for ${this.agentId}:`, error);
    });
    this.queue = this.ready;
  }

  addWatcher(watcher: (files: DocEntry[]) => void) {
    this.watchers.add(watcher);
    void this.ready.then(() => {
      if (!this.watchers.has(watcher)) return;
      watcher(serializeEntries(this.files));
    });
    return () => {
      this.watchers.delete(watcher);
      if (this.watchers.size === 0) this.onEmpty();
    };
  }

  async includeTurn(paseo: PaseoApi, turnId: string | null) {
    if (!turnId) return;
    const run = async () => {
      const handle = paseo.agents.ref(this.agentId);
      if (!this.cwd) await this.resolveCwd(paseo);
      const page = await handle.timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
      const entries = page.entries.filter((entry) => entry.turnId === turnId);
      if (entries.length === 0) {
        await this.rescan(paseo);
      } else {
        await this.ingest(entries);
      }
      this.notify();
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch((error) => {
      console.error(`[paseo-shelf] turn update failed for ${this.agentId}:`, error);
    });
    return next;
  }

  private async load(paseo: PaseoApi) {
    await this.resolveCwd(paseo);
    await this.rescan(paseo);
  }

  private async resolveCwd(paseo: PaseoApi) {
    const handle = paseo.agents.ref(this.agentId);
    try {
      const refreshed = await handle.refresh();
      this.cwd = refreshed?.agent.cwd ?? handle.cwd ?? null;
      const workspaceId = refreshed?.agent.workspaceId ?? handle.workspaceId;
      if (!this.cwd && workspaceId) {
        const workspace = await paseo.workspaces.ref(workspaceId).refresh();
        this.cwd = workspace?.workspaceDirectory ?? null;
      }
    } catch {
      this.cwd = handle.cwd ?? null;
    }
  }

  private async rescan(paseo: PaseoApi) {
    const handle = paseo.agents.ref(this.agentId);
    let page = await handle.timeline.refetch({ direction: "tail", limit: PAGE_SIZE });
    await this.ingest(page.entries);
    while (page.hasOlder && page.startCursor) {
      page = await handle.timeline.refetch({ direction: "before", cursor: page.startCursor, limit: PAGE_SIZE });
      await this.ingest(page.entries);
    }
  }

  private async ingest(entries: readonly TimelineEntryLike[]) {
    const candidates = collectCandidates(entries);
    if (candidates.length === 0) return;
    const materialized = await Promise.all(
      candidates.map((candidate) => materializeCandidate(candidate, this.cwd)),
    );
    const incoming = materialized.filter((entry): entry is DocEntry => entry !== null);
    if (incoming.length === 0) return;
    this.files = mergeEntries(this.files, incoming);
  }

  private notify() {
    if (this.watchers.size === 0) return;
    const files = serializeEntries(this.files);
    for (const watcher of [...this.watchers]) {
      try {
        watcher(files);
      } catch (error) {
        console.error("[paseo-shelf] watcher failed:", error);
      }
    }
  }
}

export class DocIndexRegistry {
  private readonly indexes = new Map<string, DocIndex>();

  watch(agentId: string, paseo: PaseoApi, onSnapshot: (files: DocEntry[]) => void) {
    let index = this.indexes.get(agentId);
    if (!index) {
      index = new DocIndex(agentId, paseo, () => {
        if (this.indexes.get(agentId) === index) this.indexes.delete(agentId);
      });
      this.indexes.set(agentId, index);
    }
    return index.addWatcher(onSnapshot);
  }

  async includeTurn(agentId: string, paseo: PaseoApi, turnId: string | null) {
    const index = this.indexes.get(agentId);
    if (!index) return;
    await index.includeTurn(paseo, turnId);
  }
}
