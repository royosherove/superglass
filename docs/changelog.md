# Changelog

## Unreleased

- In the entity relationship pack, a column laid inside a table is selected on its own, and a table that
  moves takes its columns along.
- A pack of shapes for UML diagrams is in `examples/extra-shapes/uml`: classes with their members,
  interfaces, packages, components, nodes, actors, use cases, states, lifelines, notes and a frame for alt,
  opt and loop. A member laid inside a class is selected on its own and moves with its class. Inheritance is
  an arrow with the word "extends" on it. After `/`, type `uml` and a shape's name. Check it and copy it
  as the entity relationship pack below.
- A shape with many loops can be dragged without the picture stalling.
- On Windows and Linux, a shortcut that ends in Enter or Backspace is written with the word, as the keyboard
  says it: Alt+Enter for Full screen, Backspace for Delete. On a Mac the signs ⏎ and ⌫ stay.
- Loops at one shape make room for each other in the 2D view. Loops from one shape in one direction lie
  inside each other, and the one whose end is further away is the bigger. Loops in several directions get
  thinner before they touch; where even the thinnest does not fit, it lies over its neighbour. A loop's
  line now starts and ends at the outlines of its two shapes and leaves a gap at the name under them.
- On a Mac, the shortcuts sheet, the hints and the welcome card name the Option key ("Option-drag duplicates");
  on Windows and Linux they name Alt. The status line under "show only" shows the key of Show everything as
  the View menu does: Alt+Shift+Q on Windows and Linux.
- A shape that is deleted takes its loops with it, and the Undo that brings back the shape brings back its
  loops. Until loops travel with their shapes, a loop is also removed when one of its shapes goes to another
  diagram (Wrap, Unwrap, or a move into a shape's diagram); Undo brings it back with the shape.
- The list of packs says why a pack's shapes were left without telling you to rename its folder. A folder in
  `packs/` whose name is too long, or is one that Windows keeps for a device, no longer counts toward the 20
  packs a workspace reads. A pack's card also warns about look-alike letters when a letter is written as a
  plain letter and a separate accent.
- The API refuses a picture, a script or a frame that a web page not served from this computer loads from it,
  as it already refused that page's calls. A link to the API that you press on such a page is answered, and so
  is every program.
- On Windows, a command that opens the app (`superglass start`, `superglass open`) opens the browser only for
  an address without `|`, `<`, `>`, `^` or `"`, and with `%` only before two hexadecimal digits. Any other
  address is printed for you to open yourself. Every address the app makes itself still opens.
- The pages under `docs/` now give each keyboard shortcut for both keyboards the first time it appears on a
  page: the Windows and Linux keys first, then the Mac keys in brackets, as in Ctrl+J (Cmd+J on a Mac). Nothing
  changes in the app.
- In a shape's Options, Ctrl+Y now redoes a change that Undo took back, as Ctrl+Shift+Z does (Cmd+Y and
  Shift+Cmd+Z on a Mac). In a text field the key stays the field's own.
- `superglass pack check <folder> --page` prints a README for a pack of shapes, made from the pack's own
  files: what it is about, a table of its shapes and how to open its example drawing.
- A pack of shapes for entity relationship diagrams is in `examples/extra-shapes/er`: entities, attributes,
  relationships, a table with its columns, and five marks for one and many. `superglass pack check
  examples/extra-shapes/er` prints its card. Copy the folder into `packs/` of your workspace and its shapes are
  in the list after `/`, its marks in Insert > My shapes.
- A diagram file can hold loops. A loop is a line that goes from one shape out to another and back; it is
  a thing of its own, not a connector. Loops are kept under `loops`, beside `edges`: each has a `home`
  (the shape it starts from), an `end` (another shape of the same diagram) and a `color`. A diagram keeps
  up to 2,000 loops and a file up to 20,000 in all. The 2D view draws a loop as an ellipse between its
  two shapes, with one arrowhead on the way out and one on the way back. You cannot make a loop by hand
  yet: only a file brings one. Not carried yet: the 3D view and the exports leave loops out, copy and
  paste leave them out, wrapping shapes into a diagram drops the loops between them, and the outline that
  agents read does not mention them. A copy of the app from before this change opens such a file, says it
  ignored "loops", and leaves them out the next time it saves: reload any tab that was open before you
  updated.
