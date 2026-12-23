import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixture, renderCataloguePage, renderDemoPage } from "../demo/render";
import { SECTION_LIMIT } from "../shared/sections";

async function main() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const panel = await readFile(path.join(root, "client/sideboard-panel.tsx"), "utf8");
  const renderer = await readFile(path.join(root, "demo/render.ts"), "utf8");
  const demo = renderDemoPage();
  const catalogue = renderCataloguePage();

  for (const label of ["Pull requests", "Tickets", "Files", "Images", "Links", "Show more (", "Open", "Merged"]) {
    assert.ok(panel.includes(label), `panel source is missing label: ${label}`);
    assert.ok(demo.includes(label), `demo page is missing label: ${label}`);
  }
  // State-dependent labels: present in the panel source and in the renderer's
  // maps/expanded branch, even though the static pages may not display them.
  for (const label of ["Show less", "Draft", "Closed", "Show links ("]) {
    assert.ok(panel.includes(label), `panel source is missing label: ${label}`);
    assert.ok(renderer.includes(label), `renderer is missing label: ${label}`);
  }

  assert.ok(
    demo.includes(`Show more (${fixture.files.length - SECTION_LIMIT})`),
    "demo files section collapses at SECTION_LIMIT",
  );
  assert.ok(
    demo.includes(`Show more (${fixture.images.length - SECTION_LIMIT})`),
    "demo images section collapses at SECTION_LIMIT",
  );
  assert.ok(
    fixture.links.slice(0, SECTION_LIMIT).every((link) => demo.includes(link.host)),
    "demo links section shows links by default",
  );
  assert.ok(
    fixture.links
      .slice(0, SECTION_LIMIT)
      .some((link) => link.title !== null && demo.includes(link.title)),
    "demo link rows show explicit link titles",
  );
  assert.ok(!demo.includes("Show links ("), "demo links section is not collapsed");
  assert.ok(!catalogue.includes("Show links ("), "catalogue links follow the shown-by-default panel");
  assert.ok(catalogue.includes("Everything in this conversation, in one sidebar"));
  assert.ok(!demo.toLowerCase().includes("blood"), "demo fixture stays generic");
  assert.ok(!catalogue.toLowerCase().includes("blood"), "catalogue fixture stays generic");

  console.log("demo tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
