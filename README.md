# paseo-shelf

Shelf is a Paseo plugin that adds a sidebar panel listing Markdown and HTML files mentioned or written in the focused conversation.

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

## Development

```sh
npm run typecheck
npm test
```
