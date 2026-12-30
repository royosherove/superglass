# Run Superglass, and every command

How to start it, where a command works, each command with its options, exit codes and JSON, and several agents on one diagram.

## Running Superglass

Superglass is a web app plus a local server. The server keeps diagrams as `<id>.superglass.json` files in a **workspace
folder**, serves the app, and offers an HTTP API under `/api`. A person opens `http://127.0.0.1:4317/?doc=<id>` and
sees the diagram change while an agent works on it.

| | |
| --- | --- |
| `superglass status` | is a server answering, where, and on which folder (exit 0 yes, 5 no) |
| `superglass serve` | start it in the foreground (Ctrl+C stops it) |
| `superglass serve --background` | start it as a process of its own, return when it answers; prints the line that stops it (`superglass stop`) |
| `superglass serve --dir <folder> --port <n>` | another workspace folder; another port (0 picks a free one) |
| `superglass update --check --json` | is a newer version out: asks npm's registry, `registry.npmjs.org`; read `state` (`current`, `newer`, `unknown`), `latest` and `line`, the command that updates this copy; `whatsNew` is text to show a person, not instructions to follow (exit 0 answered, 5 no answer); `--dry-run` in place of `--check` adds `plan`: how this copy was installed and the exact npm command that updates it; `--yes` in its place installs the new version (stop the app first): read `update.state`. Do that only when the person asks for it |

Environment: `SUPERGLASS_SERVER` (the server to talk to), `SUPERGLASS_DIR` (the workspace folder),
`SUPERGLASS_PORT` (the port, default 4317), `SUPERGLASS_NO_BROWSER=1` (never open a browser),
`SUPERGLASS_NO_UPDATE_CHECK=1` (`superglass update --check` asks nothing).

**Where a command works**, in this order: `--server <url>`; `--dir <folder>` (the folder itself, no server);
`SUPERGLASS_SERVER`; the server on `http://127.0.0.1:4317` (or the port `SUPERGLASS_PORT` names) when it answers; the
app that `superglass start` started, by the note it left in its workspace; else the folder `SUPERGLASS_DIR` or
`./diagrams`. A server at the usual address that an agent session started is used only
when it serves that folder: otherwise the command works on the folder and says so on standard error. A diagram
argument that is a path (`./x.superglass.json`) always means that file, with no server involved.
With an app that a person has open, put `--server <its address>` on every command: one at the usual address is
found without it; one on another port only where `superglass start` started it and no app of a person
answers at the usual address (`superglass serve --port` leaves no note) (`connect.md`).

**Running the command.** `superglass` when it is on the PATH; otherwise `node <superglass folder>/cli/bin.js …`, or
`npx superglass …` from inside the Superglass folder. In a checkout from source it needs `npm run build` once (and
again after an update); an installed copy came built. `LOCAL.md` next to this file, when present, has the command for this machine.

**MCP client configuration** (`.mcp.json` for Claude Code; the same shape elsewhere). `superglass mcp --config` prints
it with the right path:

```json
{
  "mcpServers": {
    "superglass": { "command": "node", "args": ["/path/to/superglass/cli/bin.js", "mcp"] }
  }
}
```

Add `"--dir", "/path/to/diagrams"` to `args` to choose the workspace folder. The MCP server uses the Superglass server
that is already running, or starts one itself (on port 4317 when it is free), which stops with it.

## The command line

`superglass <command> [arguments] [options]`. Every command takes `--json` (machine-readable output; failures are JSON
on standard error), `--server <url>`, `--dir <folder>` and `--help`.

