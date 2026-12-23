import { execCommand } from "@getpaseo/plugin/server";
import { z } from "zod";
import type { PullRequestEntry, PullRequestState } from "../shared/contract";

export interface PullRequestMetadata {
  readonly title: string | null;
  readonly state: PullRequestState;
}

export interface PullRequestMetadataOptions {
  readonly force?: boolean;
}

export type PullRequestMetadataResolver = (
  entry: PullRequestEntry,
  options?: PullRequestMetadataOptions,
) => Promise<PullRequestMetadata | null>;

const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

const ghPrSchema = z.object({
  title: z.string(),
  state: z.string(),
  isDraft: z.boolean().optional(),
  mergedAt: z.string().nullable().optional(),
});

function cleanMetadata(rawTitle: string, state: PullRequestState) {
  const title = rawTitle.replace(/\s+/g, " ").trim();
  if (!title) return null;
  return { title, state };
}

function githubState(state: string, isDraft: boolean, mergedAt: string | null): PullRequestState {
  const normalized = state.toLowerCase();
  if (normalized === "merged" || mergedAt) return "merged";
  if (isDraft) return "draft";
  if (normalized === "open") return "open";
  if (normalized === "closed") return "closed";
  return "unknown";
}

async function resolveGithub(entry: PullRequestEntry) {
  try {
    const { stdout } = await execCommand(
      "gh",
      ["pr", "view", entry.url, "--json", "title,state,isDraft,mergedAt"],
      { timeout: REQUEST_TIMEOUT_MS },
    );
    const parsed = ghPrSchema.safeParse(JSON.parse(stdout));
    if (!parsed.success) return null;
    return cleanMetadata(
      parsed.data.title,
      githubState(parsed.data.state, parsed.data.isDraft ?? false, parsed.data.mergedAt ?? null),
    );
  } catch {
    return null;
  }
}

export async function resolvePullRequestMetadata(entry: PullRequestEntry) {
  if (entry.forge !== "github") return null;
  return resolveGithub(entry);
}

export function createPullRequestMetadataResolver() {
  const cache = new Map<
    string,
    { expiresAt: number; promise: Promise<PullRequestMetadata | null> }
  >();
  return (entry: PullRequestEntry, options?: PullRequestMetadataOptions) => {
    const now = Date.now();
    if (!options?.force) {
      const existing = cache.get(entry.url);
      if (existing && existing.expiresAt > now) return existing.promise;
    }
    const promise = resolvePullRequestMetadata(entry).catch((error) => {
      console.error(`[paseo-sideboard] metadata lookup failed for ${entry.url}:`, error);
      return null;
    });
    cache.set(entry.url, { expiresAt: now + CACHE_TTL_MS, promise });
    return promise;
  };
}