- On Windows and Linux, Redo now shows Ctrl+Y, the key most Windows programs use, in the Edit menu and on the
  sheet of keyboard shortcuts. Ctrl+Shift+Z still redoes too, and nothing changes on a Mac, where Shift+Cmd+Z is
  shown and Cmd+Y also works.
- Saved files and the server now use the new name inside. A saved diagram begins
  `"format": "superglass"` (a run, a pack and an extension likewise), `/api/health` answers
  `"name": "superglass"`, and the headers are `X-Superglass-Client`, `X-Superglass-Revision` and
  `X-Superglass-Renderer`. Nothing you have stops working: a file that says the earlier word inside still
  opens and gets the new word the next time it is saved, and the earlier headers are still read and
  still sent. Superglass 0.1.0 and 0.2.0 open the new files and find the new server. A script of your own
  that looks for `"name": "arch3d"` in the health answer, or for `"format": "arch3d"` in a file, should
  look for the new word as well: a file saved earlier keeps `"format": "arch3d"` until it is saved again.
- `superglass stop` signals a process only where the app names a whole number over 1 as its process. The
  note that `start` leaves in a workspace is read only where it is a file of its own of at most 4 kB (a link
  is passed over), and a note that names `localhost`, `[::1]` or `127.x.x.x` is followed also on a system that
  cannot list its network cards.
- `superglass export` without `--out` does not write a Markdown file under a name that agent programs read
  as their instructions, such as `CLAUDE.md` or `AGENTS.md`. The file is named after the diagram, so this
  meets a diagram named Agents, Agent, Claude, Gemini or Skill, for example: name the file yourself with
  `--out`.
- `export_diagram` of the MCP server does not write a Markdown export to a file that agent programs read as
  their instructions, such as `CLAUDE.md` or `AGENTS.md`, or into or below a folder whose name begins with a
  dot. The path is judged as it would be written, so a path of `..` is judged too, and a path through a link
  is refused. Give another name or folder.
- A connector from a shape to itself is no longer called a loop. Its button reads "Logic", and its
  commands read "Logic: while … is true", "Logic: calls itself", "Logic: nothing said" and "Connect this
  shape to itself". Typing "loop" still lists them, below the shapes with "loop" in their names; type
  "logic" to get them first. For scripts and agents: `connect` from a shape to
  itself now answers `Connected "Tests" to itself (e7).` where it ended `: a loop.`, and the other
  answers say "connector" where they said "loop". Files, ids and options do not change.
- On Windows, shortcuts with Ctrl+Alt (such as Ctrl+Alt+N for a new diagram or Ctrl+Alt+Period for the next part
  of the window) now work on keyboards where Ctrl+Alt with that key types a character, such as Polish, Czech,
  German and US-International. On the drawing AltGr with such a key runs the same shortcut, on Linux too; in a
  text field it still types, and nothing changes on a Mac.
- In the 3D view, rest the pointer on a shape that holds a diagram: a small 3D model of that diagram now
  stands next to the shape. Click the model to open the diagram; a click on the shape still selects it.
  The model goes when the pointer leaves both. It stays away while you present and while a run plays.
  The small mark on the shape and Ctrl+Enter (Cmd+Enter) open the diagram too.
- New command: `superglass pack check <folder>` prints what a pack of shapes holds and says whether
  Superglass takes it. It installs nothing and writes nothing. A pack's `superglass-pack.json` can now
  name its `author`, its `license` and up to six `samples`, the shapes the command prints as examples; an
  earlier Superglass ignores the three and says so. A pack in a folder named like a Windows device
  (`aux`, `con`), or a pack named Superglass, is no longer taken: the list of packs says why. A folder
  that brings no shape and no picture is no longer taken as a pack.
