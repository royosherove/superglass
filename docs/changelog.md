# Changelog

## Unreleased

- The app is named Superglass now. In the repository's folder its command is typed `npx superglass start`
  and its like. The command of the earlier name still runs, and says the new one.
- After `git pull` in a clone: `npm install` and `npm run build` again. If you ran `npm link` before the name
  changed, lay the link again: `npm uninstall -g` with the old command's name, then `npm link`. Until then
  the new command is found in the repository's folder alone (`npx superglass start`).
- A release made before the name changed has the old launcher. Unpack a new one, and in the new folder type
  `./superglass stop`, then `./superglass start`.
- Nothing of yours is renamed: a diagram's file (`.arch3d.json`), the workspace (`arch3d-diagrams`) and the
  variables (`ARCH3D_PORT` and its like) stay as they are.
- Files, folders and settings made under the earlier name are still read, and stay where they lie.
- A new diagram's file ends `.superglass.json`. A file that ends `.arch3d.json` is listed, opened and saved
  under its own name. Where a workspace holds one diagram under both endings, the app names both files and
  changes neither until you rename one. A copy of the app made before the name changed lists `.arch3d.json`
  files alone.
- Environment variables are now named `SUPERGLASS_PORT`, `SUPERGLASS_AGENT_CONFIG` and so on. The earlier
  names (`ARCH3D_PORT`, `ARCH3D_AGENT_CONFIG` and so on) still work when the new name is not set. If both are
  set to different values, the new one is used, and `serve` and `start` say so in one line. A copy of the app
  from before the name change reads only the earlier names.
- The workspace of `npx superglass start` is `superglass-diagrams` in your home. Where `arch3d-diagrams` is
  there and the new folder is not, `start` opens that one and makes no folder beside it; where both are
  there, it opens the new one and says how many diagrams the other holds. To rename the folder yourself:

  ```sh
  npx superglass stop
  mv ~/arch3d-diagrams ~/superglass-diagrams
  npx superglass start
  ```
- A drawing kept from the example "AgentCore agent with a gateway (AWS)" stands for a stack that was named
  after the old command: the recorded request no longer reaches three of its shapes. Make it anew from the
  example.
- Where the workspace refuses to save a diagram, the app says the workspace's own sentence: which files to
  rename, or which limit to raise.
- A message that a diagram could not be saved to the workspace goes by itself once the diagram is saved
  there.
- An export, `superglass new --file` and `superglass describe --out` are refused a path that would give a
  diagram a second file in its folder: the answer names the file that is there.
- "Zoom to 100%" (the keys 0 and Cmd+0) ends at 100% also when it is pressed while the view still moves,
  right after "Zoom to fit" for one. So does a zoom to a percent that a script or an agent asks for. Before,
  such a zoom ended beside the percent asked.
- In 3D the zoom read-out shows the zoom that the view comes to rest at. Before, it could stop a little
  short of it when the computer was busy: 95% after "Zoom to 100%", for one.
- `superglass mcp --config`, the skill's `LOCAL.md` and the dialog "Connect your own agent" give the MCP entry
  under `mcpServers.superglass`. An entry under `mcpServers.arch3d` is this same server and works as it is:
  add no second one. The chat in the app names its tools `mcp__superglass__<tool>`: where your agent's own
  settings hold a rule or a hook for the chat's tools, write it for these names. A recipe of yours in
  `agent.json` that names tools `mcp__arch3d__<tool>` goes on working; one that names no tool gets its file
  under `mcpServers.superglass`.
- A new starter repository has `.superglass-starter.json` and `docs/drawing.superglass.json`. One made
  earlier keeps `.arch3d-starter.json` and `docs/drawing.arch3d.json` when `superglass scaffold --force`
  writes it again.
- The agent skill is now in `skills/superglass`, and `npx superglass skill install` puts it in
  `~/.claude/skills/superglass`. If you have a copy in `~/.claude/skills/arch3d`, the command stops and
  names that folder; with `--force` it renames the folder, overwrites the skill's files in it and deletes
  nothing. A copy of the agent's skill says the old name until it is installed again:
  `npx superglass skill install --force`. A link that you made to `skills/arch3d` in the repository stops
  working after `git pull`: make it again (`npx superglass skill path` prints the folder).
- `superglass start` now writes the app's address to `.superglass-started.json` in the workspace, and also to
  `.arch3d-started.json`, where an older copy of the app looks for it. The app reads either file.
