# Shelf

Shelf adds a sidebar panel with three sections for the conversation you are viewing: pull requests, tickets, and files.

## How it works

Shelf reads the focused chat's timeline. The Files section collects Markdown and HTML files the model mentions in replies and files written or edited by completed tool calls. It resolves relative paths against the agent's working directory, expands `~/` paths, and keeps only files that exist on the daemon host. Directories under the home directory are displayed with `~`. For both file types, Shelf reads the first 64 KiB. Markdown rows use the first H1 (ATX `# Heading` or Setext `Heading` / `===`) outside YAML frontmatter and fenced code blocks; inline Markdown is shown as written. HTML rows use the first `<title>` element, falling back to the first `<h1>`, with nested tags and HTML entities normalized to text. Files without a title or unreadable files use the filename as the title.

The Pull requests section collects GitHub, GitLab, Bitbucket, Gitea, Forgejo, Codeberg, and Azure DevOps pull/merge request URLs mentioned by the model, plus the current workspace's change request reported by Paseo. GitHub PR titles and states are fetched with `gh pr view`; other forges show `user/repo #number`. The list updates when each turn completes.

The Tickets section collects Linear issue (`linear.app/<workspace>/issue/KEY-123`) and GitHub issue (`github.com/owner/repo/issues/123`) URLs mentioned by the model. Linear titles and states are fetched with the `linear` CLI (`linear issue view ... --json`), and GitHub issue states with `gh issue view`; without CLI credentials rows still show the ticket identifier. Unknown or failed lookups fall back to an identifier-only row.

## Using the panel

Open the Command Center and run "Shelf: Open in sidebar", or open the Shelf tab from the workspace tab menu. Click a file to open it in Paseo's file panel; click a pull request or ticket to open it in your browser. The panel follows the focused chat in the workspace. Titled rows show the extracted title above two subtext lines (filename, then directory); rows without a title show the filename with one directory line.

Use the refresh button to rescan the chat and re-fetch GitHub PR and ticket metadata. Pull request rows show the title above `user/repo #1234` with a status label; the icon is green for open, grey for draft, purple for merged, and red for closed. Ticket rows show the title above `ENG-123` or `user/repo #123` with the tracker's status label; the icon is blue for open, amber for in progress, green for done, and muted for canceled or closed.

Use the three-dot button or right-click a row to pin, unpin, or remove a file, pull request, or ticket from the list. Pinned items stay in their existing section, sort above unpinned rows in that section, and show a pin icon immediately to the left of the timestamp. Removed and pinned states are remembered per device until the preference is reset. The three-dot button sits in the bottom-right corner of each row; it is always visible on mobile and appears on hover on desktop.

Each row shows a compact relative timestamp at the top-right of the title line (`just now`, `30m`, `2h`, `2d`, or a short date). The timestamp reflects Shelf activity/mention time, not file modification or tracker update time, and updates while the panel stays open.

## Limits

Only Markdown (`.md`, `.mdx`, `.markdown`) and HTML (`.html`, `.htm`) files are listed. Files written through shell commands are not detected. Title detection scans only the first 64 KiB of a file; Markdown ignores YAML frontmatter and fenced code blocks and displays inline Markdown literally, while HTML ignores script, style, template, and SVG content, prefers `<title>`, and falls back to the first `<h1>`. Pull requests are limited to conversation URLs and the current workspace change request; Shelf does not query every open pull request in the repository. Tickets are limited to Linear and GitHub issue URLs mentioned in assistant messages on `linear.app` and `github.com`; Jira, GitLab issues, GitHub Enterprise hosts, and bare identifiers such as `ENG-123` or `#123` are not detected. Linear metadata requires the `linear` CLI and a login; GitHub issue metadata requires an authenticated `gh`. Pinning only reorders rows within their existing section and does not support manual ordering or moving items across sections. Subagent conversations are not included. The list is built in memory while the panel is open and is not persisted.
