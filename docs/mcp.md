# The Superglass MCP server

An MCP server over stdio that lets an agent draw: list, create, read, change, lay out, export and **look at**
diagrams. `screenshot_diagram` returns the picture as an image, so the model sees what it drew and can fix it.

It is a thin layer over the operations and the server of [api.md](api.md). The command line is in
[cli.md](cli.md).

- [Configuration](#configuration)
- [Which Superglass server it uses](#which-superglass-server-it-uses)
- [With a running app](#with-a-running-app)
- [Tools](#tools)
- [Extensions](#extensions-adding-to-the-app-itself): adding to the app itself
- [Resources and prompts](#resources-and-prompts)
- [What a session looks like](#what-a-session-looks-like)
- [A shape of your own that stands in 3D](#a-shape-of-your-own-that-stands-in-3d)

---

## Configuration

Build once (`npm run build`), then add one entry to the MCP client's configuration. For Claude Code that is
`.mcp.json` in a project (or `claude mcp add`); other clients take the same shape.

```json
{
  "mcpServers": {
    "superglass": {
      "command": "node",
      "args": ["/path/to/superglass/cli/bin.js", "mcp"]
    }
  }
}
```

`superglass mcp --config` prints this with the right path for the installation it is run from, and
`superglass mcp --config --dir ~/diagrams` adds the workspace folder. That entry is all it takes: the server finds
or starts everything else. An entry that an agent already has for this server under another key works as it is:
add no second one.

| Option | Environment | |
| --- | --- | --- |
| `--dir <folder>` | `SUPERGLASS_DIR` | the workspace folder of the Superglass server it starts when none is running. Default `./diagrams` in the folder the client starts it in; `~/superglass-diagrams` when that folder cannot be written to (desktop apps start servers in `/`). |
| `--server <url>` | `SUPERGLASS_SERVER` | use this Superglass server, which must be running |
| `--port <n>` | | the port of the server it starts (default: 4317 when free, else any free port) |
| | `SUPERGLASS_NO_BROWSER=1` | `open_in_browser` never opens a browser |

`node dist-server/mcp.js` is the same server without the rest of the command line.

Standard output carries the protocol and nothing else. What the server has to say (which Superglass server it is
using) goes to standard error, where MCP clients keep their server logs.

A message is 10 MB at the most. A longer one ends the session with an exit code that is not 0, and standard error
says: "The session ended because a message was longer than 10 MB. Send a large text as the path of a file instead."

---

## Which Superglass server it uses

1. The one it was pointed at with `--server` or `SUPERGLASS_SERVER`. It must answer; nothing else is tried.
2. Otherwise the server someone has running on `http://127.0.0.1:4317` with `superglass serve` (`SUPERGLASS_PORT`
   moves the port): the agent then draws into the workspace that person has open in the app. (When `--dir` or
   `SUPERGLASS_DIR` names another folder than the one that server serves, the running server is left alone and
   step 3 applies.)
3. Otherwise it starts one inside its own process: on port 4317 when it is free, so the app is at the usual
   address and the `superglass` command finds it, and on a free port when it is not. It stops when the MCP client
   goes away.

Two agent sessions in two projects do not end up in one folder: a server that another MCP process started for
itself (step 3 of another session; `/api/health` says `"startedBy": "mcp"`) is used only when it serves this
session's own folder. Otherwise this session starts its own, on a free port.

Everything goes through the HTTP API whichever of the three it is, so what the agent draws appears live in any
browser tab that has the diagram open. When a server that was merely found goes away mid-session, another is
found or started and the request is made once more.

Changes are reported to people watching as made by `mcp` (the app says "Updated by an agent").

---

## With a running app

A person who has Superglass open and wants an agent of their own to work on the diagram on their screen finds
everything for it in one place: the dialog "Connect your own agent" in the app (the plug on the top bar), or
`superglass connect-agent` in a terminal ([cli.md](cli.md#your-own-agent-on-the-running-app-superglass-connect-agent)).
Both give the entry for this installation and this server and a prompt for the agent that names the open
diagram. What differs from the entry under [Configuration](#configuration):

- **The entry names the app's address**: its `args` end `"mcp", "--server", "<address>"`
  (`superglass mcp --config --server <address>` prints it). Step 1 of
  [Which Superglass server it uses](#which-superglass-server-it-uses) then holds: the tools speak to that app
  and to no other, and they work while it runs. Without the address an app on another port than 4317 is not
  found: step 3 starts a server on another folder, and the agent draws where the person does not look.
- **Which diagram is open** is in the prompt, by name and id. The answer of `list_diagrams` ends with the
  address of the app the tools speak to (`App: …`): when that is not the address of the prompt, the tools
  belong to another server.
- **`get_view` first.** The chat inside the app is told on every turn what is on the stage, selected and
  shown; an agent outside asks. The rest is in the skill's `connect.md`: read the outline again before a
  change, call no `open_in_browser` for a diagram that a tab has open, `say` what was done.

---

## Tools

Diagram ids are lower-case with dashes (`checkout-flow`); the diagram's name is accepted too. Shapes can always
be named by their label, layers by their name. Every tool answers in text written for a model: one line per
thing done, with the ids it will need next. A mistake comes back as an error result (`isError`) whose text says
which operation, which field, and what would have been accepted; nothing has changed then. Where the server
refuses a `create_diagram` the text ends with "No diagram was made." (with `replace`: "No diagram was made or
replaced."), and for `apply_ops` with "Nothing was changed."

| Tool | Arguments | Answer |
| --- | --- | --- |
| `list_diagrams` | `linked?` | each diagram's id, name, counts and revision; the workspace folder; the app's address. With `linked: true`, the copies of linked diagrams that the workspace keeps instead, one on a line: the host, the time of the download and the size. An agent can read this list and cannot forget a copy: forgetting removes files for good, so it stays with a person, who is asked first in the app. |
| `create_diagram` | `name`; `layers?`: names from the top down; `ops?`: operations to build it with; `id?`; `dryRun?`; `strict?`; `replace?`: `true` puts it in the place of the diagram that has the id; `ifRevision?`: with `replace`, only at that revision; `example?`: the id of an example that comes with the app to start from; `copyOf?`: a diagram of the workspace to start as a copy of, by its id or name; `pattern?`: the id of a pattern to make it from, as a factory that runs; `answers?`: with `pattern`, answers to its questions, by the id of each question; `brand?`: the id of a brand of the workspace, laid on it when everything is drawn; `fromDrawio?`: a draw.io file to make it from; `fromFile?`: a file of another diagram tool, or a factory definition file that Superglass saved, to make it from | the id; that the open app adds the diagram as a tab, or, where the app is not open, that it is not opened yet, with the tool that opens it (`open_in_browser`); its address; what the ops did, as `apply_ops` says it; with `replace`, how much the earlier drawing held, or that it is this drawing already; with `example` or `copyOf`, what it started from; with `pattern`, what was made, the answers it used, what is left to fix, whether the factory keeps up with its work, and the figures behind that; with `fromDrawio` or `fromFile`, what was read of the file, what was left out, and that the file was not changed |
| `get_diagram` | `id`; `format?`: `outline` (default) or `json` | [the outline](api.md#the-outline), whose line `Settings:` says the settings of the drawing ([`setSettings`](api.md#setsettings) sets them), or the whole document, whose `phases` is the list of its phases (empty where it has none) and whose `factoryFolder`, where the drawing keeps the files of a [factory folder](open-factory.md), names each file by its path and size, without its text; where the diagram keeps look properties that this version does not know, a last line names the first 50 of them and counts the rest: `Kept 2 properties this copy does not know: dapple, gloss.` |
| `get_catalogue` | `search?`: 200 letters at the most; `group?`: a section, `"AWS"` or one of AWS's categories; `details?`; `id?`: a diagram, to size concepts as its shape theme draws them; `packs?`: `true`; `pack?`: a pack's folder (`c4`, `kiro`, `ci-cd`) or its name; `operations?`: `true`; `operation?`: the name of one operation of `apply_ops`; `brands?`: `true`; `brand?`: the id of one; `patterns?`: `true` | with no arguments: the shape kinds, the named colours, the concept ids by section, one line that names AWS's services, the shape themes. With `search` or `group`: what each matching concept is. With `group: "AWS"`: the ids of AWS's services by category. With `packs`: the packs of shapes that come with Superglass and its icon sets (the shape themes), each folder with its name, its count of shapes and what it is in one sentence, and after them the packs you installed, under Your packs: `pack` with the id of one answers its page, with every word of the pack in quotation marks. A pack that brings an icon set says which shape theme the set is (`x-` and the pack's folder), and its page names the operation that puts a diagram in it. With `pack`: what one pack is, when to use it, how its shapes go together, how `add_shapes` adds one, and what each shape means; for an icon set, what it looks like, what it draws and how `apply_ops` switches a diagram to it. With `operations`: the rules that every batch needs, a line for each operation that has rules of its own, then each operation in one line. With `operation`: what that operation does, its fields (`!` marks a required one), an example, and the rules of that operation where it has any; a name that is no operation is refused with the nearest one and the names there are. With `patterns`: the patterns that a diagram can be made from, each with its questions, what may be answered to each, the usual answer and its parts, then how `create_diagram` makes one. With `brands`: the brands that the workspace keeps; with `brand`: one of them as JSON. `packs`, `pack`, `operations`, `operation`, `brands`, `brand` and `patterns` each stand alone. |
| `apply_ops` | `id` or `ids` ([several](#several-diagrams-in-one-call)); `ops`: [operations](api.md#operations), `addLoop`, `updateLoop` and `removeLoop` (a loop from one shape out to another and back: the outline of `get_diagram` lists it under the shape it starts from), `mergeLayers`, `splitLayer`, `wrapShapes`, `unwrapShape`, `moveInto` (shapes go into the diagram inside another shape), `insertDiagram` (a copy of a diagram of the workspace goes inside a shape, with every diagram inside it), `updateFromOriginal` (such copies take what their originals have now), `copyShapes`, `groupShapes` and `ungroupShapes` (a group of shapes of one layer: the outline of `get_diagram` says `in group u1` on the line of each shape of it), `adoptWhatIf`, `setDecision` and `removeDecision` (a decision on the drawing: the outline of `get_diagram` lists them with their tags), `setPhase` and `removePhase` (the [phases](phases.md) of a drawing: the outline of `get_diagram` names them at its head), `addLegend` (a legend that says what the colours, a line, a badge or a shape mean, in your words, and lists the connector styles in use, laid as ordinary shapes: the outline of `get_diagram` lists its zone and its texts) among them, and `fromInside` / `toInside` on `connect` and `updateConnector` (the shape inside that a connector comes out of or goes in at), and `phase` / `until` on a shape and a connector (the phase it comes in with and the phase it is gone from), and `start` on `saveView` (`true` makes that saved view the start view, the view the drawing opens with: its line then reads `"Overview" (v1) is the start view`, and the outline of `get_diagram` marks it `(v1, start view)`; with `diagram` it is the start view of that diagram inside a shape, from which a person who goes inside is shown it), and `slowTurn` beside it (`true` with `start: true`, or for the start view: the drawing opens turning slowly once round, and the outline marks it `(v1, start view, slow turn)`; `false` takes it off); `ifRevision?`; `dryRun?`; `strict?` | one line per operation with the ids it made, or the operation's own sentence ("Written into the drawing: Reviewer is now 2 at once"; an `unwrapShape` says what the app's toast says, and ends "1 story has steps that cannot happen now" where a scenario's story went through the shape in one step); for more than 200 operations how many of each kind, the ids that the app gave as ranges (`n1 to n3000`), the shapes, connectors and loops that went with what was removed, and the lines of those that say something of their own, 24,000 letters at the most in all with the warnings, and a count of what is left out; the new revision and counts; warnings; where other diagrams hold a copy of this one and are behind it now, which, and the call that brings one up to date |
| `add_shapes` | `id`; `shapes`: each `concept` and / or `kind`, `label`, `labelAs` (`"markdown"` on a sticky note, `kind` `"note"`: its label is a small document, read as Markdown, with its line breaks kept; `get_diagram` says such a label back with its line breaks; `apply_ops` with `updateShape` changes it, and `null` there makes the note plain again), `explanation` (the words its card shows when the pointer rests on it), `layer`, `position`, `size`, `style`, `factory` (what it does in a run), `state` (where the shape stands, in one short word: `planned`, `built`, `tested`, `open`, `closed`, or a word of your own of 24 characters at the most; kept in the file, read by rules and by show-only, said in the outline, and drawn as a small mark at the bottom left of the shape: on the stage and in a picture of it wherever the shape is not too small on the screen (zoomed far out the mark is left out), and in SVG, PDF, slides and the 3D model file), `accountId` (for an account zone, a shape whose concept is `cloud-account` or `aws-account`: the id of its account, as text in quotes such as `"123456789012"`, 40 characters at the most; kept in the file, said in the outline and drawn as a second line under the name of the zone), `startPoint`, `endPoint` (`true`: a run starts, or ends, at the shape; `false`: none does, whatever the drawing reads; not on a text or a note), `model` (on one shape of a call, in place of a concept: `{ "path" }`, the file of a 3D model in the workspace folder, which stands as a 3D shape), … (the fields of `addShape`); `layout?`; `diagram?` | the id of each shape, for more than 200 as ranges; with `model`, first what the drawing keeps of the model |
| `connect_shapes` | `id`; `connections`: each `from`, `to`, `label`, `labelAlong` (where the label stands along the line, 0 its start to 1 its end; the answer says the place), `means` (`"trusts"`: `from` trusts `to`), `explanation` (the words its card shows), `routing`, `style`, `factory` (what it is in a run), `fromInside`, `toInside` (where `from` or `to` has a diagram inside: the shape inside it that the connector comes out of or goes in at), … (the fields of `connect`); `layout?`; `diagram?` | the id of each connector, for more than 200 as ranges |
| `update_where` | `id`; `shapes?` or `connectors?`: [a rule](api.md#updatewhere), for shapes by `state` too (`{ "state": "planned" }`); `set`: the change (for shapes, `state` is among the fields: a ready word or a word of your own, and `null` takes it off; so is `accountId`, for account zones: the id as text in quotes, and `null` takes it off; so are `startPoint` and `endPoint`: `true` or `false`, and `null` takes the word off; for connectors, `null` for `style.arrowStart` or `style.arrowEnd` gives that arrowhead back to the app); `everywhere?`; `dryRun?`; `diagram?` | how many matched, and their ids; says so when nothing matched |
| `get_factory` | `id`, `only`, `scenario` | (`only`: `"findings"`, `"scenarios"` or `"movies"` alone (the movies: each told whole in words, every camera mark by its number with its moment, the film's second and what it shows, then what is too fast and what is not played; a camera mark whose way in ends after its own second says `is on this view at <second>`, `arrives` in the data; a way in that the next camera mark hurries says `camera mark 8 follows at once and hurries it: give that one time first` in place of a length; in the whole answer a movie's one line ends with what there is to look for, `; 2 ways in too fast; 1 camera mark not played`); `scenario`: one scenario told whole, the findings of the others left out; together, the drawing's findings and that scenario's. A drawing in which nothing says how work runs opens with that sentence and how many findings about running it are not listed.) [how the diagram will run](api.md#factories-and-scenarios), in text: how the drawing is read, the parts with their numbers, the connectors that are not plain hand-offs, **what is left to fix, numbered, each finding with its fixes by name** (ideas after them, under "Ideas"), what was marked as intended (and how to mark one: the fact `intended.<code>`), the scenarios with what they send, the kinds of work |
| `set_scenario` | `id`; `scenario`: its name or id; the fields of [`setScenario`](api.md#setscenario): `name?`, `about?`, `load?`, `starts?` (each may have a `label`, the name of the first piece of work; work that starts inside a shape leaves it by a connector that comes out of the shape it is at, and never visits the outer shape), `steps?` (each a `hop` and a `say`, and `title?`, `notes?`, `startsAgain?` (on a step of one hop), `shows?`, `looks?`, `lights?`, `shot?`, `diagram?`), `addStep?`: ONE step added (a step as in `steps`, with `after?`: the step it follows, `0` for first), `setStep?`: `{ step, the fields to replace, after? }`, ONE step changed or moved, the rest of it (its id, notes, camera, shown shapes) and every other step left as they are, `removeSteps?`: steps taken away, each by its number or its id, all found or none removed (none of the three together with `steps`; in one call: remove, change, add), `changes?`, `addWhatIf?`: `{ name, about?, play?, changes }`, ONE what-if added or the one of that name changed, the others left alone (also taken as the line `run_scenario` with `plays` gives for a thing to try, one change with `"play"` beside it; refused at 24, and nothing is dropped); `removeWhatIf?`: ONE what-if taken away by its name or id (or a list), the others and every kept run left alone; `whatIfs?`: `[{ name, about?, changes }]`, the whole list anew, a change written out or a ready-made one, `{ "preset": "A second reviewer" }`; `expects?`, `clock?`, `index?`; `diagram?`; `strict?` | after `addStep`, `setStep`, `removeSteps` or `removeWhatIf` first what was done, in the story's numbers after the change, and the ids of all steps in order (`Step 6 of 7 (st7) added after “…”: “…”, at Reviewer. Steps now: 1 st1, … 6 st7, 7 st6.`); then the scenario as it now is: its lead and its load, its steps numbered (a step that is told with the one before it indented: a person's list in Story numbers the lines that are not), its what-ifs in words, and anything about it that cannot happen on the drawing (a step that is a call and nothing else out of a shape that makes no call of its own is said with that cause and with the fixes that clear it); then, under `Warnings:`, a line for each step this call wrote whose caption or title the stage will cut, and the rule once (a caption shows on three lines of at most 64 characters, about 180 of ordinary words; nothing is shortened) |
| `remove_scenario` | `id`; `scenario` | |
| `run_scenario` | `id`; `scenario?` (default: the first); `part?`: `lead` (its first piece of work alone) or `load` (everything it sends; the default when the scenario has one); `whatIf?`: one of its what-ifs, or `none`; `compare?`: `noWhatIf`, `asDrawn`, another what-if's name or the name of a kept run (a run with a `whatIf` is compared with no what-if unasked); `trace?`: `lead`, the number of a piece of work, `slowest`, `costliest` or `failed`; `plays?`: the things to try on the bottleneck; `at?`: a moment of the run in seconds (not after its end), or `worst`: what work waits for then; `prove?`: the trials that test the bottleneck, on the scenario with no what-if (not together with `whatIf`); `seed?`; `lucks?`: a whole number from 2 to 200, the answer then also counts over that many runs (the person's card counts 40); `asDrawn?`; `keep?`: a name; `phase?`: the id or the name of a phase, for the run of the drawing as of it (without it a drawing with phases is run with all phases at once, and the text says so; not with `keep`); `import?`: `{ path }` or `{ text, name }`, a trace file of a run that really happened, read in place of simulating one (only `trace` goes with it) | first the headline the person's strip shows; for a load the verdict in one sentence, what changed against the compared run and the rows of the card with "was"; what is worth a look, each finding with its fixes by name; the expectations met and not met; where work waited most; the trace when asked; for a load the bottleneck (the one place that limits how much gets done, or that there is none, in the sentence of the person's Bottleneck card; whether it was tried; the worst moment), with `plays` the things to try under the five of the playbook, each with what to watch and the line `set_scenario` takes as `addWhatIf`, and what was tried so far, with `at` what waits at that moment and for what, with `prove` a line for each trial; last, that it is simulated. With `import`, that recorded run instead: when it was recorded, how long it took and what it used; its work, or with `trace` the steps of one piece of work in the order they happened; what is worth a look; how many spans are placed on shapes, each name of the trace with no shape, each pair of shapes with no connector; last, the file it was read from and that nothing in it is simulated. Every drawing is run. Where nothing in the drawing says how work runs, no load is worked out unasked: with no `part` the answer is the scenario's first piece of work, and `"part": "load"` works the load out on the usual numbers of each kind of shape; one sentence at the head of the answer says which |
| `show_scenario` | `id`; `scenario?`; `view?`: `build`, `story`, `simulate`, `observe`, `bottleneck`, `movie`, `phases`; `part?`: `lead` or `load`; `whatIf?` (`none` takes it off); `lens?`: `none`, `setup`, `by`, `memory`, `unattended`, `record`, `people`, `teams`, and with a run `waiting`, `load`, `cost`, `time`, `outcomes`; `play?`; `beat?`: a step, 1 the first, or `time?`: seconds into the run; `work?`: the piece of work to follow (`lead`, a number, `slowest`, `costliest`, `failed`), or `none` to stop following; `speed?`: how fast it plays (`0.25`, `0.5`, `1`, `2`, `4`, `8`, `16`, or `faster` or `slower` for one step); `pick?`: what is written on a shape (it is selected and brought into view; in Observe its first row is picked; elsewhere what waits for it is lit and framed with it); `present?`; `slide?`: `next`, `back`, `first` or the number of a slide, from 1 to 1000; `interface?`: `factory` or `basic`; `sendOne?`: `true`; `route?`: `true` or `false`; `luck?`: `worst`, `typical`, `best` or `own`; `breakpoint?`: `{ do, shape? }`, with `do` one of `set`, `clear`, `clearAll`, `putBack`, `next`, `back` | **the one view tool of the factory**: takes the person's tab to the AI factory interface, that scenario and that view, and puts the part, the what-if and the lens on the stage; plays it or goes to a step and stops there (where no work would take a step, `play` alone makes no run: the flows of the drawing play as dots instead, and the answer says so); follows a piece of work; points at a shape. With `present: true` and nothing else it starts a presentation where the tab is and changes no interface: the stage alone, which the person walks slide by slide with their own keys (a slide is a step of the story in AI factory, a saved view in Basic, a phase in the Phases view); `interface` takes the tab to AI factory or to Basic first. The answer names the keys by which the person walks it and the slide in hand. `slide` turns the slide (in AI factory `first` is the start, before the first step) and `present: false` ends the presentation; where no slide was turned the answer says why in one sentence and nothing moved (`No presentation runs on this tab, so no slide was turned. "present": true starts one.`). With `breakpoint` it does what the person does with a breakpoint, by their own commands: sets one on a shape (`shape`: its label or its id) or clears it, clears all, puts the cleared ones back, puts the run at the next one or back at the last stop, and answers what the page then says; alone it changes no interface, no view and no scenario. With `sendOne: true` it sends one piece of work into the run now, as the person's own key does (where no run stands one is made first), and with `route` it lights everything that the story told so far (`true`) or only its step again (`false`) in the Story view. Alone, each changes nothing else; nothing is saved, and the answer says what the page did or why not. Says what it asked for, which piece of work is then followed (`That is "Task 12".`) and whether anyone saw it |
| `layout_diagram` | `id`; `layer?`; `shapes?`; `direction?`: `right` or `down`; `spacing?`: `rank`, `node`; `force?`; `dryRun?`; `diagram?` | how many layers were arranged and shapes moved, and in words what is left and what it needs; with `shapes` only those shapes are arranged, among themselves, and nothing else moves; a diagram with nothing wrong is left as it is unless `force`; the connectors alone are tidied by `apply_ops` with the operation `layout` and `"connectorsOnly": true`, which this tool does not take |
| `check_diagram` | `id` or `ids` ([several](#several-diagrams-in-one-call)), `diagram` (one diagram alone: `"main"`, or a diagram inside a shape by its id or name) | [what is wrong with the picture](api.md#get-apidiagramsidcheck), one sentence each, or that nothing is; a connector that loops over itself comes with what to do about it, the operation where one leaves less to fix; where layers lie over one another in the flat view the first line says how many findings come from that and the one operation that cures them; a copy that is behind [its original](api.md#updatefromoriginal) comes with the operation that brings it up to date; the answer ends with what was checked (the main diagram and each diagram inside a shape, with what was found in each) and, with `diagram`, what was not; where some of it can be cured with no shape moved, a line says how much and names the operation to send (`5 of the 6 things to look at can be fixed with no shape moved: apply_ops [{ "op": "fix", "everywhere": true }]`): the tool itself changes nothing; where the diagram keeps look properties that this version does not know, a last line names the first 50 of them and counts the rest, as `get_diagram` does: they are no finding |
| `get_threat_model` | `id`, `only?` (`"crossings"` or `"findings"`: one list alone) | [what the drawing shows as a threat model](api.md#get-apidiagramsidthreat-model), as `superglass threats` says it: what was read as a trust boundary (a zone of the kind "Trust boundary" or "Boundary", or a "Trust boundary line": look at these two lines first), each flow that crosses a boundary with its two ends, the words on it, the boundaries it leaves and enters and the lines it goes across, then what to look at, worth fixing before ideas. On a drawing whose layers are levels of trust a third line names the levels, the least trusted first, and each flow that crosses and changes its level says whether it falls into more trust or climbs out; one that stays on its level says neither. A diagram inside a shape that shows levels has a line of its own, with its name: 3 such lines at the most, then a count of the rest. Each list has 40 entries at the most and a count of the rest; with `only` the other list is counted and not listed. The answer has 24,000 letters at the most: longer lists are cut at whole entries, and one line counts what is not shown. Where the drawing holds STRIDE marks, lines before the last say the kinds of threat they name, at which shapes, which have a response and which are named with none; these lines are never cut. Every name and word of the drawing stands in quotes, on one line. A drawing that is not read is said in one sentence. It is read from the drawing and says nothing about the system as built |
| `undo_change` | `id` | takes back the last change; again for the one before. There is no redo. The runs kept with `run_scenario` stay |
| `export_diagram` | `id` or `ids`, `everyLevel?` ([several](#several-diagrams-in-one-call)); `format` (`md` among them: Markdown); `what?`: `diagram` (default), `story`, `results`, `trace`, `factory`, `bottleneck`, `movie` (a movie's film as `mp4`, `webm` or `gif`; as `png` with `second` in the options, one picture of the film; `movie` in the options says which), `document` (the design document of the whole drawing as text, `md`: no option goes with it; where the text is returned, the answer says first that its paragraphs are the drawing's own words), `definition` (the definition file of the drawing as `yaml`, the file that the app saves: no option goes with it; the answer says how much the file holds and what of the drawing is not in it) or `recording` (as `md`, the list of the recordings that the server keeps of the drawing, with no option; as `mp4`, `gif` or `webm`, the film of one of them as it was recorded: the one made last, or the one that `take` in the options names, and the answer says which recording was filmed; the film shows what the pointer brought up unless `hover` (the highlight, the card with its notes and links, and the moving dots of what it was on) in the options is `false`, and more where `pointer` (an arrow where the pointer was, with a ring at each press), `canvasTools` (the grid, the outline and the handles of what was selected, and, in the 3D view, the view cube and the frame of the layer in hand) or `labels` (a panel with the name of the phase and the title of a chosen command) in the options is `true`, and each of these three is off where it is left out; or, with `script` in the options in the place of `take`, [a video made by a script](api.md#a-video-made-by-a-script): a list of timed steps, filmed with no tab open, and the answer says how long the video is and how many steps it has; it needs a server on this computer, and a film needs the app built and Chromium): what of an AI factory to export instead of the diagram (the story as `mp4`, `webm`, `gif`, `pptx`, `pdf`, `md`; the results as `png`, `mp4`, `md`; a trace, the factory and the bottleneck as `md`); `path?`; `options?`: [export options](api.md#exports), with `scenario`, `part`, `whatIf`, `lens` and `work` to say which run, or `only` (a list of ids or labels) for a picture of those shapes alone, each where it stands in the picture of the whole diagram, or `phase?` (the id or the name of a phase) for the drawing as of that phase | the path of the file written; for `svg`, `json`, `md` and `yaml` up to 40 kB, the text as well |
| `embed_diagram` | `id` or `ids`, `offline?`, `title?` ([several](#several-diagrams-in-one-call)); `view?`: `2d` or `3d`, what the diagram shows first; `height?`: how tall it stands in the page, 100 to 4000 pixels | the block of HTML that shows the diagram live in a web page, as text to write into the page as it comes: the element that holds the diagram, then the script line; after it the facts of the block as one JSON object. The block holds the whole diagram, also what the page does not show at first, and a page with it loads the viewer over the network when it opens. The diagram is not changed. A block of more than 40,000 letters is not in the answer: it is written to a file, a whole web page with the block in it (`exports/<diagram id>-embed.html`), and the answer names the file and the lines of it that hold the block. A shorter block writes no file. The block of a drawing that keeps the files of a factory folder is not handed out and no file is written: the answer says so, and the Export window of the app copies it ("Embed in HTML") |
| `screenshot_diagram` | `id` or `ids`, `everyLevel?`, `from?`, `most?` ([several](#several-diagrams-in-one-call)); `movie?` with `second?`: ONE frame of that movie's film at that second, as the film's file has it (`second` is needed, there is no default; only `width` and `height` go with them); `view?`: `3d` (default) or `2d`; `camera?`: `iso`, `top`, `front`, `side`, `clearest` (from where the fewest shapes, names and labels are hidden) or a saved view; `layer?`: one layer alone; `shapes?`: close in on these; `only?`: show these shapes alone, each where it stands in the picture of the whole diagram; `phase?`: the drawing as of one of its phases, by the id or the name of the phase; `labels?`: `billboard` (default in 3D), `flat`, `document`; `layerNames?`: `false` leaves the layer names out of a 3D picture, or of a flat one with the layers laid apart, and the picture closes in on what is left; the layer sheets stay (how large the names are in 3D is `layerFontSize` of `setSettings`); `runNumbers?`: `false` leaves out what the app worked out for a story by itself (times, waits, costs, the usual name of the work); `layersApart?`: `true` draws each layer below the one above it in a flat picture (`view` `2d`), `false` each where its shapes stand; `projection?`: `orthographic` for a 3D picture without perspective, from any camera (`perspective` asks for it also from a saved view that has none); `width?`, `height?` (default 1600 x 1000, as `superglass screenshot`); `diagram?`; `scenario?` with `beat?` (a step, 1 the first) or `time?` (seconds into the run): the picture then shows the work of that scenario on the stage at that moment; with it `part?`, `whatIf?`, `lens?` and `work?`: the part that runs, a what-if, a lens with its legend, and a piece of work to follow. A step, a what-if or a lens that is not there is refused before a picture is taken, saying what there is. A caption shows on three lines of at most 64 characters (about 180 of ordinary words); a longer one is cut with "…" | an image block (PNG); a line saying what it shows (for a diagram inside a shape: `"Inside Back", the diagram inside "Back" (g2) of "checkout", in the 2D view, …`); what the check finds IN THE DIAGRAM SHOWN, where the last line names `check_diagram`, which gives the exact cures, and the operation `fix`, and `3 more in other diagrams: check_diagram.` where the others have findings; and what this picture does to names: under a flat picture of a whole diagram or of one layer, how many names stay too small to read (with the first three), or how many are drawn again beside their shapes where that is every small one; under a 3D picture whose names face the camera, that they stand on plates above their shapes and which have more than one line (`"labels": "flat"` or `"view": "2d"` puts them on the faces); and where the camera stands: with `clearest` which view was taken and the `saveView` that keeps it, else under a 3D picture how many shapes, names and labels are hidden, where `clearest` has fewer |
| `get_message_pictures` (ONLY in a process started with `--chat-id <id>`, as the app's server starts one for a chat's agent: an MCP server you connect yourself does not list it, and no tool of it reaches a chat) | `chat`: the id of the chat the process was started for, and no other: another id is refused in a sentence and nothing is asked of the server; `turn`: the number of a message in it, 1 the first; `picture?`: the place of one picture in that message, 1 to 3 (left out: every picture of the message) | the pictures a person attached to that message, each as an image block as it was sent, then a line that says which it is (`Picture 1 of 2 (image/jpeg, 348211 bytes): what the person attached to their message, turn 3 of the chat "c3fk2m9x0aaq". …`); one that is no longer kept, or that the person sent to another agent than the one that works in the chat, is said so in words. The line of a picture also says the card by which the operations take it: its message and its place there, `{ "turn": 3, "picture": 1 }`. `apply_ops`, `add_shapes` and `update_where` of the same process take that card as `picture` in the style of a shape or a zone, as `backgroundPicture` of `setSettings`, or as `file` of a new shape of kind `image`, and at most three different pictures in one call. `apply_ops` and `add_shapes` also take it as an entry of `addPictures` of a sticky note, beside entries of the other forms: the note keeps the picture itself, about 1.1 MB at the most, and the store gets none for it. They try the operations first, and store the picture among the files of the workspace only when the operations are taken: a look, a dry run and operations that are refused at that trial store nothing. Where the diagram changes between the trial and the call, or a later picture of the call finds no room, a picture that was stored stays in the store, used by nothing; the diagram stays as it was. `create_diagram` takes no such card. The chat's context block names the chat and the turn of a message that has pictures: see [agent.md](agent.md#what-the-agent-is-given-of-a-picture) |
| `delete_diagram` | `id` | to make a diagram anew use `create_diagram` with `replace` |
| `save_brand` | `id`; `from?`: a diagram that looks right, by its id or name, to take the brand from, with `name?` and `logo?` (as SVG text); or `brand?`: the whole brand; `replace?`: `true` puts it in the place of one that has the id; `force?`: with `from` and `replace`, `true` lets go of pictures of the earlier brand that cannot come along; `remove?`: `true` removes the brand of that id; neither has an undo | that it is kept, with its colours and its rules, and the operation that lays it; with `from`, what was taken and what was left; with `replace`, the diagrams that wear the earlier one. A diagram keeps its look when its brand is removed |
| `open_in_browser` | `id`; `view?`; `launch?` | the address of the app showing the diagram; opens the default browser unless `launch` is false; where the open app already has the diagram, in the tab in front or in a tab behind it, no second browser tab is opened and the answer says so |

**The factory side is five tools**: `get_factory`, `set_scenario`, `remove_scenario`, `run_scenario` and
`show_scenario`. There is no tool for each view, for a fix or for a trace: a fix and writing a what-if
into the drawing are operations (`apply_ops`), a trace is `run_scenario` with `trace`, a run is kept with its `keep`, and
everything a person sees in Build, Story, Simulate, Observe and Bottleneck is one call of `show_scenario` away.
The bottleneck has no tool of its own either: it is in every answer of `run_scenario` for a load, its things
to try come with `plays`, one is tried with `set_scenario` and `addWhatIf`, and `show_scenario` with `view:
"bottleneck"` shows it.

**Movies.** Two operations of `apply_ops` make and change a movie, a film of a story with its camera:
`{ "op": "setMovie", "movie": "Launch film", "story": "<a story>", "make": "auto" }` makes one as the app's one
press does and answers with its length and its camera marks; the same operation with `name`, `opening`, `ending`,
`shape` or `captions` changes it, and with `addMark`, `setMark` or `removeMarks` sets where its camera is (a
moment of the film, and a view: the whole, the step, a camera, shapes by name with a viewpoint, a saved view);
`{ "op": "removeMovie", "movie": "Launch film" }` removes it. The movie is then in the Movie view's list, and its
film is exported from there. [docs/api.md](api.md) has every field.
And ONE step of a story has no tool of its own: `set_scenario` with `addStep`, `setStep` or `removeSteps`
adds, rewords, moves or removes it and leaves every other step as it is, where `steps` would send the whole
story again; `removeWhatIf` takes one what-if away. A step is named by its number (1 the first, as the text
numbers the steps) or by its id, which every such answer gives for all steps: beside a person at work, use
the id. A person counts ROWS: "row 5" of their list is the fifth step line of the text that is not indented.

With `dryRun` the answer of `apply_ops`, `update_where` and `layout_diagram` begins "Dry run: nothing was changed.", lists what
would happen, and ends with the revision the diagram is still at. That of `create_diagram` begins "Dry run: nothing was
made." and says what the diagram would hold; it goes with `ops`, `layers` and `replace`, not with an example, a copy, a
pattern or a file.

The last line of an answer may offer one step that could come next, with the tool that does it
([when it comes](api.md#the-next-step)).

With `strict`, `apply_ops`, `set_scenario` and `create_diagram` refuse operations that would leave a warning: nothing is
written, and the refusal lists the warnings ([what counts](api.md#no-warning-accepted-strict)).

In the overview, `(zone)` after a concept's id, as in `sandbox (zone)` or `boundary (zone)`, says that the concept is
drawn as a zone, a region that holds other shapes; `"kind": "roundedBox"` beside the concept draws it as a plain shape.

**AWS's services are concepts too, and `get_catalogue` lists them only when asked.** There are 346 of them in AWS's
24 categories (AWS Bedrock, its parts and the model families it serves, AgentCore and its parts, Nova, Q,
SageMaker AI, and every service of AWS's icon package), each drawn with AWS's own icon but the zone AWS account,
which is a region: the stage, a picture of it, an SVG, a PDF, a deck and the 3D model file draw AWS's icon
of an account before its title. An agent calls
`get_catalogue` before every drawing, so the overview does not list them: after the sections it says one line,

```
AWS: 346 concepts in 24 categories, drawn with AWS's own icons (ids begin aws-; AWS Bedrock is bedrock). Ask with group "AWS" for the ids by category, with a category such as "Artificial Intelligence" for what each is, or with "search".
```

and `details: true` alone says the same line. A second line says that the 1,843 resource types of AWS
CloudFormation are concepts too, each by AWS's own name of it, and how to ask for a service's. What is asked for
is answered:

- `get_catalogue { "group": "AWS" }`: the ids by category, one line a category, Artificial Intelligence first.
- `get_catalogue { "group": "Artificial Intelligence" }` (or `"Storage"`, `"Security & Identity"`…; a beginning is
  enough, as for a section): one line a concept with its shape, its size and what it is, each ending
  `(AWS, Artificial Intelligence)`. A name that is a section of the catalogue stays the section.
- `get_catalogue { "search": "agentcore runtime" }`: both lists are looked through, and an AWS concept whose short
  word, label, name or id was typed whole leads ([the search](api.md#get-apicatalogue)): `s3` answers
  `aws-simple-storage-service` and then `storage`. Each line of AWS's own ends `(AWS, {category})`.
- `get_catalogue { "search": "tmux" }`: a shape is also found by its everyday words: `programs-terminal-session`.
  The page of a pack lists them under each shape after "Also found by" (`get_catalogue { "pack": "programs" }`).
- `get_catalogue { "pack": "programs" }`: the pack Files and programs draws what runs on one machine and the
  files it reads and writes: a script, a system service, a process, a CLI tool, a timer, a terminal session, a
  config file, a data file, a log file and an environment variable. Their ids begin `programs-`
  (`programs-script`, `programs-log-file`), and a search by an everyday word finds one: `bash` answers
  `programs-script`, `systemd` `programs-system-service`, `yaml` `programs-config-file`.
- `get_catalogue { "pack": "data-parts" }`: the pack Data parts draws what a table or a store holds: a Record,
  the Key that finds it, a Pointer to the record that counts now, a Column, an Index, a Schema, a Query, an
  Expiry, a Ledger and a Change stream. Their ids begin `data-parts-` (`data-parts-record`,
  `data-parts-change-stream`).
- `get_catalogue { "pack": "identity-parts" }`: the pack Identity parts draws who may do what: a Role, a Token,
  a Permission and a Group. Their ids begin `identity-parts-`; a policy is `access-policy`.
- `get_catalogue { "pack": "text-blocks" }`: the pack Text blocks holds a Title: one large line in the
  monospace font, laid in one step by the concept `text-blocks-title` with your words as its label. A Code
  block (`text-blocks-code-block`) and a Terminal (`text-blocks-terminal`) are laid the same way: several lines
  in that font on a pale or a dark ground, a line break between two lines of the label.
- `get_catalogue { "pack": "<folder>" }` of a pack that you installed: its page holds 72,000 letters at the most:
  past that, shapes stand by their id alone and one line says how many; every id is placed the same way. The
  list of the packs that you installed holds 48,000 letters at the most: past that, the last packs stand
  without their sentence and one line says how many; the page of each still says it.
- `get_catalogue { "search": "meter" }`: the measures are concepts of the section Architecture: `gauge` (one
  reading, such as load or how full something is), `metric` (one number that is measured over time), `counter`
  (a count of how often something happens), `rate` (how often something happens in a given time) and
  `threshold` (a limit that a measure must be under or over). `meter` answers `gauge` and `kpi` answers `metric`.
- `get_catalogue { "search": "AWS::S3" }`: a search written as AWS writes a resource type lists, after the
  service, the types of that one service (a part of a name, such as `"AWS::S3::Buck"`: the types whose name holds
  it), forty at the most, then one line that says how many more. A search by words lists no type.
- `get_catalogue { "search": "s3 bucket" }`: a search by words also lists, after the other rows, AWS's resource
  icons that every word names (the parts of its services: a bucket, a role, a table), the nearest first and forty
  at the most, then one line that says how many more. Such a line ends `(AWS resource icon, {category})`.
  `{ "search": "iam policy" }` finds IAM's Permissions icon and `{ "search": "sts token" }` its Temporary Security
  Credential: AWS draws no part called policy or token there, so the search knows those two by what people call them.

A shape is made of one as of any concept, by its id: `add_shapes { "id": "checkout", "shapes": [{ "concept":
"aws-lambda", "label": "Resize" }] }`. What people call a service is not its id: `"concept": "S3"` is refused with
`Did you mean "aws-simple-storage-service"?`, and so is an id that was guessed (`"aws-s3"`). A part written as
people call it, such as `"IAM policy"`, is refused with the id of its icon first, then the service. AWS's icon is
not turned and its `fill` paints nothing ([shape themes](api.md#get-apicatalogue)): an operation that asks for a
`rotation` other than 0 on one is refused with `AWS's icons are not turned.`, and one that gives it a `fill` is
taken with a warning that says so.

**The view tools** change what the person who has the diagram open in the app SEES, and never the diagram
([the view](api.md#the-view-what-a-person-is-looking-at-and-changing-it)). Each answers whether anyone saw it
("Done in the tab that has the diagram open", or that nobody has it open, with the address to give the person).
`select`, `show_only`, `focus_layers` and `set_view` take `diagram` for shapes of a diagram the person does not
have open: their tab is taken to that diagram first, and the answer says that it was. `set_view` with `drawing`
brings another diagram of the workspace to the front, in the tab it has or in a new tab beside the one the
person is on, and the answer says which. Where nothing opened (the diagram is on the stage already), the answer
says so and leaves out "Done in the tab". While the person
PRESENTS, `select`, `show_only`, `focus_layers`, `set_view`, `open_inner_diagram` and `close_inner_diagram` leave
their screen alone and answer "The person is presenting: their view was left alone. Use show_scenario to drive
the talk."; `show_scenario`, `say`, and the `flow` and `flowOnly` arguments of `set_view` still work, and
`show_scenario` with `slide` turns the slide and with `present: false` ends the presentation. In a process started
with `--chat-id`, as the app's server starts one for the agent of a chat, `show_scenario` starts a presentation only
while that chat has a turn running whose message the person typed themselves; otherwise it answers "Not started:
the agent starts a presentation only while it answers a message that the person typed themselves. Do not try again
in this turn. Tell the person that they can ask you for a presentation in a message of their own."; it turns a
slide and ends a presentation whenever it is asked. In such a process `set_view` with `window` opens the window
under the same rule, in the diagram that the chat is about, and otherwise answers one sentence that begins
"Not opened:". `show_scenario` with `sendOne` sends the piece of work under the same rule, and otherwise answers
one sentence that begins "Not sent:"; a burst, the route and the speed are not held.
`set_view` with `theme`, `waits` or `spotlight` turns the switch under the same rule, and otherwise answers one
sentence that begins "Not turned:".
`set_view` with `moving` is held by the same rule and answers the same sentence.

| Tool | Arguments | For |
| --- | --- | --- |
| `get_view` | `id` | what they are looking at: 2D or 3D, the inner diagram that is open, the selection (with labels), what is shown, the phase in hand with its place (`The phase in hand is “Pilot”, phase 2 of 3`, and that the stage shows every phase where it does), the layers in focus, and in the Basic interface whether the data flow is playing, paused or stopped and, when only some of its data is shown, which shapes send it; with the tab Record on, whether a take is being recorded, held or played and how long it is; while they present, the slide in hand, of how many, and the name of a saved view or of a phase (`slide in hand: view 2 of 5, "Detail"`); while a run is paused at a breakpoint, where it paused, which breakpoint it is of how many, and what the watch window shows there (`At a breakpoint: Paused at Review agent: pull request 10. Breakpoint 2 of 3. (shape review)`); which shapes have a breakpoint (`Breakpoints: on 2 shapes: …`); how their page stands, in the last line (`Switches of the page: the page is dark; the signs for waiting work are drawn; the spotlight while presenting is on; the page lets dashes and glows move`), and that every line stands where the page holds them all still, with no word of why. For "this", "these", "the selected ones" |
| `select` | `id`; `shapes?`; `connectors?`; `frame?`; `diagram?` | pointing at things, or handing over a set; an empty call clears the selection |
| `show_only` | `id`; `shapes`, or `where` (a rule by `concept`, `kind`, `family`, `does` or `state`); `frame?` (default true); `diagram?` | "only show me the agents" is `where: { "family": "Agents" }` and "show only the planned ones" is `where: { "state": "planned" }`: everything else is hidden from view until `show_all`, and the answer says which shapes matched |
| `show_all` | `id`; `layers?`; `frame?` | everything shown again, a layer that `focus_layers` hid on the screen too; `layers: true` also turns layer focus off |
| `focus_layers` | `id`; `layers?` (empty: focus off); `hide?` (empty: nothing hidden); `show?`; `raise?`; `letDown?`; `putAllBack?`; `cut?`; `diagram?` | the layers named stay bright, the others are dimmed. `hide`: "hide the People layer": the layers go from every window that has the diagram open, with nothing saved. `show`: "bring the Data layer back": the layers named come back on the screen and the others stay hidden. A layer that the person hid themselves stays hidden through `hide`; `show` and `show_all` bring it back and say that the person had hidden it. `show_all`, the person's "Show everything" or a reload brings every layer back. For good (saved, one undo): `apply_ops` with `updateLayer` `visible: false`. `raise` (one layer): "raise the Data layer so that I can see under it": in the 3D view the layer goes up by one step with every layer above it, and a second call takes it a step higher; `letDown` (one layer) takes it a step down; `putAllBack: true` lets every raised layer down and brings back every layer hidden on the screen. `cut` (one layer): "show only the Data layer and what is under it": that layer and the layers beneath it show, and `"none"` takes the cut away, whoever set it; the answer says what shows. Each of the four goes alone in its call. Nothing is saved, and the answer says how far a layer is raised, or why it stays |
| `set_view` | `id`; `mode?`: `2d` or `3d`; `viewpoint?`: `iso`, `top`, `front`, `side`; `frame?`: `all`, `selection` or shapes; `layers?`: layers to go to; `keepZoom?`; `saved?`: a saved view to go to, by name or id; `pose?`: the whole camera in one step, written as `camera` of `get_view`, with no other argument but `phase` (the camera stands as near to it as the view allows); `zoom?`: `in`, `out` or a percent (5 to 800); `pan?`: `left`, `right`, `up`, `down`; `orbit?`: one step round the 3D view: `left`, `right`, `up`, `down` (four in one request at the most: for a far turn use `viewpoint` or `saved`); `projection?`: `perspective` or `orthographic`; `phase?`: a phase to show on the canvas, by name or id (`none`: every phase again); `flow?`: `play`, `pause`, `stop`, or `burst` (one burst of packets from the selected shapes or from every source, with no other argument); `flowOnly?`: the shapes whose data to show alone; `record?`: `start`, `stop`, `play` or `discard`, with no other argument; `diagram?`; `drawing?`: another diagram of the workspace, by its id, with no other argument | "show it in 3D", "look from the top", "zoom to the payment services", "zoom in", "go to the Data layer", "bring the Lead agent into view" (`frame` with `keepZoom`: the least move, the zoom stays), "a bit to the left", "turn it a little to the left" (`orbit`), "show it without perspective" (`projection`). "show it as of the pilot", "go to the next phase" (`phase`: the canvas shows the drawing as of that phase, like a press on the phase bar; `next` and `back` step one phase on or back, a phase with such a name or id first, and the answer names the phase now in hand; the tab stays where it is and nothing presents; nothing is written into the drawing, and a scenario that belongs to the phase comes into hand with it; a phase that the drawing does not have is refused with the phases it has). "look at it from there" (`pose`: `position`, `target`, `projection` and `zoom`, as a saved view keeps them; the camera flies there as to a saved view and stands as near to the pose as the view allows; a pose that would show nothing of the diagram is dropped; a number out of range, a missing field or an unknown one is refused and nothing moves). A take that is being recorded holds both. A zone is a shape: name it in `frame`. In the Basic interface also "play the data flow" (`flow`) and "show only what comes from the Rider" (`flowOnly`: each shape by its label in the colour legend above the play bar, or by its id; `Loops` names the row Loops, which keeps the arrowheads on loops moving; an empty list shows every colour again). "open the checkout diagram" (`drawing`: nothing the person has open is closed). "record this" (`record`, on a tab that a person has open in the Basic interface: `start` turns the tab Record on and begins a take of what happens on the canvas, your own changes too; `stop` ends it and holds the take, and also ends a replay or cancels a film that is being saved; `play` shows it on the canvas; `discard` forgets it. A take that the person began is theirs to discard: `discard` is refused for it, and so is a command that would take the tab out of Basic while it is recorded or held. While a take plays or is saved, any other view command is dropped and told that a recording plays: send `stop` first, or send it again afterwards. The answer says how the take stands. The person saves a take as a film with Save beside Play) |
| `set_view`, a switch of the page | `id`; one of `theme`: `dark` or `light`; `waits`: `true` or `false`; `spotlight`: `true` or `false`, alone in its call | "make it dark", "hide the signs for waiting work", "turn the spotlight of my talk off": the person's page turns the switch by their own command, at once or not at all, and their browser keeps it as after their own press; nothing is written into the diagram. The answer is the word of the page: done, nothing to do where it stands so already, or why not (a busy hand, a window, a talk, a take, a film that is being made, Basic for `waits`, or 8 turns of one switch by a program since the person last pressed a key, or a turn of that switch by a program or by the person less than two seconds before) |
| `set_view`, what moves on the page | `id`; `moving`: `true` or `false`, alone in its call | "stop the moving lines", "let them move again": the person's page holds every travelling dash and pulsing glow still (`false`) or lets them move (`true`), by their own command, at once or not at all. No browser keeps it: a reload starts the lines, and nothing is written into the diagram. It is a switch of the page, not the `animate` of a connector, which `updateConnector` sets for good. The answer is the word of the page: done and how the switch stands, nothing to do where it stands so already, or why not (what holds the three switches above, or a system that asks for less motion, where every line stands already). `get_view` says how it stands |
| `open_inner_diagram` | `id`; `shape` (or the sub-diagram's id or name); `tab: true` to also give the inner diagram a tab of its own, on one page, with what became of it in the answer | open the diagram inside a shape |
| `close_inner_diagram` | `id` | back out, one level |
| `say` | `id`; `message`; `tone?` | one short sentence on their screen |
| `send_live_events` | `id`; `events` (500 at the most) | what a system outside the app is doing, shown on the diagram for a moment: each event, `{"from":"A","to":"B"}` or `{"node":"A"}`, lights the shapes and the connector it names in every tab that has the diagram open ([live-feed.md](live-feed.md)). Nothing is saved and the diagram is not changed; answers `Passed 2 events on to 1 tab.` |

Every view tool ends its answer with what the person now sees ("The person now sees: the 3D view, from iso, at
15 %, 51 of 51 shapes in the window."), read from the page after it obeyed. **A view tool waits for the person's
hand**: while they drag a shape, type, turn the view or have a dialog open, nothing moves; the answer then
begins "Waited for the person's hand, then done." After three seconds the request is dropped whole and the
answer is "The person's hand was busy (dragging): nothing was changed. Try again." A window (`set_view` with
`window`) never waits: it opens at once or is dropped at once, with that answer. Neither does `show_scenario`
with `speed`, with `work: "none"`, with `sendOne`, with `route` or with `luck`, nor `focus_layers` with `raise`, `letDown` or `putAllBack`, nor
`set_view` with `flow: "burst"`: all of it is
done at once or dropped at once. While the person presents or records a take, a burst, `sendOne`, `route` and `luck`
change nothing, and the answer says why. `show_scenario` with `luck` puts one of the 40 runs of the load on their stage:
the worst, the typical one, the best, or the scenario's own run again. The 40 runs are worked out in the Simulate
view: with no count there the answer says why not. A program shows another run once in two seconds and 8 times
until the person presses a key or a button of their page: one more changes nothing, and the answer says so.
A program sends at most 50 pieces of work into one run: one
more is refused until another scenario is chosen or the page is loaded again. `get_view` says the zoom,
where they look from, how many shapes are in their window, the layers hidden on their screen and whether their
hand is busy.
How a model is told to choose (the server's instructions say this): to answer "show me…", "where is…", "only
the…", use the view tools and leave the diagram alone; to change a set of things described by what they are
("every database", "the agents on the Workers layer"), use `update_where`, not one `updateShape` per shape; for
the look of the whole diagram, the shape theme (`apply_ops` with `setSettings { shapeTheme }`), and a dark or a
neon look of all its colours (`setSettings { palette }`: `dark` or `neon`; `none` brings back every colour that
the look turned and nobody changed since), and a gradient of the canvas (`setSettings { backgroundFrom,
backgroundTo }`: its two colours; `backgroundTo: null` takes it off).

Notes on a few of them:

- **Every tool but `list_diagrams` refuses an argument it does not have** (`Unrecognized key`), rather than
  dropping it. The last line of the refusal names the arguments the tool takes and, when one is close to what
  was sent, asks `Did you mean`. `list_diagrams` reads `linked` when it is true or false and ignores anything
  else. A call to a tool that is not there is answered with the names of the tools.
- **`export_diagram`** names the file after the diagram's id (`exports/checkout-flow.pptx`), not its display name.
- **`export_diagram`** makes a video by a script, with nobody at the screen and no tab open, when `options`
  holds `script` beside `what: "recording"`. A script is a list of timed steps: `at` is the second of the video
  at which a step happens, and `actions` are view commands of six kinds: `view`, `showOnly`, `showAll`,
  `focusLayers`, `openDiagram` and `closeDiagram`. A step can go into the diagram inside a shape
  (`openDiagram`) and come back out (`closeDiagram`), each as a cut.

  ```json
  { "id": "bakery-orders", "format": "mp4", "what": "recording", "options": { "script": [
    { "at": 0, "actions": [{ "type": "view", "mode": "3d", "preset": "iso", "fit": "all" }] },
    { "at": 2, "actions": [{ "type": "focusLayers", "layers": ["kitchen"] }] },
    { "at": 4, "actions": [{ "type": "showOnly", "shapes": ["oven", "rack"] }, { "type": "view", "fit": ["oven", "rack"] }] },
    { "at": 6, "actions": [{ "type": "showAll" }, { "type": "focusLayers", "layers": [] }, { "type": "view", "mode": "2d" }] }
  ] } }
  ```

  The answer says where the file was written and, on the line under it: `The film is of a recording that this script made: 7.0 s, 4 steps. It is not kept.`
  The video cuts from one step to the next, the drawing is not changed and no recording is kept. A video is
  120 seconds at the most, 60 seconds as a gif, and a script is 2 MB of text at the most. For a video in the
  size of a slide, 1920 × 1080 pixels, put `"viewport": { "width": 1920, "height": 1080 }` in `options`
  beside `script`. The steps, every bound and every refusal:
  [A video made by a script](api.md#a-video-made-by-a-script).
- **`embed_diagram`** writes a file only for a block of more than 40,000 letters, and then one file:
  `exports/checkout-flow-embed.html`, named after the diagram's id. It takes no path. The file goes where
  `export_diagram` writes with no path and by the same rules: a file of that name is replaced, nothing is
  written through a link, and where the workspace is not a folder on the MCP server's own computer the file
  goes into the MCP server's own folder in the temporary folder. With `ids` or `offline` it writes [one page](#several-diagrams-in-one-call).
- **Explanations.** `add_shapes`, `connect_shapes` and `apply_ops` (`addShape`, `updateShape`, `connect`,
  `updateConnector`) take `explanation`: the words a shape's or a connector's card shows when the pointer rests
  on it, and the side panel under "Explanation" ([the field](api.md#addshape)). No link and no picture comes in
  by a tool: a link is kept as its words and its address in plain words, and the answer's warning says so.
  An explanation that holds a link, a picture or a video is a person's own: a tool that would replace it is refused, and
  one that replaces plain words says in a warning how many it replaced.
  `update_where` does not take it. Facts and notes show on no card. `get_diagram` says on the line of a shape
  or a connector that it is explained, with its first sixty letters in quotes (`explained "…"`); the whole of it
  is in the document (`"format": "json"`).
- **Factories.** `get_diagram` lists the diagram's scenarios in its outline, with their numbered steps.
  `add_shapes`, `connect_shapes`, `update_where` and `apply_ops` take the `factory` fields
  ([run properties](api.md#run-properties-factory-on-addshape-updateshape-connect-updateconnector-and-updatewhere)).
  The server's instructions tell a model five things: to say how a factory behaves, set `factory` on shapes
  and connectors, not labels; to tell a path, write a scenario with steps, one connector a step, written
  `From -> To`, and take the connector that asks for an outcome to tell a failure; to try a change, add a
  what-if to the scenario and run it, and do not change the drawing unless asked; before saying a design works,
  run it and read what comes back; when you report a result, say that it is simulated (and, on a line of its
  own under that one: a run read with `import` is recorded, not simulated, and is reported as recorded);
  asked what holds a
  factory back, run the load with `plays`, answer with the bottleneck it names, offer only the things to try it
  lists, try one as a what-if (`addWhatIf`) and never in the drawing, read the bottleneck again after each,
  and never call something that only moves the line a gain. They also say what a
  lead and a load are (the first piece of work a scenario sends, told step by step; everything else it sends),
  and how a story goes inside a shape ("A story inside a shape"). `run_scenario` is worked out on the server,
  without a browser,
  and changes nothing unless `keep` is given. `show_scenario` and a `screenshot_diagram` with `scenario` need
  the app: the first a tab that has the diagram open, the second the built web app and Chromium.
- **Making a fix.** `get_factory` names the fixes of each finding; make one with `apply_ops` and the operation
  it stands for, an outcome by its name: "Send it to a person: Reviewer" is
  `{ "op": "connect", "from": "Coding agent", "to": "Reviewer", "factory": { "on": "gaveUp" } }` (the texts say
  "gave up"; [the standard outcomes](api.md#run-properties-factory-on-addshape-updateshape-connect-updateconnector-and-updatewhere)),
  after which `get_factory` says `Nothing to fix.` Or mark the finding as intended; the operation
  [`markIntended`](api.md#markintended) marks every finding that can be left as it is.
- **A what-if needs a name in `set_scenario`**: `whatIfs: [{ "name": "A second reviewer", "changes": [{ "preset":
  "A second reviewer" }] }]`. (The operation [`setScenario`](api.md#setscenario) lets one with no name take
  the ready-made change's own; the tool's arguments do not.) A run takes it by that name: `run_scenario {
  whatIf }`.
- **Add a what-if with `addWhatIf`.** `whatIfs` replaces the whole list: use it only to give the list anew,
  with the ones it has. `addWhatIf` adds one and leaves the person's own; with `play` and no name it goes by
  the name of its thing to try; one it adds is marked "agent" in the person's Bottleneck tab. A scenario holds
  24 what-ifs: when it is full the call is refused and nothing is dropped; say that it is full.
- **What holds a factory back.** `run_scenario { "part": "load", "plays": true }` names the bottleneck and
  lists the things to try in order, what costs nothing first, each with a line of JSON: send that line as
  `set_scenario { "addWhatIf": … }`, then `run_scenario { "whatIf": "<its name>" }`, and read where the
  bottleneck is now. `"at": <seconds>` (or `"worst"`) says what waits at a moment and for what, and a shape
  that waits with its place kept as its hover says it ("Lead agent waits for an answer: 1 day so far. …");
  `get_view` gives the seconds of the person's playhead in brackets (`Playback: paused at Sat 08:45, 5 days
  in (431,100 s)`). `"prove": true` works the trials out on the server and writes nothing; of a lead nothing
  is tried, and the text says so. Show it with `show_scenario { "view": "bottleneck", "whatIf", "time",
  "pick" }`.
- **A run that ended as too big.** Its headline says the stop ("Stopped on day 1, too big to work out whole").
  Nothing is set beside it and nothing is tried on it, and the checks of its scenario are not judged: the
  text says "Not compared:", "Not tried:" and "Not checked:" with the reason, and each expectation ends "not
  checked".
- **Many runs at once: `run_scenario { "id", "scenario", "lucks": 40 }`.** One run is one draw of the chances. With `lucks`
  the server works the same scenario out that many times beside it, each with different chances (the scenario's own and the ones
  after it, whatever `seed` says) and the answer says, before its last line, on how many of them the verdict
  and each expectation hold, each smaller group with its runs by number, and where the run above
  stands: the counts of the person's card in Simulate, which counts 40. Ask for it before you call a factory
  safe on one run, and run one of the runs it names again with `seed` to see it. With `whatIf` the same runs
  are counted with none too ("With no what-if it keeps up on 37 of 40 runs."). Where chance plays no part (a
  lead, a scenario of one piece of work, a tour) the answer says "No runs were counted. One piece of work
  goes the main way: chance plays no part." A number that is not a whole number from 2 to 200 is refused
  before the server is asked. Counts are worked out one after the other, so ask for one at a time: forty
  runs of a large load take some seconds, and 200 with a what-if can take half a minute. A client that
  gives up on the call (its own time limit, or a cancelled request) ends the count it asked for: the tool's
  request to the server is closed with the call, and the next count does not wait behind it. Above a count
  the run's text no longer says "One run. Different chances change this: run it again." nor the note "Few pieces of work:
  different chances change this a good deal.". Nothing of a count is written to the diagram.

  ```
  run_scenario { "id": "ticket-line", "scenario": "A working day", "lucks": 40 }
  → 5 of 20 done, 3.1 h typical, $5.04 each
    …
    Over 40 runs (1 to 40):
    - Falls behind at Reviewer on 31; keeps up with little to spare on 9 (runs 4, 9, 11, 14, 24, 25, 27, 35, 39).
    - Lead time 47 min to 5 h typical; cost $1.62 to $9 each.
    - Run 1, the one above: better than 9 of the 40, by how much gets done (5 of 20 done). The worst is run 38, the typical one run 20, the best run 4.

    Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
    (id "ticket-line")
  ```
- **A recorded run: `run_scenario { "id", "import": { "path": "traces/last-night.otlp.json" } }`.** Reads a
  trace file of a run that really happened (OpenTelemetry's traces as JSON, or what AWS X-Ray's
  BatchGetTraces answers; [traces.md](traces.md) says which files are read and
  [how a person comes by one](traces.md#how-a-person-comes-by-a-file)) and places it on the diagram: nothing
  is simulated, and the answer says so in its last line. `import` is `{ path }` or `{ text, name }` (the
  text of the file and its name); with either only `trace` may be sent, and any other field is refused by
  its name ("A recorded run is read as it happened: "seed" reads a simulated run. …"). A name of the trace
  that has no shape is listed (`- 1 span at "search_orders" has no shape`): to place it, keep it with the
  shape through `apply_ops` (`updateShape` with `"factory": { "facts": { "Trace names": "a name, another" } }`;
  `facts` replaces the shape's whole map) and import again. The names kept so are part of the diagram:
  `get_factory` says them on a line of their own under the shape, each in quotes, and `get_diagram` in the
  same quotes on the shape's line (`in a run: said: Trace names: "a name", "another"`).
  **A path comes from the model. Two tools read a file at one, each only by its endings: this one, and
  `create_diagram` with `fromDrawio` or `fromFile`.** So it must end in
  `.json`, `.jsonl` or `.ndjson` ("The file to import must end in .json, .jsonl or .ndjson."); a relative path
  is taken from the workspace folder, and is refused where that folder is not on the MCP server's own computer
  ("A relative path is taken from the workspace folder, and that folder is not on this computer: give the
  whole path of the file."); the file's size is asked before it is read; and the answer names the
  file by its base name. No refusal quotes a file: "There is no file at {the path as given}.", "{the path as
  given} is a folder, not a file.", and of a file that is no trace one sentence that says what it is (a
  Superglass diagram, a CloudWatch Logs export, "none of the files Superglass reads as a recorded run") and no
  character of it. A recorded run is not shown in a person's tab by a tool (`show_scenario` takes no trace:
  the app opens a file only on a person's own press), is not kept and is not compared with a simulated one.
  **What leaves the machine.** The MCP server reads the file and the diagram itself, on the person's machine:
  the trace's text is sent to no server, the local one included. What comes back to the model holds the
  names the trace uses for its agents, tools and models, and its figures, and **those go to the model's
  provider with the answer**, as everything a tool answers does: import a file when the person asked for
  it. What was said in the run (a prompt, an answer, a tool's arguments) is never read, so it is in no
  answer. Unasked, the chat's agent in the app is told nothing of a recorded run on a person's stage but
  that one is there. The samples in `src/factory/traces/fixtures/` are made up: no system wrote them.
- **A story inside a shape.** A step whose connector is in the diagram inside a shape is written like any
  other step, after the step that arrives at the shape; `diagram` is needed only when the same hop is in
  several diagrams, and then on that step or hop, never on the whole `set_scenario`. A story that stays outside
  lets the inside run by itself. The answer says where such a step was found: `Steps 3, 4 and 5 are inside "Inside
  CI" (g1).` ([setScenario](api.md#setscenario) has the example.)

- **`apply_ops` is the workhorse.** Its description names every operation and the rules to know before a first
  batch. The fields, an example and the rules of one operation are one call away: `get_catalogue { "operation":
  "setScenario" }`; `get_catalogue { "operations": true }` lists every operation in one line. The description of
  a tool is 4,096 characters at the most, and that of `apply_ops` 2,048 at the most, so a program that cuts a
  description at 2,048 characters still hands its agent `apply_ops` whole. `add_shapes` and `connect_shapes` are
  the same operations with typed arguments for the two things done most; they take every field `addShape` and
  `connect` take.
- **`create_diagram` with `layers`** names the stack from the top down. The last one is the ground layer, where
  shapes go when they name no layer.
- **`create_diagram` with `replace`: `true`** makes a diagram anew: the new drawing goes in the place of the one
  that has the id, given or made from the name. With no `id` a diagram of another name is not replaced, and the
  answer says its `id` and a free one. Nothing is deleted first: a page that has it open stays open, and
  `undo_change` brings the earlier drawing back. Operations that are refused leave the earlier one as it was, and
  where it cannot be kept for an undo nothing is replaced. Of a file with several pages every page is asked first,
  and where one is refused none is written. The same drawing again writes nothing. Without `replace` a taken id is refused, and the refusal names the key.
- **`create_diagram` with `example`** starts the diagram as a copy of an example that comes with the app: give
  its id, such as `layered-system`, with `name` and no `layers` or `ops`. An id that is not on the list is
  answered with the ids of all the examples, and nothing is made.
- **`create_diagram` with `copyOf`** starts the diagram as a copy of a diagram of the workspace: give its id or
  its name, with `name` and no `layers` or `ops`. The copy holds everything the first holds and starts at
  revision 1 under its own name; the first is not changed. Send one of `example`, `copyOf`, `pattern`,
  `fromDrawio` and `fromFile` at the most: two together are refused.
- **`create_diagram` with `pattern`** makes the diagram from a pattern: a factory that runs, with its story
  and its load. `get_catalogue` with `patterns` lists the patterns and the questions of each. Give the id of
  the pattern with `name` and no `layers` or `ops`. `answers` answers its questions by their ids, such as
  `{ "work": 60, "review": "person" }` for `ticket-to-production` or `{ "mail": 400, "kept": "half" }` for
  `mailbox-to-reply`; a question that is left out gets its usual answer. The answer says what was made, the answers it used, what is left to fix, whether the factory keeps
  up with its work, and the figures behind that. A pattern that is not on the list, a question that the
  pattern does not ask and an answer that is not offered are answered with what there is, and nothing is made.
- **`create_diagram` with `fromDrawio`** makes the diagram from a draw.io file on the MCP server's own
  computer: give its path, ending in `.drawio`, `.dio` or `.xml` (a relative path is taken from the workspace
  folder), with `name` and no `layers` or `ops`. A file with several pages makes a diagram for each page: the
  first takes `name` and `id`, and each other is named `name` with the number of its page. Add `page`, a number
  from 1 or the name of a page, to make that page alone. A page that is drawn as a Sankey with wide connectors
  opens as a Sankey, and the answer says so; add `asShapes: true` to open every page as shapes and connectors.
  A page whose wide connectors lead round in a circle, do not balance at a shape or flow through no shape opens
  as shapes and connectors; add `asSankey: true` to open it as a Sankey. Where the page is nearly a Sankey
  (a circle of even shapes, or every shape within 24 percent of even) the answer says why and how to ask. Send
  one of the two. A page that only looks like a Sankey, with pipes drawn from loose pieces and no amounts,
  opens as shapes and connectors, and the answer says so. The answer says how many shapes and connectors were
  made and what was left out, and names the file; it holds no word from inside the file. The draw.io file is
  not changed.
  A path with another ending is refused ("The draw.io file must end in .drawio, .dio or .xml."), and so is `layers` or
  `ops` beside it ("With "fromDrawio" the diagram is made from the file alone, and "layers" does not go with
  it: send "name", and "id" where you want one, and change the diagram afterwards with apply_ops.").
- **`create_diagram` with `fromFile`** makes the diagram from a file of another diagram tool on the MCP
  server's own computer: draw.io files, Mermaid files, DOT files, PlantUML files, D2 files, Excalidraw files,
  Gliffy files and factory definition files. Give its path, ending in `.drawio`, `.dio`, `.mmd`, `.mermaid`, `.gv`, `.dot`, `.puml`,
  `.plantuml`, `.d2`, `.excalidraw`, `.gliffy` or `.definition.yaml` (a relative path is taken from the workspace folder), with
  `name` and no `layers` or `ops`. What the file is is told from its first bytes, and from the end of its name
  where they tell nothing. A draw.io file is converted as `fromDrawio` converts it, and a file with several
  pages makes a diagram for each page; for one page alone, or for a draw.io file that ends in `.xml`, use
  `fromDrawio`. `asShapes: true` and `asSankey: true` go with a draw.io file here too. A Mermaid flowchart is laid out by Superglass. The file is read once, no further than the most
  that its format reads, and is not changed. The answer says how many shapes and connectors were made and what
  was left out, and names the file; it holds no word from inside the file. A path may also end in `.vsdx`,
  `.vsdm`, `.vstx`, `.vstm`, `.vsd`, `.vst`, `.vss`, `.vdx`, `.lucid` or `.laf`: the tool never makes a diagram
  from such a file, or from a link
  that leads to one. It reads the first 1,024 bytes only, and says what the file is where they show it
  ([files that do not open](import.md#files-that-do-not-open)). A path with another ending is
  refused ("The file of "fromFile" must end in .drawio, .dio, .mmd, .mermaid, .gv, .dot, .puml, .plantuml,
  .d2, .excalidraw, .gliffy, .definition.yaml, .vsdx, .vsdm, .vstx, .vstm, .vsd, .vst, .vss, .vdx, .lucid or .laf."), and so is `layers` or `ops` beside it ("With "fromFile" the diagram is made
  from the file alone, and "layers" does not go with it: send "name", and "id" where you want one, and change
  the diagram afterwards with apply_ops."), and so are both keys in one call ("Send either "fromDrawio" or
  "fromFile", not both.").
- **`diagram`** on the drawing tools means a sub-diagram (`g1`): the diagram a shape explodes into.
- **Sub-agents.** Changes to one diagram are applied one after another and never lose each other, so a lead
  agent can create the shapes and their sub-diagrams, then give each sub-agent one sub-diagram id to fill
  (`"diagram": "g1"` on everything it sends). Sub-agents should not send `ifRevision`, should name shapes by id,
  and should leave `layout_diagram` of a shared diagram to one agent at the end
  ([several agents at once](api.md#several-agents-at-once)).
- **The agent chat in the app** ([agent.md](agent.md)) runs the person's own harness with these tools against
  the server the app is served by: `node dist-server/mcp.js --server <url>` (or `SUPERGLASS_SERVER=<url>`), which pins
  the MCP server to that Superglass server instead of looking for one or starting its own.
- **`export_diagram`** writes into `exports/` in the workspace folder unless `path` says otherwise (a relative
  path is taken from the workspace folder). The path comes from a model, so the tool only ever writes a file of
  the export's own kind: the name is given the format's extension when it lacks it. A Markdown export to a
  path that agents read by themselves is refused, by the name of the file ("A Markdown export is not written
  to a file that agent programs read as their instructions, such as CLAUDE.md or AGENTS.md: give another
  name.") or by a folder on the way to it ("A Markdown export is not written into or below a folder whose name
  begins with a dot, where agent programs keep their instructions, and this path names such a folder or climbs
  out of the workspace folder to one: give another folder, or no path."). The path is judged as it would be
  written: inside the workspace folder the folders under it count, and a path that leaves the workspace folder
  is judged from the folder it climbs to. A path on which a link stands is refused too ("A Markdown export is
  not written through a link, and the file of this path or a folder on the way to it is a link to another
  place: give the path of the real folder, or no path."). An export of any other kind is refused where the
  file of its path is a link ("An export is not written through a link, and the file of this path is a link to
  another place: give the path of the real file, or another name."), and where a folder on the way to it is a
  link that leads out of the workspace folder, or nowhere ("An export is not written through a link that leads
  out of the workspace folder, and a folder on the way to the file of this path is a link to a place outside
  it, or to nothing: give the whole path of the real folder, or no path."). A link on the way that stays
  inside the workspace folder is written through, and the answer then names the real path of the file. With
  no path, an export of any kind is refused
  where `exports` or the file in it is a link ("An export with no path is not written through a link, and
  exports in the workspace folder or the file that would be written in it is a link to another place: give a
  path."). Where a pipe, a device or a socket stands at the name of the file, with a path or with none, the
  export is refused ("An export is written only to a plain file, and what stands at the name of this file is a
  pipe, a device or a socket: give a path with another name."). The path of a definition is given the ending
  `.definition.yaml` unless it ends so already, in small letters or capitals, and a definition is never
  written over a file or a folder that stands there ("A
  definition is never written over a file that stands, and a file or a folder stands at the name that this
  path would be written under: give a path with another name, or no path, which writes the file into the
  exports folder of the workspace.").
  A path that would give a
  diagram of the workspace a second file is refused before anything is written, and the answer names the file
  that is there. Where the workspace is not a folder on the MCP server's own computer (the app runs on another
  computer of yours), the file goes into a folder that the MCP server makes for itself in the system's
  temporary folder (`superglass-exports-…`): `exports/` and a relative path are taken from there, and the
  answer names the file's whole path. A relative path that leads out of that folder is refused ("The workspace
  folder is not on this computer, so a relative path is taken from a folder of this MCP server's own and may
  not lead out of it: give the whole path of the file."), and so is a path into such a folder that is gone or
  is not yours alone ("The path leads into a folder of this MCP server's own in the temporary folder, and that
  folder is gone or is not yours alone: give a path in another folder.").
- **`screenshot_diagram`** needs the web app built and Chromium installed, like every picture export; the
  answer says which is missing. The first one takes a couple of seconds, later ones about one.
- **`only`** of `screenshot_diagram` and of the options of `export_diagram` needs a server that knows it. Where
  the server runs an older build than the tools, no picture is handed back and no file is written: the answer
  says to stop that server and start it again. The same holds for `phase`.
- **`labels` of `screenshot_diagram`** says how shape names and zone titles are drawn in 3D. `"flat"` lays every
  one on the drawing as the diagram has it, also the name of a shape whose `style` sets its own `labelMode`.
  A shape gets its own by `"style": { "labelMode": "flat" }` or `"billboard"`: in the style of a shape of
  `add_shapes`, in `set.style` of `update_where`, or by `apply_ops`; `null` in `update_where` or `apply_ops`
  takes it off.
  `"document"` on a diagram whose labels are flat does the same, unless a shape that is shown sets
  `"labelMode": "billboard"` for itself: that name stands on a tag, and the readable copies stay. Where every
  name lies there is no
  readable copy facing the screen: a small name stays small, and for a wide diagram seen from above (not from
  `front`, `side` or a saved view lower than 20 degrees, which stand every name up) the answer says `Names lie as
  the document has them, and some are too small to read in a picture this wide: "labels": "billboard" turns them
  to the camera.` With `"billboard"` (the default), and with `"document"` on a diagram whose labels face the
  camera, a shape that sets `"labelMode": "flat"` for itself keeps its name lying, and the sentence under the
  picture says how many names stand on plates; the name under a picture shape (a person, a standing figure, artwork, an image, every concept the shape
  theme draws as a picture) still lies on its layer, and one too small to read there is drawn again facing the
  screen: such a picture shows names both ways. A connector's label always faces the camera in 3D, a layer's name
  always faces the camera, and a camera lower than 20 degrees (`front`, `side`) stands every name up, whatever
  is asked.
- **`prompt` in the `style` of a shape** is the sign that the first line of its label always begins with, like
  `"$"` on a Terminal: one line of 1 to 12 characters of the monospace font, in the style of a shape of `add_shapes`,
  in `set.style` of `update_where`, or by `apply_ops`. The label follows at once: the new sign takes the place of
  the old one. `null` in `update_where` or `apply_ops` takes the prompt and its sign off. `get_diagram` says
  `prompt "$"` on the line of such a shape.
- **`inks` in the `style` of a shape** colours its label like the lines of a shell: `"shell"` draws each command
  in the text colour with its prompt in green, and each answer in grey. The first line, and every line that
  begins with the `prompt` of the shape, is a command. `"code"` draws each comment, each quoted text and each
  number of the label in a colour of its own; one fixed rule picks them and knows no programming language.
  `"none"` or `null` gives one colour back. `get_diagram` says `inks "shell"` or `inks "code"` on the line of
  such a shape.
- **A step of a scenario is small in a picture of the whole drawing** (two shapes of about 50 px). With
  `scenario`, add `shapes` to close in on a step: the picture shows those shapes with the step lit. The answer of
  a whole-drawing picture of a step ends with the call: `Step 3 lights "Chief of staff" and "Orchestrator", small in a
  picture of the whole drawing: add "shapes": ["n12", "n14"] to close in on them.` The names are the drawing's
  own words, so each is said as a quotation of one short line, six at the most ("and 4 more"); the ids are all
  there, up to the 200 that `shapes` takes.
- **`apply_ops`**: `updateShape` takes `artSvg` to change the picture of a shape that is artwork, keeping its
  connectors and its steps ([api.md](api.md#updateshape)). An id that an earlier operation of the same batch
  removed stays in use until the batch has ended: a new thing under it is refused, and the refusal says the two
  ways on (`updateShape` with `artSvg`, or a second batch).
- **A picture in `artSvg`** (`add_shapes`, `apply_ops`) keeps what its groups say: the colour and the `transform` of
  a `<g>`, a style, a copy by `<use>` ([api.md](api.md#addshape)).
- **Words in `artSvg`**: a `<text>` element in the picture of a shape (`add_shapes`, `apply_ops`) becomes paths
  of its letters in the app's monospace font, and the first warning says how many were laid. In 3D a word
  is raised a little by itself, one step above the highest filled part that is drawn before it (an earlier
  word is no part), and a `<text>` may say its own
  `data-raise`. [api.md](api.md#addshape) says what is read of the element and what a word costs.
- **While a step of a scenario is lit** in a picture (`screenshot_diagram` with `scenario`) the rest of the drawing
  steps back to a level reckoned from the drawing's background, or to the drawing's own `dimLevel` (`setSettings`).
- Tools carry MCP annotations: the reading ones are `readOnlyHint`; `apply_ops`, `create_diagram` (it can replace
  a drawing), `delete_diagram`, `save_brand` and `export_diagram`, which replaces a file that stands at its path unless the file is a definition, are
  `destructiveHint`.

### Several diagrams in one call

`check_diagram`, `apply_ops`, `screenshot_diagram`, `export_diagram` and `embed_diagram` take `ids` in place of
`id`: a list of ids or names, or `"all"` for every diagram of the workspace. A call gives one of the two. One
diagram that fails does not stop the others. The answer counts them, then has one line for each that needs a
look, 40 at the most; it is an error result only where none was done.

| Call | Answer |
|---|---|
| `check_diagram { "ids": "all" }` | how many are clean, the first finding of each that is not, and the `apply_ops` call that fixes what can be fixed with no shape moved |
| `apply_ops { "ids": ["shop", "mill"], "ops": [ … ] }` | the same batch on each; each takes all of it or none. The answer names those that changed, 20 at the most, with the original that each copy was brought up to date from, and says what went of a diagram's own work. `updateFromOriginal` goes to an original before the diagrams that hold its copy, and with `"ids": "all"` to the copies that the workspace noted. `dryRun` and `strict` hold for each, `ifRevision` goes with `id` alone |
| `screenshot_diagram { "ids": "all", "everyLevel": true }` | ONE picture, 20 diagrams at the most, with the name and the id under each. With more of them the answer says the `from` of the next picture; `most` asks for fewer, which are larger. `everyLevel` adds each diagram inside a shape, and goes with `id` too. `view`, `camera` and `labels` go with it, and one that changed nothing is said |
| `export_diagram { "ids": "all", "format": "svg" }` | a file for each in `exports/`, and with `everyLevel` one for each diagram inside a shape (`shop--g1-inside-the-till.svg`). A file of that name is replaced; as `json` it is left as it is. It takes no `path`, and hands no text back. Under the count stands from where `clearest` looks at each, and which option changed nothing: once where it is the same for all, eight lines at the most |
| `embed_diagram { "ids": "all", "offline": true }` | the path of one page with every diagram live, `exports/gallery.html`; never the page itself. With `offline` the viewer stands beside it and the page opens with no internet; without it the page loads the viewer. `title` names the page. With `id`, `offline` writes `exports/<id>-embed.html` |

A picture of 20 diagrams can take a minute or two, and files of many diagrams longer. If your program stops waiting
sooner, ask for fewer: `most`, or a shorter list.

---

## Extensions: adding to the app itself

A person may ask the agent for something the app should have: "make me a view that lists every shape with what it
costs in a run". Four tools do it, and [extensions.md](extensions.md) says what an extension is and holds each
kind's contract.

| Tool | Takes | Answers |
| --- | --- | --- |
| `get_extensions` | nothing; or `kind`; or `id` | The kinds that can be added (each with the sentence a person would say for one), what is built in, what is added, what is offered and what was taken out. The list ends with two lines about what no tool makes, a pack: who makes one, and where its steps are (`extend.md` of the skill, which the server also answers at `GET /api/skill/extend.md`). With `kind`: that kind's contract in full, with an example. With `id`: one extension as it is kept, as JSON. |
| `try_extension` | `extension` (the whole object), `diagram`? | "It passes." and, with a diagram, what it would show on that diagram's run, as text; or every fault at once, each in a sentence that names the field and what is allowed (12 at most). Keeps nothing. |
| `set_extension` | `extension`; or `id` with `on`; `merge`? | New: `Kept as offered: "Costs". The person sees a card in the app and adds it with a button; until then it shows nowhere.` A change of one that is added: `Changed "Costs". The person sees it at once and can put it back.` A change of one that is still offered: `Changed the offer "Costs". It still waits for the person's button on its card, which shows again.` A change of one that is switched off says that it shows nowhere until it is switched on. A switch: `Switched off "Costs".`; of an offer: `Switched on the offer "Costs". It still waits for the person's button on its card and shows nowhere until then.` |
| `remove_extension` | `id` | `Took out "Costs". The person can put it back in File, Extensions.` |

**No tool accepts for the person.** What an agent sends is kept as offered; the button on its card in the app
adds it. These four tools always ask under the agent's label, and the server refuses that label to accept. What
is built in is refused in a sentence ("Build is built in and cannot be taken out."), and so are an id and a kind
that are not there, each with the list. The standing instructions end with one sentence about this, which names
no kind: `get_extensions` lists what this app reads.

**A view that was added is a view `show_scenario` takes**: `"view": "x-costs"` takes the user's tab there once
the person has added it. Which views are added only the Superglass server knows, so the id is passed on and the
server answers: for one that is still offered, `The view "Costs" is offered and not added yet: the person adds
it with the button on its card.`; for one that is switched off, a sentence that says how it is switched on;
for one that is not there, a sentence that names the seven and the added views that are on. `get_view` names
such a view by its name and its id.

## Resources and prompts

| Resource | |
| --- | --- |
| `superglass://diagram/<id>` | the outline of a diagram (`text/plain`); every diagram of the workspace is listed |
| `superglass://catalogue` | every shape kind and concept, with what each one is, the one line that names AWS's services, and the named colours |
| `superglass://skill/extend.md` | how Superglass is extended: what a person can add of their own, who makes each thing, and the steps of a pack (`text/markdown`, as the rows below) |
| `superglass://skill/extensions.md` | the steps of an extension, from its contract to the offer that the person accepts |
| `superglass://skill/extend-examples.md` | the examples that come with Superglass, each with where its files are |
| `superglass://skill/big-job.md` | the steps of a job of several diagrams, or of diagrams inside shapes, with a batch of operations to start from |
| `superglass://skill/connect.md` | how to work in the diagram that a person has open, and how to show them something |
| `superglass://skill/embed.md` | how a diagram shows live in a web page, and what to tell the person of the block |
| `superglass://skill/reference.md` | which page of the reference has each operation, command, tool and option |
| `superglass://skill/run-and-commands.md` | start the app, where a command works, every command with its options, exit codes, `--json`, and several agents on one diagram |
| `superglass://skill/mcp-tools.md` | every MCP tool with its arguments and what it answers, and the agent chat of the app |
| `superglass://skill/shape-operations.md` | how a list of operations is written (the rules of every batch), then every field of a shape and of a layer |
| `superglass://skill/connector-operations.md` | connectors and their routes, Sankey diagrams and `layout`: every field, how a line looks and moves, and the measures for placing by hand |
| `superglass://skill/change-and-look.md` | change many shapes by one rule, the settings of the drawing, your own colours, font and logo, a dark look, another notation, a legend |
| `superglass://skill/large-diagrams.md` | what a large diagram needs, by command, tool and operation; what `layout` and `check` answer; diagrams inside shapes and copies of a diagram |
| `superglass://skill/shape-catalogue.md` | the sizes of the kinds, the ids of the concepts and of AWS's services, and a shape of your own that stands in 3D (`parts`) |
| `superglass://skill/read-an-outline.md` | what each line of `outline` and `get_diagram` says, and the field to send to change it |
| `superglass://skill/show-the-view.md` | show something to the person without changing the diagram: select, zoom, layers, a presentation, a saved view |
| `superglass://skill/phases-and-movies.md` | phases, scenarios, stories, movies and decisions: what each is and what makes it |
| `superglass://skill/factories.md` | a diagram as a factory that runs: its rules, commands and fields, many runs at once, a recorded run |
| `superglass://skill/run-a-factory.md` | one worked example from the drawing to the verdict, what is left to fix, and a story inside a shape |
| `superglass://skill/factory-definition.md` | what each place of a software factory needs, with no product chosen, drawn and saved as a file |
| `superglass://skill/export-options.md` | every format and option of an export, pictures for slides, and videos |

The pages are files of the agent skill, as this copy of Superglass ships them. No other file is read this way.
The commands in `extend.md`, `extensions.md` and `extend-examples.md` are for the person to type: an agent
that has tools alone explains and offers. The page on a big job names the tool for each of its steps, and the
agent sends its batches itself.

| Prompt | Arguments | |
| --- | --- | --- |
| `draw_architecture` | `description`, `name?` | draw a system from a description: catalogue, layers, shapes, connectors, layout, two screenshots, fixes, the address |
| `review_diagram` | `id` | read and look at a diagram, say what would make it clearer, and make the changes once agreed |

The server also sends `instructions` at initialisation: how to do a big job, the way to draw a diagram step by step,
how to change one and how to show something without changing it, the five things about factories, and what ids
look like.

---

## What a session looks like

```
get_catalogue {}                                   → kinds, colours, concept ids by section, one line of AWS's services, one of the resource types
create_diagram { "name": "Checkout", "layers": ["Clients", "Services", "Data"] }
                                                   → Created "checkout" … Not opened yet: open_in_browser opens it for the user, or give them this address: http://127.0.0.1:4317/?doc=checkout
add_shapes { "id": "checkout", "shapes": [
  { "concept": "client",   "label": "Web shop",    "layer": "Clients" },
  { "concept": "gateway",  "label": "API gateway", "layer": "Services" },
  { "concept": "service",  "label": "Orders",      "layer": "Services" },
  { "concept": "database", "label": "Orders DB" } ] }
                                                   → 1. added shape n1 at 0,0 ("Web shop") …
connect_shapes { "id": "checkout", "connections": [
  { "from": "Web shop", "to": "API gateway", "label": "HTTPS" },
  { "from": "API gateway", "to": "Orders" },
  { "from": "Orders", "to": "Orders DB", "label": "SQL" } ], "layout": true }
                                                   → 1. added connector e1 ("Web shop → API gateway") … 4. arranged 3 layers (moved 4 shapes)
screenshot_diagram { "id": "checkout", "view": "2d" }   → [image]
apply_ops { "id": "checkout", "ops": [ { "op": "updateShape", "shape": "Orders", "style": { "fill": "violet" } } ] }
screenshot_diagram { "id": "checkout" }                 → [image]
open_in_browser { "id": "checkout" }                    → http://127.0.0.1:4317/?doc=checkout
export_diagram { "id": "checkout", "format": "pptx" }   → Wrote …/diagrams/exports/checkout.pptx
```

A factory, from a line to a what-if (the worked example of the skill's chapter `run-a-factory.md`; the operations
and the steps are `skills/superglass/examples/ticket-line.ops.json` and `ticket-line.scenario.json`). The figures
are those of one run: they are simulated.

```
create_diagram { "name": "Ticket line", "ops": [ … ] }
                                                   → Created "ticket-line" ("Ticket line"): 1 layer, 5 shapes, 6 connectors.
get_factory { "id": "ticket-line" }
                                                   → This drawing runs as 5 shapes that take part and 6 hand-offs. …
                                                     To fix (1 worth fixing):
                                                       1. Worth fixing: Coding agent can give up, and what it gave up on has no way on. (badEndsHere, shape n2)
                                                          Fixes: "Send it to a person: Reviewer" · "Let it end there"
set_scenario { "id": "ticket-line", "scenario": "Ticket to merged pull request",
  "steps": [ { "hop": "Ticket -> Coding agent", "say": "The agent picks the ticket up and writes the change." }, … ],
  "starts": [ { "at": "Ticket", "count": 20, "label": "Ticket 4711" } ] }
                                                   → Made scenario s1 in "ticket-line" (now at revision 2). …
run_scenario { "id": "ticket-line", "part": "lead" }
                                                   → Done in 1.2 h, $1.80 …
run_scenario { "id": "ticket-line", "part": "load" }
                                                   → 19 of 20 done in 1.3 days, $1.42 each … 19 of 20 done, 1 failed, in 1.3 days. …
set_scenario { "id": "ticket-line", "scenario": "Ticket to merged pull request",
  "whatIfs": [ { "name": "A second reviewer", "changes": [ { "preset": "A second reviewer" } ] } ] }
                                                   → Changed scenario s1 in "ticket-line" (now at revision 3). …
run_scenario { "id": "ticket-line", "whatIf": "A second reviewer" }
                                                   → What if: A second reviewer · 19 of 20 done in 8.6 h, $1.42 each …
                                                     Compared with no what-if.
                                                     19 of 20 done, 1 failed, in 8.6 h. Lead time of the slow ones 7 h, was 1.2 days. …
show_scenario { "id": "ticket-line", "scenario": "Ticket to merged pull request", "view": "simulate",
  "part": "load", "whatIf": "A second reviewer", "lens": "waiting", "work": "slowest", "pick": "Reviewer" }
                                                   → Showing the scenario "Ticket to merged pull request" in the Simulate view, its load, with the what-if "A second reviewer", lens waiting, asked to follow the slowest piece of work, pointing at "Reviewer". That is "Task 12". …
apply_ops { "id": "ticket-line", "ops": [ { "op": "adoptWhatIf", "scenario": "Ticket to merged pull request", "whatIf": "A second reviewer" } ] }
                                                   → 1. Written into the drawing: Reviewer is now 2 at once
```

The last call is what "do not change the drawing unless asked" leaves for the person to ask for.

---

## A shape of your own that stands in 3D

`add_shapes` and `apply_ops` (`addShape`, `updateShape`) take `"parts"`: a figure written as boxes, cylinders,
cones, spheres, rods and raised outlines, for a thing that is in no catalogue (a lego person, a bicycle). The
server's instructions say so under the catalogue, and the description of `add_shapes` says what each part takes.
The answer says the size the shape was given (the base its figure stands on) and how to look at it:
`screenshot_diagram` in `"3d"`. Wrong parts are refused with one sentence for each thing that is wrong, naming the
part. `"concept"` beside `"parts"` says what the shape is, so that a run and a story go through it. The form, its
bounds and what every export shows: `docs/api.md`, "A shape of parts".

**A 3D model file.** `add_shapes` takes `"model": { "path" }` on one shape of a call, in place of a concept:
`add_shapes { "id": "yard", "shapes": [{ "model": { "path": "models/crane.stl" }, "label": "Crane" }] }`. The
file is an STL, 3MF, PLY, AMF, GLB, glTF or OBJ file on the MCP server's own computer, and it must lie in the
workspace folder or in a folder inside it; a relative path is taken from the workspace folder. The file is read
there, by itself (no file beside it is read), and it is at most 32 MB. The drawing keeps a small form of the
model, at most 100,000 triangles, and not the file. The shape stands on the base of the model's box, named by
its `label` or else after the file. The answer says what `superglass files add <path> --diagram <diagram>`
says: the name, the size and the hash of the kept form, how many triangles stand, then the id of each shape.
The other tools take no path of a model, and `apply_ops` stands the same model again with `"kind": "art"` and,
as `file`, the id of the model's file in the drawing.

A path that ends otherwise is refused ("The path of "model" must end as a 3D model file ends: STL, 3MF, PLY,
AMF, GLB, glTF or OBJ."), and so is a file outside the workspace folder, a link that leads out of it too
("“crane.stl” was not added as a 3D model. A model file is read only from the folder of its diagram (…) or
from a folder inside it: copy the file there, then add it again."), a key beside it that says what the shape is
made of (""model" stands a 3D model file as the shape: send no "concept" beside it." for `concept`, `parts`,
`file`, `image`, `artSvg` and a `kind` other than `art`), a second shape with `model` in the call ("One shape of
a call may have "model": send each other model file in a call of its own."), and every path where the
workspace folder is not on the MCP server's computer ("The workspace folder is not on this computer, so no file
of this computer lies in it: "model" reads no file here."). A file that cannot be read as a model is refused
in the sentence of the command line. Model files are read one at a time, and four calls at the most wait for
their turn: a further call is refused at once (""model" is busy: one 3D model file is being read and 4 calls
wait for their turn. Nothing was added: send this call again when they are done."). A refused call adds none
of its shapes. It stores nothing either, unless the drawing changes between the tool's trial of the call and the
call itself: the small form of the model then stays in the store, unused.