- In the classic interface the name Superglass now stands beside the mark at the top left in any window
  from 1,280 px wide (it used to need about 1,800). To make the room, Agent chat, Play the story and
  Export show only their icons in a window narrower than 1,468 px; hover one to read its name.
- On Windows and Linux you can type characters that need AltGr (such as `[`, `<` or `ć` on German, Czech and
  Polish keyboards) in every text field: the chat, a shape's name, dialogs and the command list. Alt+Left and
  Alt+Right in a text field no longer make the browser leave the diagram; nothing changes on a Mac.
- New shortcuts: Alt+U (Option+U on a Mac) hides and shows the layer sheets, Alt+X (Option+X) opens the
  Layers panel and Alt+C (Option+C) the Properties panel; press the same key again to close the panel.
  Tips and menus show each key the way your computer has it; from a text field, press Esc first.
- Pasted text that begins with many comments (`<!-- -->`) is told from an SVG picture at once. Text with words
  between two comments before the `<svg>` is pasted as text, no longer as a picture.
- A command that finds the running app by the note `start` left in the workspace follows the note only to an
  address of this computer. For an app on another computer, name it with `--server`.
- In the simple UI, double-click a shape to open its options. Return still opens its name for typing. The
  mark on a shape that holds a diagram inside is larger and easier to press.
- The name that `superglass --help` and `superglass start` draw in a terminal is larger: bold letters with a
  shadow, standing on three sheets. `superglass version` now shows it too. A terminal under 73 columns wide
  gets the earlier, smaller drawing; a pipe, a script and `--json` get what they got before.
- The command palette is faster as you type: it lists the same commands in the same order, with less
  waiting at each key.
- When an agent works in another diagram, for example the new one that `superglass describe` draws, the
  sign over the diagram says where: Agent at work in "shop architecture". Press the sign, then "Open the
  diagram", to go there. Nothing opens by itself.
- Press the "Agent at work" sign over the diagram to see the last three things the agent did, updated as
  it works; press again to hide them. For an agent started by `superglass describe` they are shown without
  a press, until you hide them. Press "Agent did not finish" to see why. New command: "Show what the agent
  is doing".
- A new example on the tab "Security": "Threats to a rider's app, in layers". It opens in 3D on two layers:
  the bike share below, and above it the four threats, each pointing down at what it strikes. "Next phase"
  shows the four fixes instead.
- The example "Delivery workflow in layers" now opens in 3D, with its three layers one above the other:
  the people, the workflow and the AI agents. Its flat twin, "Delivery workflow", opens in the flat 2D view.
  Find both in "Browse examples" under "Process".
- In the examples "Where a bike share runs" and "A bike share in layers" (File, "Browse examples", the
  tab "C4"), every container now opens the same diagram as in "A bike share in three levels" (Ctrl+Enter
  or Cmd+Enter, or click the small mark). "Where a bike share runs" also shows Payments, on a server of
  its own.
- The "Agent at work" sign over the diagram now also shows for an agent that this tab did not start: one
  started by `superglass describe`, or one you started in another tab. It is still there after you reload
  the page, with the right time. For programs: the diagram and workspace event streams send a new `agents`
  event that lists the chats whose agent is working now (see "Events" in docs/api.md).
- In the example "A bike share in three levels" (File, "Browse examples", the tab "C4"), the Rider, the
  Mechanic, the payment provider and the map service now open too (Ctrl+Enter or Cmd+Enter, or click the
  small mark). A person shows one task, step by step. An outside system shows the parts of it that the
  bike share calls. Rentals also has a new component, Fleet, and the database a new table, Repairs.
- `superglass describe` now shows what the agent is doing while you wait. In a terminal it prints a line
  for each step the agent takes, with the time since the start (`  0:07  Read package.json`), and
  `Still working` after every 30 seconds without one. The list stops after 300 steps. A script or a pipe
  sees no change: the lines go to standard error, and only when that is a terminal.
- While the agent works on the open diagram, a small sign at the bottom right of the diagram says "Agent at
  work" and counts the time, even when the Agent tab is hidden. It goes away four seconds after the agent is
  done; if the agent fails, "Agent did not finish" stays until you press it or open the chat.
