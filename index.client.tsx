import type { PluginClientContext, PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { ShelfPanel } from "./client/shelf-panel";

function openShelfInSidebar(workspaceLayout: PluginWorkspaceLayout) {
  workspaceLayout.open({ panelId: "paseo-shelf/shelf" }, { placement: { type: "explorer" } });
  workspaceLayout.explorer.show();
}

export default function contribute(client: PluginClientContext) {
  const cleanupPanel = client.addWorkspacePanel({
    id: "shelf",
    title: "Shelf",
    icon: "BookOpen",
    locations: ["workspace", "explorer"],
    Component: ShelfPanel,
  });

  const cleanupAgentCommand = client.addCommandCenterItem({
    id: "shelf-open-agent",
    title: "Shelf: Open in sidebar",
    icon: "BookOpen",
    keywords: [
      "shelf",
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
      openShelfInSidebar(workspaceLayout);
    },
  });

  const cleanupWorkspaceCommand = client.addCommandCenterItem({
    id: "shelf-open-workspace",
    title: "Shelf: Open in sidebar",
    icon: "BookOpen",
    keywords: [
      "shelf",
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
    context: "workspace",
    onSelect({ workspaceLayout }) {
      openShelfInSidebar(workspaceLayout);
    },
  });

  return () => {
    cleanupPanel();
    cleanupAgentCommand();
    cleanupWorkspaceCommand();
  };
}