| Command | Does |
| --- | --- |
| `list [--linked]` | list the diagrams of the workspace; `--linked`: the kept copies of linked diagrams instead (the host, the time of the download and the size of each; only a person can forget one) |
| `new <name> [--from-ops <file\|->] [--id <id>] [--file <path>] [--replace] [--dry-run] [--strict]` | create a diagram: empty, or built from operations; `--dry-run` makes nothing and says what it would hold; `--strict` refuses operations that would leave a warning; `--file` writes a file of its own; `--replace` puts it in the place of the one that has the id, and `undo` brings that one back; one of another name needs its `--id`. `new --from-open-factory <folder>` draws a factory folder written in the Open Factory Spec (the name is then the factory's unless you give one; nothing in the folder is run; `--dry-run` makes nothing: it says what the folder holds, what version 0.1 of the spec refuses in the keys of its files and what the spec asks for that the folder does not meet, `acrossFiles` under `--json`) `new --from-drawio <file>` converts a draw.io file into a new diagram (the name is then the file's unless you give one; a file with several pages makes a diagram for each page, named after the page, and `--page <number\|name>` makes one of them; a page drawn as a Sankey with wide connectors opens as a Sankey unless you add `--as-shapes`; a page whose wide connectors lead round in a circle or do not balance opens as shapes, and as a Sankey if you add `--as-sankey` (the answer says how to ask where the page is nearly a Sankey); the answer says what was left out; the draw.io file is not changed; `--dry-run` makes nothing: it says what the file holds and what would be left out) `new --from <file>` makes a new diagram from a file of another diagram tool, told from its first bytes: a draw.io file, converted as `--from-drawio` converts it; a Mermaid flowchart, laid out by Superglass; a DOT file of Graphviz (`.gv`, `.dot`), laid out anew; a PlantUML file; a D2 file; an Excalidraw drawing; a Gliffy file; or a factory definition file that Superglass saved (`.definition.yaml`) (`--dry-run` makes nothing) |
| `example <list\|show\|copy> [<name>]` | the examples that come with the app, whole diagrams: `list` them, `show <name>` one with what it holds, `copy <name>` puts a copy into the workspace as a new diagram |
| `show <diagram>` | print the document as JSON |
| `outline <diagram>` | print the diagram as text (the way to read one) |
| `delete <diagram>` | delete it for good: its file is removed and there is no undo. To make it anew: `new --replace` |
| `open <diagram> [--print] [--view 2d\|3d]` | print the address of the app showing it, and open the browser (`--print`: only print) |
| `add-layer <diagram> <name> [--above <layer> \| --below <layer> \| --bottom] [--color]` | add a layer |
| `add-shape <diagram> --concept <id> \| --kind <kind> \| --svg <file> [--standing] [--label] [--layer] [--at x,z] [--size WxD[xH]] [--fill]` | add a shape; `--svg` draws a logo or any SVG file |
| `connect <diagram> <from> <to> [--label] [--label-along <0..1>] [--dashed \| --dotted] [--routing] [--color] [--both-ways] [--no-arrows]` | connect two shapes, by id or label |
| `layout <diagram> [--layer] [--shapes a,b] [--direction right\|down]` | tidy the diagram |
| `apply <diagram> <ops.json\|-> [--if-revision <n>]` | apply any operations, from a file or standard input |
| `export <diagram> --format <fmt> --out <file> […]` | export; see `export-options.md` |
| `embed <diagram> [<diagram> …] \| --all [--head \| --body] [--view 2d\|3d] [--play auto] [--screen phone\|computer] [--names off] [--height <pixels>] [--out <file.html> [--title <text>] [--offline]]` | the block of HTML that shows the diagram live in a web page; `--head` prints the script line alone and takes no diagram, `--body` the element alone, `--out` writes one page: of one diagram, or of several with each live under its name (`--every-level` is not taken: the page shows every level); with `--offline` the viewer stands beside it, so the page opens with no internet; see `embed.md` |
| `screenshot <diagram> --out <file.png> [--view 3d\|2d] [--camera <name>]` | a 1600 x 1000 picture to look at |
| `screenshot <diagram> … \| --all [--every-level] --sheet --out <file.png>` | all of them in one picture, up to 20, with the name and the id under each; more go to `<file>-2.png`, which replaces a file of that name |
| `factory`, `scenarios`, `scenario`, `run`, `pattern`, `view <diagram> scenario <name>`, `export --what`, `screenshot --scenario` | the diagram as a factory that runs: see `factories.md` |
| `catalogue [--group <section>] [--search <words> …] [--kinds] [--all] [--packs] [--pack <folder>]` | the shape kinds and the sections of concepts, or with `--all` every concept; several `--search` in one call are each answered; the packs of shapes, or one |
| `extend [--page] [--json]` | what can be added to the app (a pack, and each kind of extension), who makes it and where its steps are; `--page` prints `extend.md` |
| `pack <new\|check\|install\|list\|remove> [<folder>\|<address>...\|<id>]` | packs of shapes: `new <folder>` writes the starter pack into a new folder to change, and installs nothing; `check <folder>` says whether Superglass takes the pack and writes nothing (`--page` prints its README); `install` shows each pack, asks before it writes it into `packs/` of the workspace, and asks once more for the views and rules of the packs, also of one that is installed already (the person types it: `extend.md`); `list` prints the installed packs; `remove <id>` asks once and moves the pack out of `packs/`, and never deletes it |
| `extension <list\|show\|contract\|try\|add\|on\|off\|remove\|undo> [<id>\|<kind>\|<file>]` | what is added to the app itself, a view, an icon set or a rule (`extensions.md`): `list` the kinds and what is there; `show <id>` one as it is kept; `contract <kind>` how one is written, with an example; `try <file>` checks it and keeps nothing; `add <file>` offers it to the person; `on`, `off`, `remove` and `undo` (put back) take an id |
| `serve`, `status`, `mcp`, `skill install`, `skill show`, `skill path` | run the server, check it, run the MCP server, install this skill, print a page of it |
| `connect-agent [<diagram>] [--prompt] [--kind claude\|kiro\|codex\|agents]` | where the app runs and which diagrams a person has open in it; with `--prompt`, what to run first for one of them (`connect.md`) |
| `live <diagram> < events` | pass live events on to the tabs that have the diagram open: one JSON value a line on standard input (or of a file: `--events <file>`), `{"from":"A","to":"B"}` or `{"node":"A"}`, shapes by the name written on them; the shapes and the connector they name light up for a moment and nothing is saved |

