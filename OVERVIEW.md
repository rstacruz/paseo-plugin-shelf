# Shelf

Shelf adds a sidebar panel that lists the Markdown and HTML files from the conversation you are viewing.

## How it works

Shelf reads the focused chat's timeline. It collects files the model mentions in replies and files written or edited by completed tool calls. It resolves relative paths against the agent's working directory, expands `~/` paths, and keeps only files that exist on the daemon host. The list updates when each turn completes.

## Using the panel

Open the Command Center and run "Shelf: Open in sidebar", or open the Shelf tab from the workspace tab menu. Click a row to open the file in Paseo's file panel. The panel follows the focused chat in the workspace.

Use the three-dot button or right-click a row to remove a document from the list. Removed documents are remembered per device until the preference is reset. The three-dot button is always visible on mobile and appears on hover on desktop.

## Limits

Only Markdown (`.md`, `.mdx`, `.markdown`) and HTML (`.html`, `.htm`) files are listed. Files written through shell commands are not detected. Subagent conversations are not included. The list is built in memory while the panel is open and is not persisted.
