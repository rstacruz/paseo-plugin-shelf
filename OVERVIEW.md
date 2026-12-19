# Shelf

Shelf adds a sidebar panel with two sections for the conversation you are viewing: pull requests and files.

## How it works

Shelf reads the focused chat's timeline. The Files section collects Markdown and HTML files the model mentions in replies and files written or edited by completed tool calls. It resolves relative paths against the agent's working directory, expands `~/` paths, and keeps only files that exist on the daemon host.

The Pull requests section collects GitHub, GitLab, Bitbucket, Gitea, Forgejo, Codeberg, and Azure DevOps pull/merge request URLs mentioned by the model, plus the current workspace's change request reported by Paseo. GitHub PR titles and states are fetched with `gh pr view`; other forges show `user/repo #number`. The list updates when each turn completes.

## Using the panel

Open the Command Center and run "Shelf: Open in sidebar", or open the Shelf tab from the workspace tab menu. Click a file to open it in Paseo's file panel; click a pull request to open it in your browser. The panel follows the focused chat in the workspace.

Use the refresh button to rescan the chat and re-fetch GitHub PR titles and states. Pull request rows show the title above `user/repo #1234` with a status label; the icon is green for open, grey for draft, purple for merged, and red for closed.

Use the three-dot button or right-click a row to remove a file or pull request from the list. Removed entries are remembered per device until the preference is reset. The three-dot button is always visible on mobile and appears on hover on desktop.

## Limits

Only Markdown (`.md`, `.mdx`, `.markdown`) and HTML (`.html`, `.htm`) files are listed. Files written through shell commands are not detected. Pull requests are limited to conversation URLs and the current workspace change request; Shelf does not query every open pull request in the repository. Non-URL references such as `#123` are not detected. Subagent conversations are not included. The list is built in memory while the panel is open and is not persisted.