- A diagram inside a box opens larger. The small labels beside it, which say where each line comes from and
  goes to, now show the first line of the other shape's text and of the line's text. Rest the pointer on a
  label to read all of it.
- Every container in the example "A bike share in three levels" (File, "Browse examples", the tab "C4") now
  opens, not just Rentals. Select one and press Ctrl+Enter (Cmd+Enter on a Mac), or click the small mark in
  its corner. The apps and services show their components, the queue its messages and the database its
  tables. Each component also says what kind it is, like "[Component: widget]".
- A new example under "AI factories": "A factory before its products". It is a whole software factory with no
  tool chosen yet, drawn with the pack "Abstract bindings": on one layer the stations that a piece of work
  passes, from Intake to Learn, and four gates where a person or a rule decides; on the layer under it the ten
  things the stations need, as slots that name no product. Rest the pointer on a shape to read what it is and
  why the factory needs it; a slot's text ends with three questions to ask of a product.
- A new example under "AI factories": "One station, filled two ways". It opens in 3D on a design that names
  no product: a gate, two stations and the three things that the Build station needs, as slots, drawn with
  the pack "Abstract bindings" on three layers. Press "Next phase" to fill the three slots with real products,
  first as three single-purpose services, then with tools that run on a laptop. The products are examples,
  not recommendations.
- New command: `superglass version` prints the version, as `superglass --version` does. `superglass start` and
  `superglass serve` now print one line on standard error when they start: `Superglass <version>`. In a
  terminal the name is drawn in ASCII art above that line, and above `superglass --help` too. A pipe or a
  script gets the line without the art; with `--json` nothing is added.
- `superglass export` and `superglass screenshot` without `--out` no longer overwrite a file. If the name is
  taken, the command writes nothing, says so and exits with 4; use `--out <file>` to name the file yourself.
  Where a server names the file, a folder in that name is dropped, so the file stays in the current folder.
  A server's name that does not end with the format's extension, holds an invisible or control character,
  or ends with a space or a dot is refused the same way.
- The example "A bike share in three levels" (File, "Browse examples", the tab "C4") now has eight containers:
  "Payments" is a service of its own, and the rentals service asks it for each charge. Each container names
  what it is built with (React for the workshop page, C for the dock, RabbitMQ for the queue), here and in
  "Where a bike share runs". Among the components of Rentals, "Fares" works out what a ride costs.
- `superglass new --from-open-factory <folder> --dry-run` now reads a factory folder written in the Open
  Factory Spec and says what it holds: the factory's name, how many stages, gates and transitions its
  blueprint has, which worker is the foreman, its workers by name, how many automations, runners, webhooks,
  skills, scorers and benchmarks, and what it does not read. A file that the spec names and that cannot be
  read is named with the reason, the rest of the folder is still said, and the command ends with exit
  code 4. Nothing in the folder is run and no link is followed. A factory folder cannot be drawn yet, and
  it is not checked against the spec yet. See [open-factory.md](open-factory.md).
- New example: "A bike share in layers". A C4 model of a city's bike share on three layers: who uses it, the
  containers it is made of, and a dotted line from each to its machine. Find it in "Browse examples" under
  "C4"; it opens in 3D.
- A new example on the tab "Data": "When an event fails". It opens in 3D on two layers: the event pipeline
  above, and under it the dead letters where a failed event waits, the replay that puts it back on the stream
  and the person on call who is told.
- A blueprint drawn with the pack "Open Factory Spec" runs as a factory: a stage is a step that an agent does,
  the foreman and workers are agents, a human gate is a person's step, and an automation starts work. A line
  from a stage to its worker says who does the stage. The step takes the stage's time and costs the worker's
  price and tokens. A run shows that cost at the stage, not at the worker; the stage's own price and tokens
  are not charged. While the step lasts it keeps the worker busy and holds a place on the worker's runner, at
  the runner's price an hour; it waits when the runner is full. A webhook source with a line to an automation
  starts no work of its own.
