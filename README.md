# Superglass

Draw software architecture as on a whiteboard, walk around it in 3D, and let agents work it by command line
and MCP.

To draw: [Run it](#run-it). To let agents draw with no window: [Let agents work it](#let-agents-work-it).

![The example "Agent platform 2027" in 3D, as Superglass shows it in a browser](docs/agent-platform-2027-in-3d.png)

## How it works

A diagram is shapes and connectors on layers that stack in 3D. A small server on your own computer serves
the page you draw in and keeps each diagram as one `.superglass.json` file in one folder, the workspace:
`superglass-diagrams` in your home, or the folder that `start --dir` names. While the app runs, the command
line, the MCP server and the HTTP API work on the same diagrams, and its page shows each of their changes as
it is made.

## Run it

You need git and [Node.js](https://nodejs.org) 22.12 or newer; to draw, a browser with WebGL. Tried on Linux
with Node 26 only: not on a Mac, not on Windows, not with Node 22.

```bash
git clone https://github.com/royosherove/superglass.git
cd superglass
npm install
npm run build
npx superglass start
```

`start` runs the server in the background, opens the app in your browser at `http://127.0.0.1:4317` and
prints what works. `npx superglass doctor` checks again, and `npx superglass stop` stops the app.

- Type `npx superglass` in this repository's folder only: Superglass is not on npm, and anywhere else npx
  would look there for a package of that name. Run `npm link` once here to type `superglass start` anywhere.
- Pictures (PNG, PDF), videos and 3D models also need Chromium: `npx playwright-core install chromium`,
  typed here; a bare Linux wants system libraries too. SVG, PowerPoint and JSON exports work without it.
- In an unpacked release (a folder with `RELEASE.json`) nothing is installed or built, and no pictures are
  drawn: type `./superglass` for `npx superglass`, as in `./superglass start`.

## Draw it yourself

- File, "Browse examples" opens finished drawings; Help, "Tutorials" teaches the app on a practice drawing.
- The backtick key (`` ` ``) switches between 2D and 3D, `/` adds a shape by its name, and Ctrl+K (Cmd+K on
  a Mac) finds every command.
- A drawing is also a factory that runs: tell one piece of work as a story, simulate a day of load, and see
  where work waits.
- Icons and shapes of your own: copy a folder of `.svg` files (a pack) into `packs/` in the workspace, and
  Insert, "My shapes" shows it. [Packs](docs/api.md#packs) says what a pack may hold.
- The app opens in the classic UI. "Simple UI" in the status bar switches to the simpler interface that the
  picture shows, which is still being built; "Classic UI" at the foot of the window switches back.
- "Agent" in the app is a chat with a coding agent of your own, installed on your computer, such as Claude
  Code: it draws in the diagram you have open. Superglass works without one.
  `npx superglass doctor --try-agent`, typed in this repository's folder, asks it one short question and
  says whether it answers.

## Let agents work it

Superglass is made to be worked headlessly, with no window and no person at the screen. An agent or a script
makes, reads, changes and exports diagrams by the command line: `superglass --help` lists every command and
the [exit codes](docs/cli.md#output---json-and-exit-codes), and every command has `--help` and takes
`--json`. After the first four lines of [Run it](#run-it) and `npm link` in this repository's folder, in any
folder:

```bash
superglass new "Checkout"                                         # makes checkout (checkout-2 if taken)
superglass add-shape checkout --concept service --label Orders    # change it
superglass add-shape checkout --concept database --label "Orders DB"
superglass connect checkout Orders "Orders DB" --label SQL
superglass outline checkout                                       # read it, as text
superglass export checkout --out checkout.svg                     # export it: the ending names the format
```

`superglass apply <diagram> <file>` makes many changes in one step, from a JSON list of
[operations](docs/api.md#operations); `superglass new <name> --from-ops <file>` makes a diagram from one.

- **Where the commands work.** A diagram named by its id is in the app's workspace while the app runs, and
  in `./diagrams` of the current folder when no server runs: a folder that changes with an agent's shell.
  For one place, run the server with no window, `superglass start --no-open`: every command and the MCP
  server then work on its workspace, from any folder. `--dir <folder>` names another folder and a path
  (`./checkout.superglass.json`) one file: both are read and written directly, whether the app runs or not.
- **The MCP server.** `npx superglass mcp --config`, typed in this repository's folder, prints the entry for
  an MCP client's configuration (for Claude Code, `.mcp.json` in a project's folder). Its tools list,
  create, read, change, lay out, check and export diagrams and run them as factories; with Chromium added,
  `screenshot_diagram` returns the picture, so a model sees what it drew. It draws into the running app;
  with none running it starts a server of its own, which keeps its diagrams in `./diagrams` of the folder
  its client starts it in and stops with it.
- **The skill.** `npx superglass skill install`, typed in the same folder, copies a skill to where Claude
  Code looks for skills (`--target` names another agent or a folder): when and how to use Superglass, with
  the MCP tools where an agent has them and the command line otherwise.

## What it does on your computer

- **It listens** on `127.0.0.1:4317`. Who can reach it? Only programs and pages of this computer. Nothing
  asks who a person is: whoever runs a program here can read and change every diagram, start your agent on
  your login and make the server download a diagram from the web. Do not open its port to a network.
- **It writes** into the workspace folder, the system's temporary folder (a log, and a working folder for
  each chat) and your browser's storage. A command also writes what you ask it for: an export, the skill.
- **It starts**, as your own user, the server, your browser, your agent programs and, for pictures, Chromium
  with no window. An `agent.json` in the workspace can name another program: keep that folder yours.
- **It calls outside** nothing by itself. What goes out goes where you point it, such as dictation to a
  speech program of your own, the live feed to an address you type, or your agent to its own service.
- **No telemetry**: no analytics, no crash reports, no check for updates.

The whole list, and how to report a security fault: [SECURITY.md](SECURITY.md), in the repository.

## Read more

- [Running Superglass](docs/running.md): checking, updating and removing it, the agents of the chat
- [The command line](docs/cli.md), [the MCP server](docs/mcp.md), [the HTTP API](docs/api.md)
- [The chat with an agent](docs/agent.md), [extensions](docs/extensions.md)
- [What each version brought](docs/changelog.md): the commands, the API and the file format may still change
- In the repository: [every page of the docs](docs/README.md),
  [how to report a fault or send a change](CONTRIBUTING.md)

## Licence

MIT: see [LICENSE](LICENSE). The AWS Architecture Icons under `src/art/official/aws/`, in the repository,
are AWS's and are not under the MIT licence: see the notice in that folder. A few things in the repository
are other people's work and keep their own terms: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) names
them and carries their licences. The names of products in the app and on its pages are their owners'
trademarks, used to name what a diagram shows; Superglass is not endorsed by any of them.
