import { defineSettings, defineSubscription } from "@getpaseo/plugin";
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

export const shelfWatch = defineSubscription({
  name: "shelf.watch",
  input: z.object({ agentId: z.string() }),
  event: z.object({
    type: z.literal("snapshot"),
    files: z.array(docEntrySchema),
  }),
});

/** Per-device shelf preferences: removed document paths keyed by agent id. */
export const shelfPrefsSchema = z.object({
  removed: z.record(z.string(), z.array(z.string())),
});
export type ShelfPrefs = z.output<typeof shelfPrefsSchema>;
export const shelfPrefsSettings = defineSettings({
  id: "preferences",
  scope: "device",
  version: 1,
  schema: shelfPrefsSchema,
});
