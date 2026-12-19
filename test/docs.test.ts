import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { shelfPrefsSchema, type DocEntry } from "../shared/contract";
import { docKind, extractDocMentions, isDocPath, toolCallSchema, writtenDocPath } from "../shared/mentions";
import { addRemovedPath, mergeRemoved, withoutRemoved } from "../shared/removal";
import {
  collectCandidates,
  DocIndexRegistry,
  materializeCandidate,
  mergeEntries,
  resolveCandidate,
  serializeEntries,
} from "../server/docs-index";

const T0 = "2026-12-19T06:00:00.000Z";
const T1 = "2026-12-19T06:05:00.000Z";

function entry(
  filePath: string,
  sources: DocEntry["sources"],
  lastActivityAt: string,
) {
  return {
    path: filePath,
    name: filePath.split("/").pop() ?? filePath,
    directory: filePath.slice(0, filePath.lastIndexOf("/")) || "/",
    kind: "markdown" as const,
    sources,
    lastActivityAt,
  };
}

async function main() {
  {
    const text = [
      "Saved to `~/.artefacts/plan-2026-12-19-demo.md`, updated [design](docs/design.html#L10)",
      "and [b](<docs/my file.md>). See https://example.com/README.md and README.md and notes/foo.txt.",
      "Also `index.mdx`, sandbox:/tmp/report.htm, file:///tmp/My%20Doc.md, docs/a.md:12,",
      "docs/b.html:3:4, docs/c.md?raw=1.",
    ].join(" ");
    assert.deepEqual(extractDocMentions(text), [
      "docs/design.html",
      "docs/my file.md",
      "~/.artefacts/plan-2026-12-19-demo.md",
      "index.mdx",
      "/tmp/report.htm",
      "/tmp/My Doc.md",
      "docs/a.md",
      "docs/b.html",
      "docs/c.md",
    ]);
  }

  {
    assert.equal(docKind("docs/plan.MD"), "markdown");
    assert.equal(docKind("page.htm"), "html");
    assert.equal(docKind("notes/foo.txt"), null);
    assert.equal(isDocPath("docs/a.md:12"), true);
  }

  {
    const write = toolCallSchema.parse({
      type: "tool_call",
      status: "completed",
      detail: { type: "write", filePath: "notes/a.md" },
    });
    const edit = toolCallSchema.parse({
      type: "tool_call",
      status: "completed",
      detail: { type: "edit", filePath: "/tmp/page.html" },
    });
    const failed = toolCallSchema.parse({
      type: "tool_call",
      status: "failed",
      detail: { type: "write", filePath: "notes/b.md" },
    });
    const read = toolCallSchema.parse({
      type: "tool_call",
      status: "completed",
      detail: { type: "read", filePath: "notes/c.md" },
    });
    const none = toolCallSchema.parse({
      type: "tool_call",
      status: "completed",
      detail: { type: "write", filePath: "notes/d.txt" },
    });
    assert.equal(writtenDocPath(write), "notes/a.md");
    assert.equal(writtenDocPath(edit), "/tmp/page.html");
    assert.equal(writtenDocPath(failed), null);
    assert.equal(writtenDocPath(read), null);
    assert.equal(writtenDocPath(none), null);
  }

  {
    const candidates = collectCandidates([
      {
        timestamp: T0,
        turnId: "t1",
        item: { type: "assistant_message", text: "See `notes/a.md`." },
      },
      {
        timestamp: T1,
        turnId: "t1",
        item: { type: "tool_call", status: "completed", detail: { type: "write", filePath: "docs/b.html" } },
      },
      {
        timestamp: T1,
        turnId: "t1",
        item: { type: "tool_call", status: "failed", detail: { type: "write", filePath: "docs/c.md" } },
      },
      {
        timestamp: T1,
        turnId: "t1",
        item: { type: "user_message", text: "`docs/d.md`" },
      },
    ]);
    assert.deepEqual(candidates, [
      { path: "notes/a.md", source: "mentioned", timestamp: T0 },
      { path: "docs/b.html", source: "written", timestamp: T1 },
    ]);
  }

  {
    assert.equal(resolveCandidate("docs/a.md", "/home/rsc/command-centre"), "/home/rsc/command-centre/docs/a.md");
    assert.equal(resolveCandidate("docs/a.md", null), null);
    assert.equal(resolveCandidate("~/.artefacts/plan.md", null), path.join(homedir(), ".artefacts/plan.md"));
    assert.equal(resolveCandidate("/tmp/../tmp/x.md", null), "/tmp/x.md");
    assert.equal(resolveCandidate("file:///tmp/My%20Doc.md", null), "/tmp/My Doc.md");
  }

  {
    const dir = await mkdtemp(path.join(tmpdir(), "paseo-shelf-"));
    try {
      await writeFile(path.join(dir, "doc.md"), "# hi");
      const found = await materializeCandidate({ path: "doc.md", source: "mentioned", timestamp: T0 }, dir);
      assert.ok(found);
      assert.equal(found.path, path.join(dir, "doc.md"));
      assert.equal(found.name, "doc.md");
      assert.equal(found.kind, "markdown");
      assert.equal(found.directory, dir);
      const missing = await materializeCandidate({ path: "missing.md", source: "mentioned", timestamp: T0 }, dir);
      assert.equal(missing, null);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  {
    const base = mergeEntries(new Map(), [entry("/a.md", ["mentioned"], T0)]);
    const next = mergeEntries(base, [
      entry("/a.md", ["written"], T1),
      entry("/b.html", ["mentioned"], "2026-12-19T06:01:00.000Z"),
    ]);
    const sorted = serializeEntries(next);
    assert.equal(sorted.length, 2);
    assert.deepEqual(sorted[0]?.sources, ["mentioned", "written"]);
    assert.equal(sorted[0]?.path, "/a.md");
    assert.equal(sorted[0]?.lastActivityAt, T1);
    assert.equal(sorted[1]?.path, "/b.html");
  }

  {
    const dir = await mkdtemp(path.join(tmpdir(), "paseo-shelf-index-"));
    try {
      await writeFile(path.join(dir, "a.md"), "# a");
      await writeFile(path.join(dir, "b.html"), "<p>b</p>");
      const handle = {
        cwd: dir,
        workspaceId: null,
        refresh: async () => ({ agent: { cwd: dir, workspaceId: null } }),
        timeline: {
          refetch: async (options?: { wholeTurns?: boolean }) => {
            if (options?.wholeTurns) {
              return {
                entries: [
                  {
                    timestamp: T1,
                    turnId: "t1",
                    item: { type: "tool_call", status: "completed", detail: { type: "write", filePath: "b.html" } },
                  },
                ],
                hasOlder: false,
                startCursor: null,
              };
            }
            return {
              entries: [
                { timestamp: T0, turnId: "t1", item: { type: "assistant_message", text: "See `a.md`." } },
              ],
              hasOlder: false,
              startCursor: null,
            };
          },
        },
      };
      const paseo = {
        agents: { ref: () => handle },
        workspaces: { ref: () => ({ refresh: async () => null }) },
      } as unknown as PluginHandlerContext["paseo"];
      const registry = new DocIndexRegistry();
      const snapshots: DocEntry[][] = [];
      let resolveInitial: (() => void) | null = null;
      const initial = new Promise<void>((resolve) => {
        resolveInitial = resolve;
      });
      const stop = registry.watch("agent-1", paseo, (files) => {
        snapshots.push(files);
        resolveInitial?.();
        resolveInitial = null;
      });
      await initial;
      assert.deepEqual(snapshots[0]?.map((item) => item.name), ["a.md"]);
      await registry.includeTurn("agent-1", paseo, "t1");
      assert.deepEqual(snapshots[1]?.map((item) => item.name).sort(), ["a.md", "b.html"]);
      const written = snapshots[1]?.find((item) => item.name === "b.html");
      assert.deepEqual(written?.sources, ["written"]);
      stop();
      await registry.includeTurn("agent-1", paseo, "t1");
      assert.equal(snapshots.length, 2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  {
    const a = entry("/a.md", ["mentioned"], T0);
    const b = entry("/b.html", ["written"], T1);
    const files = [a, b];
    assert.equal(withoutRemoved(files, []), files);
    assert.deepEqual(withoutRemoved(files, ["/b.html"]), [a]);
    assert.deepEqual(addRemovedPath(["/a.md"], "/a.md"), ["/a.md"]);
    assert.deepEqual(addRemovedPath(["/a.md"], "/b.html"), ["/a.md", "/b.html"]);
    assert.deepEqual(mergeRemoved(["/a.md"], ["/a.md", "/b.html"]), ["/a.md", "/b.html"]);
    const prefs = shelfPrefsSchema.parse({ removed: { "agent-1": ["/a.md"] } });
    assert.deepEqual(prefs.removed["agent-1"], ["/a.md"]);
  }

  console.log("docs tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
