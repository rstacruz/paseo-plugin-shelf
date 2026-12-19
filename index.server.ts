import type { PluginServerContext } from "@getpaseo/plugin/server";
import { DocIndexRegistry } from "./server/docs-index";
import { shelfWatch } from "./shared/contract";

export default function contribute(server: PluginServerContext) {
  const registry = new DocIndexRegistry();

  server.handle(shelfWatch, ({ agentId }, { push, signal, paseo }) => {
    const cleanup = registry.watch(agentId, paseo, (files) => {
      if (signal.aborted) return;
      void push({ type: "snapshot", files }).catch((error) => {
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
