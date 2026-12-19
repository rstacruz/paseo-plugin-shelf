# paseo-shelf

Shelf is a Paseo plugin that adds a sidebar panel listing pull requests and Markdown/HTML files from the focused conversation.

## Install

Requires Paseo 0.19.0 or newer.

Install from a local checkout:

```sh
git clone https://github.com/rstacruz/paseo-plugin-shelf.git ~/Dev/@rstacruz/paseo-plugin-shelf
cd ~/Dev/@rstacruz/paseo-plugin-shelf
npm install
paseo plugin install "$PWD"
paseo plugin reload paseo-shelf
```

Or install an existing checkout:

```sh
paseo plugin install /path/to/paseo-plugin-shelf
paseo plugin reload paseo-shelf
```

Check that the plugin is running:

```sh
paseo plugin ls paseo-shelf
```

Then open the Command Center in Paseo and run **Shelf: Open in sidebar**.

## What it shows

- **Pull requests** — GitHub, GitLab, Bitbucket, Gitea, Forgejo, Codeberg, and Azure DevOps PR/MR URLs mentioned by the model, plus the current workspace's change request reported by Paseo. GitHub titles are fetched with `gh pr view`; rows show the title above `user/repo #1234`. Other forges show the reference. Click a row to open it in your browser.
- **Files** — Markdown and HTML files mentioned by the model or written/edited by completed tool calls. Click a row to open it in Paseo's file panel.

Use the refresh button to rescan the chat and re-fetch GitHub PR titles and states. Pull request rows show a status label; the icon is green for open, grey for draft, purple for merged, and red for closed.

Use the three-dot button or right-click a row to remove it from the shelf. Removed entries are remembered per device. The three-dot button is always visible on mobile and appears on hover on desktop.

## Development

```sh
npm run typecheck
npm test
```
