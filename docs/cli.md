# The `superglass` command

Superglass from a shell: create diagrams, add to them, read them back, lay them out, export them, and run the server
and the MCP server. Made for agents and scripts as much as for people: every command has `--help`, takes `--json`,
and ends with an exit code that says what happened.

It is a thin layer over the operations and the server described in [api.md](api.md). The MCP server is in
[mcp.md](mcp.md).

- [Getting it to run](#getting-it-to-run)
- [Where a command works: server, folder or file](#where-a-command-works-server-folder-or-file)
- [Commands](#commands)
- [Output, `--json` and exit codes](#output---json-and-exit-codes)
- [A whole session](#a-whole-session)
- [The agent skill](#the-agent-skill)
- [A shape of your own that stands in 3D](#a-shape-of-your-own-that-stands-in-3d)
- [Brands: the same look on several diagrams](#brands-the-same-look-on-several-diagrams)
- [A logo from its file](#a-logo-from-its-file)
- [Files: a photo a diagram shows](#files-a-photo-a-diagram-shows)

---

## Getting it to run

```bash
npm run build              # once, and after pulling changes: the web app (dist/) and the command (dist-server/)
npx superglass --help      # from the Superglass folder
```

| From | Run |
| --- | --- |
| the Superglass folder | `npx superglass …` |
| anywhere | `node /path/to/superglass/cli/bin.js …` |
| anywhere, after `npm link` or a global install | `superglass …` |

Picture, PDF, video and 3D-model exports also need the web app built and Chromium. In the folder where
you installed Superglass, with npm or from source:

```bash
npx playwright-core install chromium
```

The package that starts Chromium, `playwright-core`, comes with the install. A release is told in
[running.md](running.md#pictures). In any other folder, or with another kind of install, type the line that
`superglass doctor` gives: it is made for your copy and for the folder you are in, also before a server runs. On a
bare Linux, Chromium also wants system libraries, which this line does not add. Everything else needs none of
this.

---

## Where a command works: server, folder or file

A `<diagram>` argument is one of two things.

**A file**, when it ends in `.json`, holds a slash, or starts with `.` or `~`: `./checkout.superglass.json`,
`docs/flow.superglass.json`. The command reads and writes that file itself. No server is involved, running or not.

**A diagram in a workspace**, otherwise: its id (`checkout`), or its name (`"Checkout flow"` finds
`checkout-flow`). Which workspace is decided in this order:

1. `--server <url>`: that server. It must answer (exit 5 otherwise). An address has 200 characters at the most,
   as it is written and as it is read (`127.0.0.1:4317` is read as `http://127.0.0.1:4317`): a longer one is
   refused by every command. So is a text after `--server` that is empty, blank or no address at all, also by
   a command that asks no server.
2. `--dir <folder>`: that folder of `.superglass.json` files, directly, with no server.
3. `SUPERGLASS_SERVER`: that server. It must answer.
4. The server on `http://127.0.0.1:4317` (`SUPERGLASS_PORT` moves the port), when one answers. A server that an
   agent session started for itself (the [MCP server](mcp.md#which-superglass-server-it-uses) does, when none is
   running) counts only when it serves the folder of step 5: it belongs to that session, not to every shell.
5. The folder `SUPERGLASS_DIR`, else `./diagrams`, directly.

So with a server running (`superglass serve`) the commands talk to it, and anyone who has the diagram open in the
app sees each change as it is made. Without one they do the same work on the files: the same folder the server
would serve. Each command says where it worked: `"checkout" on http://127.0.0.1:4317`, or the file path.

| | Server | Folder or file |
| --- | --- | --- |
| The app shows changes live | yes | when a server is started on the folder later, or is running on it |
| Revisions (`--if-revision`) | yes | no: the server counts revisions, files on their own have none |
| `json`, `svg`, `pptx` exports | yes | yes |
| Picture, PDF, video, GLB exports | yes | yes: a renderer is started for the one export |
| `open` | yes | only when a running server serves the folder |
| `describe` | yes | no: the running app starts your agent. `--dir` is refused (exit 2) |

**A file you name is looked at before it is read.** A folder or a device is refused in one sentence (exit 3),
and so is a file that is too large (exit 4): a diagram's file of more than 300 MB, and a file of more than
64 MB where a command reads a list of operations or of view actions, a scenario, a trace or an extension
(what the server takes as one request; the server refuses a list of view actions of more than 16 MB).
Standard input (`-`) is read up to the same 64 MB, and so is a pipe:
one with a name, or the shell's `<(…)`. The look does not bound the read: every file is read through one reader
that counts the bytes as they come, so a file that grows while it is read, or one of which the system says no
size, is refused at the same bound, and no more than the bound and one chunk of it is read. While it is read, a
file takes about three times its size in memory. `superglass files add` reads a file the same way, up to the 32 MB
that a stored file may have, `superglass new --from-drawio` reads its draw.io file the same way, to the same
bound, `superglass new --from` its file up to the most that the file's format reads, and
`superglass pattern make --reference` up to 64 MB. `superglass files add`, `superglass draw-from`,
`superglass new --from-drawio` and `superglass new --from` read a pipe for 30 seconds at the most: one that
nobody finished writing to by then is refused in one sentence (exit 3). The commands that read a list of
operations or of view actions, a scenario, a trace, an extension or live events from a file you name give up a pipe that nobody wrote to for 30 seconds,
in one sentence (exit 3): one that is still written to is read to its end, however long that takes. Only
standard input given as `-` is read without a bound of time: `/dev/stdin` and a process substitution
(`<(command)`) named as the file are pipes and keep the bound. A drawing that would be
written longer than a drawing file may be (104,857,600 characters) is not written to a file either (exit 4):
the message says how long it would be and what to do.

**A line to copy names a text only where a shell hands it on as it is.** After `superglass scenario` sets a
scenario, the answer ends with the line that runs it. The scenario's name stands in that line, between double
marks, only where it is sixty characters or fewer, does not begin with a hyphen, and holds nothing but letters
and digits of any script, blanks and these marks: `# ' ( ) * + , - . / : ; = ? @ [ ] _ { } ~`. For any
other name (one with `$`, a backquote, `!`, `%`, `^`, `&`, `|`, `<`, `>`, a backslash or a double mark among
them) the line says `<the name of the scenario>` in its place: type the name there yourself, after `--` where
it begins with a hyphen.
The diagram, the file or the folder that a line to copy names (after `superglass scenario`, `new --file`, `open`,
`check --in` and `serve`) stands in it by the same list, up to 4,096 characters, the length of a path; so a
path with a backslash, as Windows writes one, leaves `<the diagram>`, `<the file>` or `<the folder>` in its
place.

---

## Commands

A command that falls back to `./diagrams` of the current folder (no `--dir`, no `SUPERGLASS_DIR`, no server) says so
on standard error, with the folder: an agent whose shell moves between calls should set `SUPERGLASS_DIR` once.

An answer that names a command to run next writes the `--dir` or the `--server` that you typed behind it, so the
next command reads the same diagrams. Where you typed neither, none is written.

`superglass <command> --help` prints the full help of each. Every command takes `--server`, `--dir`, `--json` and
`--help`.

### Diagrams

| Command | |
| --- | --- |
| `superglass list` | the diagrams of the workspace: id, name, layers, shapes, connectors, modified |
| `superglass list --linked` | the copies of linked diagrams that the workspace keeps, one on a line: the host, the time of the download and the size. An agent can read this list and cannot forget a copy: forgetting removes files for good, so it stays with a person, who is asked first in the app. |
| `superglass new <name> [--from-ops <file\|->] [--id <id>] [--dry-run] [--strict]` | create a diagram, empty or built from a batch of operations; the id is made from the name. `--dry-run` tries it, makes nothing and says what the diagram would hold: `Dry run: nothing was made. It would hold 3 layers, 7 shapes, 8 connectors.` With `--strict` operations that would leave a warning are refused ([`strict`](api.md#no-warning-accepted-strict)) and no diagram is made |
| `superglass new <name> --replace [--from-ops <file\|->] [--id <id>] [--if-revision <n>]` | make a diagram anew: where a diagram has the id, given or made from the name, the new drawing goes in its place. Without `--id` a diagram of another name is not replaced, and the answer gives the line with its `--id`. `superglass undo` brings the earlier one back, a page that has it open stays open, and a batch that is refused leaves the earlier one as it was. Where the earlier one had stories or explanations that the new one has not, the answer counts them: `2 stories and 1 explanation of the earlier drawing are not in this one: the same undo brings them back.` Where the earlier one cannot be kept for `undo`, nothing is replaced and the answer says why. Of a file with several pages every page is asked first, and where one is refused none is written. The same drawing again writes nothing. With `--json` the answer says `created`, `changed` and, of what stood there, `before` and `gone` |
| `superglass new --from-ops <folder> [--replace] [--skip-refused] [--dry-run] [--strict]` | make a diagram of each file in the folder whose name ends in `.ops.json`, in the order of the names: `orders.ops.json` makes `orders`, called "Orders" unless a `rename` in the file says otherwise. A diagram that another file puts inside a shape (`insertDiagram` with `"from": "orders"`) is made before the one that holds its copy; one that is not in the folder is read from the workspace. All files are read and tried before the first diagram is made. Where one is refused nothing is made, and the answer says what is wrong with each file: no JSON, the first operation that is refused, a name that is no id (with one that is), an id that is taken, two files of one id, diagrams that hold copies of each other in a ring. `--skip-refused` makes the others all the same. `--dry-run` stops after the trial and says of each file what its diagram would hold. With `--strict` a file whose operations would leave a warning is refused. `--replace` is as in the row above, for each diagram, and what it refuses of one that stands is said with the rest, before any is made. A line for each file, then a line that counts them: `Made 4 of 6. Not made: door, flour.` Where no answer came for one, the line says `Not known` of it, and the answer has the command that shows what stands there. The check of them all is the next step, on standard error. Exit: the code of the first file that was refused, else 0. Links, hidden names, folders inside and other files are left out and counted. One command makes 500 diagrams at the most, from files of 64 MB together. With `--json`: `{ of, done, failed, results, leftOut }`, and where nothing was made also `made: false` and `wouldMake`, the ids of the good files |
| `superglass new <name> --file <path> [--replace\|--force]` | create it as a file of its own. `superglass new flow.superglass.json` does the same, naming it after the file. Over a file that is there `--replace` keeps the earlier drawing for `superglass undo` (where it cannot, nothing is replaced), and `--force` keeps nothing of it. A path that would give a diagram a second file in its folder is refused |
| `superglass new [<name>] --from-open-factory <folder> [--dry-run] [--leave-out <path>]` | draw a factory folder written in the Open Factory Spec: its stages, workers, automations, runners and scorers become shapes on layers, joined by lines ([open-factory.md](open-factory.md)). Nothing in the folder is run and no link is followed. The drawing keeps the files that were read, so a folder in which a file looks like it holds a secret is not read. The diagram is named after the factory unless you give a name. With `--dry-run` nothing is made: the command says what the folder holds, what of it is not read, what version 0.1 of the spec refuses in the keys of its files, and what the spec asks for that the folder does not meet, such as a worker, a runner or a task that a file names |
| `superglass new [<name>] --from-drawio <file> [--page <number\|name>] [--as-shapes\|--as-sankey] [--dry-run]` | convert a draw.io file into a new diagram: its shapes stand where they stood, in their own shape and colours, with the connectors between them and their labels. A page that is drawn as a Sankey with wide connectors opens as a Sankey instead, its shapes laid out anew as bars, and the answer says so; with `--as-shapes` every page opens as shapes and connectors. A page whose wide connectors lead round in a circle, do not balance at a shape or flow through no shape opens as shapes and connectors; where it is nearly a Sankey (a circle of even shapes, or every shape gives out within 24 percent of what it takes in) the answer says why and ends with how to ask for the Sankey. With `--as-sankey` such a page opens as a Sankey, and a page without such connectors says that it is none. The two flags do not go together. The answer says what was left out. The draw.io file is not changed, nothing in it is run and no address that it names is asked. A file with one page makes one diagram, named after the file unless you give a name. A file with several pages makes a diagram for each page, named after the page; `--page` makes the one page that you name by its number or its name. With `--dry-run` nothing is made: the command says what each page holds, which pages would open as a Sankey and what would be left out |
| `superglass new [<name>] --from <file> [--as-shapes\|--as-sankey] [--dry-run]` | make a new diagram from a file of another diagram tool: draw.io files (`.drawio`, `.dio`), Mermaid files (`.mmd`, `.mermaid`), DOT files (`.gv`, `.dot`), PlantUML files (`.puml`, `.plantuml`), D2 files (`.d2`), Excalidraw files (`.excalidraw`), Gliffy files (`.gliffy`) and factory definition files (`.definition.yaml`). What the file is is told from its first bytes, and from the end of its name where they tell nothing; text from a pipe is told by its first lines alone. A pipe is one with a name, or the shell's `<(…)`: `--from -` does not read standard input, it names a file called `-`. A draw.io file is converted as `--from-drawio` converts it, and a file with several pages makes a diagram for each page; `--page` goes with `--from-drawio` alone, and `--as-shapes` and `--as-sankey` with a draw.io file alone. A Mermaid flowchart is laid out by Superglass. A diagram made from a factory definition file is named as the file says unless you give a name. The answer says what was left out. The file is not changed, nothing in it is run and no address that it names is asked. With `--dry-run` nothing is made: the command says what the file holds and what would be left out. This is not `--from-ops` (a batch of operations) and not `superglass scenario --from` (the JSON of a scenario) |
| `superglass new … --brand <id>` | make the diagram in a [brand](#brands-the-same-look-on-several-diagrams) of the workspace: it is laid last of all. It goes with every line above |
| `superglass brand` | the brands of the workspace: id, name, colours, rules |
| `superglass brand from <diagram> --as <id> [--name <text>] [--logo <file.svg>] [--replace [--force]]` | take the brand out of a diagram that looks right |
| `superglass brand add <file.json> [--as <id>] [--logo <file.svg>] [--replace]` | keep a brand that you wrote; `--replace` puts it in the place of one that has the id, with no undo |
| `superglass brand show <id>` | print a brand as JSON |
| `superglass brand font <id> <file.ttf> [--bold <file.ttf>] [--name <text>] [--replace]` | give a brand its font, from files of this computer |
| `superglass brand remove <id>` | remove a brand, with no undo; diagrams that wear it keep their look |
| `superglass example list \| show <name> \| copy <name>` | start from an example that comes with the app. `list`: every example with its id, its name, its kind and a short description; `show`: one example, with what it holds; `copy`: puts a copy into the workspace as a new diagram and says where it is. A copy gets a new name when a diagram of that name is already there |
| `superglass draw-from <path> [--send-anyway] [--name <name>]` | print what an agent would be told to draw a first diagram from a file a company already has (a CI workflow, a CloudFormation template or a Terraform file; any text an agent can tell), and ask nobody: the question, the guide, the operations the batch ends with, the file's text between two marked lines as a stranger's data, and on the last line how to answer by one call (`superglass new … --id … --from-ops -`). The file is stored as `superglass files add` stores one. A file that seems to hold a secret is refused before anything is stored or printed, and the line is named, never the value; `--send-anyway` prints it all the same, THE SECRET WITH IT, to whoever reads the output; a Terraform state and a private key's file are never printed. A calling agent that reads this output is held by nothing but words: the app holds an agent to two tools only on a turn of the server's own, and no such turn takes a file |
| `superglass describe <folder> [--agent <id>] [--out <file>] [--yes]` | have your own coding agent (the one the app's chat starts with) read a project's folder and draw its architecture as a new diagram. Needs the running app (`superglass start`). It is one message on your subscription or your tokens, and what the agent reads is sent to its model provider |
| `superglass show <diagram>` | the whole document as JSON, as in its file |
| `superglass outline <diagram>` | the diagram as text: the way to read one ([the outline](api.md#the-outline)) |
| `superglass check <diagram> [--in <diagram>]` | what is wrong with the picture, in words: overlaps, a connector through a shape, along another or round on itself (with what to do about it), a label on a shape, an empty zone, a label the app cannot fit, a diagram's first layer left empty (with the operation that removes it), a long label that fits nowhere (with the operation that keeps its words on the connector's card alone); where layers lie over one another in the flat view the first line says how many findings come from that and the one operation that cures them; then which diagrams were checked (`Checked 3 diagrams:`, the main one and each diagram inside a shape with what was found in it). `--in g2` (or `main`, or a diagram's name) checks one diagram alone, says which were not checked and leaves the factory's list out (`The factory's findings are of the whole drawing: superglass factory <d>.`). Without `--in`: then, when there is any, what is left to fix as a factory ("As a factory, to fix (1 worth fixing):"), numbered, each finding with its fixes by name. Where some of what is wrong with the picture can be cured, the last line says how much and the command to type. Exit 0 when nothing is wrong with the picture, 4 when something is (what it says about the factory does not change the exit code, and neither does the one line that names [the look properties the drawing keeps without knowing them](#output---json-and-exit-codes)) |
| `superglass check <diagram> --fix [--dry-run] [--in <diagram>]` | cure what the check finds and can be cured with no shape moved and no word changed, on every level ([the operation `fix`](api.md#fix)), then check again. It says what changed, why the rest stays, and the command that takes it back; a large drawing may take up to three goes, each a step of `superglass undo`. `--in g2` works on that level alone. `--dry-run` says how much it would fix, lists the operations and changes nothing. A drawing in which nothing changes is not written. Exit 0 only when nothing is left to look at, else 4 (with `--dry-run`: 4 while something is found). By hand in the app: Check the picture (what was found, and a click goes to it) and Fix lines and layers, both in the list of commands, Ctrl+K (Cmd+K on a Mac) |
| `superglass check <diagram> <diagram> … \| --all` | the same for several diagrams, or for every diagram of the workspace in the order of `superglass list`. A line for each as it is done (`shop: nothing to fix (1 diagram)`, or `depot: 2 things to look at (3 diagrams)` with the findings under it; the number in brackets counts the main one and each diagram inside a shape), then a line that counts them all: `3 diagrams checked: 1 clean, 1 with 2 things to look at, 1 not read (mill). Factory findings, 4 in 1 diagram: superglass factory "depot"`. With `--fix` each line says what went (`depot: fixed 5 of 6 things, 1 thing to look at (3 diagrams)`), and the count says how it is taken back. A diagram that is missing or cannot be read is said in its place (`mill: not done: …`) and the others are checked all the same. Where no server answers, the check stops there and says how many it did not try. Exit: the code of the first that was not read, else 4 when something is wrong with a picture, else 0. `--in` goes with one diagram |
| `superglass threats <diagram>` | what the drawing shows as a threat model: the zones and lines read as trust boundaries, each flow that crosses one (its two ends, the words on it, the boundaries it leaves, those it enters and the lines it goes across), then what to look at: a flow across a boundary that does not say how it travels or is not encrypted, a flow that skips a level of trust, a data store reached from outside its boundary. On a drawing whose layers are levels of trust a third line names the levels, the least trusted first, and each flow that crosses and changes its level says whether it falls into more trust or climbs out; one that stays on its level says neither. A diagram inside a shape that shows levels has a line of its own, with its name: 3 such lines at the most, then a count of the rest. A flow that crosses a trust boundary skips a level where the two layers it joins and a layer it passes each hold a trust boundary; a layer without one is no level. Where the drawing holds STRIDE marks, lines before the last say what the marks say: each kind of threat that is named and at which shapes, which kinds have a response (a mark of that kind grouped with an Incident, anywhere in the diagram or in a diagram inside one of its shapes) and which are named with none; a mark in no group with another shape, and a mark whose label names no kind, is counted with its label. A label of more than 200 letters names no kind. These lines change no exit code, and no line says which kinds are not named. Names and words of the drawing stand in quotes. The list is read from the drawing and says nothing about the system as built. Exits with 4 when something is worth fixing, with 0 otherwise. A drawing whose flows cross too many trust boundaries, or whose trust boundaries overlap too much, is not read: one sentence says so, and the command exits with 4 ([the answer](api.md#get-apidiagramsidthreat-model)) |
| `superglass response <diagram>` | what the drawing shows as an incident response: each Incident, the Response phases from west to east, the steps of each with who holds them, each fork with its ways out, and the Evidence. Every word of the drawing stands in quotes, every list has a bound, and nothing is judged: it exits with 0 for every drawing that it read, and with 4 for a drawing too large to place within its bound of steps ([incident response](incident-response.md)) |
| `superglass undo <diagram>` | take back the last change (a layout, a batch, an edit saved from the app); again for the one before. A run kept with `run --keep` is a record, not a change: it stays, also when it was kept after the change that is taken back. Undo also works on a drawing that is too large to open: it puts the drawing back as it was before its last change and moves the file that was too large aside, under `.history` beside the drawing, and says under which name |
| `superglass delete <diagram> [--if-revision <n>]` | delete it: there is no undo. To make a diagram anew use `superglass new --replace` |
| `superglass open <diagram> [--print] [--view 2d\|3d]` | print the address of the app showing it and open the default browser; where the open app already has the diagram, in the tab in front or in a tab behind it, it opens no second browser tab and says so; `--print` (or `SUPERGLASS_NO_BROWSER=1`) only prints |

`superglass describe` prints where to watch the drawing, waits for the agent (this can take minutes), then
prints the diagram's name and counts, the agent's answer, the diagram's file and its address. In a terminal
it also prints a line for each step the agent takes, with the time since the start
(`  0:07  Read package.json`), and `Still working` after every 30 seconds without one. The list stops
after 300 steps. A line can name a file, a search or an address that the agent used. `2> /dev/null` hides the
list, and with it the command's notes, its warnings and the reason of a failure; the result stays. A pipe or a
file gets no list. `--agent <id>` picks another agent; of the built-in agents only Claude Code works in a
folder. Ctrl+C stops the agent: what it drew is kept, and a diagram with no shape is deleted. Not tried with a
real agent.

With `--out <file>` the command also writes the new diagram to the file you name, once the agent has drawn.
If the file exists, the command first asks whether to overwrite it; `--yes` skips the question and still
warns. A run that fails leaves the file as it was.

The command exits with 0 when it drew; 1 when the agent was asked and did not finish or drew nothing, or when
it drew and the file of `--out` could not be written; 3 when there is no such folder; 4 when the folder, the
agent or the file is refused, or you do not say yes to overwriting it; 5 when no app answers or the agent is
not installed.

A sticky note that is a small document (its `labelAs` is `"markdown"`) reads like this. `superglass outline`
prints its label on one line, each line break as `\n`, then `label as markdown`. A picture of the note
has a line of its own in that label: an exclamation mark, what the picture shows in square
brackets, then `(picture 1)` for the first. The outline prints that line and not the picture.
`superglass show` and `superglass export <diagram> --out <file>.json` print the whole note: `labelAs`, and
`pictures`, a list that holds each picture as one long text. An SVG export and the design document
(`--what document`) show the note's words without the Markdown marks. They draw no picture: its line stands
there as typed. `superglass apply` adds pictures with `addPictures` of [`updateShape`](api.md#updateshape), and removes none.

### Drawing

| Command | |
| --- | --- |
| `superglass add-layer <diagram> <name> [--above <layer> \| --below <layer> \| --bottom] [--color <c>]` | add a layer; on top of the stack unless told otherwise |
| `superglass add-shape <diagram> --concept <id> \| --kind <kind> \| --svg <file> [--standing] [--label <text>] [--layer <layer>] [--at <x,z\|auto>] [--size <WxD[xH]>] [--zone <zone>] [--fill <c>] [--id <id>]` | add a shape; without `--at` it takes the next free spot; `--zone` puts it inside a zone; `--svg` draws [a logo from its file](#a-logo-from-its-file) |
| `superglass rename-layer <diagram> <layer> <new name>` | rename a layer (a new diagram's first layer is "Layer 1") |
| `superglass update-connector <diagram> <connector \| from to> [--label] [--label-along <0..1 \| auto>] [--from-side] [--to-side] [--from-inside <shape>] [--to-inside <shape>] [--waypoints "x,z x,z"] [--clear-waypoints] [--dashed \| --dotted \| --solid] [--routing] [--color] [--means <word \| none>] [--logic <kind \| none>] [--reverse] [--remove]` | change, re-route or remove a connector; `--from-inside` and `--to-inside` as for `connect` (to take one off again: `superglass apply` with `"toInside": null`); `--label-along` as for `connect`, and `auto` gives the text's place back to the app; `--reverse` turns the connector round on the line it stands on and, in AI factory, says what the turn did to a run; `--means trusts` says that the shape at the connector's start trusts the shape at its end, and the connector is drawn as a double line; `--means none` takes the word off; `--logic` as for `connect`, on a connector from a shape to itself, and `none` takes it off |
| `superglass explode <diagram> <shape> [--name <text>] [--from <diagram \| file>] [--replace]` | give a shape a diagram of its own (`g1`); build in it with `--in g1`. With `--from` it is a copy of a diagram that you already have, by its id or by the path of its file, with every diagram inside it; `--replace` puts it in the place of one that the shape has |
| `superglass connect <diagram> <from> <to> [--label <text>] [--label-along <0..1>] [--dashed \| --dotted] [--routing orthogonal\|straight\|curved] [--color <c>] [--both-ways] [--no-arrows] [--from-side <side>] [--to-side <side>] [--from-inside <shape>] [--to-inside <shape>] [--waypoints "x,z x,z"] [--means <word>] [--logic <kind>] [--id <id>]` | connect two shapes, each by id (`n4`) or label (`"API gateway"`); sides are `n` (top of the page), `s`, `e`, `w`, `up`, `down`, `auto`; where a shape has a diagram inside, `--from-inside` and `--to-inside` name the shape inside it (id or label) that the connector comes out of or goes in at; `--label-along` says where the text stands along the line (0 its start, 1 its end; left out, the app places it), and the answer says the place; `--means trusts` says that `<from>` trusts `<to>`, and the connector is drawn as a double line; where `<from>` and `<to>` are one shape the connector joins the shape to itself, and `--logic` says what it stands for and which icon it wears: `while` ("While … is true") or `recursive` ("Calls itself"); in AI factory `while` also makes a run go round it, and the answer says what was laid |
| `superglass layout <diagram> [--layer <layer> \| --shapes <a,b,…>] [--direction right\|down] [--rank-gap <n>] [--node-gap <n>] [--force] [--dry-run]` | arrange: a flow on the grid that follows the connectors, a band per layer, zones around their shapes, wider gaps where several layers would hide something of one another in 3D and neither gap is given, and connectors tidied so that few of them cross; then says in words what is left to fix. With `--shapes` only those shapes are arranged, among themselves, and nothing else moves. Leaves a diagram with nothing wrong as it is unless `--force` |
| `superglass sankey <diagram> <table \| -> [--into <sankey>] [--replace] [--unit <text>] [--at <x,z>] [--size <WxD>] [--layer <layer>]` | make a Sankey from a table of from, to and amount, given as a file or on standard input (`-`): a bar for each name, a band for each row. It reads what a paste into the app reads: cells between commas, tabs or semicolons, a Markdown table or one drawn with lines, a JSON list of rows, lines like `Salary -> Budget: 80`. A text is a table where enough of its rows read: two, or three where they are lines with an arrow; a row between commas, tabs or semicolons that fails makes the text no table, and so does a line with an arrow that fails. A first line that says `sankey` is for rows between commas, tabs or semicolons: under it one row is enough and a row that fails is left out. The answer says how many rows were read, that the text outside the table was left out where the table stood inside a longer text, and which lines were left out, with why: of many, the first ten and how many more there are (`--json` holds every line). Without `--into` a new Sankey is made; with it the rows are laid onto that one and nothing is removed, unless `--replace` leaves it with those rows alone; a name of the table that is the id of one of its bars is that bar. A table holds 2,000 rows and 100,000 characters at the most and no more is read, and a pipe with a name is read for 30 seconds at the most; a text that is no table is refused in one sentence (exit 1) and nothing is changed |
| `superglass apply <diagram> <ops.json\|-> [--if-revision <n>] [--dry-run] [--strict]` | apply any [operations](api.md#operations), from a file or standard input: a JSON list, or `{ "ops": [ … ] }`. With `--strict` a batch that would leave a warning is refused whole and changes nothing: the answer lists the warnings, and the exit code is that of any batch that is refused ([`strict`](api.md#no-warning-accepted-strict)). What has no flag of its own goes this way, like the `prompt` in the `style` of a shape: the sign that its first line always begins with |
| `superglass apply --all <ops.json\|->`<br>`superglass apply --to <a,b> <ops.json\|->` | the same batch for every diagram of the workspace, or for those that are named |
| `superglass apply --help` | the rules of a batch and every operation in one line |
| `superglass apply --help <operation>` | the help of one operation: what it does, its fields, an example and its rules |
| `superglass apply --help all` | every operation whole, about 10,000 words |

`add-layer`, `add-shape`, `connect` and `layout` take `--in <sub-diagram>` to work inside the diagram a shape
explodes into (`g1`, or its name). `superglass apply --help` lists every operation in one line, and
`superglass apply --help linkSubDiagram` prints one of them whole. An operation typed as a command is refused (exit 2)
with how to send it and how to look it up.

A diagram that exists already goes inside a shape with one operation, [`insertDiagram`](api.md#insertdiagram):

```bash
echo '[{ "op": "insertDiagram", "from": "bakery", "shape": "Orders" }]' | superglass apply street -
superglass explode street Orders --from bakery   # the same, for one shape
```

For a diagram that is in no workspace, give the path of its file: `superglass explode street Orders --from ./bakery.superglass.json`,
or `"fromFile"` in place of `"from"`. The command reads the file, from the folder that the file of operations lies in,
and sends the drawing; a line on standard error names the file that was read. A pipe that nobody wrote to for 30 seconds
is given up. A server takes no `"fromFile"`.

When an original has changed, [`updateFromOriginal`](api.md#updatefromoriginal) brings its copies up to date, in one
diagram or in all of them:

```bash
echo '[{ "op": "updateFromOriginal" }]' | superglass apply street -
echo '[{ "op": "updateFromOriginal" }]' | superglass apply --all -
```

You need not look for them: a command that changes an original names the diagrams that hold a copy of it and prints the
line that brings every copy up to date, and `superglass check` says of each copy whether it is behind. Both go by what the
workspace noted when it put the copy in. A drawing that you copied into the folder is not told; `--all` leaves its copies
as they are and says so, and `superglass apply <that diagram> -` with the same operation brings them up to date.

With `"live": true` in either operation a copy [follows its original by itself](api.md#a-copy-that-follows-its-original):
a server brings it up to date a few seconds after a change, and a command on a folder without a server before it ends.

**One batch for several diagrams.** With `--all`, or `--to town,harbour`, each diagram takes the whole batch or none of
it, and one that refuses it does not stop the others. The answer is a line that counts them, a line that names those that
changed (20 at the most, then how many more) with the original that each copy was brought up to date from, then a line for
each that needs a look: first what went of a diagram's own work, then what was refused, then the other warnings. With
`--dry-run` it says what would change. `--json` has the answer of each. Stopped by hand, it ends after the diagram that
it is at, and the answer says how many are left as they were. The exit code is that of the first refusal. A diagram in which nothing
changes gets no revision. Copies are brought up to date in their order: an original before the diagrams that hold its
copy. Diagrams that hold copies of one another in a ring are named and left as they are.

Everything the commands above do not have a flag for goes through `superglass apply`, including the things an agent
is asked for most once a diagram exists:

```bash
# change everything that matches a rule, in one step (it says how many matched)
echo '[{"op":"updateWhere","shapes":{"concept":"database"},"set":{"style":{"fill":"teal"}}}]' | superglass apply checkout -
echo '[{"op":"updateWhere","connectors":{"to":{"concept":"queue"}},"set":{"style":{"dash":"dashed"}}}]' | superglass apply checkout - --dry-run
# the pictures the whole diagram is drawn with: tiles, notation, schematic, slate, pictograms, silhouettes, factory-floor, hand-drawn, classic
echo '[{"op":"setSettings","shapeTheme":"classic"}]' | superglass apply checkout -
# a gradient of the canvas, from one colour into another ("backgroundTo":null takes it off)
echo '[{"op":"setSettings","backgroundFrom":"#12355b","backgroundTo":"#f4a261","backgroundDirection":"right"}]' | superglass apply checkout -
# turn a shape into another concept; move a connector end to another shape, or along its side
echo '[{"op":"updateShape","shape":"Sessions","concept":"rag-db"},{"op":"updateConnector","connector":"e4","to":"Billing DB","toSide":"n","toOffset":-0.5}]' | superglass apply checkout -
# a sticky note that reads as Markdown: line breaks are \n in the label, and superglass outline says the label back
# the same way (printf, because echo in zsh turns \n into a line break)
printf '%s' '[{"op":"addShape","kind":"note","label":"# Plan\n\n- first\n- second","labelAs":"markdown"}]' | superglass apply checkout -
# wrap shapes in one new shape that holds them as its diagram inside; unwrap such a shape again (the reverse)
# (an unwrap's line says what the app's toast says, and ends "1 story has steps that cannot happen now" where a scenario's story went through the shape in one step)
echo '[{"op":"wrapShapes","shapes":["Orders","Payments"],"label":"Ordering"}]' | superglass apply checkout -
echo '[{"op":"unwrapShape","shape":"Ordering"}]' | superglass apply checkout -
# move shapes into the diagram inside another shape, which gets one where it has none
echo '[{"op":"moveInto","shapes":["Orders","Payments"],"into":"Shipping"}]' | superglass apply checkout -
# copy shapes with the connectors between them: the copies stand beside their originals
echo '[{"op":"copyShapes","shapes":["Orders","Payments"]}]' | superglass apply checkout -
# group shapes of one layer, so that a person picks and moves them as one
echo '[{"op":"groupShapes","shapes":["Orders","Payments"]}]' | superglass apply checkout -
# make two phases and say that a shape comes in with the second (superglass outline names the phases at its head)
echo '[{"op":"setPhase","name":"Today"},{"op":"setPhase","name":"Pilot"},{"op":"updateShape","shape":"Web shop","phase":"Pilot"}]' | superglass apply checkout -
# make a saved view the start view, the view the drawing opens with: it keeps its camera, and the line says
# "Overview" (v1) is the start view; "start":false takes the mark off; superglass outline marks it "(v1, start view)";
# with "diagram":"g1" it is the start view of that diagram inside a shape: a person who goes inside is shown it from there
echo '[{"op":"saveView","name":"Overview","start":true}]' | superglass apply checkout -
```

### The view in the app

| Command | |
| --- | --- |
| `superglass view <diagram>` | what the person who has the diagram open in the app is looking at: 2D or 3D, the inner diagram that is open, what is selected, what is shown, the phase in hand with its place (`The phase in hand is “Pilot”, phase 2 of 3`), the layers in focus, and in the Basic interface whether the data flow is playing, paused or stopped and, when only some of its data is shown, which shapes send it; while the tab presents, the slide in hand, of how many, and the name of a saved view or of a phase (`slide in hand: view 2 of 5, "Detail"`); while a run is paused at a breakpoint, where it paused, which breakpoint it is of how many, and what the watch window shows there, with the id of the shape where it paused; which shapes have a breakpoint; how their page stands, in the last line: dark or light, the signs for waiting work, the spotlight while presenting, whether its dashes and glows may move, and that every line stands where the page holds them all still, with no word of why. With `--json`, `view.phase` is the id of that phase |
| `superglass view <diagram> select [<shape>…] [--connector <id>]` | select these shapes (none: clear the selection) |
| `superglass view <diagram> show-only <shape>… [--keep-view]` | show only these shapes and the connectors between them, and frame them. With no shape, `show-only --family Agents` shows the shapes that match a rule and prints their ids: `--concept`, `--kind`, `--family`, `--does` and `--state`, each of which may be repeated |
| `superglass view <diagram> show-all` | show everything again, a layer taken off the screen with `hide` too |
| `superglass view <diagram> focus [<layer>…]` | put these layers in focus, the others dimmed (none: focus off) |
| `superglass view <diagram> hide [<layer>…]` | take these layers off the screen of every tab that has the diagram open, with nothing saved (none, `show-all` or a reload: they are back). A layer that the person hid themselves stays hidden, and the answer names it. For good: `superglass apply` with `{ "op": "updateLayer", "layer": "…", "visible": false }` |
| `superglass view <diagram> show <layer>…` | bring these layers back on the screen and leave the others hidden; the view stays where it is. `show-all` brings back every layer. Where the person had hidden a layer themselves, the answer says so |
| `superglass view <diagram> raise <layer>` | take this layer one step up in the 3D view, with every layer above it, to look under it, as the person's own "Raise layer"; again for a step more. Nothing is saved, the active layer of the person stays, and a reload ends it. The answer says how far the layer is raised (`done; Data raised 240`), or why it stays |
| `superglass view <diagram> let-down <layer>` | take a raised layer one step down |
| `superglass view <diagram> layers-back` | let every raised layer down and bring back every layer hidden on the screen |
| `superglass view <diagram> zoom in \| out \| <percent>` | one step closer or further out, as the person's key, or to a percent as the status bar shows it (5 to 800) |
| `superglass view <diagram> pan left \| right \| up \| down` | one step sideways, as the person's arrow key |
| `superglass view <diagram> orbit left \| right \| up \| down` | one step round the 3D view, as the person's key: left and right go round the diagram, up looks more from above, down more from the side; a list given with `--actions` holds four such steps at the most: for a far turn use `--viewpoint` or `--saved` |
| `superglass view <diagram> 2d \| 3d [--viewpoint iso\|top\|front\|side] [--frame all\|selection\|a,b] [--projection perspective\|orthographic]` | switch view, and optionally look from somewhere and frame something; with `3d`, `--projection orthographic` shows the 3D view without perspective (`--projection` goes with `3d` alone) |
| `superglass view <diagram> frame [all \| selection \| <shape>…] [--layer <layer>]… [--keep-zoom] [--zoom <percent>] [--saved <view>]` | fit that into the view; `--saved` (with nothing else but `--zoom`): go to a saved view of the diagram, by name or id; `--layer`: go to a layer (its shapes are framed); `--keep-zoom`: the least move that brings the shapes or layers into the window, at the zoom the person has; `--zoom` (with `2d` and `3d` too): after the framing, to that percent, so a framed shape stands in the middle with its neighbours in sight. A zone is a shape |
| every verb above | ends with what the person now sees (`The person now sees: the 3D view, from iso, at 15 %, 51 of 51 shapes in the window.`), and waits for the person's hand: while they drag, type, turn the view or have a dialog open nothing moves (`Waited for the person's hand, then done.`); after three seconds it is dropped whole (`The person's hand was busy (dragging): nothing was changed. Try again.`, exit 5). `raise`, `let-down`, `layers-back` and `flow burst` never wait: each is done at once or dropped at once. `window` never waits: the window opens at once or is dropped at once, with that sentence. Neither does `scenario` with `--speed`, `--work none`, `--send-one` or `--route`: all of it is done at once or dropped at once. While the person presents, `select`, `show-only`, `focus`, `hide`, `show`, `2d`, `3d`, `frame`, `zoom`, `pan`, `open` and `close` leave their view alone and print `The person is presenting: their view was left alone. Use show_scenario to drive the talk.` (exit 5); `say`, `scenario`, `flow` and `present` are still taken |
| `superglass view <diagram> open <shape>` / `close` | open the diagram inside a shape; go back out |
| `superglass view <diagram> say <message> [--tone info\|success\|error]` | show a short message on screen |
| `superglass live <diagram> < events` | pass [live events](live-feed.md) on to every tab that has the diagram open: one JSON value a line on standard input, an event (`{"from":"A","to":"B"}` or `{"node":"A"}`, shapes by the name written on them) or a list of events. The shapes and the connector an event names light up for a moment. Up to 500 events go in one message, at the most 50 messages a second for one diagram; the events are sent when standard input has ended. `--events <file>` reads them from a file, not from standard input. Prints `Passed 3 events on to 1 tab.`; exit 0 when a tab got events, 5 when none did, 2 when no event came |
| `superglass view <diagram> scenario <name> [--view build\|story\|simulate\|observe\|bottleneck\|movie\|phases] [--part lead\|load] [--what-if <name>\|none] [--lens <lens>] [--work lead\|<n>\|slowest\|costliest\|failed\|none] [--speed <speed>] [--send-one] [--route on\|off] [--luck worst\|typical\|best\|own] [--pick <shape>] [--play \| --beat <n> \| --time <s>] [--present \| --no-present]` | go to the AI factory interface and take this scenario in hand; open that view; choose the part on the stage (the lead, or the load); put a what-if on the stage (`none` takes it off) and a lens (what the shapes show and what is lit: `none`, `setup`, `by`, `memory`, `unattended`, `record`, `people`, `teams`, and with a run `waiting`, `load`, `cost`, `time`, `outcomes`); follow a piece of work (`--work none` stops following); set how fast it plays (`--speed 0.25`, `0.5`, `1`, `2`, `4`, `8` or `16`, the steps of the playback bar, or `faster` or `slower` for one step; it plays and pauses nothing, and the answer says the speed afterwards); send one piece of work into the run now, as the person's own key does (`--send-one`; where no run stands one is made first; a program sends at most 50 pieces into one run, and one more is refused until another scenario is chosen or the page is loaded again); in the Story view, light everything that the story told so far or only its step again (`--route on`, `--route off`); show one of the 40 runs of the load on the stage: the worst, the typical one, the best, or the scenario's own run again (`--luck worst`; the 40 runs are worked out in the Simulate view, and the answer says why not where they are not counted); select a shape by what is written on it and bring it into view (in Observe its first row is picked; in the other views what waits for it is lit and framed with it, where work waits for it); play it, or go to step `n` (1 is the first) or to a moment and stop there; present, or leave presenting. With no `<name>`, `--speed`, `--work none`, `--send-one`, `--route` and `--luck` are asked where the tab stands: the tab is taken nowhere, and every other option needs the scenario named (exit 2). With `--work` the answer says which piece of work is followed (`Following "Task 12".`), and `superglass view <diagram>` then says all of it in words. Exit 4 for a what-if, a step, a shape or a piece of work that is not there (with what is), 2 for a part, a lens, a `--work` or a `--speed` that is not one |
| `superglass view <diagram> flow [play \| pause \| stop \| burst] [--only <shape>]… [--all]` | play, pause or stop the data flow of the Basic interface. `burst` sends one burst of packets, from the shapes the person has selected or from every source, with nothing saved; it takes no `--only` and no `--all`, and the answer says how many packets went. `--only "Rider [Person]"` shows only the data that shape sends, like clicking its row in the colour legend above the play bar. Use the label shown in the legend or the shape's id. `--only Loops` names the row Loops, which keeps the arrowheads on loops moving. Repeat `--only` for more shapes. `--all` shows every colour again. If the name matches no row of the legend, nothing changes: the command lists the rows that exist and exits with code 4 |
| `superglass view <diagram> record <start \| stop \| play \| discard>` | Record of the Basic interface, like the button at the top right of the canvas: start a take of what happens on the canvas (your own changes too), stop it, play the take that is held, or discard it. A take that the person began is theirs to discard: `discard` is refused for it with exit code 4, and so is a `view` command that would take the tab out of Basic while it is recorded or held. `stop` also ends a replay and cancels a film that is being saved; while a take plays or is saved, any other `view` command is dropped after its three seconds and says that a recording plays. It needs a tab that a person has open in Basic. The answer says how the take stands, and `--json` has it as `view.record`. The person saves a take as a film with Save beside Play, and an agent saves a kept recording as one with `superglass export <diagram> --what recording --out <file.mp4>`. What cannot be done is refused in a sentence that says what to run next, and the command exits with code 4 |
| `superglass view <diagram> theme dark\|light`, `… waits on\|off`, `… spotlight on\|off` | turn a switch of the person's page, as their own command does: dark or light, the signs for waiting work in AI factory, the spotlight while presenting. Their browser keeps it as after their own press, and nothing is written into the diagram. Each is done at once or not at all, on one page, and the answer is what that page said: it changes nothing while the person drags, types, has a window open, presents or records a take, nor where a program or the person turned that switch less than two seconds before or 8 times since the person last pressed a key, and `waits` is refused on a page in Basic. Exit 2 for a word after the verb that is none of its two |
| `superglass view <diagram> moving on\|off` | let every travelling dash and pulsing glow on the person's page move, or hold them still, as their own command does. No browser keeps it: a reload starts them again, and nothing is written into the diagram. It is a switch of the page, not the `animate` of a connector, which `updateConnector` sets for good. Done at once or not at all, on one page, and the answer is what that page said; what holds the three switches above holds it too, and where the person's system asks for less motion it is refused with that reason. Exit 2 for a word after the verb that is not `on` or `off` |
| `superglass view <diagram> phase <phase \| none \| next \| back>` | show the drawing as of one phase on the person's canvas, by the phase's name or id, like a press on the phase bar; `none` shows every phase again; `next` and `back` step one phase on or back, like the arrows of the phase bar, and the answer names the phase now in hand (a phase with such a name or id comes first). The tab stays where it is, nothing presents and nothing is saved; a phase that the drawing does not have is refused with the phases it has |
| `superglass view <diagram> pose '<json>'` | lay the person's whole camera in one step: one JSON text with `position`, `target`, `projection` and `zoom`, as the camera that `view` prints. The camera flies there as to a saved view, in the 2D or the 3D view that the pose is of. A number out of range, a missing field or an unknown one is refused and nothing moves |
| `superglass view <diagram> breakpoint <set \| clear> <shape>`, `… breakpoint <clear-all \| put-back \| next \| back>` | what the person does with a breakpoint, by their own commands: set one on a shape (its label or its id) or clear it, clear all of them, put the cleared ones back, put the run at the next arrival at a breakpoint, or back at the stop it left. It prints what the page then says (`What became of it: done; Cleared the breakpoint.`), or the sentence by which the page refused. `superglass view <diagram>` lists the shapes that have a breakpoint and, at a stop, where the run paused |
| `superglass view <diagram> present [next\|back\|first\|<n>\|end] [--interface factory\|basic]` | present where the tab is: the stage alone, which the person walks slide by slide with their own keys (a slide is a step of the story in AI factory, a saved view in Basic, a phase in the Phases view). It prints the keys by which the person walks it and the slide in hand. With `next`, `back`, `first` (in AI factory the start, before the first step) or the number of a slide, from 1 to 1000: turn the slide; with `end`: stop presenting; `--interface`: take the tab to AI factory (`factory`) or to Basic first. Where no slide was turned it says why in one sentence and nothing moved (`No presentation runs on this tab, so no slide was turned. "superglass view <diagram> present" starts one.`, exit 4); a word that is no slide is exit 2 |

These change what is on screen in every tab that has the diagram open and **never the diagram**: nothing is saved
and there is nothing to undo ([the view](api.md#the-view-what-a-person-is-looking-at-and-changing-it)). They need
the server (the view lives in the app) and exit with 5 when nobody has the diagram open. `--in <sub-diagram>` names
the inner diagram the shapes belong to when it is not the one that is open (`--in root`: the main diagram): the tab
is taken there first, and the answer says so; `--actions '<json>'` sends a list of actions as it is, and
`--actions <file>` or `--actions -` reads the list from a file or from standard input. A value that begins with
`[` or `{` is the list itself; anything else is the name of a file (`null`, `"x"` or a number names a file), so
a file whose name begins with `[` or `{` is written with `./` before it. A file saved with a byte order mark is
the same file.

Negative coordinates are written as they are: `--at -40,-280`. Any other value that starts with a dash needs
`=`: `--label=-draft`.

### Factories and scenarios

A diagram is also a factory that runs ([Factories and scenarios](api.md#factories-and-scenarios)). These need no
browser, and work on a server, a workspace folder or a file alike.

| Command | |
| --- | --- |
| `superglass factory <diagram> [--only findings\|scenarios\|movies] [--scenario <name>]` | (`--only`: that part alone, `movies` being each movie told whole in words with its camera marks, what is too fast and what is not played, where a camera mark whose way in ends after its own second says `is on this view at <second>` and a way in that the next camera mark hurries says `camera mark 8 follows at once and hurries it: give that one time first` in place of a length, and without `--only` a movie's one line ends with what there is to look for, `; 2 ways in too fast; 1 camera mark not played`; `--scenario`: one scenario told whole, the findings of the others left out (alone it does not shorten the answer, which then ends with the line that names `only`); `--only findings --scenario <name>`: the drawing's findings and that scenario's) how it will run: how the drawing is read, the parts with their numbers (what was set is marked), the connectors that are not plain hand-offs, what is left to fix (numbered, each finding with its fixes by name; ideas after them, under "Ideas"), what was marked as intended, the scenarios with what they send, the kinds of work and the office hours |
| `superglass scenarios <diagram>` | list the scenarios: its own in their order, each with what it sends ("20 at once", "a stream for a working day", "a tour") and how many steps and what-ifs it has, then the one every diagram has, "A working day" |
| `superglass scenario <diagram> <name>` | show one: its lead and its load, its numbered steps, its changes, its what-ifs and its expectations, and what about it cannot happen on the drawing |
| `superglass scenario <diagram> <name> --from <file\|-> [--dry-run] [--strict]` | make it, or replace the fields the JSON gives: the fields of [`setScenario`](api.md#setscenario) (`steps`, `load`, `starts`, `changes`, `addWhatIf`, `whatIfs`, `expects`, `clock`, `about`, `name`, `index`); a bare list is the steps. `addWhatIf` adds ONE what-if and leaves the others (a line that `superglass run --plays` gives for a thing to try is taken as it is); `whatIfs` gives the whole list anew. Work that starts inside a shape leaves it by a connector that comes out of the shape it is at, and never visits the outer shape |
| `superglass scenario <diagram> <name> --add-step "<words>" [--at <shape> \| --hop "<A -> B>"] [--after <step>] [--dry-run]` | add ONE step with that caption and leave every other step as it is: `--at` is the shape it points at, `--hop` the connector it travels, `--after` the step it follows (`0`: first; left out: after the last). A `<step>` is its number (1 the first, as the steps are numbered when the scenario is shown) or its id (`st4`). The answer says what was done and gives the ids of all steps in order |
| `superglass scenario <diagram> <name> --set-step <step> [--say "<words>"] [--after <step>] [--dry-run]` | change ONE step: `--say` replaces its caption (its notes, camera and shown shapes stay), `--after` moves it |
| `superglass scenario <diagram> <name> --remove-step <step>[,<step>…] [--dry-run]` | take steps away: all found, or none removed; `superglass undo` brings them back |
| `superglass scenario <diagram> <name> --remove-what-if <name> [--dry-run]` | take ONE what-if away, by its name or id; the others and every kept run stay |
| `superglass scenario <diagram> <name> --remove [--dry-run]` | remove it |
| `superglass run <diagram> [<scenario>] [--part lead\|load] [--what-if <name>\|none] [--compare no-what-if\|as-drawn\|<what-if>\|<kept run>] [--trace lead\|<n>\|slowest\|costliest\|failed] [--import <file\|->] [--plays] [--at <seconds>\|worst] [--prove] [--seed <n>] [--lucks <n>] [--as-drawn] [--keep <name>] [--phase <name>]` | run a scenario (default: the diagram's first, else "A working day") and print what it came to: first the headline the app's strip shows, for a load the verdict in one sentence and the rows of the card, then what is worth a look (each finding with its fixes by name), the expectations and where work waited most, and for a load the bottleneck: the one place that limits how much the factory gets done, or that there is none, in the sentence of the app's Bottleneck card. The result is simulated, and the last line says so |
| `superglass pattern list \| show <pattern> \| make <pattern> [--answer <question>=<answer>]… [--reference <file>] [--name <name>] [--id <id>] [--theme <theme>] [--dry-run]` | start from a pattern: answer a few questions and get a factory that runs, with its story and its load. `list`: every pattern with its questions, and the reference factories that ship; `show`: one pattern, with each question, what may be answered and the usual answer; `make`: makes the drawing and puts it into the workspace, and says what it made, the answers it used, what is left to fix, whether the factory keeps up with its work, and the figures that verdict stands on. `--answer`: an answer, as `list` offers it, once for each question (`--answer work=60 --answer review=person`); a question with no `--answer` gets its usual answer. `--dry-run`: keep nothing, say what would be made. `--reference <file>`: make from a reference factory's file (answers somebody signed, or their drawing) in place of `<pattern>`. `--name`, `--id`, `--theme`: the drawing's name, its id in the workspace, the shape theme to draw it in |

What the flags of `superglass run` do:

| Flag | |
| --- | --- |
| `--part lead\|load` | the **lead** is the scenario's first piece of work alone, as the Build and Story views play it (it takes the typical time at every shape); the **load** is everything the scenario sends, as Simulate plays it. Without it: the load when the scenario has one, else the lead |
| `--what-if <name>` | run it with this what-if of the scenario (its name or id; `none` for none). The run is then compared with the same run without it ("was" beside every number), unless `--compare` says otherwise |
| `--compare <what>` | `no-what-if`, `as-drawn` (without the scenario's own changes too), the name of another what-if, or the name of a kept run |
| `--trace <which>` | also print what happened to one piece of work, visit by visit: `lead`, `slowest`, `costliest`, `failed`, or its number (1 is the first that entered) |
| `--import <file>` | read a **recorded run** from this trace file (`-` for standard input) in place of simulating one, and print it on this diagram ([below](#a-recorded-run-superglass-run---import)). Only `--trace` goes with it |
| `--plays` | also print the things to try on the bottleneck, under the five of the playbook, in order: each with why in this run's numbers, what to watch, and the line to copy into a scenario's `addWhatIf`; what does not fit, with the reason; and what was tried so far (every what-if of the scenario is worked out for it). Of a lead nothing is listed to try: one piece of work shows what holds it, not what holds the factory back. Not with `--as-drawn` |
| `--at <moment>` | also print what work waits for at a moment, a line a shape that holds work up, and under them a line for a shape that waits there with its place kept (how long so far, what it waits for and what it keeps meanwhile): seconds from the start of the run, or `worst` (the bottleneck's worst moment). `superglass view <diagram>` gives the seconds of the person's playhead in brackets (`Playback: paused at Sat 08:45, 5 days in (431,100 s)`). A moment after the end of the run is refused with how long the run is |
| `--prove` | also print the trials that test the bottleneck (its own lever, one more at once there, one more at once at the second line, then up to five other shapes), a line each; each is worked out here and nothing is written into the diagram. They try the scenario with no what-if, each its one change alone, so `--prove` is refused together with `--what-if`: ask the two one at a time. Not with `--as-drawn`. Of a lead (`--part lead`) nothing is tried, and the text says why |
| `--seed <n>` | different chances than the scenario's own seed gives |
| `--phase <name>` | the run of the drawing as of one of its phases, by the phase's name or id; without it a drawing with phases is run with all phases at once, and the text says so. Not with `--keep` |
| `--lucks <n>` | also count over this many runs, 2 to 200 (the app's card counts 40), and print before the last line on how many of them the verdict and each expectation hold ([below](#many-runs-at-once-superglass-run---lucks)). The runs are the scenario's own and the ones after it, whatever `--seed` says; the run that is printed and the exit code stay those of the one run |
| `--as-drawn` | leave the scenario's changes and every what-if out |
| `--keep <name>` | keep this run's summary in the diagram under a name, to compare later runs with. The name is kept as a diagram keeps one: on one line, without control characters, at most 200 characters |

`superglass run` exits with 0, with 4 when one of the scenario's expectations is not met (so a script can stop on
it) or when a what-if, a scenario or a kept run is not there (the message lists the names that are), and with 2
for a part or a trace that is not one. Every drawing is run. Where nothing in the drawing says how work runs,
no load is worked out unasked: without `--part` the scenario's first piece of work is run, `--part load` works
the load out on the usual numbers of each kind of shape, and the first line says which. `--json` prints the
keys of a run in every case.

**Movies.** Two operations of `superglass apply` make and change a movie, a film of a story with its camera:
`{ "op": "setMovie", "movie": "Launch film", "story": "<a story>", "make": "auto" }` makes one as the app's one
press does and answers with its length and its camera marks; the same operation with `name`, `opening`, `ending`,
`shape` or `captions` changes it, and with `addMark`, `setMark` or `removeMarks` sets where its camera is (a
moment of the film, and a view: the whole, the step, a camera, shapes by name with a viewpoint, a saved view);
`{ "op": "removeMovie", "movie": "Launch film" }` removes it. The movie is then in the Movie view's list, and its
film is exported from there. [docs/api.md](api.md) has every field.

#### Many runs at once: `superglass run --lucks`

One run is one draw of the chances. `--lucks 40` works the same scenario out forty times beside it, each with different chances, the scenario's own
and the ones after it, and prints the count before the last line of the run's own text: on how many runs the
verdict holds, each smaller group with its runs by number, each expectation, the range of the lead time and
of the cost, and where the run above stands. They are the counts of the card in the app's
Simulate view, which always counts 40.

```bash
superglass run ticket-line "A working day" --lucks 40
```

```
5 of 20 done, 3.1 h typical, $5.04 each
…
Over 40 runs (1 to 40):
- Falls behind at Reviewer on 31; keeps up with little to spare on 9 (runs 4, 9, 11, 14, 24, 25, 27, 35, 39).
- Lead time 47 min to 5 h typical; cost $1.62 to $9 each.
- Run 1, the one above: better than 9 of the 40, by how much gets done (5 of 20 done). The worst is run 38, the typical one run 20, the best run 4.

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

`--seed 4 --lucks 40` prints run 4, one of the nine that keep up, and counts the same forty: the
last line of the block then says where run 4 stands. With `--what-if` the same runs are counted with no
what-if too, and one line more says the pair ("With no what-if it keeps up on 37 of 40 runs."). A scenario
with expectations gets a line for each ("- Expected: Cost for each one done under $0.60: met on 39 (not on
run 20)."). With `--json` the answer has `lucks`, the same as ids and numbers
([POST …/runs with `lucks`](api.md#many-runs-at-once-lucks)). Above the count the run is printed as without
the flag, but for two things the count answers: its line "Cannot say: …" no longer says "One run. Different chances
change this: run it again.", and the note "Few pieces of work: different chances change this a good deal." is not said.

The flag always takes its number: `--lucks` alone is refused, in a sentence that says what it takes
(`--lucks needs a number of runs, 2 to 200: --lucks 40.`, exit 2), and so is what is no whole number
(`--lucks must be a whole number from 2 to 200, not "x".`, exit 2) and a number out of range
(`--lucks must be a whole number from 2 to 200, not 500.`, exit 4). Where chance plays no part
(`--part lead`, a scenario of one piece of work, a tour) nothing is counted and the block is one line: "No
runs were counted. One piece of work goes the main way: chance plays no part." The exit code is that of the
one run that is printed (4 when one of its expectations is not met), whatever the other runs say; `--keep`
keeps that one run, and nothing of a count is written. Without a server the command counts in its own
process and simply waits; forty runs of a large load take some seconds. Through a server one count is
worked out at a time, and a count whose command was stopped before the answer is called off.

#### A recorded run: `superglass run --import`

```bash
superglass run my-factory.superglass.json --import last-night.otlp.json                  # what happened, where, and which names have no shape
superglass run my-factory.superglass.json --import last-night.otlp.json --trace slowest  # the steps of one piece of work, in the order they happened
superglass run support-desk --import - --json < last-night.otlp.jsonl                # from standard input, as JSON with "recorded"
```

`--import <file>` reads a trace of a run that really happened (OpenTelemetry's traces as JSON, or what AWS
X-Ray's BatchGetTraces answers: [traces.md](traces.md) says which files are read and
[how a person comes by one](traces.md#how-a-person-comes-by-a-file)) and prints that run on the diagram:
nothing is simulated. First the headline (`Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the
trace`); `Work` and a line a piece of work, or with `--trace` the steps of that piece of work in the order
they happened; `Worth a look`; how many spans are placed on shapes, each name of the trace that has no shape
(`- 1 span at "search_orders" has no shape`), each pair of shapes the trace went between with no connector,
and what was left out; last `Recorded 21 Nov, 14:02 UTC, read from last-night.otlp.json. Nothing here is
simulated.` With `--json`: the report of [POST …/runs with `import`](api.md#a-recorded-run-import), with
`recorded` (`names`: a row a name, with its shape's id or `null`). The samples in
`src/factory/traces/fixtures/` are made up: no system wrote them.

**Which files are read, and what leaves the machine.** Two: the trace file, read by the command itself
(any file you type, or standard input), and the diagram (its file, its workspace folder, or the server it
lives on). The trace is sent nowhere, not to the server either: the run is read in the command's own
process. What is printed names the file by its base name, never by its folders, and holds the names the
trace uses for its agents, tools and models. What was said in the run (a prompt, an answer, a tool's
arguments) is never read.

**To give a name of the trace a shape**, keep it with the shape and run the command again. There is no
command of its own for it: `updateShape` with `facts` does it (the fact "Trace names", a comma between two
names; `facts` replaces the shape's whole map, so give the others again):

```bash
echo '[{ "op": "updateShape", "shape": "Bedrock", "factory": { "facts": { "Trace names": "example-model-1, example-model-2" } } }]' | superglass apply my-factory.superglass.json -
```

`superglass factory` then says the kept names on a line of their own under the shape, each in quotes, and
`superglass outline` in the same quotes on the shape's line (`in a run: said: Trace names: "example-model-1", "example-model-2"`).

**Refused** (exit 4, one sentence, nothing printed and nothing written): a file that is no trace, by its
kind where that is known (a Superglass diagram, a CloudWatch Logs export, "none of the files Superglass reads as a
recorded run"); a file over the reader's limit (64 MB); a trace of which nothing is placed, with its names
and their counts; `--trace costliest` where the trace says no cost; and every other flag of a run beside
`--import` but `--trace`, by the flag that was typed (`A recorded run is read as it happened: --seed reads a
simulated run. With --import give --trace or nothing.`), a scenario's name too. A recorded run is not set
beside a simulated or a kept one, and is not kept. A file that is not there exits with 3, and so does a
folder where the file should be (`<its path> is a folder, not a file.`).

Run properties are set with `superglass apply`: `factory` on `addShape`, `updateShape`, `connect`,
`updateConnector` and in `updateWhere`'s `set` ([run properties](api.md#run-properties-factory-on-addshape-updateshape-connect-updateconnector-and-updatewhere)).
A what-if is tried without changing the drawing; `adoptWhatIf`, through `superglass apply`, writes one into it.
A fix that `superglass factory` names is made the same way, with the operation it stands for and an outcome by its
name: "Send it to a person: Reviewer" is `{ "op": "connect", "from": "Coding agent", "to": "Reviewer",
"factory": { "on": "gaveUp" } }`, where the text says "gave up"
([the standard outcomes](api.md#run-properties-factory-on-addshape-updateshape-connect-updateconnector-and-updatewhere)).

```bash
superglass new "Ticket line" --from-ops skills/superglass/examples/ticket-line.ops.json
superglass factory ticket-line
superglass scenario ticket-line "Ticket to merged pull request" --from skills/superglass/examples/ticket-line.scenario.json
echo '{ "starts": [{ "at": "Ticket", "count": 20, "label": "Ticket 4711" }], "whatIfs": [{ "changes": [{ "preset": "A second reviewer" }] }] }' | superglass scenario ticket-line "Ticket to merged pull request" --from -
superglass scenario ticket-line "Ticket to merged pull request" --add-step "The reviewer reads the diff" --at Reviewer --after 5
superglass scenario ticket-line "Ticket to merged pull request" --set-step st7 --say "The reviewer reads the diff and asks for a test"
superglass scenario ticket-line "Ticket to merged pull request" --remove-step st7
superglass scenarios ticket-line
superglass run ticket-line --part lead
superglass run ticket-line --part load                                 # exit 4: an expectation is not met
superglass run ticket-line --what-if "A second reviewer" --trace 7     # exit 4: an expectation is not met
superglass run ticket-line "A working day" --keep baseline
superglass run ticket-line "A busy day" --plays --at worst             # the bottleneck, the things to try, what waits at its worst moment
superglass run ticket-line "A busy day" --prove                        # the trials that test it, a line each
echo '[{"op":"updateShape","shape":"Reviewer","factory":{"workers":3}}]' | superglass apply ticket-line -
superglass run ticket-line "A working day" --compare baseline
superglass undo ticket-line                                            # one reviewer again, as it was drawn
```

`superglass scenarios ticket-line` prints:

```
1 scenario of its own, and the one every diagram has:
  "Ticket to merged pull request" (s1): 20 at once, 6 steps, 1 what-if, 1 expectation
    One ticket becomes a merged pull request; CI is red once.
  "A working day" (builtin:day, built in): a stream for a working day
    Every source sends work for eight hours, starting on a Monday morning.
See one with: superglass scenario <diagram> <name>
```

`superglass run ticket-line --part lead` prints:

```
Done in 1.2 h, $1.80

Worth a look:
- Ticket 4711 went round again, from CI back to Coding agent. The most laps were 2.

Expected:
- Merged within two hours: 1.2 h (met)

No work waited at any shape.

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

`superglass run ticket-line --what-if "A second reviewer" --trace 7` prints (the findings and the expectations
are left out here):

```
What if: A second reviewer · 19 of 20 done in 8.6 h, $1.42 each

Scenario: Ticket to merged pull request, 20 at once
What if: A second reviewer
- Reviewer: 2 at once (drawn: 1)
Compared with no what-if.

19 of 20 done, 1 failed, in 8.6 h. Lead time of the slow ones 7 h, was 1.2 days.

Done: 19 of 20 (was 19)
Lead time: 3.3 h typical, 7 h slow (was 5.6 h)
Waits most: Reviewer, 11 in line, 2.9 h (was 15)
People: 14 h, 1.2 times for each one done (was 14 h)
Cost: $1.42 each, $27, 1.8M tokens (was $1.42)

Few pieces of work: different chances change this a good deal.
…
20 pieces of work in 8.6 h: 19 done, 1 failed. $27, $1.42 for each one done. 1.8M tokens.

Worth a look
- Pull request 7 stood in line at Coding agent for 41 min, 29% of its 2.3 h.

Trace
- Pull request 7: done, 2.3 h, $0.90, 60k tokens
  - Ticket: entered, 0 s
  - Coding agent: done, 46 min, $0.90, 60k tokens
  - CI: passed, 20 min
  - Reviewer: approved, 1.2 h
  - Merged: done, 0 s

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

### Output

| Command | |
| --- | --- |
| `superglass export <diagram> --format <fmt> --out <file> […]` | `json`, `svg`, `pptx`, `pdf`, `png`, `jpeg`, `webp`, `gif`, `mp4`, `webm`, `glb` |
| `superglass export <diagram> --what story\|results\|trace\|factory\|bottleneck\|document --format <fmt> [--scenario <name>] [--part lead\|load] [--what-if <name>] [--work <which>] --out <file>` | what of an AI factory to export instead of the diagram: the **story** of a scenario (`mp4`, `webm`, `gif`, `pptx`, `pdf`, `md`), the **results** of its load (`png`, `mp4`, `md`), the **trace** of a piece of work, or with no `--work` the list of all work (`md`), the **factory** as text (`md`), or the **bottleneck** of its load with the things to try and what was tried, as text for a person (`md`; of a scenario with no load: what holds its one piece of work), or the **document**: the design document of the whole drawing, its text alone (`md`; every scenario, eight at the most, each run as the document runs it, so no option of a run goes with it; with no `--out` the file is `<diagram> - design document.md`). `md` is Markdown, written directly, with no browser. A format that `--what` does not have, and `md` with no `--what`, exit 2 and list the formats there are |
| `superglass export <diagram> --what open-factory --dry-run` | the factory folder that the drawing was made from, as the drawing says it now: `The factory folder of "ticket-line": 11 files, all as they were read.` After a fact of a shape was changed or a shape was renamed, it says how many files stand as they were read, then each file that changes with its count of values, then each folder or file that moves with a new name, then a line for each thing that is not written, with what to do (`--json`: `{ factory, files, bytes, written, changed, moved, notWritten, differs }`, each file as `{ path, bytes }` with the path and the size that it would have). Nothing is written, and no `--format` or `--out` goes with it. A diagram file that was changed by hand may hold files that a factory folder cannot have: each reason gets a line `Left out: ...` with its count and its first three names (`--json`: `leftOut`). A drawing that keeps no folder and has no shape of the Open Factory Spec pack says so, with exit code 4. One that you drew by hand with the pack says the files that would be written, or each shape that stands in the way with exit code 4 (`--json` adds `drawnByHand`) ([open-factory.md](open-factory.md)) |
| `superglass export <diagram> --what open-factory --out <folder> [--replace]` | writes that folder to your disk as the drawing says it now: each file under its path in `<folder>`, which is made if it is not there. `--out .` is the folder that you run the command in; an `--out` that is empty or all blanks is refused. It says what `--dry-run` says, then what it wrote. A file that is there with the same bytes is left. Where a file there differs, nothing is written and the files are named, with exit code 4, unless you add `--replace`. No link is followed at `<folder>` or below it, and nothing is deleted. Where a link above `<folder>` leads elsewhere, the answer names the folder that the files stand in. A name that not every disk can hold, such as `nul`, is not written. Files that are left out are said as `--dry-run` says them and the rest is written; if `factory.yaml` is left out or the drawing keeps none, nothing is written, with exit code 4. A second name that a write that was cut left beside a whole file is named and left for you to remove (`--json` adds `out`, `made`, `replaced`, `unchanged`, `programs` and `stays`, `realOut` where a link above the folder leads elsewhere, and `leftover` where such a name stands). A drawing that you drew by hand with the pack is written into a folder that is new or empty, never over a file, and `--replace` is refused ([open-factory.md](open-factory.md)) |
| `superglass export <diagram> --what movie [--movie <name>] --out <file.mp4\|.webm\|.gif>` | the film of a movie (default: the first), as the Movie view plays it; with `--format png --second <s>` one picture of the film at that second |
| `superglass export <diagram> --what recording --format md --out <file.md\|->` | the recordings that the server keeps of the drawing, as text: how many, then a line each, the one made last first, with the name that the server gave the recording, when it was made, its length in seconds and its weight; then how many more are kept under other names. A recording is told by the name of its drawing, so two drawings of one name share one list. It needs a server that answers this computer alone: with `--dir` and no server it is refused, and no other option goes with it |
| `superglass export <diagram> --what recording --out <file.mp4\|.gif\|.webm> [--option take=<name>]` | one kept recording as a film, as it was recorded: the one made last, or the one that `--option take=<name>` names by its name in the list. Under `Wrote`, the command prints which recording was filmed. The film shows what the pointer brought up: the highlight, the card with its notes and links, and the moving dots of what it was on. `--option hover=false` leaves these out. Add `--option pointer=true` for an arrow where the pointer was, with a ring at each press, `--option canvasTools=true` for the grid, the outline and the handles of what was selected and, in the 3D view, the view cube and the frame of the layer in hand, and `--option labels=true` for a panel with the name of the phase and the title of a chosen command. It needs a running server on this computer with the app built and Chromium: with `--dir` and no server it is refused, and no server is started; a recording that is no longer kept when it is filmed ends the command with exit code 3, and a server that hands out other recordings just then with 4 (ask again in a moment) |
| `superglass export <diagram> --what recording --script <file.json\|-> --out <file.mp4\|.gif\|.webm> [--duration <s>]` | a video made by a script, with nobody at the screen and no tab open. The file holds a list of timed steps as JSON; `-` reads them from what is piped in. A step says its second in the video (`at`) and what the view does then (`actions`): `view`, `showOnly`, `showAll`, `focusLayers`, `openDiagram` or `closeDiagram`. A step can go into the diagram inside a shape (`openDiagram`) and come back out (`closeDiagram`), each as a cut. Under `Wrote`, the command prints how long the video is and how many steps it has. The video cuts from one step to the next, the drawing is not changed and no recording is kept. A video is 120 seconds at the most, 60 seconds as a gif, and a script is 2 MB of text at the most. For a video in the size of a slide, 1920 × 1080 pixels, add `--option viewport.width=1920 --option viewport.height=1080`; `--width` and `--height` are the size of a picture and are refused here. It needs a running server on this computer with the app built and Chromium: with `--dir` and no server it is refused, and no server is started. `--script` is given once, and not with `--option take` or `--option script`. A script that the server refuses ends the command with exit code 4, and so does a file of more than 2 MB; an empty file and a file that is not JSON are errors of usage (exit code 2). The steps, every bound and every refusal: [A video made by a script](api.md#a-video-made-by-a-script) |
| `superglass export <diagram> --what definition --out <file.yaml\|.yml\|->` | the definition file of the drawing: the file that the command "Save the definition as a file" saves in the app. It needs no `--format`: the definition has one format, yaml, and `--out` may be left out or name a file with any ending but that of another format. With no `--out` the file is written into the folder that you run the command in, under its own name, `<factory>.definition.yaml`, and never over a file that is there. Under `Wrote`, the command prints how much the file holds and, under `Not in the file:`, what of the drawing is not in it. A drawing with no slot gets no file. No other option goes with it |
| `superglass screenshot <diagram> --movie <name> --second <s> --out <file.png>` | ONE frame of that movie's film at that second, as the film's file has it (`--second` is needed: there is no default): look at what you authored (`superglass factory <diagram> --only movies` says each camera mark's second) |
| `superglass screenshot <diagram> --out <file.png> [--view 3d\|2d] [--camera <name>] [--layer <layer>] [--shapes a,b] [--only a,b] [--phase <name>] [--labels billboard\|flat\|document] [--layers-apart]` | a 1600 x 1000 picture to look at: the whole diagram, one layer alone, or a close-up of some shapes. With `--view 2d`, `--layers-apart` draws each layer below the one above it. `--only a,b` shows those shapes alone, each where it stands in the picture of the whole diagram. `--labels flat` (and `document` on a diagram whose labels are flat) lays every shape name and zone title as the diagram has it, with no readable copy facing the screen; with `billboard` (the default) the name under a picture shape still lies on its layer, and one too small to read there is drawn again facing the screen; a connector's label always faces the camera, and a camera lower than 20 degrees (`front`, `side`) stands every name up. Where the words of connectors come out under 8 px high, a line under `Wrote …` says how high they are and the setting or the size of picture that makes them 11 px, or from `front` and `side` the view to take and its size (`said` with `--json`). It says the same of the names of shapes that cannot be read, and in the flat view how many find no room beside their shapes. A shape gets a label mode of its own by `superglass apply`: `"labelMode": "flat"` or `"billboard"` in its `style`, and `null` takes it off |
| `superglass screenshot <diagram> <diagram> … \| --all [--every-level] --out <folder>`, and the same for `superglass export … --format <fmt>` | a file for each into one folder, which is made if it is not there. `--all`: every diagram of the workspace in the order of `superglass list`. `--every-level`: each drawing, then every diagram inside its shapes (a PDF or a deck holds them all already, so it does not take the option). The files are called `shop.png`, and `shop--g1-inside-the-till.png` for the diagram `g1` of `shop`; a file of that name is replaced, so give another view another folder. A drawing (`--format json`) replaces none: a file that holds the same drawing is left and counts as written, so the same export into a folder of copies passes again, and one that holds something else is left and said (4). The last line says how many texts (`svg`, `md`, `yaml`) replaced a file. A line for each as it is done (`shop: Wrote …`), in the order of the list, then `Wrote 27 of 28 files into …. Not done: mill.` One that fails is said in its place and the others are made. Pictures are drawn up to four at a time, by a running server as from a folder (`--dir`), where one server is started for the whole list and ends with the command. Exit: the code of the first that was not made (3: no such diagram, 4: refused, 1: its picture failed). Where no server answers, or no Chromium starts at all, the run stops there with 5. After the third file, a run that has more than a minute to go says about how long. A command that is stopped leaves each file whole, the new one or the one that was there, and says what it wrote; one that lays out a drawing of more than 200 connectors itself (svg, pptx) ends at once, without the last line. 500 files at the most |
| `superglass screenshot <diagram> <diagram> … \| --all [--every-level] --sheet --out <file.png>` | all of them in ONE picture: a cell for each, with its name and its id under it, to see which are empty, crowded or cut off. One picture holds 20; the next 20 go to `all-2.png`, then `all-3.png`; a file of such a name is replaced too, and the line of each picture says where one was. `--view`, `--camera`, `--theme`, `--background` and `--labels` hold for every cell; what shows a part of a drawing or sets a size is refused. One that could not be drawn keeps its cell, which says why, and has a line of its own (`mill: not drawn: …`). With `--camera clearest` a line says from where each is seen, where they differ. The last line gives the command that takes one of them by itself. Exit: the code of the first that was not drawn |
| `superglass screenshot <diagram> --scenario <name> [--part lead\|load] [--what-if <name>] [--lens <lens>] [--work <which>] [--beat <n> \| --time <s>] --out <file.png>` | the AI factory's stage with that scenario's run on it: the work at a step (1 is the first, and the default) or at a moment, a what-if, a lens with its legend, a piece of work followed. Add `--shapes` to close in on a step: the picture shows those shapes with the step lit. `superglass export` takes the same flags for a picture or a video |
| `superglass embed <diagram> [<diagram> …] \| --all [--head \| --body] [--view 2d\|3d] [--play auto] [--screen phone\|computer] [--names off] [--height <pixels>] [-o <file.html> [--title <text>] [--offline]]` | the block of HTML that shows the diagram live in a page of your own: the element that holds the diagram, then the script line. Several diagrams, or `--all`, with `-o`: one page with each of them live. A diagram file alone is enough: no server and no browser. With `-o` and `--offline` the viewer is written beside the page, and the page opens with no internet. See [A diagram in a page of your own](#a-diagram-in-a-page-of-your-own-superglass-embed) |
| `superglass scaffold <diagram> [--out <folder>] [--dry-run] [--force] [--phase <name>]` | a starter repository made from the drawing: a README that tells its story and says where to begin, a folder for every agent, a page for every gate, store, model, tool, pipeline, test suite and environment, the drawing and its design under `docs`. Every place the drawing does not answer says `TO WRITE:`; nothing is invented. `--force` writes an earlier starter again and keeps every file a person changed. [scaffold.md](scaffold.md) |

`--format` may be left out when `--out` has the extension; `--out` may be left out (the file is then named after
the diagram, in the current folder); `--out -` writes the file to standard output. Without `--out` nothing is
overwritten: if a file or a folder already has that name, the command writes nothing, says so and exits with 4.
The same happens if a server names the file and the name does not end with the format's extension, holds an
invisible or control character, ends with a space or a dot, or, for a Markdown export, is a name that agent
programs read as their instructions, such as `CLAUDE.md` or `AGENTS.md`. With `--out` the file you name is written,
replacing one that exists; where that name is a link, nothing is written and the command exits with 4. A file that would be a diagram's second one in its folder is not written: the command
says which file is there and exits with 4.

| Flag | [Export option](api.md#exports) | |
| --- | --- | --- |
| `--view 2d\|3d` | `mode` | the flat view from above, or the 3D view (default) |
| `--camera <name>` | `view`, or `camera` | `iso` (default), `top`, `front`, `side`, `clearest`, or a saved view's name or id. `clearest` looks from where the fewest shapes, names and labels are hidden, and the answer says from where, with the `saveView` that keeps it. With the flat view asked too, a camera still gives a picture of the 3D view; only a saved view that looks straight down without perspective keeps it flat. |
| `--width <px>`, `--height <px>` | `width`, `height` | pictures and video |
| `--height auto` | `height` | png, jpeg and webp: the height that fits the drawing at this width, flat and in 3D, so that a wide drawing gets no empty bands above and below it. It is reckoned by the command from the drawing, for each picture by itself, from a fifth of the width to twice the width; the answer says the size (`1600 x 412`). For a picture of the whole diagram: not with `--layer`, `--shapes`, `--phase`, `--scale`, a scenario or a movie |
| `--scale <n>` | `scale` | pictures: a multiple of the 1600 x 1000 stage |
| `--background <c>` | `background` | `document`, `transparent`, or a colour |
| `--theme dark\|light` | `theme` | the app's own theme: the file keeps the colours of the drawing, so it is the same |
| `--in <sub-diagram>` | `diagram` | export the diagram inside a shape, by its id (`g1`) or its name |
| `--phase <name>` | `phase` | the drawing as of one of its phases, by the name or the id of the phase: the file shows what is there in that phase, and a file that the command names itself has the phase in its name. Not with `json`, a scenario or a movie |
| `--only <a,b,…>` | `only` | pictures: these shapes alone (ids or labels), each where it stands in the picture of the whole diagram, so that the pictures of a diagram built up step by step line up. Where the server runs an older build than the command and does not know `only`, nothing is written: the command says to stop that server and start it again, and exits with 5 |
| `--include-inside`, `--no-include-inside` | `includeSubDiagrams` | PowerPoint and PDF: a section for each diagram inside a shape (on by default) |
| `--include-view`, `--no-include-view` | `includeView` | PowerPoint and PDF: open with a picture of the 3D view, from `--camera`. A PDF does where nothing is said, a deck does not |
| `--per-layer`, `--no-per-layer` | `perLayer` | PowerPoint and PDF: a slide or page per layer |
| `--layers-apart`, `--no-layers-apart` | `layersApart` | the flat view, SVG, PDF and PowerPoint: draw each layer below the one above it, or each where its shapes stand. It is of this one file; without it the file is as the diagram is set ([`setSettings`](api.md#setsettings) `layersApart`) |
| `--duration <s>`, `--fps <n>` | `duration`, `fps` | video |
| `--script <file\|->` | `script` | with `--what recording`: the steps of a video made by a script, as JSON in a file, or `-` for what is piped in; `--duration` goes beside it |
| `--what <what>` | `what` | `diagram` (default), `story`, `results`, `trace`, `factory` or `bottleneck`: what of an AI factory to export; `definition`: the definition file of the drawing |
| `--scenario <name>`, `--part lead\|load`, `--what-if <name>` | `scenario`, `part`, `whatIf` | which run: the scenario (default: the diagram's first), its lead or its load, with a what-if |
| `--lens <lens>`, `--work <which>` | `lens`, `work` | a picture or a video of a run: the lens, with its legend, and the piece of work to follow; with `--what trace`, the piece of work to trace |
| `--beat <n>`, `--time <s>` | `beat`, `time` | a picture of a run: the step (the flag counts from 1, the option from 0) or the moment to show |
| `--option <key=value>` | any other | repeatable; the value is read as JSON when it is JSON; a dotted key nests: `--option quality=0.9 --option pageSize=a4 --option viewport.width=1200 --option shapes=a,b --option layerNames=false --option runNumbers=false --option projection=orthographic --option slideTitles=false`. `layerNames=false` leaves the names of the layers out and keeps their sheets; how large the names are in 3D is `layerFontSize` of `setSettings` |

```bash
superglass export ticket-line --what story --format md --out story.md
superglass export ticket-line --what results --what-if "A second reviewer" --format md --out results.md
superglass export ticket-line --what trace --part load --work slowest --format md --out trace.md
superglass export ticket-line --what factory --format md --out factory.md
superglass export ticket-line --what bottleneck --scenario "A busy day" --format md --out bottleneck.md
```

A video made by a script: the file `walk.json` holds the steps,

```json
[
  { "at": 0, "actions": [{ "type": "view", "mode": "3d", "preset": "iso", "fit": "all" }] },
  { "at": 2, "actions": [{ "type": "focusLayers", "layers": ["kitchen"] }] },
  { "at": 4, "actions": [{ "type": "showOnly", "shapes": ["oven", "rack"] }, { "type": "view", "fit": ["oven", "rack"] }] },
  { "at": 6, "actions": [{ "type": "showAll" }, { "type": "focusLayers", "layers": [] }, { "type": "view", "mode": "2d" }] }
]
```

and one command makes the video, with nobody at the screen and no tab open:

```bash
superglass export bakery-orders --what recording --script walk.json --out walk.mp4
```

```
Wrote /home/you/walk.mp4 (449.7 kB, rendered by the app in headless Chromium)
The film is of a recording that this script made: 7.0 s, 4 steps. It is not kept.
```

For a slide, the same command with the size of the video, 1920 × 1080 pixels:

```bash
superglass export bakery-orders --what recording --script walk.json --out walk.mp4 --option viewport.width=1920 --option viewport.height=1080
```

#### A diagram in a page of your own: `superglass embed`

`superglass embed` prints a block of HTML that shows a diagram live in your own page. It needs the diagram
and nothing else: no server, no browser, no network. It writes nothing unless you give `-o`.

```bash
superglass embed checkout >> report.html          # the whole block, added to a page
superglass embed --head >> report.html            # several diagrams in one page: the script line once,
superglass embed checkout --body >> report.html   # then the element of each diagram
superglass embed checkout -o look.html            # one small page to look at
superglass embed checkout -o report/checkout.html --offline   # that page with the viewer beside it
superglass embed --all --offline -o gallery.html   # every diagram live on one page
```

A reader of the page moves the diagram, zooms it, switches between flat and 3D, and shows it on the whole
screen. They turn the 3D view by the cube in its corner, by a drag with the right button, or by a drag with Alt
held (Option on a Mac); with a finger, by drawing it sideways. Where the diagram has something to play, such as
connectors that carry data or a Sankey, Play in its bar sets it in motion, and nothing plays before it is
pressed. A click or a tap on a shape with a small mark in its corner goes into the diagram inside it, and Out brings
the reader back. A scenario is not run in a page. Nothing that a reader does changes the diagram.

The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions,
kept runs and the files of a factory folder it was made from): whoever can read the page can read all of it.

**Many diagrams on one page.** Name several diagrams, or give `--all`, and `-o` writes one page: a title
(`--title`, else Diagrams), a list of the names, and each diagram live under its name. The options of a block hold
for all of them. The answer names the diagrams, so look at the list before you send the page: `--all` takes every
diagram of the workspace, and the page holds each of them whole. A diagram that is missing is named on standard
error and the page has the others (exit 3). One that makes a block of more than 2.1 MB has its name on the page
and a line that says it is too large (exit 4). A page holds 50 MB at the most: past it nothing is written (exit 4). With `--offline`
one viewer stands beside the page, for all its diagrams and for every other page of that folder. Without `-o` the
elements are printed, then the script line once.

`--view` and `--height` set the view that the diagram opens in and how tall it stands, `--play auto` starts
its data flow as it opens and keeps the bar with Stop in sight, and `--screen phone` frames it close for a page
that a phone shows, from the front where its frame is upright, with no cube to turn it. A page of your own needs
`<meta name="viewport" content="width=device-width, initial-scale=1">` in its head for `--screen phone`; a page
that `-o` writes has it. `--screen computer` frames it as close from the corner, clear of the cube, with the name
of every layer whole. With either, names keep clear of where the bar with the buttons comes, and only a name with
no other place stands under it. `--names off` leaves the
names of the layers out and keeps their sheets:
`superglass embed --help` says what each takes. A diagram that makes a block of more than 2.1 MB is refused: a
picture of it is lighter. `-o` never replaces the diagram file that is read: a page under that file's name is
refused.

A page with the block loads the viewer over the network when it is opened, a page that the command wrote and a
page of your own alike, unless the browser has kept the viewer. A page written with --offline has the viewer
beside it and loads nothing over the network.

A page with a security policy of its own (`Content-Security-Policy`) has to allow two things in `script-src`: the
site that the script line names, and `'unsafe-inline'`, because the frame of a diagram runs its script inline. In
place of `'unsafe-inline'` it can name the hash of that script, which Chrome prints in its console where it refuses
the script. The hash changes when the viewer is published anew, so a page that names it keeps its own copy of the
viewer beside it (`--offline`) and allows its own site (`'self'`). Pictures in a diagram need `img-src data:`.

`--offline` goes with `-o`. It also writes two files beside the page: the viewer, `viewer.min.js`, and its
licences, `viewer.notices.txt`. The page then names the file alone. Keep the three files together and the page
shows its diagram with no internet, also when it is opened by a double click. A file that is already there
under either name is left if it is the same. If it is anything else, the command stops (exit 4) and writes
nothing, not the page either: move the file away, or name a page in another folder. Neither of those two
files is ever written over. The page itself is replaced, as `-o` always does. With `--offline` the command
also stops (exit 4) if the page is a hard link to another file, or if its folder is inside the built app of
Superglass: pick a folder of your own. If you stop the command while it writes, it removes its unfinished file
first. If it is killed, a hidden file that ends in `.part` can stay: the next run tells you its name and leaves
it for you to delete. This option alone needs the built viewer of your copy of Superglass (exit 5 without
it); every other line of the command needs the diagram and nothing else.

The viewer is published by hand, by the Pages workflow of the repository: on the tag of a release, or on main
between releases. A start by hand is a dry run unless its box is cleared: it builds and checks the viewer and
publishes nothing. The `github-pages` environment of the repository decides which branches and tags may
publish. A viewer that is published goes on showing the blocks that were pasted before, so a block that stands
in a page need not be made again. In a checkout of the repository, `node scripts/viewer-served.mjs --public`
says in one line whether the published viewer is the build of that checkout: the same, older by so many
commits, not the same, or not there. It compares the published file with the viewer that you built in the
checkout (`node scripts/build-viewer.mjs`). With no built viewer there it compares no bytes: it goes by the
commit that the site names for itself, and the line says so. The line ends with the commit of your checkout.

A picture whose bytes a workspace stores outside the diagram is not in the block, and neither is a 3D model
that a shape stands by. A note on standard error says how many of each there are: the embedded diagram shows
the places of such pictures without the pictures, and the shapes of such models without the models.

### Reference

| Command | |
| --- | --- |
| `superglass catalogue [--group <section>] [--search <words> …] [--kinds] [--theme <theme>] [--all] [--packs] [--pack <folder>]` | the shape kinds and the concepts (ready-made shapes, by section) there are to draw with. Alone it names the kinds and says how many concepts each section has; `--all` lists every one. `--search` may be given several times: each search is answered under its words with its three best, and `--json` then prints `{ searches }`, each whole. Sizes are those of a shape theme (`--theme`; default `tiles`, what new diagrams start with): a concept the theme draws as a picture is listed with the shape `picture`. `--group` takes a section, `AWS` or one of AWS's categories. `--packs` lists the packs of shapes and the icon sets (what `--theme` calls shape themes): each folder with its name, its count of shapes and what it is in one sentence. `--pack <folder>` prints one pack's page: what it is, when to use it and what each of its shapes means; it takes the folder (`c4`, `kiro`, `ci-cd`) or the name. Both also answer for the packs you installed, in the workspace that `superglass pack list` reads: `--packs` lists them last, under Your packs, and `--pack <id>` prints the page of one, by the name of its folder. Needs no server. |
| `superglass extend [--page] [--json]` | what you can add of your own (a pack, with an icon set by itself under it, and each other kind of extension), who makes it and where its steps are. Needs no server: [below](#what-can-be-added-superglass-extend) |

**AWS's services** and their parts are concepts too (346 of them in AWS's 24 categories, each drawn with AWS's own
icon but the zone AWS account, which is a region (the stage, a picture of it, an SVG, a PDF, a deck and the 3D model file draw AWS's icon of an account before its title); their ids begin `aws-`, and AWS Bedrock is `bedrock`). `superglass catalogue` does not list them unasked: after
the sections it prints one line that says how many there are and how to see them, and one line that says the
same of AWS CloudFormation's resource types, which are concepts by AWS's own name of each (`AWS::S3::Bucket`).

```bash
superglass catalogue --group AWS                         # their ids, one line a category, Artificial Intelligence first
superglass catalogue --group "Artificial Intelligence"   # what each concept of a category is; a beginning is enough: --group storage
superglass catalogue --search lambda                     # both lists: aws-lambda first, then function
superglass catalogue --search tmux                       # an everyday word of a shape: programs-terminal-session; --pack programs lists them ("Also found by")
superglass catalogue --pack data-parts                   # the page of the pack Data parts: ten shapes, from a Record to a Change stream
superglass catalogue --pack identity-parts               # the page of the pack Identity parts: four shapes, from a Role to a Group
superglass catalogue --pack text-blocks                  # the page of the pack Text blocks: three shapes, Title, Code block and Terminal
superglass catalogue --search "AWS::S3"                  # the service, then its resource types: forty at the most, and how many more
superglass add-shape agent-flow --concept aws-bedrock-agentcore-runtime --label "Agent runtime"
```

The page of an installed pack holds 72,000 letters at the most: past that, shapes stand by their id alone and
one line says how many; every id is placed the same way. The list of the packs that you installed holds 48,000
letters at the most: past that, the last packs stand without their sentence and one line says how many; the
page of each still says it.

A row of AWS's own ends `(AWS, {category})`. `--search` takes 200 letters at the most and looks through both
lists, and an AWS concept whose short word, label, name or id was typed whole leads
([the search](api.md#get-apicatalogue)). A search by words also lists, after the other rows, AWS's resource icons
that every word names (a bucket, a role, a table: `--search "s3 bucket"`), the nearest first and forty at the
most; such a row ends `(AWS resource icon, {category})`. A part that people call by another name than AWS
is found by that name too: `--search "iam policy"` lists IAM's Permissions icon, `--search "sts token"` its
Temporary Security Credential. A `--group` that is neither
a section nor `AWS` nor a category is a usage error that names all three. A shape is added by the concept's id;
what people call a service is answered with the id (`--concept S3`: `Did you mean "aws-simple-storage-service"?`),
and so is an id that was guessed (`--concept aws-s3`). A part written as people call it
(`--concept "IAM policy"`) is answered with the id of its icon first, then the service. A `--fill` given to such a shape is kept and paints nothing:
the answer says so in a warning.

#### What can be added: `superglass extend`

`superglass extend` lists what you can add to Superglass of your own: a pack, and each kind
of extension. For each it prints what it is, who makes it, the command that checks it and the page of the agent
skill that has its steps. Its last lines say who does the last step (an agent makes the thing, you add it) and
where the pages are.

```bash
superglass extend           # the list
superglass extend --page    # the page of the skill that says how to make each (extend.md), as it ships
superglass extend --json    # { rows, whoAdds, page }: the rows as data, each with the examples that ship, by name
```

It reads no workspace, asks no server and writes nothing. `superglass pack new`, below, starts a pack;
`superglass extension` and `superglass pack` check and add what was made.

#### Extensions: `superglass extension`

An extension adds to the app itself (`superglass extension list` names the kinds this build reads): data that the
app reads, kept by the server in the workspace's folder `extensions/` ([extensions.md](extensions.md)).

| Command | |
| --- | --- |
| `superglass extension list` | the kinds that can be added, what is built in, what is added, what is offered and what was taken out (`undo` puts it back) |
| `superglass extension show <id>` | one extension as it is kept, as JSON |
| `superglass extension contract <kind>` | how an extension of that kind is written, in full, with an example. Needs no server |
| `superglass extension try <file> [--diagram <diagram>]` | whether the file passes, and what it would show on that diagram's run. Keeps nothing |
| `superglass extension add <file> [--accept] [--merge]` | OFFERS the extension: `Kept as offered: "Costs". Add it with the button on its card in the app, or again with --accept.` `--accept` adds it at once, as the person at this terminal |
| `superglass extension on <id>`, `off <id>` | switches one on or off |
| `superglass extension remove <id>` | takes one out |
| `superglass extension undo <id>` | puts back what was there before the last change, switch or removal |

Each line printed is the sentence the MCP server's tool answers. A refusal exits with 4 (3 for an id that is not
there). With a server running the command asks it and the app follows at once; on a workspace folder with no
server (`--dir`) it works on the folder's `extensions/` itself. **`--dir` on a folder that a running server
serves writes the files under that server**: the server reads them at its next question, but it tells no open
page, which shows the change when it is loaded again or its window comes forward (and reads the shelf first
when a script takes it to a view it does not have yet). Ask the server (`--server`, or no `--dir`) while the
app is open. With a diagram given as a file there is no
workspace: "An extension is kept in a workspace: name its folder with --dir, or a server."
`superglass view <diagram> scenario <name> --view x-costs` takes the tab to a view that was added: the id is passed
on and the server takes it while that view is added and on, and says why not otherwise.

#### Packs: `superglass pack new`, `check`, `install`, `list` and `remove`

`superglass pack new <folder>` starts a pack of your own. It writes the files of the starter pack
(`examples/packs/hello`: a small file that says what the pack is, shapes and pictures) into a new folder, for
you to change.

    superglass pack new ./my-pack
    superglass pack check ./my-pack

The folder must not be there yet, and the folder that holds it must be: the command makes one folder and
replaces nothing. The folder's name is the id of the pack: lower-case letters, digits and hyphens, 30 at most.
It refuses to make a folder inside one named `packs`, because a folder in `packs/` of a workspace is an
installed pack: make the pack somewhere else and install it. It prints how many files it wrote and where
(`--json`: `{ folder, id, files }`). Nothing is installed, no workspace is read and no server is asked.

The exit code is 0 when the folder was written, 1 when the disk refused (nothing of the pack is left), 2 when
the command line is wrong, 3 when the folder that would hold the new one is not there, 4 when the name cannot
be the id of a pack, something is already at the path, or the folder that would hold it is a file or is named
`packs`, and 5 when this copy of Superglass has no starter pack.

`superglass pack check <folder>` looks at a pack in a folder of this computer and says whether Superglass takes
it, as the app would when the folder is copied into `packs/` of a workspace ([api.md](api.md), "Packs"). It
prints the pack's card: its name and release, what it is about, who the pack says its author is and which
license it names, when to use it, how many shapes and pictures it brings, up to six sample shapes, and what was
left out and why. For a pack with a fault the card is its name, the faults and what was left out. For a folder
with extension files and no pack, the fault says how to add each: `superglass extension add <file>`. The last line
is "Superglass takes this pack." (exit code 0) or "Superglass does not take this pack: 2 faults." (exit code
1), with each fault in a sentence above it. The check opens each picture. It says `Left out:` of a picture
of which the app makes no shape: one that cannot be read, or that has no element that draws. A picture that is
not written in the artwork format gets a line `To look at:`, because the app redraws such a picture in the
browser if it can: open the pack in My shapes to see it. A picture that is written in the format gets a
line `To look at:` too when it may not show as it is written. When its `svg` element sets more than the
format reads, such as a fill or a style, the app redraws it. When it holds another `svg` element or a CDATA
section, the app reads it its own way: what stands inside may be drawn or left out, and a picture with a CDATA
section and nothing else may give no shape. The picture of a shape or a picture to place that holds a short
word is checked with the word as the outlines of its letters, and the line `Words in pictures:` under
`Brings` says how many words were laid; where a word cannot be kept whole or stands in a group, or where
the picture is too heavy with its words as outlines, the picture gets a line `To look at:` and is drawn
without its words.
That line does not turn the exit code, so exit code
0 means that the app takes everything of the pack that the check can judge. The check also says when a
shape's name, hint or label was cut. Where something was left out
of a pack that Superglass takes, the last line is "Superglass takes this pack, but not everything in it: see
the 1 line that begins with Left out." and the exit code is 1. A folder that holds several packs gets a card for each, by name,
and one last line for all of them, such as "Superglass takes these 3 packs." Of a folder that holds more than
20 packs, the first 20 by name are looked at, one line says how many were not, and the exit code is 1: check
the others by their own folders. A pack that is too large for `superglass pack install` by itself, as it is
read or as Superglass writes it (16 MB each), has a fault here too, in the sentence that the install says.
Copied into `packs/` by hand it still shows. A pack of which an install would write nothing has a fault as
well: each of its pictures is one that an install leaves, and it has no shape. A `Left out:` line names those
pictures and says why. When each of several packs has room in an install by itself and all of them together do
not, one line under the cards says how many go into one install, and why the others do not. That line does not
turn the exit code. When a folder keeps its pictures in `icons/` and has no `superglass-pack.json`, the check
says of it what the install says: only the `.svg` files at the top of such a folder are taken.
A picture that an install leaves is not counted among the pictures of its pack and is no sample. One plain line
names it and says why, and does not turn the exit code: copied into `packs/` by hand, the app may still draw it.
In a folder of packs, a folder or a link named `icons`, `shapes` or `iconSet` is no pack, for the check as for
the install: one line says that it was passed over. Check a pack in such a folder by its own path. A folder that
is not there ends with exit code 3. `--json` prints the same as JSON. Nothing is installed and nothing is
written.

A pack can bring views and rules ([extensions.md](extensions.md), "Views and rules in a pack"). `pack check`
reads up to 12 files in the pack's folder `extensions/`, each up to 200,000 bytes, and prints a line for each
view and rule after the card: its kind, its name and its id, then `In this pack, not added. Once you add it:`
and what it does. A file that is not a view or a rule gets a `Left out:` line that says why. So does a pack
that says it brings extensions and has no such file, and a view or a rule that no install adds because it has
the name of one that comes with Superglass or of an earlier one in the pack. One such line counts the files
whose name does not end in `.superglass-ext.json`, and one counts the extension files of a pack whose
`superglass-pack.json` does not say `extensions` under `brings`. One more counts the extension files that lie
beside `superglass-pack.json`, in `icons/` or in `shapes/`, and says to put them in the folder `extensions/`.
A name that shows nothing, such as a blank of Braille, is taken, and a plain line says `Its name shows
nothing: it goes by its id.` The list of an install and `superglass extension add` say the same. Where they
name such a view or rule, its id follows in parentheses.
A key that the app does not know at the top
of a view's or a rule's file gets a plain line and is passed over. Links in that folder are counted in one
`Left out:` line, and folders, pipes and other names that are no plain file in another: none of them is opened
or named. Under the views and rules one line says how many there are, such as `Views and rules: 1 view and 1
rule.`, and that an install asks before it adds them. It is no `Left out:` line, so a pack that was read whole
ends with exit code 0. `--json` lists them for each such pack under `extensions`, with `id`, `kind`, `name`
and `says`, and has the sentence of that line as `extensionsSaid`. `superglass pack install <folder>` prints
the same line for each view and rule in its list. It counts links and such names in lines of its own, and
where it does not ask about the views and rules, a `Left out:` line says how to add each by hand, unless the
workspace's `extensions` folder is a link: nothing is added there by hand either. In that list each
line of a view or a rule has one sentence more, which says what the workspace keeps under that id today: `In
this workspace today: Nothing is kept under this id.`, or that the same one is added, that one of this id is
added and differs, or what else is kept under that id or that name. Where several packs are installed at once,
it may say that a pack before this one brings one of this id. A view or a rule whose name is drawn like the
name of one that the app ships, that the workspace keeps or that comes before it in the install, but written
in letters of another alphabet or in small capitals, is said to be so. Where the workspace's `extensions`
folder cannot be read, it says that instead. Where that folder is a link, nothing is added or changed through
it, and the line says so. `--json` has the sentence in `says`. An install from a GitHub
address prints the same lines as an install from a folder. `pack check` knows no workspace and says no such
sentence. Under `extensions` in `brings` the app reads `contract` and nothing else. A pack that says another
key there is still taken, and one `Left out:` line names the first such key and counts the others. In the
folder `extensions/` at most 12 names that cannot be read as files are tried: one `Left out:` line counts the
names after them that were not looked at.

    superglass pack check examples/packs/hello

A pack can also bring an icon set, in its folder `iconSet/` ([api.md](api.md), "Packs").
`examples/packs/chalk` is such a pack to copy: a grammar and a few pictures. Its card has one more line. It
says how many pictures the set has of its own and how many its grammar draws:

    superglass pack check examples/packs/chalk

`--page` prints the pack's page in place of its card: a README in Markdown, made from the pack's own files, so
you do not write it by hand. It has the pack's name, what it is about, how to install it, a table of its
shapes, the names of its pictures, what its icon set holds and where you choose it and, where the folder
holds `example.superglass.json`, how to open that drawing.
A pack with a fault gets no page: its card says the fault. Where something was left out of the pack, the page
is printed, standard error says what was left out, and the exit code is 1. The page counts and names the
pictures as the card does.

    superglass pack check examples/packs/hello --page > examples/packs/hello/README.md

`superglass pack install <folder>` installs the packs of a folder of this computer into `packs/` of the
workspace. The folder is one pack, or holds several. Start its path with `./`, `/` or `~`: `./my-pack`, not
`my-pack`. The command prints the folder and each pack's card, then asks:

    Install this pack into "<workspace>/packs"?
    Type y and Enter (anything else: nothing is installed).

After y it writes each pack whole and says so. For a pack that brings views and rules it asks once more first
(below). If the app is open, go back to its window: a card names the new
pack, and its shapes are in the list of commands. Click the card to see the pack in the Library, where you can
drag its shapes onto the drawing. A pack that brings only icons opens in My shapes, and so does every pack
while the Library is not on screen. When several packs are new, the card says how many and names the first
two; a click shows the first.

Where there is no workspace folder, the command still prints the folder and each pack's card, then says
`There is no workspace folder "<folder>".` and ends with exit code 3.

An install writes each picture as Superglass writes pictures out: its shapes and their colours, and nothing
else that stood in the file. A picture that is not in the artwork format is written as it is when it is a
drawing and nothing more: shapes, groups, gradients, clips, masks and parts that are used again, with a
title, comments and plain attributes. A short word in the picture of a shape or in a picture to place, a
`<text>` element of plain letters on one line and in no group, is written as the outlines of its letters,
and the line `Words in pictures:` of the card says how many words were laid. Any other picture is left out.
The card says how many were left, names the first three and says why:

    Left out: 1 picture was left: "icons/badge.svg" holds a style element. …

Save such a picture as plain SVG in a drawing program, or copy the pack's folder into `packs/` yourself: a
pack that you copy keeps its files as they are.

When the packs you install bring views or rules that the workspace does not have, the command asks a second
time after your y, and writes nothing until you answered. It names each view and rule of the packs, once for
all of them:

    View "Firings" (x-firings): Adds it, switched on.
    Rule "Checked first" (x-checked-first): Adds it, switched on.
    One yes adds 1 view and 1 rule, each switched on at once. Each rule then flags in every drawing of the workspace. File, Extensions switches one off or takes it out.
    Type y and Enter (anything else: the pack is installed without them).

After y the packs are written, then their views and rules are added, and a line says what became of each. When
the app does not answer within 30 seconds, the line says that it is not known whether it was added, and the
ones after it are not tried: the line of each says so. When a pack could not be written, the line of each of
its views and rules says that the pack was not installed. A view or a rule that the workspace keeps and that
differs says `Not added.` and why. With `--replace` it says `Changes the one that is kept under this id.`, and
it stays switched on or off as it was. One that is offered and waits for its button is changed and added. One
that was changed or switched on or off after the question was shown is left, and its line says so. One that
you took out of the workspace before is asked about too: its line says that the one you took out is then gone
for good. When another of that id was taken out after the question was shown, it is left. With `--yes` nothing
is asked, so that one is left. Where there is nothing to add or change, there is no second question. Any other
answer installs the packs without the views and rules, and the last line says how to add them: run the command
again, or add each by its file.

For a pack that is installed already the command writes nothing, and asks about its views and rules all the
same when the workspace does not have them:

    View "Firings" (x-firings): Adds it, switched on.
    One yes adds 1 view, switched on at once. File, Extensions switches it off or takes it out.
    Type y and Enter (anything else: nothing is added or changed).

With more than one pack in the list, this question first names the ones that are there already: `"my-pack" is
installed already: its files stay as they are.` With `--replace` it also asks when a view or a rule differs
from the one that the workspace keeps. When some of the packs are new, the first question is about those, and
the second about the views and rules of all. When you chose packs by their numbers, the second question is
about those packs and the ones that are installed already.

A pack that brings an icon set is installed with it. Its card names the set before the question:

    Icon set: 12 pictures of its own, 342 from its grammar. It changes no drawing until you choose it.

A set is installed whole or left out. When it is left out, the card says why in a `Left out:` line, as
`superglass pack check` does, no file of the set is written, and the rest of the pack is installed. A set is
also left out when File, Extensions already keeps an icon set under the id `x-<folder>`: two icon sets cannot
share an id. The files of a set are written as Superglass writes them out: each picture in the artwork
format, the grammar with every field. A picture whose name ends in `.SVG` is taken, and written as `.svg`.

    superglass pack install ./examples/packs/hello --dir ./diagrams

`superglass pack install <address>` installs the packs of a folder of a repository on GitHub the same way.
Write the address as `owner/repo/folder`, or paste the address that GitHub shows for the folder. To name a
branch, a tag or a commit, add `@` and its name or the commit's 40 digits: `owner/repo/folder@v2`.

    superglass pack install royosherove/superglass-extra-shapes/uml --dir ./diagrams

The command first says what it downloads and from where, and downloads the repository once, as one zip file,
from `codeload.github.com`. Then it prints the repository, the folder and the commit that GitHub sent, each
pack's card and the same question. The zip file is not kept on your disk, git is not needed, and only the
folder you named is installed. The options below work for an address as for a folder.

To install several folders of one repository, write an address for each, one after the other. The
repository is still downloaded once, and you get one list, with a line such as `Folder "uml":` over the
packs of each folder, and one question. The addresses must name the same repository and the same branch: if
one has `@` and a branch, write the same after each. One line takes up to 12 addresses. If the repository
does not have one of the folders, the command names it and installs nothing.

    superglass pack install royosherove/superglass-extra-shapes/uml royosherove/superglass-extra-shapes/bpmn --dir ./diagrams

To choose from a whole repository, write its address with no folder: `owner/repo`. The command lists every
pack it finds in the folders at the top of the repository and in the folders of its folder `packs`, by name,
with a number before each one it can install. Type `y` to install them all, or the numbers of the ones you
want, such as `2 4`. A repository that is one pack itself is installed under its own name, in small letters.

    superglass pack install royosherove/superglass-extra-shapes --dir ./diagrams

- A name that is also a folder or a file where you run the command is not asked of GitHub: put `./` before
  it to install the folder, or paste the address from GitHub.
- `--dry-run` prints the list, installs nothing and asks nothing. `--yes` installs without the questions.
  `--only a,b` installs only the packs in the folders `a` and `b`. `--json` prints one object, and needs
  `--yes` or `--dry-run`.
- Views and rules are added only where the command runs at a terminal. With `--yes` there, also in a script
  that you start there, the command prints the lines of the second question to standard error, asks nothing
  and adds them. With `--yes` and no terminal, as in a scheduled job, the packs are installed without them,
  and the last line says how a person adds them. That is so for a pack that is installed already too.
- For packs that bring views or rules, `--json` also has `added` and `notAdded`, each a list with
  `pack`, `id`, `kind`, `name` and `says`. One that the workspace has already as it is stands in neither. One
  of which it is not known whether it was added stands in `notAdded`, and `says` tells so. With
  `--dry-run`, `added` is empty and `notAdded` holds those that an install would leave.
- A dry run of an address that would install something ends with how to install the commit you were
  shown. If you gave none of `--dir`, `--only` and `--server`, it is a command to copy: the same addresses
  with `@` and the commit's 40 digits, and `--yes`. If you gave one of them, it is those addresses alone:
  run your own line again without `--dry-run` and with them in place of yours. The command then shows its
  list and asks.
- Under each pack that will be installed, the list says how many files it writes and where:
  `Writes 24 files into "packs/uml".`
- A pack may have the name of a pack that comes with Superglass, such as `cloud`. It is installed beside
  that one, in `packs/`, and changes nothing of it. The list says so.
- A folder of packs may hold folders that are not read as packs, such as `.git`. The list says how many
  were passed over.
- Under a pack that brings views and rules, the line of each ends with what the workspace keeps under its
  id today: nothing, the same one, one that differs, or what else is kept there. With several packs in one
  install, a later pack is told when a pack before it brings one of the same id. If the workspace's
  `extensions` folder cannot be read, each line says so.
- A folder with extension files and no pack is not installed. The list says how to add each file:
  `superglass extension add <file>`.
- A repository with extension files at its top and no pack is not installed either. The command says how
  many there are and how a person adds each: with File, Extensions or `superglass extension add <file>`.
- Nothing is written before your yes. With no terminal to ask at, nothing is installed unless you add
  `--yes`: a "y" from a pipe does not count. What was typed before the question is shown is not taken as its
  answer either.
- A pack whose files are already there is left alone: "Installed already: nothing would change." When the
  second question is about its views and rules, the list says "Installed already: its files stay as they are."
- A pack that would replace one in `packs/` is left out unless you add `--replace`. The old pack then moves
  to `packs/.removed/<time>-<4 hex>/` under its own name. It is never deleted. The command prints where it
  is. When the old pack brought an icon set and the new one brings none, the list says so under the pack:
  `Its icon set goes with it: a drawing that uses the set is drawn with Icon tiles until the pack is back.`
  To bring the old pack back, install it from there:

      superglass pack install ./diagrams/packs/.removed/<time>-<4 hex>/hello --dir ./diagrams --replace

  The card is for a new pack: after `--replace`, go back to the window of the open app and the shapes of the
  replaced pack are up to date in the list of commands. In the app, a pack that was installed from an
  address on GitHub has Update… on its row in Settings, under Packs. It opens the install window with
  that address in its field. A pack that was installed at a commit's 40 digits has none: the same commit
  would come again. Nor has a pack whose address would be longer than the 300 letters that an install
  takes, or whose record of where it came from no longer reads as such an address.

- A workspace holds 20 packs: a 21st is not installed. To make room, take one out with
  `superglass pack remove`.
- One install takes 12 packs and 16 MB, for all the folders of one line together. Of a folder or a
  repository with more packs it takes the first by name. The 16 MB count what is read and also what is
  written, and a picture can be larger as Superglass writes it. A pack that does not fit is left out and
  named, and the ones after it are installed where they fit. Install the others from their own folders.
- Install, list and remove work on the workspace that every command uses
  ([Where a command works](#where-a-command-works-server-folder-or-file)): the folder of `--dir`, else the
  workspace of the app that runs on this computer, else `./diagrams`. A server on another computer is
  refused: run the command there.
- Exit codes:
  - 0: every pack you asked for is installed, also when you said no to its views and rules, or it was a dry
    run.
  - 1: a write failed, or the folder is a link or a file.
  - 2: the command line is wrong, what you typed is neither a path that starts with `./`, `/` or `~` nor
    an address on GitHub, or the addresses name more than one repository or branch.
  - 3: the folder, the workspace or a pack of `--only` is not there, GitHub has no such repository, branch
    or folder, or the repository holds no pack where the command looks for one.
  - 4: you said no to the packs, nobody could be asked for them, a pack was left out, a view or a rule was
    not added after your yes to it or it is not known whether it was, a folder was passed over because its name cannot be shown on one line, a
    repository that is one pack has a name that cannot be the id of a pack, the app is on another computer,
    or what GitHub sent was not taken.
  - 5: GitHub was not reached, did not answer in time, or answered with an error.
- Installing packs was tested on Linux only.

`superglass pack list` lists the packs in `packs/` of the workspace: the ones that the app shows in Settings,
under Packs, as "Your packs". It prints the folder it read, then one line for each pack, by folder name:

    Packs in "<workspace>/packs":
    "hello": "Hello pack", release "1.0.0", 2 shapes and 3 pictures

    superglass pack list --dir ./diagrams

- A line starts with the pack's id, which is its folder's name: `hello` here. Then come its name, its release,
  and how many shapes and pictures it brings.
- A pack that you installed from a GitHub address has one more line: the repository, the folder, the commit and
  the day. The line repeats what the small file `packs/.origin/<id>.json` says: it is a record, not proof of
  where the pack came from.
- A pack with an icon set has one more line: `Its icon set is the shape theme x-hello.` That id is what
  `setSettings` takes as `shapeTheme`.
- A pack that the app does not read has the reason under its line.
- `--json` prints the list as `GET /api/packs` answers it: `folder`, `packs`, `left` and `unread`
  ([api.md](api.md), "Packs").
- The packs that come with Superglass are not in this list: `superglass catalogue --packs` prints those.
- Nothing is written.
- Exit codes: 0 when `packs/` was read, also when it holds no pack; 1 when `packs/` is a link or a file, or
  cannot be listed; 3 when the workspace is not there; 4 when the app is on another computer.

`superglass pack remove <id>` takes one pack out of the workspace. It asks first:

    Remove the pack "hello" from "<workspace>/packs"? It is moved to packs/.removed, not deleted.
    Type y and Enter (anything else: nothing is removed).

After y it moves the pack's folder to `packs/.removed/<time>-<4 hex>/` under its own name and prints where it
is. If the app is open, go back to its window: it no longer lists the pack. When the pack brings an icon set,
the question has one more line: `Its icon set goes with it: a drawing that uses the set is drawn with Icon
tiles until the pack is back.` With `--yes` the command prints that line with what it removed.

    superglass pack remove hello --dir ./diagrams

- `<id>` is the id that `superglass pack list` prints at the start of the pack's line. Any other text is
  answered with "There is no pack ...", and nothing is touched.
- A removed pack is moved, never deleted. To bring it back, install it from where it is:

      superglass pack install ./diagrams/packs/.removed/<time>-<4 hex>/hello --dir ./diagrams

- `--yes` removes without the question. With no terminal to ask at, nothing is removed unless you add
  `--yes`. `--json` prints one object, and needs `--yes`.
- Exit codes:
  - 0: the pack was moved.
  - 1: the disk refused the move.
  - 2: the command line is wrong.
  - 3: the pack or the workspace is not there.
  - 4: you said no, nobody could be asked, the app is on another computer, or a link or a file is where a
    folder should be.

### Running Superglass

| Command | |
| --- | --- |
| `superglass start [--dir <folder>] [--port <n>] [--no-open] [--ask] [--set-up <what> \| --connect \| --no-connect] [--no-update-check]` | start the app the sure way and open it: `serve` in the background on ONE workspace (`--dir`, else `SUPERGLASS_DIR`, else `~/superglass-diagrams`), then say what is missing (`doctor` prints the whole report). `--no-update-check`: the server it starts does not ask npm's registry whether a newer release is out. See [Start it and check it](#start-it-and-check-it-superglass-start-superglass-doctor). |
| `superglass doctor [--server <url>] [--try-agent]` | say what is here and what is missing, one line each (`ok`, `no` or `?`), and who can reach the app. Exit 0 when the server, the page and the agent's tools are there and the workspace can be written, 5 when no server answers, 1 when a needed part is missing. `--try-agent` also asks the server to try the agent that the chat starts with: then exit 0 when it answers, 1 when it does not, 5 when it was not asked. |
| `superglass serve [--dir <folder>] [--port <n>] [--host <address>] [--open] [--background] [--app <folder>] [--max-body <MB>] [--agent-config <file>] [--no-update-check]` | start the [server](api.md#start-the-server). `--open` opens the app. `--no-update-check`: do not ask npm's registry whether a newer release is out. `--background` starts it as a process of its own, returns when it answers, and prints how to stop it. When one is already running on the port and serves the same folder, says so and exits with 0; when it is another session's and serves another folder, exits with 4 and says how to run both. |
| `superglass status` | is a server answering, where, on which folder, its process, when the server and the web app were built, and whether commands in this folder use it. Exit 0 when one is, 5 when none is. |
| `superglass stop` | stop the server `superglass serve` started (one an agent session started for itself is left alone). Exit 5 when none is running. |
| `superglass mcp [--dir <folder>] [--server <url>] [--port <n>]` | the [MCP server](mcp.md) on stdio. `superglass mcp --config` prints the configuration to paste into an MCP client. |
| `superglass skill install [--target claude\|kiro\|codex\|agents\|<folder>] [--force] [--server <url>]` | install [the agent skill](#the-agent-skill) |
| `superglass skill show [<page>]` | print a page of [the agent skill](#the-agent-skill): `SKILL.md`, or the one you name. Exit 3 for a page it does not have, with the names of all |
| `superglass skill path` | where the skill is in this installation |
| `superglass version` | print the version of Superglass, as `superglass --version` does; with `--json`, `{ name, package, version, installed }`: `package` is the name to give npm, `name` is the command, `installed` is how this copy came to your computer (`release`, `source`, `global`, `local`, `npx` or `other`) |
| `superglass update [--yes]` | install the newest version of Superglass, after one question (`--yes`: without it, for a script). It asks npm's registry, `registry.npmjs.org`, when you type it. It installs for a copy that `npm install -g` installed, and for one in a project whose `package.json` names it; for every other copy, and where it may not write, it says the command that updates it. While an app of this copy runs it installs nothing and says what to type. It finds an app that `start` or `serve --background` started, on any port; one that `serve` runs in front of you on a port of its own you stop yourself first. [Update it](running.md#update-it-remove-it) says each step. Exit 0 when the new version is installed or your copy is the newest, 1 when the update failed, 4 when nothing was installed and it says why, 5 when the registry did not answer. |
| `superglass update --check \| --dry-run` | say whether a newer version of Superglass is out, what is new in it, and the command that updates your copy. It asks npm's registry, `registry.npmjs.org`, when you type it, and installs nothing. `--dry-run` asks the same and then shows how your copy was installed and, for a copy that npm installed, the exact npm command that updates it (on Windows its words, one on each line, not a line to copy), what that command writes, whether you may write there and why it would not be installed; it installs nothing either. A copy installed with npm also asks by itself, about a minute after its server starts and then at most once an hour: `--no-update-check` on `start` or `serve` switches that off, and [GET /api/update](api.md#get-apiupdate) says what it found. Exit 0 when your copy is the newest or a newer one is out, 5 when the registry did not answer. `SUPERGLASS_NO_UPDATE_CHECK=1` switches it off: it then asks nothing and exits 0; `superglass update` then installs nothing and exits 4. |

`start` and `serve` print the version on standard error when they start; standard output is unchanged. In a
terminal the version comes under the name drawn in large ASCII letters; `superglass --help` and
`superglass version` show the drawing too. A terminal under 73 columns wide gets a smaller drawing, and one
under 61 gets none. When either output stream is piped or redirected there is no drawing: `start` and `serve`
print one plain line, `Superglass <version>`. With `--json` nothing is added.

`superglass agent bench` measures how quick the chat's agent is, as figures. It asks the agent a few everyday
things, each on a fresh copy of an example or on an empty diagram, at your cost: every ask is a whole message
on your subscription or your tokens. It says first how many questions it will ask and of which agent, and asks nothing until you say
yes (`--yes` says it beforehand). `--times <n>` asks each thing up to 20 times, `--asks <a table's name or a file>` names
other things to ask, `--agent`, `--model`, `--effort` and `--care quick|thorough` choose what is measured,
`--out <file>` keeps the figures in a file and `--compare <file>` holds them against a file that `--out`
wrote. The diagrams named "Bench: …" that it made on the server, and their chats, it takes away again unless
you pass `--keep`.

#### Start it and check it: `superglass start`, `superglass doctor`

To use the app, read [running.md](running.md).

`superglass start` is `superglass serve` with the sure choices, never a second server. It runs `serve` in the
background, opens the app in the browser (`--no-open`, or `SUPERGLASS_NO_BROWSER=1`: it prints the address
instead) and says what is missing. Every option of `serve` passes through. What differs is the
workspace: `serve` keeps `./diagrams` of the folder it was run in; `start` keeps ONE folder whichever folder it
was run in: `--dir`, else `SUPERGLASS_DIR`, else `~/superglass-diagrams`. So the diagrams of a `serve` stay where they
are, and `start` shows a new, empty workspace unless it is given that folder.

After its own lines `start` prints only these lines of `doctor`'s report: a line `no` for a part the app needs
or for an error in the agents' settings, the line that adds pictures where they cannot be taken, every other
line `?`, and the first agent's line while no agent is installed and signed in. Then, after an empty line, who
can reach the app. It prints no line `ok`: `doctor` prints the whole report. Missing pictures do not change its
exit code. Its line `Workspace` says how many diagrams the folder holds.
Under these lines, one line says that Superglass is agent-native: an agent drives it by the command line, the
MCP server or the skill, and `npx superglass connect-agent` says how to connect yours. After the questions
below, their box has said this instead.

- **The questions come first.** At a terminal, before it starts the app or opens a browser, `start` looks for
  the coding agents on this computer: Claude Code, Codex CLI and Kiro CLI, in that order. For each one that
  lacks the Superglass skill or the Superglass tools (MCP) it asks one question, `Connect Claude Code to
  Superglass?`. Under the question stands what a yes does and where, with the whole path or command. Move the
  highlight with the Up and Down arrows and press Enter. The answer that sets everything up is highlighted
  first; where an agent lacks both, you can also take the skill alone or the tools alone. Nothing is typed.

  ```text
    Question 1 of 2
    Connect Claude Code to Superglass?

    A yes does 2 things:
      - Skill: copy 12 small files that teach Claude Code to use Superglass, into this folder:
          /home/ada/.claude/skills/superglass
      - Tools (MCP): run its own command once, so that Claude Code can open and change your diagrams:
          /usr/local/bin/claude mcp add …

    ❯ Yes, set up both
      Only the skill
      Only the tools
      No, skip Claude Code

    Up and Down arrows move. Enter chooses. Ctrl-C leaves and changes nothing.
  ```

  Nothing is written before the last answer. A box then shows what you chose, the chosen things are set up,
  and only then is the app started and opened. One line for each thing says what was done, or why nothing
  was; where it cannot write to the agent's folder, it says so in one line with the command to run later.
  Ctrl-C leaves at any question: nothing is written, nothing is remembered, the app is not started and
  `start` exits with 1. Ctrl-C while the chosen things are written lets the one in hand finish and stops
  the rest. What you skip is kept in `~/.superglass/settings.json` and is not asked about again. One line
  names the command that asks again: `superglass start --ask`. It asks about everything that can be set up,
  also about what you skipped; what you pick there is no longer kept as a no. Where it cannot write that
  file, the question comes again at the next start. The questions come only while something can be set up:
  once you have answered, a later start asks nothing. A key pressed before the first question is shown is
  not read, and an Enter that comes sooner than a person can read a question is passed over.
- **With nobody to ask, nothing is asked and nothing waits for input.** That is: standard input, standard
  output or standard error is no terminal (a pipe, a script), the variable `CI` is set (to anything but
  `0` or `false`), or `--json`, `--set-up`, `--connect` or `--no-connect` is given. The same choices are
  made by options:

  | Option | What it sets up, without a question |
  | --- | --- |
  | none of them | nothing: one line names the command that installs the skill |
  | `--set-up all` | everything that the questions would offer |
  | `--set-up claude,kiro` | the skill and the tools of those agents (`claude`, `codex`, `kiro`) |
  | `--set-up claude:skill,kiro:tools` | one of the two things alone, with `:skill` or `:tools` behind the agent |
  | `--set-up none`, `--no-connect` | nothing, and no line about it; `--no-connect` wins over the others |
  | `--connect` | the skill for the first agent found that lacks it, and the entries of Kiro CLI and Codex CLI |

  `--set-up` sets up what it names whatever was skipped before, and keeps nothing for what it leaves out. A
  thing that it names and that cannot be set up, or is there already, gets one line that says why; a word
  that names no agent is refused (exit 2), and so is `--set-up` beside `--connect`. `--ask` changes nothing
  where nobody is asked.
- The tools (MCP) of Kiro CLI and of Codex CLI are one entry in the file where the agent keeps its MCP
  servers. Kiro CLI keeps its MCP servers in `~/.kiro/settings/mcp.json`, Codex CLI in
  `~/.codex/config.toml`. The question shows the file and what the entry runs. A yes adds that one entry
  (`mcpServers.superglass` for Kiro CLI, `[mcp_servers.superglass]` for Codex CLI). Every other entry in the file stays as it is, in its order; blanks inside an empty
  `{}` of `mcp.json` may go. Where the file is not there, the question says that a yes makes it; for Kiro CLI a
  yes makes the folder `~/.kiro/settings` too.
  While it adds, `start` keeps a small file of its own in the agent's folder (`~/.kiro` or `~/.codex`; its name
  begins with a number and ends in `-adds`), and for Kiro CLI it writes the new text to a second file beside
  `mcp.json` (`mcp.json.<letters>.new`), which then takes its place. Both are gone when it is done.
  A file that it cannot add to safely stays as it is: a link, a read-only file, a file larger than 1 MiB, or a
  file where it cannot tell how the MCP servers are set (an `mcp.json` that is not JSON, say). So does a file
  that already has an entry under that key that does not run this app's command. No question offers such a
  file. Where no question is asked, one line says so and gives
  the command that shows the entry. That line comes at every such start, at a terminal and with `--connect`, until
  the file is put right; at a terminal it does not come once you have said no for that agent.
  Where `KIRO_HOME` or `CODEX_HOME` is set, `start` offers no tools (MCP) for that agent,
  and `--connect` adds no entry. The skill of that agent is still offered,
  in `~/.kiro/skills` or `~/.agents/skills`.
  With no terminal it asks nothing and writes nothing. `--connect` adds the entries without a question and
  without showing them first: the lines it prints name each file. For Claude Code `start` writes nothing:
  Claude Code adds the tools itself, for every folder, with `claude mcp add` and `--scope user`. The
  question of Claude Code offers that command where `start` finds `claude` on your `PATH`. A yes runs it
  once, and one line says how it ended; `--set-up claude:tools` runs it without a question. Where `claude` is
  not found, the command is not offered. `--connect` starts nothing and prints the command.
  After Claude Code added the tools, or said that it already has a server under their name, `start` does not
  ask about them again, not with `--ask` either: to be asked again, take the line `"claudeTools"` out
  of `~/.superglass/settings.json`, and the comma before it if it is the last line. Where `start` cannot
  write that file, one line says so, and `start` asks about them again at the next start.
- Where no home folder is known (`HOME` is empty or is not a full path), `start` looks at nothing, asks nothing
  and writes nothing for an agent, with `--connect` too: one line says so.

- Run in a folder that has diagrams in `./diagrams`, it says how many and gives the line that runs the app on them
  (`npx superglass stop`, then `npx superglass start --dir ./diagrams`: an app is showing another folder whenever it is said), then the line that shows one (`npx superglass open <diagram>`). It looks and counts: it never moves or copies a diagram.
- Run a second time, it says that the app is already running, names the same workspace, says how to stop
  it and opens the page. (`npx superglass` is typed in the Superglass folder:
  [Getting it to run](#getting-it-to-run).)
- Asked for another port or host while the app of the very workspace asked for already runs (on the usual port,
  or where an earlier `start` put it), it starts nothing: it names that app, opens it and exits with 4. One folder
  is never given a second server.
- Started on another port than the usual one (`--port`), it prints the line that stops the app with the address
  in it (`npx superglass stop --server http://127.0.0.1:5000`) and notes the address in the workspace (the file
  `.superglass-started.json`, written at every start and taken away by `stop`): every command that is given no address finds that app where
  nothing answers on the usual port, by the note in `./diagrams` of the folder it is typed in (or `--dir`, or
  `SUPERGLASS_DIR`), then by the one in the workspace `start` uses. The line of a folder with diagrams of its own
  names the port too (`… then npx superglass start --dir ./diagrams --port 5000`). A workspace folder
  that `start` made is said to be new and empty.
- Where the server on the port shows ANOTHER folder (a plain `superglass serve`, say), it starts nothing: it says
  which folder that app shows, opens that app, gives the line that runs this workspace in its place
  (`npx superglass stop`, then `npx superglass start`), says what is missing in that app and exits with 4.

Otherwise it exits as its report does: 0 when the app is whole, 1 when a needed part is missing. `--json`
prints `{ url, workspace, app, started, opened, report }`, with `pid` and `log` where a server was started,
`connect` (`{ agent, name, skill, dir, files, tools, mcp }`: what `--connect` did for the skill and, in `mcp`,
for the tools of each agent; or `{ agent: null }` where no agent was found, with the line in `said` where no home
folder is known) with `--connect`, `setUp` (for each thing that was named: `{ agent, part, did, said }`, where `did` is `setUp`, `there` (Claude Code said that it has the server already, and nothing changed), `refused` or `notOffered`) with `--set-up`, `offer` without either (for each agent found: what is there of the skill and of the
tools, and what a yes would write and where; nothing is written; not there where no home folder is known), `ownDiagrams` (how many) where the folder has diagrams in `./diagrams`, `otherHome` (`{ folder, diagrams }`)
where the folder of an earlier name in your home holds diagrams beside the one that is open, and `asked` (the
workspace that was asked for) where the app on the port shows another.

Without `--try-agent`, `superglass doctor` only looks: it asks the server three questions (`GET /api/health`, `GET /api/agent/harnesses`,
`GET /api/connect` for how the server is reached and how many tabs are open) and reads a few files of this computer. It waits 5 seconds at the most for the first answer and 15 for each of the others, and reads 4 MB of an answer at the most; a server that does not answer in time is one line of the report. It starts no agent, writes no file, changes no setting and prints
nothing of the environment. Its lines, always these and always in this order: this command and Node; the
server and where it answers; the page; the workspace folder and how many diagrams it holds; whether the
workspace can be written; for an app of this computer, how many browser tabs have a diagram of the workspace
open; the agent's tools (the MCP server); one line for each agent the server offers
(installed and which version, or the server's own line of how to install it, or that nobody is signed in where
the server knows); pictures (PNG, PDF, video): whether Chromium is here, or what still exports and the line that
adds what is missing. The last line, in every state: who can reach the app. `superglass start` asks the
server the same three questions, and to answer which agents are installed the server runs each agent program it finds with
`--version` ([Programs it starts](../SECURITY.md#programs-it-starts)).

```text
ok   Superglass 0.1.0 on Node 22.12.0
ok   The server answers at http://127.0.0.1:4317
ok   The page is built and served
ok   Workspace: /home/ada/superglass-diagrams (3 diagrams)
ok   The workspace can be written
ok   Open tabs: 2
ok   The agent's tools (the MCP server) are here
ok   Agent: Claude Code is installed, version 2.1.0. The chat starts with this one; one agent is enough.
no   Agent: Kiro CLI is not installed. Install Kiro CLI (kiro.dev), then run "kiro-cli login".
ok   Pictures (PNG, PDF, video): Chromium is here

Reached from: this computer only. Nothing asks who a person is: do not open this port to a network.
```

Where no server answers it exits with 5, and still looks at its own installation for pictures. What only a
server tells is then one line (`--json` keeps each of those things by its `id`):

```text
ok   Superglass 0.1.0 on Node 22.12.0
no   No server answers at http://127.0.0.1:4317. To start the app on this computer: npx superglass start
?    The page, the workspace, the tools and the agent: not known until a server answers
no   Pictures (PNG, PDF, video): Chromium is not here. SVG, PowerPoint and JSON exports work without it. Add it with: npx playwright-core install chromium

Reached from: this computer only. Nothing asks who a person is: do not open this port to a network.
```

It speaks to the server it was pointed at (`--server`, `SUPERGLASS_SERVER`, else `http://127.0.0.1:4317`). A
server whose workspace is no folder of this computer (an app on another computer of yours, reached
through a forwarded port) is described by its own answers alone: the workspace's rights, the agent's
tools and Chromium are then three `?` lines that say "cannot be seen from here", and the last line no
longer says "this computer". A server of this computer that was started with
`--host` listens beyond it: the last line then says so, and gives the line that runs it for this computer only.
A server of this computer that runs from ANOTHER installation of Superglass than this command (a checkout beside a
release, say) gets `?` for the agent's tools: only this installation's files were read. `--dir` is refused
(exit 2): `doctor` looks at a server, never at a folder by itself.
`--json` prints
`{ url, running, here, checks: [{ id, status, says }], reach, exit }`: the same facts as the lines.

`superglass doctor --try-agent` does one thing more, and only when the flag is typed: it asks the running
server to start the agent that the chat starts with, once, for one short question. It starts nothing itself.
First it says on standard error what it is about to do:

```text
Asking Claude Code of the server at http://127.0.0.1:4317 one short question. This starts the agent whole for one word: it uses the subscription or the tokens of whoever runs that server, as one message of theirs would. Waiting up to 90 seconds.
```

The report then has one line more, behind the agents. It is one of these:

```text
ok   Claude Code answers
no   Claude Code does not answer: it is not installed.
no   Claude Code does not answer: nobody is signed in to it.
no   Claude Code does not answer: it gave no answer in time. A first start can be slow. To try again: npx superglass doctor --try-agent
no   Claude Code does not answer: its key was refused.
no   Claude Code does not answer: its program failed. It said: "the first line that the program wrote"
?    Claude Code was not asked: the server tried an agent a moment ago. Ask again in 7 seconds
```

What follows `It said:` is the words of the agent program, not of Superglass. They may name a folder of the
computer where the server runs: read the line before you paste it elsewhere. A line for an agent that is not
installed or not signed in ends with the server's own line of what to do.

A trial is a whole start of the agent for one word. For a real agent that is the standing context of a start,
thousands of tokens, and up to a minute. A server tries one agent at a time and rests ten seconds before the
next. `doctor` asks once and never again by itself. Where no server answers, or the server is an older one
that cannot try an agent, the line begins `?` and nothing is asked.

Where the server, the page, the workspace and the tools are there, the exit is 0 when the agent answers, 1
when it does not, and 5 when it was not asked or its answer could not be read. `--json` then has one key
more, `trial`: `{ agent, kind }`, where `kind` is `answers`, `not-installed`, `signed-out`, `timed-out`,
`refused`, `fault` or `not-asked`, with `cause` beside `refused` and `fault` and `line` beside `fault`.

In a release (`superglass-<version>.tgz`, made by `npm run release`: [running.md](running.md)) the
command is `./superglass` in the release's folder, and its sentences say so; typed by its path in another
folder, they give the launcher by its whole path, so that a line to copy works where it is read.

#### Your own agent on the running app: `superglass connect-agent`

How does an agent you run yourself (Claude Code, Kiro, Codex, any other) work on the diagram you have open in
the app? One thing says it, for this installation and this server, in two places: the dialog
"Connect your own agent" in the app (the plug on the top bar) and this command. Both print the same steps and
the same prompt.

```bash
superglass connect-agent                     # is the app running, where, which diagrams are open in it, and the steps
superglass connect-agent --kind codex        # the steps for another agent: claude (the default), kiro, codex, agents
superglass connect-agent --prompt            # only the prompt to give the agent, for the one diagram that is open
superglass connect-agent checkout --prompt   # the same for that open diagram, by id or by name
superglass connect-agent --json              # what the server answers at GET /api/connect (api.md)
```

- It asks the server at `--server`, `SUPERGLASS_SERVER` or `http://127.0.0.1:4317`, as `superglass status` does. With
  none running it says what `superglass status` says and exits with 5.
- It prints whether agents can connect and where the app runs, what an agent outside the app gets (held
  against the chat inside it), each diagram that a tab has open by its name and id, the steps that set one kind
  of agent up (the skill, the MCP tools, the command line, the API: each a line to copy), and the line that
  prints the prompt.
- **A diagram is open** when a tab of the app shows a diagram of the workspace (its address has `?doc=<id>`).
  One that lives only in the browser is not listed and no agent reaches it: "Save to the workspace" in the
  dialog gives it an id.
- `--prompt` prints the prompt and nothing else, so that it can be piped into the clipboard: whatever it
  refuses is said on standard error, a missing server too, and standard output stays empty. With several
  diagrams open it asks which one and gives, under each, the line that prints its prompt (exit 2); a diagram
  that no tab has open is refused (exit 3).
  `--prompt --json` prints `{ diagram, prompt }`.
- What the agent does once it has come (read the view first, open no second window, say what it did) is in
  [the agent skill](#the-agent-skill), `connect.md`.

---

## Output, `--json` and exit codes

Results go to standard output and nothing else does. Warnings and failures go to standard error.

After a change the last line on standard error may offer one step that could come next, such as
`Next: look at one level inside before you make more: superglass screenshot bakery --in g1 --view 3d`. With `--json` it is
the key `next`, `{ id, say }` ([when it comes](api.md#the-next-step)).

A drawing can hold look properties that this version of Superglass does not know, as one that a newer version
wrote does. Not every one is kept. Only those under a plain name of letters and digits whose value is a short
text of one line, a number or true or false are kept, by value: a number written `2.0` comes back `2`. `show`,
`outline`, `check`, `scaffold` and each command that applies operations to a drawing, such as `add-shape`,
`connect` and `apply`, name the kept ones in one line on standard error, by name and never by value:
`Kept 3 properties this copy does not know: dapple, frosted, gloss.` With `--json` the names are the list
`keptProperties`. The line and the list name the first 50 names: the line then says how many more there are
(`and 12 more`), and `keptPropertiesCount` is the count of all.

With `--json` a command prints one JSON object, and a failure is JSON too (on standard error). A control
character after DEL, a mark that turns the order of a line and the other marks that no person sees are written
as JSON escapes, such as `\u009b`: a parser reads the same value. The two joiners and the two selectors of an
emoji, which ordinary text is written with, stay as they are. The document that `superglass show` prints is JSON
without `--json` too, and is written the same way.

```bash
$ superglass add-shape checkout --concept service --label Payments --json
{
  "id": "checkout",
  "server": "http://127.0.0.1:4317",
  "revision": 5,
  "results": [{ "op": "addShape", "id": "n5", "position": { "x": 460, "z": 0 } }],
  "warnings": [],
  "keptProperties": [],
  "keptPropertiesCount": 0,
  "summary": { "name": "Checkout", "layers": 3, "shapes": 5, "connectors": 3, "views": 0, "subDiagrams": 0, "totalShapes": 5, "totalConnectors": 3 }
}

$ superglass apply checkout ops.json --json
{"error":"ops[1] (addShape): \"concept\" \"servce\" is not in the catalogue. Did you mean \"service\" or \"Service\"? …","exit":4,"opIndex":1}
```

| Command | `--json` prints |
| --- | --- |
| `add-layer`, `add-shape`, `connect`, `layout`, `apply` | `{ id \| file, server?, revision, results, warnings, keptProperties, keptPropertiesCount, summary }`: one result per operation, with the ids it made |
| `new` | `{ id \| file, server?, revision, results, warnings, summary }`, plus `name` and, on a server, `url`; and `taken`, the id made from the name, where another diagram has it and this one got the next |
| `new --from-open-factory …` | `{ folder, files, bytes, factory, holds, notWhole, notRead, unreadable, made }`: what was read, what the files say of the factory, what the folder holds, what was not read and why; with `--dry-run` also `spec`: what version 0.1 of the spec refuses in the keys of the files, and `acrossFiles`: `{ found, things }`, what the spec asks for that the folder does not meet, each thing as `{ file, line, kind, sentence }`; where a diagram was made, also what `new` answers, `stays`, `linesLeft`, `kept` and `notKept` ([open-factory.md](open-factory.md#the-answer-of---json)) |
| `new --from-drawio …` | `{ from, pages, pagesNotRead, leftOut, made }`: the draw.io file that was read, the `shapes` and `connectors` of each page that a diagram is made of (with its `number` where the file has several pages; with `sankey` and its `bands` where the page opened as a Sankey, or `tableNotUsed` where its Sankey table was not used, or `asShapes` where it is drawn as a Sankey and `--as-shapes` opened it as shapes, or `turnedDown` with the reason where its wide connectors were not opened as a Sankey, and `nearly` where it is nearly one, or `noSankey` where `--as-sankey` made no Sankey of it), how many pages are not made into a diagram, and each kind of thing that was left out with its `kind`, its `count` and the line that `says` it; where a diagram was made, also what `new` answers about the first diagram, and `diagrams` with that answer for each where several were made |
| `new --from …` | `{ from, format, parts, partsNotRead, leftOut, made }`: the file that was read, the word of its format (`drawio`, `mermaid`, `dot`, `plantuml`, `d2`, `excalidraw`, `gliffy`), the `shapes` and `connectors` of each part that a diagram is made of (a page of a draw.io file, with its `number` where the file has several; the first graph of a DOT file), how many parts are not made into a diagram, and each kind of thing that was left out with its `kind`, its `count` and the line that `says` it; where a story came with the file, `story` with how many `steps` it has; where a diagram was made, also what `new` answers about the first diagram, and `diagrams` with that answer for each where several were made |
| `describe` | `{ id, name, folder, agent, file, url, summary, answer }`, and `out` with `--out`: the new diagram, the folder that was read, the agent's id, the diagram's file and address, its counts, the agent's answer and the file that `--out` wrote. A failure that leaves a diagram in the app has its `id` and `url` beside `error` and `exit` |
| `list` | `{ server \| workspace, diagrams: [{ id, name, file, revision, modified, layers, shapes, connectors, subDiagrams }] }` |
| `brand` | `{ brands: [{ id, name, colours, rules, font?, logo? }], more, where }`; a file that is no brand has `error` |
| `brand show` | `{ id, brand, where }` |
| `brand add`, `brand from` | `{ id, name, colours, rules, replaced, changed, wornAsItWas, warnings, where }`; with `from` also `took` and `left` |
| `brand font` | `{ id, font, files: [{ cut, file, letters, changed }], wornAsItWas, warnings, where }` |
| `brand remove` | `{ id, deleted, where }` |
| `list --linked` | `{ server \| workspace, copies: [{ hash, host, fetched, bytes, fetchedHere }], more }`: the kept copies of linked diagrams, and `more` where the folder holds more than was looked at |
| `outline` | `{ id \| file, revision, outline, summary, warnings, keptProperties, keptPropertiesCount }` |
| `show` | `{ id \| file, revision, warnings, keptProperties, keptPropertiesCount, document }` (without `--json`: the document itself) |
| `export`, `screenshot` | `{ id \| file, format, out, bytes, mime, renderer }`; for several `{ of, done, failed, results }`: an entry of `results` is that answer with `ok: true`, and with `level` (`g1`) and `name` for a diagram inside a shape, or `{ id, ok: false, error, exit }`; `notTried` and `stopped` where the run ended early; `replaced: true` where the file took the place of one that was there, `unchanged: true` where a drawing was left because the file held it already. With `--sheet` an entry is one picture, `{ sheet, ok, out, bytes, width, height, cells }`: `cells` has an entry for each diagram, `{ id, level, name, ok: true }` or `{ id, ok: false, error, exit }` |
| `embed` | `{ contract, script, head, body, block, bytes, most, shapes, options, note, font, picturesOutside, modelsOutside, out, beside, partsLeft, partsLeftCount, notPublished, id \| file, warnings, keptProperties, keptPropertiesCount }`: `block` is `body`, a line break, `head`; `bytes` is the size that `most` is held against; `picturesOutside` and `modelsOutside` are how many pictures and 3D models are not in the block; `notPublished` is the sentence of a viewer that is not published yet; `note`, `picturesOutside`, `modelsOutside`, `out` and `notPublished` only where there is one. With `--offline`: `beside` is the two files beside the page, each `{ file, out, bytes, written }`, `partsLeft` is the paths of up to 5 files there that an earlier run may have left unfinished and `partsLeftCount` is how many there are (only where there is one), `script` is the name of the viewer's file alone, and `head` and `block` hold that script line. With `--head`: `{ contract, script, head }`. For several diagrams: `{ contract, script, head, of, done, failed, results, options, bytes, most, out, beside }`, with an entry of `results` for each: `{ id \| file, ok: true, name, body, bytes, shapes, pastViewer, picturesOutside, modelsOutside, warnings }`, or `{ id \| file, ok: false, error, exit }`; `bytes` beside `results` is the size of the whole HTML, `body` is there only without `-o`, `pastViewer` only where the diagram is too large for the viewer, and `notTried` counts what was left where the run stopped |
| `factory` | `{ id \| file, shapes, apart, connectors, kinds, office, entries, problems, kept, basis, text }`: `problems` are the findings, each `{ level, group, code, title, say, at, fixes, canBeIntended }` ([GET …/factory](api.md#get-apidiagramsidfactory)) |
| `scenarios`, `scenario` | `{ id \| file, scenarios }`; `{ id \| file, scenario }`: each scenario as it is stored, with `builtIn`, `problems` and `text` |
| `check` | `{ id \| file, findings, checked, notChecked, keptProperties, keptPropertiesCount, factory }`: the picture's findings, the diagrams that were checked and (with `--in`) those that were not, the names of the look properties that the drawing keeps without knowing them, and `factory`, the findings about the factory (left out with `--in`) |
| `check` | the answer of [GET /api/diagrams/:id/check](api.md#get-apidiagramsidcheck): each finding with its `cures` or with `why` it stays, `fixable` and `operations`; with `factory`, what is left to fix as a factory. With `--fix` it is the check afterwards, and beside it `before` (how many findings there were), `fixed` (those that went: `kind`, `shapes`, `connectors`, `diagram`), `steps` (of undo), `say` and `left` (why the rest stays). With `--dry-run`: the check as it is, `dryRun`, `before`, `wouldFix` and `left` |
| `check` of several, `check --all` | `{ of, done, failed, results }`: how many were asked for, how many were checked and how many were not. An entry of `results` is what `check` answers for one, with `ok: true`; one that was not read is `{ id \| file, ok: false, error, exit }`, and stands there too: the object is on standard output whatever the exit code. `notTried` is how many were left when no server answered, and is there only then |
| `run` | `{ id \| file, scenario, part, whatIf, seed, asDrawn, stopped, ended, basis, headline, totals, stations, checks, problems, cases, text }`, with `outgrew` when the run ended as too big, `comparison` when the run was compared, `kept` when it was kept, `bottleneck` for a load, `plays`, `waiting`, `trials` when `--plays`, `--at`, `--prove` asked for them, `notTried` where a trial or a what-if was not worked out whole, and `notChecked` where the run ended as too big and its scenario has checks (the command then exits with 4, as it does when a check failed) ([POST …/runs](api.md#post-apidiagramsidruns)); with `--import`: none of those six, and `recorded` ([a recorded run](api.md#a-recorded-run-import)) |
| `open` | `{ id, url, opened }` |
| `status` | `{ running, url, workspace, diagrams, app }` or `{ running: false, url, folder, usedByCommandsHere }`: `usedByCommandsHere` is `true` where `--server` or `SUPERGLASS_SERVER` names this server, so that commands are refused until it answers, and `false` where they work on `folder` until then |
| `update --check` | `{ package, version, installed, check, state, latest, asked, registry, line, whatsNew }`: `state` is `current`, `newer` or `unknown` (no answer); `line` is the command that updates your copy, or `null`; `folder` is where to type it, when it runs in one folder only; `whatsNew` is a list of `{ version, lines }`, what is new in each release newer than your copy, the newest first, or `[]` when none is known. With the check switched off: `check` is `off`, `state` is `null` and `why` says why: `variable`, and from [GET /api/update](api.md#get-apiupdate) also `flag` (`--no-update-check`), `ci` (`CI` is set), `listening` (the server listens beyond this computer: `--host` with anything but `127.0.0.1`, `localhost` or `::1`), `program` (`superglass mcp` or an export started the server for itself) or `installed` (not installed with npm). `registry` is `null` where nobody was to be asked. |
| `update --yes` | the keys of `update --check`, then `plan` (as in `update --dry-run`) when a newer version is out, and `update`. Its `state` is `installed`: `{ version, skills, picturesLost, refresh }`, where `skills` has `{ dir, wrote, line }` for each skill that was there (`line` is what to do when it was not written, or `null`), `picturesLost` is `true` when `playwright-core` lay inside the old copy and went with it, and `refresh` says what an open agent session needs; `failed`: `{ at, changed, says, repair }`, where `at` is the step, `changed` is `nothing` or `maybe` (the copy may be broken) and `repair` is a line to type or `null`; `refused`: `{ because, says }`, with a word of the plan, `app-runs` or `check-off`; or `nothing`: no newer version is known. |
| `update --dry-run` | the keys of `update --check`, then `dryRun: true` and `plan`: `{ package, from, to, installed, root, does, because, npm, mayWrite, cannotWrite, workspace, stage, skills, app }`. `from` is the version of your copy and `to` the exact version that an update brings, or `null` when none is newer or none is known; `root` is the folder of your copy. `does` is `install` when `superglass update` installs it (a copy installed with `npm install -g`, or one in a project whose `package.json` names it; not run as root, with npm beside Node, in folders that you may write), `line` when the command of `line` is the way, and `nothing` when no newer version is known, or when a folder or file name in the npm command holds a mark that cannot be typed safely, such as a line break or a tab; `because` is `null` for `install`, else the first reason that holds: `no-version`, `not-global` (neither of those two copies), `other-tool` (the project has a file of yarn, pnpm or bun), `workspace` (a folder above the project says workspaces in its `package.json` or has such a file), `unsayable`, `root`, `no-npm`, `not-writable`, `uncommitted` (git has changes to `package.json` or the lock file of the project that are not committed) or `git-silent` (git did not answer, or was not asked because the settings of the repository name a filter). `npm` is `{ node, cli, prefix, registry, args, folder }`: the Node that runs Superglass, the `npm-cli.js` beside it (`null` when there is none), the folder that `npm install -g` installs into (`null` for a copy that was not installed that way), the address of the registry, the arguments of the npm command (`null` when there is no command), and the folder of the project that npm runs in (`null` for a copy that is in none). `mayWrite` says whether you may write everything that the command writes and `cannotWrite` names the first folder or file that you may not; both are `null` for a copy that `superglass update` does not update. `stage` is the folder in your home where a newer release would be tried first: the command names it and does not make it. `skills` has one entry for each folder where agents keep skills, `{ agents, dir, there, writes }`: `there` is `missing`, `current`, `changed`, `earlier` or `other`, and `writes` is `true` where it is the one of this version, or one that `skill install` or an update wrote and that is as it was. `app` is `null`, or `{ url, pid, startedBy }` of a Superglass server of this copy that runs on this computer; `startedBy` is `null` when a person started it. |
| `catalogue` | `{ kinds, concepts, groups, categories }` (`categories`: AWS's categories of the AWS concepts listed); with no filter [the whole catalogue](api.md#get-apicatalogue): also AWS's services under `aws`, the named colours, enumerated values and operation names. With `--packs`: `{ packs, sets }`, each with its `id` (the folder), `name` and `about`, a pack with its count of `shapes`; where the workspace has packs you installed, also `yours`: `{ folder, packs, left, unread }`, as `pack list --json` prints them. With `--pack`: `{ pack }`, or `{ set }` for an icon set: what its page says, as fields; for a pack you installed `{ yours }`: its card and its shapes |
| `skill install` | `{ dir, files, replaced, target, mcpConfig }`, and `renamed` or `left`, the folder of a copy that was there under an earlier name |
| `skill show` | `{ page, file, text }`: the name of the page, its file in the skill's folder and the whole text |

`revision` is `null` when there is no server: a server counts revisions, files on their own have none.

| Exit code | Means |
| --- | --- |
| 0 | done |
| 1 | failed while doing it: an export that went wrong, a file that could not be written |
| 2 | the command line is wrong: unknown command or option, missing argument. The message suggests the nearest name. |
| 3 | there is no such diagram or file. For a diagram the message names the command that lists them and, where one is a letter away, its id (`near` under `--json`) |
| 4 | refused: an operation that cannot be applied (`opIndex` says which), an id that is taken, a stale `--if-revision`, a file that is not a diagram, a what-if or a step that is not there, an export without `--out` whose file name is taken, or whose name from a server is refused. Also `superglass run` when an expectation of the scenario is not met, `superglass check` when something is wrong with the picture, and `superglass new --from-open-factory` when a file that the spec names could not be read: these three still print their answer. A refused `new` ends with "No diagram was made." (with `--replace`: "No diagram was made or replaced.") and has `made: false` under `--json`; a refused `apply` ends with "Nothing was changed." and has `changed: false`. Where a file of several pages stopped at one, `madeBefore` lists the ids of those made before it, and `diagrams` what `new` answers about each |
| 5 | something the command needs is not there: no server answering where one was asked for, the web app not built, Chromium not installed, the command itself not built |

---

## A whole session

With no server: a diagram built from nothing in a file, then exported.

```bash
superglass new "Software factory" --file factory.superglass.json
superglass add-layer factory.superglass.json People --above "Layer 1"
superglass add-layer factory.superglass.json Tools --bottom
superglass add-shape factory.superglass.json --concept developer --label Dev --layer People
superglass add-shape factory.superglass.json --concept orchestrator --label Planner
superglass add-shape factory.superglass.json --concept claude-code --label "Coding agent"
superglass add-shape factory.superglass.json --concept bedrock --layer Tools
superglass connect factory.superglass.json Dev Planner --label asks
superglass connect factory.superglass.json Planner "Coding agent" --label "hands out"
superglass connect factory.superglass.json "Coding agent" Bedrock --dashed
superglass layout factory.superglass.json
superglass outline factory.superglass.json
superglass export factory.superglass.json --out factory.svg
superglass export factory.superglass.json --out factory.pptx
```

With a server: the same by id, in one batch, and a picture to look at.

```bash
superglass serve --background                       # http://127.0.0.1:4317, workspace ./diagrams
superglass new "Checkout" --from-ops checkout.ops.json
superglass open checkout                            # watch the rest happen in the browser
superglass add-shape checkout --concept cache --label Sessions --layer Data
superglass connect checkout "API gateway" Sessions --dashed
superglass layout checkout
superglass screenshot checkout --out checkout.png   # then look at it
superglass screenshot --all --every-level --sheet --out all.png   # every diagram in one picture
superglass export checkout --out checkout.pptx
```

`checkout.ops.json` is a list of [operations](api.md#operations); the `"ops"` of the
[worked example in api.md](api.md#worked-example-three-layers-then-powerpoint-and-png) is one.

---

## The agent skill

`skills/superglass/` is an agent skill: a folder with a `SKILL.md` (when to use Superglass and how: checking and
starting the server, the way to draw a diagram, the operations in brief, layout guidance, the concepts worth
knowing, exports, troubleshooting), a `reference.md` that names the page for each command, tool and operation, and a worked example under `examples/`. An agent
that has it installed uses the MCP tools when it has them and this command line otherwise.

```bash
superglass skill install                    # ~/.claude/skills/superglass   (Claude Code)
superglass skill install --target kiro      # ~/.kiro/skills/superglass
superglass skill install --target codex     # ~/.agents/skills/superglass   (where Codex reads skills)
superglass skill install --target agents    # ~/.agents/skills/superglass
superglass skill install --target .claude/skills    # a folder: the skill goes into <folder>/superglass
superglass skill path                       # where the skill is, to copy or link it yourself
```

An agent that has a shell reads the skill without installing it:

```bash
superglass skill show                       # SKILL.md: read this first
superglass skill show reference             # which page has what; then that page, by its name
```

- Where no home folder is known (`HOME` is empty or is not a full path), an agent's name or a path that begins
  with `~` names no folder: the command writes nothing and exits with 5. Name the folder: `--target <folder>`.
- It copies the files and adds `LOCAL.md` to the copy: the exact command that runs this installation
  (`node /path/to/superglass/cli/bin.js …`) and its MCP configuration, which a skill cannot know in general.
- **Nothing is overwritten or renamed without `--force`.** When the skill is already there the command says so,
  names its folder and exits with 4. With `--force` the skill's files are replaced by this version's, and a copy
  that lies there under an earlier name of the skill is renamed first; nothing is ever deleted. Where that copy
  cannot be renamed, or the skill is there under both names, the earlier copy is left as it is and the command
  names it.
- Each file is written as a new file and renamed into its place. A link at the name of a file of the skill or
  of `LOCAL.md` is replaced by the file, and what the link led to stays as it is. Only `SKILL.md` is not
  replaced: a folder whose `SKILL.md` is a link is left alone, with `--force` too (exit 4), and `start` passes
  that agent over. A file of your own in the folder stays too.
- A folder that exists and is not a Superglass skill (it has no `SKILL.md` that names the skill) is never
  written into, with or without `--force`.
- It prints what it did: the folder, every file, and the MCP configuration.
- With `--server <address>` the MCP configuration it prints and writes into `LOCAL.md` names that server, so that
  an agent's tools attach to the app that runs there. The address is written as it is read: `127.0.0.1:4317`
  becomes `http://127.0.0.1:4317`. Without it the MCP server uses the Superglass server on port
  4317 when one runs there, and otherwise starts one of its own ([mcp.md](mcp.md#configuration)).

To give the agent the tools as well as the know-how, add the MCP server to its configuration: see
[mcp.md](mcp.md#configuration).

---

## A shape of your own that stands in 3D

`superglass apply` takes `"parts"` on `addShape` and `updateShape` (`superglass apply --help addShape` says their
form): a figure written as a few parts, with no 3D program.

```bash
echo '[{ "op": "addShape", "label": "Post", "parts": { "superglass": "shape/1", "parts": [
  { "is": "cylinder", "at": [0, 40, 0], "size": [12, 80], "colour": "#8d6e63" },
  { "is": "box", "at": [0, 86, 0], "size": [60, 12, 6], "colour": "#2e7d32" } ] } }]' | superglass apply checkout -
```

`"concept"` beside `"parts"` says what the shape is, so that a run and a story go through it.
The answer says the size the shape was given and what was built;
`superglass screenshot checkout --out post.png --view 3d` shows it standing. The form: `docs/api.md`,
"A shape of parts".

## Brands: the same look on several diagrams

Style one diagram until it looks right. Then take its brand and make the others in it:

```bash
superglass brand from orders --as crumb --name "Crumb & Kettle"
superglass new "Deliveries" --from-ops deliveries.ops.json --brand crumb
echo '[{ "op": "setSettings", "brand": "crumb" }]' | superglass apply suppliers -
```

`brand from` says what it took and what it left:

```text
Kept the brand "crumb": "Crumb & Kettle", 2 colours, 1 rule.
Taken from the diagram:
- background #f7f1e5
- "box": fill #4a1d3f
On a whole drawing: { "op": "setSettings", "brand": "crumb" }
```

It takes the colours, lines, corners, text and background that the shapes of a sort share. Where only some shapes
of a sort have a colour it makes no rule, and names the ones that have none. Laid on the same diagram the brand
changes nothing.

A brand is a file in the folder `brands` of the workspace. To change it, print it, edit it and add it again:

```bash
superglass brand show crumb > crumb.json
superglass brand add crumb.json --replace
```

The answer names the diagrams that wear the earlier one. Lay the brand on each again. What somebody coloured by
hand stays as it is.

`brand from` with `--replace` keeps the pictures of the earlier brand. Where some cannot come along, it names them and
writes nothing. Add `--force` to let them go, or keep the new brand under another id.

`--logo` gives the brand a logo. A diagram that wears the brand takes it as a shape:

```bash
superglass brand add crumb.json --logo logo.svg --replace
echo '[{ "op": "addShape", "artSvg": "brand:logo" }]' | superglass apply suppliers -
```

In the app, choose a brand under "Brand" in the diagram's settings: the row is there once the workspace has one. To
take one from the open drawing, find "Make a brand of this drawing" in the list of commands.

The parts of a brand: [`setSettings`](api.md#setsettings).

A brand can hold its font too:

```bash
superglass brand font crumb KettleSans.ttf --bold KettleSans-Bold.ttf
```

The app reads the files, keeps them beside the brand and measures their letters. The words of a diagram that wears the
brand are drawn in them, in the app and in the SVG, the PDF, the pictures and the page of `embed` that you make of it.
A 3D model (`.glb`) keeps the usual font. The answer says when a file or a page holds letters of the font, and when it
could not: its words are then in the usual font. You need the right to use the font. A font that says it may not be
put into files, or only whole, is refused, and so are `.woff2` and `.otf`: give the `.ttf`, of 512 KB at the most. The
refusal says what would pass, and nothing is kept then: with `--bold`, neither file.

## A logo from its file

```bash
superglass add-shape checkout --svg logo.svg --standing
```

makes one shape of an SVG file, in its own colours and with its holes, and names it after the file. With `--standing`
it stands up in 3D and faces the reader; only its filled shapes stand. Without it the drawing lies flat, 120 on its
longer side unless `--size` says otherwise. What is left out, such as a photo inside the SVG or
each drawn element after the first 60, is said as a warning, and the answer says that only a part of the file is in the
shape. The diagram keeps the shape and not the file.

The command reads the file itself: at most 300,000 characters, and no link to a file. A folder, a pipe or a device ends
with 3. A link, a file that is too large, one that is not an SVG, one that holds only a photo and one of which nothing
is left, such as a single path of more than 20,000 characters, end with 4, and the sentence says why.
For a photo, use [`files add`](#files-a-photo-a-diagram-shows). To change the picture of
a shape that is there, send [`updateShape`](api.md#updateshape) with `artSvg` or `parts` through `superglass apply`.

A search of the catalogue for `logo`, `svg` or `brand` ends with this command.

## Files: a photo a diagram shows

A diagram keeps a large file out of its own text. The bytes lie once in the workspace's store
(`<workspace>/files/<hash>`, named by the SHA-256 of the bytes), and the diagram's table of files names them: a
drawing that shows a 5 MB photo still saves in a few kilobytes, and the same bytes twice are one file.

```bash
superglass files add ./photo.png --diagram checkout --label "Team photo"
```

prints the file's card (`New` or `Already here`, its type told by its first bytes, its size, its hash) and adds a
picture shape that shows it, in the photo's own proportions. Open the diagram in the app: the photo is a shape, and
you connect to it like to any other. Exports hold the photo whole.

With `--json` the card is printed as an object: `hash`, `bytes`, `type` and `name`, with `known` and `where`. Send
that object as it is as `backgroundPicture` of [`setSettings`](api.md#setsettings), through `superglass apply`,
and the picture becomes the canvas of the drawing.
The same object as `picture` in the `style` of [`updateShape`](api.md#updateshape) fills a plain shape or a zone with the picture.

An SVG file is drawn, and not stored: `superglass files add ./logo.svg --diagram checkout` adds the shape that
[`add-shape --svg`](#a-logo-from-its-file) makes. With no `--diagram` it is stored like any file.

A 3D model file (STL, 3MF, PLY, AMF, GLB, glTF, OBJ) becomes a 3D shape:

```bash
superglass files add ./crane.stl --diagram checkout
```

The file must be in the folder of the diagram or in a folder inside it. Superglass reads it, keeps a small form
of the model with the diagram (at most 100,000 triangles) and not the file, and says how many triangles the shape
has. The card that is printed is the form's. With `--json` there is one more key, `model`: its `triangles`, its
`box`, `plain` where the model has no colours of its own, and `had`, the triangles the file had. To stand the
same model again, send [`addShape`](api.md#addshape) with `"kind": "art"` and, as `file`, the id of the model's
file in the drawing, or the printed card with `solid` set to the `triangles`, `box` and `plain` of `model`.
A model file with no `--diagram`, one outside the folder and one that cannot be read are refused, and nothing
is stored.

| Command | What it does |
| --- | --- |
| `superglass files` | lists the store: each file's hash, type and size, and how full the store is |
| `superglass files add <path> [--name <name>]` | stores the file and prints its card; `--name` is the name the card carries where it is not the file's own |
| `superglass files add <path> --diagram <diagram> [--label <text>]` | stores it and adds a picture shape that shows it; an SVG file is drawn as a flat shape and not stored; a 3D model file becomes a 3D shape, and its small form is stored in place of the file; `--label` names the shape (default: the file's name, an SVG's and a model's without its ending) |

The bounds: a file is at most 32 MB, a picture at most 4096 px on a side and 8 MB, a workspace's store 2 GB
(`superglass serve --max-files <MB>`, or `SUPERGLASS_MAX_FILES`), and a server takes 60 uploads a minute from
one client. What an interrupted upload left in the store counts too, and is removed when you add a new file a
day later or more. A diagram that is a file of its own (`--diagram ./drawing.superglass.json`, no workspace)
keeps the bytes inside itself: at most 2 MB a file and 16 MB in all. There the file goes by the name a card
would carry: what follows the last slash, without control characters, at most 120 characters. A 3D model file
is read up to 2,000,000 triangles and for at most 10 seconds; of a model it is the small form, not the file,
that the 2 MB are asked of.

A shape whose file is not in the store says "File not here" on the stage, over its small picture where it has one,
and an export names it under its `Wrote …` line (`1 file is not here: "photo.png". …`; `said` with `--json`). Store
the same bytes again and the shape is whole. The file's address, `/api/files/<hash>`, downloads it: a browser
shows and runs nothing of a stored file.

Only a picture is drawn: a picture shape that names another file (a PDF) says its name and what it is.
