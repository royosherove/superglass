# Changelog

## Unreleased

- Draw a software factory in the words of the Open Factory Spec: the new pack "Open Factory Spec" has twelve
  shapes, such as "Blueprint stage", "Human gate", "Foreman", "Factory worker" and "Scorer". Find them in the
  Library under the pack's name, on the left bar, or after "/" by name.
- `superglass new --from-open-factory <folder> --dry-run` says what a factory folder written in the Open
  Factory Spec holds: its workers by name, how many automations, runners, webhooks, skills, scorers and
  benchmarks, and what it does not read. It goes by the names and sizes of the files alone: no file is
  opened and no link is followed. A factory folder cannot be drawn yet. See
  [open-factory.md](open-factory.md).
- The command line prints an invisible character of a diagram's text as an escape such as `\u202e`, in every
  answer, warning and error. A character that turns the direction of a line, a character of no width or a
  terminal control code in a label, a name or a fact can no longer change what you read in your terminal.
  Before, `superglass check`, `scenarios`, `layout`, `scaffold` and some warnings printed such characters as
  they came.
- The list "On the left bar" shows each pack's picture before its name, as the bar shows it, so you can find
  the pack whose icon you want to take off the bar. "Reset" beside "Untick all" puts the bar back as it began.
  AWS, Basic shapes and the Library never leave the bar.
- In the simple UI, "Shape…" lists shapes by pack, as the Library does: "Kiro", "C4 model" and "Abstract
  bindings" have their own names in its list. Choosing "By category" in the Library groups the list by
  category too.
- You can choose which packs of shapes the left bar shows. In the Library, with "By pack" chosen,
  "Show on left bar…" under the names of the packs opens a list with a tick for each pack. Tick "Flow" or
  "Architecture" to put it on the bar too. A pack without a tick only leaves the bar: its shapes stay in the
  Library, in every search and in every diagram. A pack that ships later starts on the bar. Your browser
  keeps the choice.
- With "By pack" chosen, hover over a pack's name to read what the pack is and how many shapes it has: in
  the Library, and in the list that its icon on the left bar opens. Hovering over the icon itself says what
  the pack is too. "By pack" and "By category" say on hover that they group the shapes in the Library and
  on the left bar. The icon of "C4 model" on the left bar is marked "C4", except in the icon set "Classic
  shapes".
- A pack's page, `builtin/<pack>/README.md`, now says when to use the pack and how its shapes go together:
  what comes first, what goes inside what and which of two similar shapes to take. Where another pack fits
  better, the page names it.
- Every icon set has a page: `builtin/<set>/README.md` says what the set looks like, how to switch a diagram
  to it and how many shapes it draws. `builtin/README.md`, "The packs", lists the sets after the packs. What
  the outlines, colours and signs of Notation, Schematic and Slate mean is now in `builtin/<set>/GRAMMAR.md`.
- The left bar has one icon for each pack of shapes except "Flow" and "Architecture": find those two in the
  Library. "Kiro" and "Strands" come after "Harnesses"; "C4 model" and "Abstract bindings" come last.
  Choosing "By category" in the Library groups the bar by category too. In the Library the packs are listed
  from A to Z.
- Every pack of shapes has a page: `builtin/<pack>/README.md` says what the pack is and, shape by shape, what
  it means, its id, its outline and the other words it is found by. `builtin/README.md`, "The packs", lists
  them.
- The Library groups shapes by pack. Each pack, such as "Kiro", "C4 model" and "Abstract bindings", has its
  own section, and typing its name in the search field lists its shapes. To group them by category instead,
  choose "By category" beside the search field. Your browser keeps the choice.
- New example: "Where a bike share runs". A C4 deployment diagram that goes with "A bike share in three
  levels": each of its containers in the node that runs it. Find it in "Browse examples" under "C4".
- New example: "A bike share in three levels". A C4 model of a city's bike share: the system context, then
  the containers in the diagram inside the system, then the components inside one container. Find it in
  "Browse examples" under "C4".
- New example: "Threats to a rider's app, and the fixes". Four threats to a bike share's app and docks as
  they were found, and the same drawing once they are fixed. Find it in "Browse examples" under "Security".
- C4 shapes for boundaries and deployment: a boundary and a deployment node, which hold other shapes, and an
  infrastructure node. Press `/` and type `c4`. In "AI factory", select C4 shapes and choose "Put in…" to
  draw a "System boundary" or a "Deployment node" round them.
- Two more C4 shapes: a database and a message queue.
- A slot (a shape from "Abstract bindings") has a new part, "What it needs". Add a need by its name, such as
  "Egress cost"; say how many products may fill the slot; at a gate, say who decides.
- "Browse examples" has a search. Just type: the letters go to the field "Search examples", and the tabs give
  way to the examples that match, with their count. It looks through every tab: an example's name, its
  description, its kind and the names of the shapes in its drawing. Enter opens the first match; Esc clears
  the search and brings the tabs back.
