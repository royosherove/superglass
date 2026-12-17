# Superglass

Website: https://superglass.dev

Superglass is a diagram editor for software architecture that runs on your own computer. Draw in your
browser, flip the diagram from 2D to 3D, and simulate load to find bottlenecks. AI agents and scripts
[edit the same diagrams](#use-it-from-the-command-line) through the command line, MCP or HTTP, and the app
shows each change live.

Superglass was built for designing software factories: systems where people and AI agents work together to
turn ideas into shipped software. Many of its built-in shapes are parts of such a factory, like AI agents,
decision models and LLM gateways, next to basics like services, databases and queues.

![A pull request, a webhook and a decision model are drawn and connected, the view turns to 3D, an AI agent and a person are connected to the decision model, a small diagram is drawn inside it, the person moves to a layer below, and data flows to the agent and the person](docs/drawn-flat-then-3d-layers-and-flow.gif)

> Early software: tested on Linux with Node 26 only, and the commands, API and file format may still change.

## Quick start

You need [Node.js](https://nodejs.org) 22.12 or newer and a browser with WebGL.

```bash
npm install @inceptionstack/superglass
npx superglass start
```

The app opens in your browser at http://127.0.0.1:4317. `npx superglass stop` stops it.

- Type `npx superglass` in the folder where Superglass is installed. To type `superglass` in any folder,
  install it with `npm install -g @inceptionstack/superglass` instead.
- `npx superglass doctor` shows what works and what is missing.
- `npx superglass version` shows the version.

### Install from source

You also need git.

```bash
git clone https://github.com/royosherove/superglass.git
cd superglass
npm install
npm run build
npx superglass start
```

Run `npm link` once in the Superglass folder, and `superglass start` works in any folder.

## Features

- **2D and 3D**: draw shapes and connectors on layers, then press `3` to see the layers stack in 3D.
- **Ready-made shapes**: about 200, from services and databases to AI agents, plus shapes for the C4 model, for
  the Open Factory Spec, for the stations and gates of a software factory, for the accounts, regions and networks
  of a cloud, and AWS's own service icons.
- **More shapes**: packs to install, such as entity relationship and UML, and a template for making your own, in
  [superglass-extra-shapes](https://github.com/royosherove/superglass-extra-shapes).
  Install one with `superglass pack install royosherove/superglass-extra-shapes/uml`.
- **Diagrams that run**: click "AI factory" in the top bar to tell a story step by step, simulate a day of
  load, and find the bottleneck.
- **Open to AI agents and scripts**: a command line, an MCP server and an HTTP API.
- **Chat with an agent**: your own coding agent, such as Claude Code, draws in the diagram you have open.
- **Export formats**: SVG, PowerPoint, PDF, PNG, video and 3D models.
- **draw.io files**: choose "Open diagram" in the File menu (under "Menu" in the simple UI), or drop the file on
  the drawing, and it opens as a new diagram. A script runs `superglass new --from-drawio`, and an agent calls
  `create_diagram` over MCP. [Open a draw.io file](docs/draw-io.md) has the details.
- **Plain files**: a diagram is one `.superglass.json` file. Copy it and back it up like any other file.

## Draw

- To look around, open "Browse examples" in the File menu. To learn the app, open "Tutorials" in the Help
  menu. In the simple UI both menus are under "Menu".
- Type a shape's name on the drawing to add it. In the advanced UI, press `/` first. Ctrl+K (Cmd+K on a Mac)
  finds any command.
- The app saves your drawing in your browser as you work. "Save diagram" in the File menu writes it to a file.
- Superglass has two interfaces. A new install opens in the simple UI, which the animation above shows and
  which is still being built. "Change to advanced UI" in the status bar switches to the advanced UI, and
  "Change to simple UI" in the same place switches back. If you used Superglass before, it stays in the
  interface you had.

## Use it from the command line

Install Superglass with `npm install -g @inceptionstack/superglass` (or run `npm link` once in the Superglass
folder, from source). Then, with the app running, type in any folder:

```bash
superglass new "Checkout"
superglass open checkout
superglass add-shape checkout --concept service --label Orders
superglass add-shape checkout --concept database --label "Orders DB"
superglass connect checkout Orders "Orders DB" --label SQL
superglass outline checkout
superglass export checkout --out checkout.svg
```

`open` shows the diagram in your browser. Watch the next commands change it. `outline` prints the diagram as
text. `export` takes the format from the file extension.

- **Scripts**: `superglass --help` lists every command. Each one has `--help` and `--json`, and its exit
  code says what happened.
- **App running**: the commands work on the app's diagrams, in `superglass-diagrams` in your home folder.
- **No app running**: the commands work on files in `./diagrams`, in the folder where you run them.
- **Headless**: `superglass start --no-open` starts the app without opening a browser.
- **Chromium**: commands and MCP tools need it to export PNG, PDF, video and 3D models. SVG, PowerPoint and
  JSON work without it. Add it in the folder where Superglass is installed:
  `npx playwright-core install chromium`.

## Use it from an AI agent (MCP)

Superglass is agent-native: an agent drives it by the command line, the MCP server or the skill. Install
Superglass globally or link it first, as above. At a terminal, `superglass start` lists the agents it finds
on your computer with what it can set up for each, the skill and the tools (MCP): type `y`, or the numbers you
want. To do it yourself, in any folder:

```bash
superglass mcp --config
superglass skill install
```

`mcp --config` prints the entry for your MCP client's config (Claude Code: `.mcp.json`). `skill install`
teaches Claude Code to use Superglass. With the app running, the agent draws in it. With no app running, the
MCP server keeps its diagrams in `./diagrams`, in the folder where your MCP client starts it.

## Security

Superglass listens on `127.0.0.1:4317`. Only your own computer can reach it. There is no password, so do not
open that port to a network. Superglass sends no telemetry. When you run `superglass update --check` or
`superglass update --dry-run`, it asks npm's registry, `registry.npmjs.org`, which version of Superglass is the
latest. Nothing is installed. To switch that off, set `SUPERGLASS_NO_UPDATE_CHECK=1`. A copy installed with npm
also asks by itself, about a minute after the server starts and then at most once a day: the same variable, or
`--no-update-check` on `superglass start`, switches that off. [SECURITY.md](SECURITY.md) lists what it writes,
which programs it starts and how to report a security problem.

## Documentation

- [Running Superglass](docs/running.md): check, update and remove it, and where things are kept
- [Command line](docs/cli.md), [MCP server](docs/mcp.md) and [HTTP API](docs/api.md)
- [Chat with an agent](docs/agent.md), [extensions](docs/extensions.md) and [your own icons](docs/api.md#packs)
- [Changelog](docs/changelog.md) and [all docs](docs/README.md)

## Contributing

To report a bug or send a change, open an issue first: [CONTRIBUTING.md](CONTRIBUTING.md) has the steps.

## License

[MIT](LICENSE). The AWS Architecture Icons in `src/art/official/aws/` belong to AWS and are not under MIT: see
the [notice](src/art/official/aws/NOTICE.md) there. Third-party work keeps its own license terms:
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Product names are trademarks of their owners, used to label
what a diagram shows. Apart from AWS's icons, the pictures of named products are our own drawings, not logos.
Superglass is not endorsed by any of them.
