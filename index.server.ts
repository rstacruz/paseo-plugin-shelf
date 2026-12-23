import type { PluginServerContext } from "@getpaseo/plugin/server";
import { ShelfIndexRegistry } from "./server/shelf-index";
import { shelfImage, shelfRefresh, shelfWatch } from "./shared/contract";

export default function contribute(server: PluginServerContext) {
  const registry = new ShelfIndexRegistry();

  server.handle(shelfRefresh, async ({ agentId }, { paseo }) => {
    return { ok: await registry.refresh(agentId, paseo) };
  });

  server.handle(shelfImage, async ({ agentId, path }) => {
    return registry.image(agentId, path);
  });

  server.handle(shelfWatch, ({ agentId }, { push, signal, paseo }) => {
    const cleanup = registry.watch(agentId, paseo, (snapshot) => {
      if (signal.aborted) return;
      void push({
        type: "snapshot",
        files: snapshot.files,
        images: snapshot.images,
        pullRequests: snapshot.pullRequests,
        tickets: snapshot.tickets,
        links: snapshot.links,
      }).catch((error) => {
        console.error("[paseo-shelf] push failed:", error);
      });
    });
    return cleanup;
  });

  const removeHook = server.addHook("agent.turn.after", async (event, context) => {
    try {
      await registry.includeTurn(event.agent.id, context.paseo, event.turnId);
    } catch (error) {
      console.error("[paseo-shelf] turn hook failed:", error);
    }
  });

  return () => {
    removeHook();
  };
}