- New shapes for a software factory: seven stations, five gates, a card "Factory definition" and a "Slot".
  Press `/` and type `abstract`. Typing `intake` now leads to the Intake station; before, it led to the
  Triage agent.
- "Simple UI", pressed for the first time while a drawing shows one of its phases, now keeps that phase:
  the simple UI opens in "AI factory", in the view "Phases", with the phases' window. Before, it opened on the
  plain diagram ("Basic") and showed every phase at once.
- New example: "A release, rolled out in steps". A new version takes over from the old one in four phases.
  Find it in "Browse examples" under "Operations".
- "Browse examples" now has a tab for each kind of example. It opens on "Start here", which shows one example
  from each of several kinds and "Blank diagram"; "Patterns" is the last tab. The arrow keys move between the
  cards of one tab: press Shift+Tab to reach the tabs, then Left or Right.
- The example "Ticket to pull request in three phases" now opens in the view "Phases" on its first phase,
  "Today", and a message says so. Its card in "Browse examples" says "3 phases" first. The next drawing
  with no phases opens in the interface and the view you came from.
- New command `superglass describe <folder>`: the chat's agent reads the folder and draws its architecture as
  a new diagram. `--out <file>` also writes the diagram to a file you name. The app must be running. Not tried
  with a real agent.
- The chat's "Folder" row has a "Describe repo" button. It writes a request for a new diagram of the folder's
  architecture into the message box. Nothing is sent until you press Enter.
- New shapes for the C4 model: a person, a software system, an external system, a container and a component.
  Press `/` and type `c4`. They stay plain shapes in every icon set.
- A pack of your own may be in a folder named like one of Superglass's own packs (`kiro`, `c4`), and a shape's
  file may be named like one of its shapes (`agent.json`). The folder and the file are read now, and
  Superglass's own packs and shapes stay as they are.
- When an agent or a script names a shape of a pack of your own (`x-hello.router`), the answer now says what
  that id is and what to do instead. Such a shape is still added in the app only.
- Two packs of your own with the same name are told apart: each shows its folder after the name, as in
  `Valve · Twin pack (twin-a)`.
- Two packs of your own with the same name are also told apart when their folders have long names: a folder
  name of more than 40 characters shows its beginning and its end, as in
  `icons-of-my-team-fo…warehouse-floor-east`.
- A drawing that holds shapes of a missing pack now says where that pack goes (`packs/c4`).
- A drawing that uses a shape which its pack no longer has now says so, for example after you copy a newer
  version of the pack over the old one. A drawing also says when a pack it uses is there but cannot be read,
  and "My shapes…" shows why.
- "Zoom to 100%" (the keys 0 and Ctrl+0, or Cmd+0 on a Mac) now ends at 100% even when you press it while
  the view is still moving, for example right after "Zoom to fit". So does a zoom to a percent that a script
  or an agent asks for: it ends at that percent.
- In 3D, the zoom read-out shows the zoom that the view comes to rest at. Before, it could stop a little short
  on a busy computer: 95% after "Zoom to 100%", for example.
- When the workspace refuses to save a diagram, the app shows the workspace's own message: which files to
  rename, or which limit to raise.
- A message that a diagram could not be saved to the workspace goes away once the diagram is saved there.
- An export, `superglass new --file` and `superglass describe --out` refuse a path that would give a diagram a
  second file in its folder. The answer names the file that is there.
- `superglass start` no longer prints the whole report of `superglass doctor` under its own lines: it prints
  only what is missing or not known, then who can reach the app. Its line `Workspace` now says how many
  diagrams the folder holds. `superglass doctor` prints the whole report.
- `superglass doctor --try-agent` is gone: the flag never asked an agent anything, and typing it now ends
  with a usage error (exit 2).
- A picture, PDF, video or 3D-model export that the command line draws without a running server now works in
  an empty folder of its own in the system's temporary folder, and removes it when the export ends;
  `superglass screenshot` and a PowerPoint with a picture of the view do the same. Before, each used a folder
  with a fixed name there, which another user of the same computer could have prepared.
- The server that `superglass export` or `superglass screenshot` starts for one export no longer offers the
  agent chat. Before, another program on this computer could have started your agent through it.
- Where the app runs on another computer than the MCP server, an export with no path now goes into a folder
  that the MCP server makes for itself in the system's temporary folder, and the answer names the whole path.
  A relative path of an import is refused there: give the file's whole path. Before, both used a folder with
  a fixed name, which another user of the same computer could have prepared.
- The log of `superglass start` is now a new file at every start that only your user can read. Before,
  another user of the same computer might have been able to read it, and `start` wrote into a file or a link
  that already had the log's name.

### If you used the app under its earlier name

The app is named Superglass now. Nothing of yours is renamed: files, folders and settings made under the
earlier name are still read, and stay where they are.

- **Command**: in the Superglass folder, type `npx superglass start`. The earlier command still runs, and says
  the new one.