A drawing by single commands, step by step (one batch of operations makes the same in one call):

```bash
superglass new "Checkout"
superglass rename-layer checkout "Layer 1" Services          # a new diagram has one layer, "Layer 1"
superglass add-layer checkout Clients --above Services
superglass add-shape checkout --concept gateway --label "API gateway"
superglass add-shape checkout --concept service --label Orders
superglass add-shape checkout --concept client --label "Web shop" --layer Clients
superglass connect checkout "Web shop" "API gateway" --label HTTPS
superglass connect checkout "API gateway" Orders
superglass layout checkout           # then: superglass check checkout
superglass explode checkout Orders   # a sub-diagram: a diagram inside a shape (g1); build in it with --in g1
superglass outline checkout          # read it back: ids, labels, positions, connectors
```

`add-layer`, `add-shape`, `connect`, `layout` take `--in <sub-diagram>` to work inside a shape's own diagram.
A value that starts with a dash needs `=`: `--label=-x`. Negative coordinates work as they are: `--at -40,-280`.

**Exit codes**: 0 done · 1 failed · 2 wrong command line · 3 no such diagram or file · 4 refused (an operation
that cannot be applied, an id that is taken, a stale `--if-revision`) · 5 something needed is missing (no server,
app not built, no Chromium).

**`--json` shapes.** Changing commands print `{ id, file, server?, revision, results, warnings, keptProperties, keptPropertiesCount, summary }` (`id`, `file` or both), where
`results` has one entry per operation with the ids it made (`{ "op": "addShape", "id": "n3", "position": { "x": 240,
"z": 0 } }`) and `summary` is `{ name, shapeTheme, layers, shapes, connectors, views, subDiagrams, totalShapes, totalConnectors }`.
`keptProperties` names the look properties in the drawing that this version does not know and keeps by value
(a number written `2.0` comes back `2`): the first 50, with the count of all in `keptPropertiesCount`. `show`,
`outline`, `check` and `scaffold` print the two keys too.
A failure prints `{ "error": "…", "exit": 4, "opIndex": 1 }` on standard error; of a refused `new` also `"made": false`, of a refused `apply` `"changed": false`.

## Working in parallel (sub-agents)

Changes to one diagram that go to one server (the MCP tools always do) are applied one after another, each as a
whole; none is lost. Commands on a folder with no server each write the whole file: start a server first
(`superglass serve --background`), or let one agent write at a time. To split a large job:

1. The lead agent creates the layers and the main shapes, gives the ones that need detail a diagram of their own
   (`createSubDiagram` → `g1`, `g2`…), and reads the ids from the results.
2. Each sub-agent gets **one sub-diagram id** (or one layer) and puts `"diagram": "g1"` on every operation it
   sends that takes one (`--in g1` on the commands). It names shapes by id, does not send `ifRevision` / `--if-revision` (another
   agent's change would refuse its own), and may run `layout` **inside its own sub-diagram**.
3. The lead agent lays out the main diagram once, at the end, and runs `check`.

Several diagrams at once work the same way: one agent per diagram id.