- In AI factory's Build view, a new foreman, worker or stage of the pack "Open Factory Spec" gets offers
  beside it, such as "+ Worker": a runner and an automation for a foreman or a worker, a worker and a human
  gate for a stage. Basic shows no offers: select the shape and press Alt+R (Option+R on a Mac) for the same
  list, or find "Add what goes with this shape…" with Ctrl+K (Cmd+K on a Mac). While the shape's name is open
  for typing, press Enter first.
- The name of a file that you save or export no longer holds invisible characters: a zero-width space, a blank
  filler, a variation selector, a character that turns the direction of a line (that one became a space
  before). A drawing whose name shows nothing, such as blank fillers alone or a lone accent, is saved and
  exported as "Untitled diagram".
- In "What it needs", a need that is yes or no is picked as "Yes" or "No", a count is a number field, and a need
  that takes one word of a list is picked from that list. "Add a need" lists the slot's own needs first; the
  others are under "More needs", from A to Z.
- In "What it needs", an empty field says in grey how its value is written. For an amount (a time, a cost, a
  size, a rate, a share) the grey text begins with an example to type: "such as 8 h: hours one run may last".
- `superglass scaffold` leaves invisible characters out of the names of the folders and files it makes: a
  zero-width space, a blank filler or a variation selector in the name of a shape or of a diagram. Before, a
  shape named with blank fillers alone got a folder whose name showed as nothing in a file browser; now it is
  named by its concept's id, such as `reviewer-agent`, as a shape with no name is, and so is a name with no
  letter and no digit, such as a lone accent.
- Draw where a system runs on a cloud: the new pack "Cloud" has seven zones, from "Cloud account" and "Region"
  down to "Public subnet", "Private subnet" and "Security group". Find them in the Library under the pack's name
  or after "/" by name; "vpc" and "vnet" find "Virtual network". In "AI factory", select shapes and choose
  "Put in…", then "More kinds of zone", to draw one round them. The pack is not on the left bar until you tick
  it under "Show on left bar…" in the Library.
- With "By pack" chosen, click a pack's title over its shapes in the Library to read the pack's page: what
  the pack is, when to use it, how its shapes go together and what each shape means. Click a shape on the
  page to pick it up. Esc or "Back to all shapes" returns to the list where you left it. From the keyboard,
  the Right arrow on a pack's name at the left of the Library opens the page.
- `superglass catalogue --packs` lists the packs of shapes that come with Superglass and its icon sets, and
  `superglass catalogue --pack c4` prints one pack's page: what it is, when to use it and what each of its
  shapes means. The MCP tool `get_catalogue` lists the same with `packs`; with `pack` it tells an agent
  when to use a pack, how its shapes go together and how to add one with `add_shapes`. An icon set's page,
  `builtin/<set>/README.md`, now shows eight of the set's pictures, each with its shape's name on hover.

## 0.2.0

New shapes for the C4 model and for a software factory, a command that draws a project's folder, a search
through the examples, a Library grouped by pack, and four fixes for a computer that several users share.

- Breaking: `superglass doctor --try-agent` is gone. The flag never asked an agent anything. What to do:
  leave it out. Typing it now ends with a usage error (exit 2).
- Breaking: where the app runs on another computer than the MCP server, a relative path of an import is
  refused. What to do: give the file's whole path.

### Security

- A picture, PDF, video or 3D-model export that the command line draws without a running server now works in
  an empty folder of its own in the system's temporary folder, and removes it when the export ends.
  `superglass screenshot` and a PowerPoint with a picture of the view do the same. Before, each used a folder
  with a fixed name there, which another user of the same computer could have prepared.
- The server that `superglass export` or `superglass screenshot` starts for one export no longer offers the
  agent chat. Before, another program on this computer could have started your agent through it.
- Where the app runs on another computer than the MCP server, an export with no path now goes into a folder
  that the MCP server makes for itself and looks at before each export, and the answer names the whole path.
  Before, it used a folder with a fixed name, which another user of the same computer could have prepared.
- The log of `superglass start` is now a new file at every start that only your user can read. Before,
  another user of the same computer might have been able to read it, and `start` wrote into a file or a link
  that already had the log's name.