- A saved run file now ends in `.superglass-run.json`. The app treats files that end in `.arch3d-run.json` the
  same way: it goes by what is in the file, not by its name. If you save a run again that you saved before
  this change, the app offers the new name, so you get a second file next to the earlier one.
- What the app keeps in your browser (the drawing you are working on, the recent diagrams, your settings)
  stays where it is. A browser whose local storage already holds keys that begin `arch3d.` keeps using them,
  and a browser that kept nothing gets keys that begin `superglass.`. If one browser holds both, the app uses
  the new keys and lists the drawings kept under the earlier keys among the recent diagrams (File, Recent
  diagrams). Do not run an older copy of the app that already has the new name in a browser that a newer
  copy has used: it can say that a drawing's pictures are missing and then keep the drawing without them.
- A trace says where a span belongs with `superglass.shape` now (and `superglass.why`, `superglass.cost`,
  `superglass:none`), and a script reaches the page through `window.superglass.flow`. The earlier spellings
  (`arch3d.shape` and its like, `window.arch3d.flow`) still work: a collector or a bookmarklet of yours needs
  no change.
- A pack's small file is now named `superglass-pack.json`. A pack with `arch3d-pack.json` still works. If a
  pack has both files, the new one is read. A copy of the app from before the name changed reads only
  `arch3d-pack.json`: there, a pack that has only the new file is listed under its folder's name, without its
  icons and shapes.
- A new extension's file ends `.superglass-ext.json`. A file that ends `.arch3d-ext.json` still works: it is
  listed, changed and taken out under its own name. If `extensions/` holds one id under both endings, File,
  Extensions names both files, and the app reads neither until one is moved out or renamed. A copy of the app
  from before the name changed lists only `.arch3d-ext.json` files. Do not run such a copy on the same
  workspace: it can empty what "Put back" would bring back for an extension that it does not list.
- A script drives the app in the browser through `window.__app`. `window.__arch3d` still works: it is the
  same object.
- The chat's row "Folder" has a button, "Describe repo": it writes a request for a new diagram of the folder's
  architecture into the message box. Nothing is sent until you press Enter.
- New command `superglass describe <folder>`: the chat's agent reads the folder and draws its architecture as
  a new diagram, and `--out <file>` also writes it to a file you name. The app must be running. Not tried with
  a real agent.

## 0.1.0

Superglass draws software architecture as you would on a whiteboard, and lets you walk around the drawing in
3D. A drawing is also a factory that runs: you tell one piece of work as a story, simulate a day of load,
and see where work waits. It runs on your own computer.

### The app in your browser

- Shapes and connectors on layers, flat like a whiteboard or in 3D. The backtick key switches between the
  two.
- Finished examples to open and look at, and tutorials that teach the app in small tasks on a practice
  drawing.
- Every command is found by its name: Ctrl+K, or Cmd+K on a Mac.
- A drawing can name its phases, and show itself as it is today and as it will be. It keeps the decisions
  that were made about it.
- From a drawing: a design document, a starter repository, and a business case on one page.
- A recorded run, read from a trace file, and live events, among them events from AWS, are shown on the
  drawing.
- Exports: SVG, PowerPoint and JSON; with Chromium added, also PNG, PDF, videos and 3D models.
- A simpler interface, "Simple UI", is still being built.

### The server on your own computer

- A small server serves the page and keeps your diagrams. It answers this computer alone.
- One file a diagram, in one folder, the workspace. Copy it and back it up like any other file.
- No telemetry: no analytics, no crash reports, no check for updates.
- Nothing is published on npm: the app runs from this repository, or from a release made in it.

### An agent, the API, the MCP server and the command line

- A chat with a coding agent of your own, which draws in the diagram you have open. It is optional. The
  app knows Claude Code, Kiro CLI, Codex CLI and Gemini CLI; only Claude Code is tried with whole
  conversations.
- The API: everything the app does to a diagram, over HTTP. See [api.md](api.md).
- The MCP server: tools for an agent to create, read, change and export diagrams. See [mcp.md](mcp.md).
- The command line: the `superglass` command. See [cli.md](cli.md).

### Shapes and icons

- A pack is a folder of `.svg` files that you copy into the workspace. It brings icons, and may bring
  shapes, one small file a shape. A pack is data, never code.
- Extensions add views and icon sets to the app itself. See [extensions.md](extensions.md).
