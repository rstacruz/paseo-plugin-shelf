import { defineRpc, defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const docEntrySchema = z.object({
  path: z.string(),
  name: z.string(),
  directory: z.string(),
  kind: z.enum(["markdown", "html"]),
  sources: z.array(z.enum(["mentioned", "written"])),
  lastActivityAt: z.string(),
});
export type DocEntry = z.output<typeof docEntrySchema>;

export const pullRequestStateSchema = z.enum(["open", "draft", "merged", "closed", "unknown"]);
export type PullRequestState = z.output<typeof pullRequestStateSchema>;

export const pullRequestEntrySchema = z.object({
  url: z.string(),
  forge: z.string(),
  forgeLabel: z.string(),
  prefix: z.string(),
  number: z.number().nullable(),
  title: z.string().nullable(),
  projectPath: z.string().nullable(),
  state: pullRequestStateSchema,
  sources: z.array(z.enum(["mentioned", "workspace"])),
  lastActivityAt: z.string(),
});
export type PullRequestEntry = z.output<typeof pullRequestEntrySchema>;

export const shelfWatch = defineSubscription({
  name: "shelf.watch",
  input: z.object({ agentId: z.string() }),
  event: z.object({
    type: z.literal("snapshot"),
    files: z.array(docEntrySchema),
    pullRequests: z.array(pullRequestEntrySchema),
  }),
});

export const shelfRefresh = defineRpc({
  name: "shelf.refresh",
  input: z.object({ agentId: z.string() }),
  output: z.object({ ok: z.boolean() }),
});

/** Per-device shelf preferences: removed document paths and pull request URLs keyed by agent id. */
export const shelfPrefsSchema = z.object({
  removed: z.record(z.string(), z.array(z.string())).default({}),
  removedPullRequests: z.record(z.string(), z.array(z.string())).default({}),
});
export type ShelfPrefs = z.output<typeof shelfPrefsSchema>;
export const shelfPrefsSettings = defineSettings({
  id: "preferences",
  scope: "device",
  version: 1,
  schema: shelfPrefsSchema,
});