- The command line prints an invisible character of a diagram's text as an escape such as `\u202e`, in every
  answer, warning and error. A label, a name or a fact can no longer change what you read in your terminal.

### Added

- New command `superglass describe <folder>`: the chat's agent reads the folder and draws its architecture as
  a new diagram. `--out <file>` also writes the diagram to a file you name, and `--yes` skips the question
  before a file is overwritten. The app must be running. Not tried with a real agent.
- The chat's "Folder" row has a "Describe repo" button. It writes a request for a new diagram of the folder's
  architecture into the message box. Nothing is sent until you press Enter.
- Ten shapes for the C4 model: a person, a software system, an external system, a container, a component, a
  database, a message queue, an infrastructure node, and a system boundary and a deployment node, which hold
  other shapes. Press `/` and type `c4`. They stay plain shapes in every icon set.
- Fourteen shapes for a software factory, in the pack "Abstract bindings": seven stations, five gates, a card
  "Factory definition" and a "Slot". Press `/` and type `abstract`. A slot has a new part, "What it needs":
  add a need by its name, say how many products may fill the slot and, at a gate, who decides.
- Twelve shapes that draw a software factory in the words of the Open Factory Spec, in the pack "Open Factory
  Spec": among them "Blueprint stage", "Human gate", "Foreman", "Factory worker" and "Scorer". Find them in
  the Library under the pack's name, on the left bar, or after `/` by name.
- "Browse examples" has a search. Just type: it looks through every example's name, description, kind and
  the names of its shapes. Enter opens the first match; Esc clears the search.
- Four new examples: "A release, rolled out in steps" under "Operations", "Threats to a rider's app, and the
  fixes" under "Security", and "A bike share in three levels" and "Where a bike share runs" under "C4".
- The Library groups shapes by pack, and "By category" beside the search field groups them by category
  instead. The left bar has one icon for each pack, and "Show on left bar…" chooses which packs it shows.
  Hover over a pack's name or icon to read what the pack is. Your browser keeps these choices.
- Every pack of shapes and every icon set has a page: what it is, when to use it, and what each shape means.
- `superglass new --from-open-factory <folder> --dry-run` says what a factory folder written in the Open
  Factory Spec holds, by the names and sizes of its files alone. A factory folder cannot be drawn yet.
- A pack of your own may be in a folder named like one of Superglass's own packs (`kiro`, `c4`), and a
  shape's file may be named like one of its shapes (`agent.json`).

### Changed

- "Browse examples" has a tab for each kind of example and opens on "Start here". An example with phases
  opens in the view "Phases" on its first phase, and its card says its phases first.
- `superglass start` no longer prints the whole report of `superglass doctor`: it prints only what is missing
  or not known, then who can reach the app. Its line `Workspace` says how many diagrams the folder holds.
- "Simple UI", pressed for the first time while a drawing shows one of its phases, keeps that phase. In the
  simple UI, "Shape…" lists shapes by pack, as the Library does.
- Typing `intake` now leads to the Intake station; before, it led to the Triage agent.
- When an agent or a script names a shape of a pack of your own (`x-hello.router`), the answer says what that
  id is and what to do instead. Such a shape is still added in the app only.

### Fixed

- The lit row of the command list stays lit when the list changes while it is open. Before, the highlight
  could go back to the first row, and Enter ran that row.
- A message that is said a second time as the first one's time runs out stays on screen.
- "Zoom to 100%" (the keys 0 and Ctrl+0, or Cmd+0 on a Mac) ends at 100% even when you press it while the
  view is still moving. In 3D, the zoom read-out shows the zoom that the view comes to rest at.
- When the workspace refuses to save a diagram, the app shows the workspace's own message, and the message
  goes away once the diagram is saved there.
- An export, `superglass new --file` and `superglass describe --out` refuse a path that would give a diagram a
  second file in its folder. The answer names the file that is there.
- A drawing says where a missing pack goes (`packs/c4`), when its pack no longer has a shape, and when a pack
  is there but cannot be read. Two packs of your own with the same name each show their folder after the name.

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