- **A clone**: after `git pull`, run `npm install` and `npm run build` again. If you ran `npm link` before the
  name changed, run `npm uninstall -g` with the earlier command's name, then `npm link`. Until then the new
  command works only in the Superglass folder.
- **A release** made before the name changed has the earlier launcher. Unpack a new one, and in the new folder
  type `./superglass stop`, then `./superglass start`.
- **Diagrams**: a new file ends in `.superglass.json`. A file that ends in `.arch3d.json` is listed, opened
  and saved under its own name.
- **Workspace**: `start` uses `superglass-diagrams` in your home folder. If only `arch3d-diagrams` is there,
  `start` opens it and makes no second folder.
- **Environment variables** are named `SUPERGLASS_PORT`, `SUPERGLASS_AGENT_CONFIG` and so on. The earlier
  names (`ARCH3D_PORT`, `ARCH3D_AGENT_CONFIG` and so on) still work when the new name is not set.
- **Browser**: the drawing you are working on, the recent diagrams and your settings stay where they are. A
  browser whose local storage already holds keys that begin `arch3d.` keeps using them, and a browser that
  kept nothing gets keys that begin `superglass.`. If one browser holds both, the app uses the new keys and
  lists the drawings kept under the earlier keys in File, Recent diagrams.
- **MCP**: `superglass mcp --config`, the skill's `LOCAL.md` and the dialog "Connect your own agent" give the
  entry under `mcpServers.superglass`. An entry under `mcpServers.arch3d` is the same server and works as it
  is: add no second one. The chat names its tools `mcp__superglass__<tool>`: if your agent's own settings hold
  a rule or a hook for the chat's tools, write it for these names. A recipe in your `agent.json` that names
  tools `mcp__arch3d__<tool>` keeps working. For one that names no tool, the file `{mcpConfig}` holds the
  server under `mcpServers.superglass`.
- **Agent skill**: it is in `skills/superglass`, and `npx superglass skill install` puts it in
  `~/.claude/skills/superglass`. A copy in `~/.claude/skills/arch3d` says the earlier name until you install
  the skill again. Without `--force` the command stops and names that folder; with `--force` it renames the
  folder, overwrites the skill's files in it and deletes nothing. A link that you made to `skills/arch3d` in
  the repository stops working after `git pull`: make it again (`npx superglass skill path` prints the
  folder).
- **Starter repositories**: a new one has `.superglass-starter.json` and `docs/drawing.superglass.json`. One
  made earlier keeps `.arch3d-starter.json` and `docs/drawing.arch3d.json` when `superglass scaffold --force`
  writes it again.
- **The app's address**: `superglass start` writes it to `.superglass-started.json` in the workspace, and also
  to `.arch3d-started.json`, where an older copy of the app looks for it. The app reads either file.
- **Saved runs**: a run's file ends in `.superglass-run.json`. A file that ends in `.arch3d-run.json` is
  treated the same way: the app goes by what is in the file, not by its name. If you save an earlier run
  again, the app offers the new name, so you get a second file next to the earlier one.
- **Packs**: a pack's small file is named `superglass-pack.json`. A pack with `arch3d-pack.json` still works.
- **Extensions**: a new file ends in `.superglass-ext.json`. A file that ends in `.arch3d-ext.json` is listed,
  changed and taken out under its own name.
- **Traces**: a trace says where a span belongs with `superglass.shape` (and `superglass.why`,
  `superglass.cost`, `superglass:none`), and a script reaches the page through `window.superglass.flow`. The
  earlier spellings (`arch3d.shape` and its like, `window.arch3d.flow`) still work: a collector or a
  bookmarklet of yours needs no change.
- **Scripts in the browser**: a script drives the app through `window.__app`. `window.__arch3d` still works:
  it is the same object.
- **The example "AgentCore agent with a gateway (AWS)"**: a drawing kept from it stands for a stack that was
  named after the earlier command, so the recorded request no longer reaches three of its shapes. Make the
  drawing again from the example.
- **Temporary folder**: the app now names what it makes in your system's temporary folder with the new word:
  the log of `start` is `superglass-serve-<time>.log`, the chats' working folder `superglass-chats-…`, and an
  export through the MCP server falls back to a folder of its own, `superglass-exports-…`. A folder
  `arch3d-chats-…` that is still there when no server runs may hold pictures that you sent to an agent and
  files that the agent wrote there, and it is yours to delete. Where the workspace is not on the computer of
  the MCP process, a relative path of an import is no longer read from the temporary folder: give the file's
  whole path.
- **An older copy of the app**: a copy made before the name changed lists only diagrams and extensions with
  the earlier endings. Do not run such a copy on the same workspace: it can empty what "Put back" would bring
  back for an extension that it does not list. Do not run an older copy of the app that already has the new
  name in a browser that a newer copy has used: it can say that a drawing's pictures are missing and then
  keep the drawing without them.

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
