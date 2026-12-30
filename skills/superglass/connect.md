# Superglass with a running app

Read this when a person has Superglass open in a browser and wants you to work in **the diagram they are looking
at**: they pasted a prompt from the app (the plug on its top bar opens "Connect your own agent"), or they said
"add this to my diagram".

- [The diagram a person has open](#the-diagram-a-person-has-open)
- [A diagram that lives only in the browser](#a-diagram-that-lives-only-in-the-browser)
- [Showing, when the person is already looking](#showing-when-the-person-is-already-looking)
- [You and the chat inside the app](#you-and-the-chat-inside-the-app)
- [With neither tools nor the command: HTTP](#with-neither-tools-nor-the-command-http)

## The diagram a person has open

You need two things: the **address** the app runs at (`http://127.0.0.1:4317` unless it was started on another
port) and the **id** of the diagram on their screen. Both are in the prompt the person pasted. With no prompt,
ask the app:

```bash
superglass connect-agent --server <address>                 # where the app runs and which diagrams are open in it
superglass connect-agent                                    # the same, for the app on http://127.0.0.1:4317
superglass connect-agent <id> --prompt --server <address>   # what to run first, written for that diagram
```

It lists every diagram that a tab has open: `Open here: “Checkout” (checkout), 1 tab`. You need those first
lines; the steps it prints under them set an agent up once and are the person's to run, not yours. Without the
command, `GET <address>/api/connect` answers the same as JSON (`open`: `[{ id, name, tabs }]`). With neither, the
person reads both to you from their browser's address bar: `http://127.0.0.1:4317/?doc=checkout` is the address
`http://127.0.0.1:4317` and the id `checkout`.

Then, in this order:

1. **Use that address on every command**: write `--server <address>` on each one. (`SUPERGLASS_SERVER=<address>` in
   the environment does the same, but only where your shell keeps a variable from one command to the next, and
   many agents' shells do not.) An app that a person started at `http://127.0.0.1:4317` is found without it, and
   so is one that `superglass start` put on another port, but only while nothing else answers on 4317. The
   address is the sure way: a command without it may work on another server, or on a folder of files, and the
   person sees nothing happen. Give no `--dir` here: with it a command works on the files and asks no app.
2. **See that your MCP tools speak to the same app**: the answer of `list_diagrams` ends with `App: <address>`.
   When that is another address, or the id is not in its list, the tools were set up without this app's
   address and started a server of their own, on another folder, where the person does not look. Use the
   command with `--server` instead, and tell the person that "Connect your own agent" has the entry that
   names this app.
3. **Read the view first, every time**: `get_view {id}` / `superglass view <id>`. It says what is on their stage
   (2D or 3D, the sub-diagram that is open), what they have selected ("this", "these"), what is shown, and
   whether a tab has the diagram open at all. Nobody tells you any of this: you ask.
4. **Read the diagram again before each change**: `get_diagram {id}` / `superglass outline <id>`. The person changes
   it while you work, and nothing tells you what changed since you last read it.

Undo is shared. ONE Undo of the person in the app takes back everything you did since their own last change. Your
own `superglass undo <id>` / `undo_change` takes back the last stored change of anybody, theirs too, and there is
no redo: read the outline first, and undo only what you just did.

## A diagram that lives only in the browser

A diagram a person began in the app is kept in their browser until it is saved to the workspace. Its address has
no `?doc=<id>`, `superglass connect-agent` does not list it, and no tool, command or request reaches it. Do not draw
a copy of it somewhere else. Instead:

- ask the person to press **Save to the workspace** in "Connect your own agent" (the plug on the top bar): the
  diagram then has an id, the dialog shows it, and `superglass connect-agent` lists it; or
- when they want something new, make a diagram (`create_diagram` / `superglass new "<name>"`) and give them its
  address (`open_in_browser {id, launch: false}` / `superglass open <id> --print`).

## Showing, when the person is already looking

When `get_view` / `superglass view <id>` says that a tab has the diagram open, every change is on their screen as you
make it (new shapes arrive, moved ones glide). So:

- **Open no second window.** Do not call `open_in_browser`, and do not run `superglass open <id>` without `--print`,
  for a diagram that a tab has open.
- **Keep their arrangement.** Put a new shape near what it connects to (`position: {x, z}` on the shape /
  `superglass add-shape … --at x,z`, beside its neighbour's position in the outline). Lay out the whole diagram
  (`layout_diagram {id}` / `superglass layout <id>`) only when it is new or the person asks you to tidy it up.
- **Point** at what you made or mean: `select {id, shapes}` / `superglass view <id> select "<shape>"`. A new shape
  may land outside what they see. Bring it into view together with a shape it belongs with (one shape alone
  would fill their whole window): `set_view {id, frame: ["<new shape>", "<its neighbour>"]}` /
  `superglass view <id> frame "<new shape>" "<its neighbour>"`.
- **While they present, their view is theirs.** When `get_view` / `superglass view <id>` says that the person
  presents, selecting, showing only, focusing, framing and opening a sub-diagram leave their view alone and say
  so. A scenario, the data flow, a message and a slide (`show_scenario {id, slide: "next"}` /
  `superglass view <id> present next`) are still taken.
- **Say what you did** on their screen, in one short sentence: `say {id, message}` /
  `superglass view <id> say "<message>"`. When you made a diagram that the person does not have open, say so on
  the one that they do have open. Your own words and tool calls are not shown beside the diagram, as the
  words of the chat inside the app are: by itself the app only notes for a moment that the diagram was updated.
- **Look at your own work**: `screenshot_diagram {id}` / `superglass screenshot <id> --out <file.png>`, then read
  the picture. The server draws it in a browser of its own: nothing moves in the person's tab.
- The other view tools (`show_only`, `focus_layers`, `set_view`…: `reference.md`, "The view") are for when the
  person asks to see something. Showing only some shapes hides the rest: say so, and bring everything back
  with `show_all`.

When nobody has it open (`get_view` and `superglass view <id>` answer "Nobody has … open in the app"; a diagram
that you just made is such a diagram until somebody opens it, also while it is a tab that nobody has clicked),
nobody saw what you did: give the person the address (`superglass open <id> --print`).

## You and the chat inside the app

The app has a chat of its own, the "Agent" tab. You have every drawing and view tool that chat has, and may do
what the last three rows say it may not. What the app tells that chat by itself, you ask for:

| The chat inside the app | You |
| --- | --- |
| is told on every turn which diagram is on the stage, what is selected and what is shown | `get_view` / `superglass view <id>` first, every time |
| is told what changed since its last turn | read the outline again before a change: `get_diagram` / `superglass outline <id>` |
| works on a diagram that lives only in the browser: the app saves it first | the person presses "Save to the workspace" in "Connect your own agent" |
| its words and each of its tool calls are shown beside the diagram | `say`, in one short sentence |
| may not export a file, get the block that embeds a diagram in a web page, delete a diagram or open a browser window | `export_diagram`, `embed_diagram`, `delete_diagram`, `open_in_browser` / `superglass export`, `superglass embed`, `superglass delete`, `superglass open`: when asked |
| may not send live events: what a system outside is doing, lit on the shapes it names for a moment, nothing saved | `send_live_events {id, events}` / one JSON event a line piped into `superglass live <id>`: `{"from":"A","to":"B"}` or `{"node":"A"}`, by the names written on the shapes; the command sends when its input ends, so run it once for each handful of events |
| may not keep, replace or remove a brand of the workspace; it lays one that is there | `save_brand` / `superglass brand add <file.json> --as <id>`, `superglass brand remove <id>`: when asked |
| cannot start or stop the server | `superglass serve --background`, `superglass stop`; the MCP tools start one when none runs |

## With neither tools nor the command: HTTP

The app's HTTP API is at `<address>/api`: JSON, no key, for programs on the same computer. Send
`X-Superglass-Client: <a short name for you>` with every request (letters, digits, spaces and `. : @ - _`, 60 at
most): your changes carry it. Three requests are enough to work in the open diagram:

```bash
# Read it: every shape (id, label, layer, position) and connector, as text
curl <address>/api/diagrams/<id>/outline

# Change it: a list of operations (SKILL.md, "Operations"), applied as a whole or not at all
curl -X POST <address>/api/diagrams/<id>/ops -H 'Content-Type: application/json' -H 'X-Superglass-Client: my-agent' \
  -d '{ "ops": [{ "op": "addShape", "concept": "service", "label": "Orders" }] }'

# Say what you did, on the person's screen
curl -X POST <address>/api/diagrams/<id>/ui -H 'Content-Type: application/json' -H 'X-Superglass-Client: my-agent' \
  -d '{ "actions": [{ "type": "toast", "message": "Added Orders" }] }'
```

- The answer to `POST …/ops` has the new ids (`results`) and the `revision`. A refusal is `400` with a sentence
  that names the operation and what is accepted, and nothing was changed.
- `GET <address>/api/diagrams/<id>/ui` is the view: `tabs` (how many tabs have the diagram open; 0: nobody is
  looking) and `text` (what is on the stage, selected and shown, in words). `POST …/ui` answers `tabs` as well,
  and `{ "type": "select", "shapes": ["Orders"] }` among its actions points at shapes.
- `GET <address>/api/connect` says which diagrams are open (above); `GET <address>/api/diagrams` lists every
  diagram of the workspace.
- The app serves this skill: `GET <address>/api/skill` lists its files and `GET <address>/api/skill/<file>` gives
  one as text (`SKILL.md`; `reference.md` with every operation and, under "What an agent needs for a large
  diagram", the route for many tasks;
  `LOCAL.md` with the command for this computer). The whole API is `docs/api.md` in the Superglass folder.
