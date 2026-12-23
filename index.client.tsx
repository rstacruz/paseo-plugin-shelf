import type { PluginClientContext, PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { SideboardPanel } from "./client/sideboard-panel";

function openSideboardInSidebar(workspaceLayout: PluginWorkspaceLayout) {
  workspaceLayout.open({ panelId: "paseo-sideboard/sideboard" }, { placement: { type: "explorer" } });
  workspaceLayout.explorer.show();
}

export default function contribute(client: PluginClientContext) {
  const cleanupAction = client.addAction({
    id: "open",
    title: "Open Sideboard",
    icon: "BookOpen",
    context: "workspace",
    run({ workspaceLayout }) {
      openSideboardInSidebar(workspaceLayout);
    },
  });

  const cleanupKeybinding = client.addKeybinding({
    action: "open",
    combo: "Mod+Shift+E",
  });

  const cleanupPanel = client.addWorkspacePanel({
    id: "sideboard",
    title: "Sideboard",
    icon: "BookOpen",
    locations: ["workspace", "explorer"],
    Component: SideboardPanel,
  });

  const cleanupAgentCommand = client.addCommandCenterItem({
    id: "sideboard-open-agent",
    title: "Sideboard: Open in sidebar",
    icon: "BookOpen",
    keywords: [
      "sideboard",
      "docs",
      "markdown",
      "html",
      "files",
      "images",
      "screenshots",
      "pull requests",
      "tickets",
      "issues",
      "linear",
      "github",
    ],
    context: "agent",
    onSelect({ workspaceLayout }) {
      openSideboardInSidebar(workspaceLayout);
    },
  });

  const cleanupWorkspaceCommand = client.addCommandCenterItem({
    id: "sideboard-open-workspace",
    action: "open",
    keywords: [
      "sideboard",
      "docs",
      "markdown",
      "html",
      "files",
      "images",
      "screenshots",
      "pull requests",
      "tickets",
      "issues",
      "linear",
      "github",
    ],
  });

  return () => {
    cleanupAction();
    cleanupKeybinding();
    cleanupPanel();
    cleanupAgentCommand();
    cleanupWorkspaceCommand();
  };
}
