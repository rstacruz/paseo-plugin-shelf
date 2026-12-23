import { execCommand } from "@getpaseo/plugin/server";
import { z } from "zod";
import type { TicketEntry, TicketState } from "../shared/contract";

export interface TicketMetadata {
  readonly title: string | null;
  readonly state: TicketState;
  readonly stateLabel: string | null;
}

export interface TicketMetadataOptions {
  readonly force?: boolean;
}

export type TicketMetadataResolver = (
  entry: TicketEntry,
  options?: TicketMetadataOptions,
) => Promise<TicketMetadata | null>;

export interface TicketMetadataDeps {
  readonly exec?: typeof execCommand;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

const linearIssueSchema = z.object({
  identifier: z.string(),
  title: z.string(),
  state: z.object({
    name: z.string(),
    type: z.string(),
  }),
});

const ghIssueSchema = z.object({
  title: z.string(),
  state: z.string(),
  stateReason: z.string().nullable().optional(),
});

function cleanTitle(raw: string) {
  const title = raw.replace(/\s+/g, " ").trim();
  return title || null;
}

function linearState(type: string): TicketState {
  switch (type.toLowerCase()) {
    case "triage":
    case "backlog":
    case "unstarted":
      return "open";
    case "started":
      return "in_progress";
    case "completed":
      return "done";
    case "canceled":
      return "canceled";
    default:
      return "unknown";
  }
}

function githubStatus(state: string, reason: string | null | undefined) {
  switch (state.trim().toLowerCase()) {
    case "open":
      return { state: "open", label: "Open" } as const;
    case "closed": {
      const normalizedReason = (reason ?? "").trim().toUpperCase();
      if (normalizedReason === "COMPLETED") return { state: "done", label: "Completed" } as const;
      if (normalizedReason === "NOT_PLANNED") return { state: "canceled", label: "Not planned" } as const;
      return { state: "closed", label: "Closed" } as const;
    }
    default:
      return { state: "unknown", label: null } as const;
  }
}

async function resolveLinear(entry: TicketEntry, exec: typeof execCommand) {
  try {
    const { stdout } = await exec(
      "linear",
      ["issue", "view", entry.url, "--json", "--no-comments", "--no-input"],
      { timeout: REQUEST_TIMEOUT_MS },
    );
    const parsed = linearIssueSchema.safeParse(JSON.parse(stdout));
    if (!parsed.success) return null;
    const state = linearState(parsed.data.state.type);
    return {
      title: cleanTitle(parsed.data.title),
      state,
      stateLabel: state === "unknown" ? null : parsed.data.state.name,
    };
  } catch {
    return null;
  }
}

async function resolveGithub(entry: TicketEntry, exec: typeof execCommand) {
  try {
    const { stdout } = await exec(
      "gh",
      ["issue", "view", entry.url, "--json", "title,state,stateReason"],
      { timeout: REQUEST_TIMEOUT_MS },
    );
    const parsed = ghIssueSchema.safeParse(JSON.parse(stdout));
    if (!parsed.success) return null;
    const status = githubStatus(parsed.data.state, parsed.data.stateReason);
    return {
      title: cleanTitle(parsed.data.title),
      state: status.state,
      stateLabel: status.label,
    };
  } catch {
    return null;
  }
}

async function resolveTicketMetadata(entry: TicketEntry, exec: typeof execCommand) {
  if (entry.provider === "linear") return resolveLinear(entry, exec);
  if (entry.provider === "github") return resolveGithub(entry, exec);
  return null;
}

export function createTicketMetadataResolver(deps: TicketMetadataDeps = {}) {
  const exec = deps.exec ?? execCommand;
  const cache = new Map<
    string,
    { expiresAt: number; promise: Promise<TicketMetadata | null> }
  >();
  return (entry: TicketEntry, options?: TicketMetadataOptions) => {
    const now = Date.now();
    if (!options?.force) {
      const existing = cache.get(entry.url);
      if (existing && existing.expiresAt > now) return existing.promise;
    }
    const promise = resolveTicketMetadata(entry, exec).catch((error) => {
      console.error(`[paseo-sideboard] ticket metadata lookup failed for ${entry.url}:`, error);
      return null;
    });
    cache.set(entry.url, { expiresAt: now + CACHE_TTL_MS, promise });
    return promise;
  };
}
