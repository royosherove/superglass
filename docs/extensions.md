# Extensions: adding to the app itself

Superglass can be extended by asking its agent: "make me a view that lists every shape with what it costs in a run, the
dearest first". The agent writes an **extension**, the app checks it and shows you a card, and with your button
it stands beside what is built in.

## What an extension is

One small file of **data** that the app reads. No code of an extension ever runs: an extension can show what its
kind's contract has words for, and nothing else. It cannot change a drawing, and it has no field for an address,
so nothing of it leaves the machine.

    { "format": "superglass-extension", "version": 1,
      "id": "x-costs", "kind": "view", "contract": 1,
      "name": "Costs", "about": "What each shape costs in a run.",
      "content": { ... what the kind's contract says ... } }

- `id`: `x-` and then lower-case letters, digits and hyphens, 32 characters at most in all. Nothing built in
  begins with `x-`.
- `kind`: one of the kinds this build reads: `superglass extension list` and `get_extensions` name them, each with
  the sentence a person would say for one. `contract`: the number of that kind's contract the content was
  written for.
- `name` (24 characters at most) and `about` (one sentence, 120 at most): plain words on one line.
- `content`: what the kind's contract says, and nothing else. An unknown field is a fault that is named.

The server adds five stamps of its own and takes none of them from what a caller sent: `by` (`agent` or
`person`), `made`, `changed`, `accepted` (whether a person added it) and `on`.

## Where it is kept

In the workspace, beside the diagrams: `<workspace>/extensions/<id>.superglass-ext.json`, written by the server under
a name it makes from the checked id. A file whose ending still has the app's earlier name in it keeps its file
name: the app reads it, changes it and takes it out under that name. If `extensions/` holds one id under both
endings, the app reads neither file until one is moved out or renamed: File, Extensions names both under
"Files that could not be read". An extension is the workspace's: it shows for every diagram of that folder and
travels with it when the folder is copied or put under version control.
A file that could be added but that you only copied into `extensions/` yourself (it has none of the five stamps) is
not added: File, Extensions lists it under "Files that could not be read" and says that a person can move it out
and add it with "Add from a file". A copied file that would be refused if you added it shows its own fault there
instead.
An extension whose file in `extensions/` is a link is listed, and the app does not change, switch or take it out: to
change it, put the file itself there.
The earlier states of each extension are kept under `extensions/.history/` (the last 10 of a view), so that a
change can be put back; that folder need not go under version control.

Undo, Ctrl+Z (Cmd+Z on a Mac), is the drawing's: adding, changing, switching or taking out an extension is never a step of it.
"Put back" in File, Extensions is the extension's own way back. When what was there cannot be kept, the change
is refused (`409` over HTTP) and nothing is changed.

## From a sentence to the screen

1. You ask in the chat: "Make me a view that lists every shape with what it costs in a run, the dearest first."
2. The agent reads the contract of that kind (`get_extensions`), writes the extension and tries it
   (`try_extension`): every fault comes back in a sentence, or what the view would show on your diagram's run.
3. It offers it (`set_extension`). What an agent sends is kept as **offered** and shows nowhere.
4. A card on the stage names it, says who made it and what it adds, and has three buttons: Look first, Add to
   my app, Not now.
5. **Add to my app** is yours to press. Then the view stands on the strip, and a later change by the agent
   ("also show the tokens") shows at once, with "Put it back" beside it.
6. File, Extensions lists everything: built in, added, offered, off, each with its switch, "Take out" and
   "Put back".

Where the contract cannot say what you asked, the agent makes the nearest thing it can and says what is missing.

To start from an example instead, open Help, Extend Superglass, open a row and press "Save as a file" beside
an example: change that file in any editor, then add it with File, Extensions, "Add from a file".
The file keeps the id of its example: where you tried that example, your file replaces it in the same row, and
"Put back" brings the example back. To have both, give your file an id of its own before you add it.

## Who can add one

**The app's own agent and an agent on the MCP server cannot add an extension without your button.** Their four
tools can offer one, change one, switch one off and take one out; none can accept, and the server refuses the
attempt in a sentence.

This is a rule for those agents and not a fence. A program that can run commands on this machine, or write the
workspace's folder, can add an extension as it can change a drawing: at a terminal `superglass extension add <file>
--accept` adds at once, as the person at that terminal, and `superglass pack install` adds the views and rules of
a pack after a question of its own. Since an extension is data that the app reads, what it can do then is what a
view can do.

## The four tools of the MCP server

| Tool | Takes | Answers |
|---|---|---|
| `get_extensions` | nothing; or `kind`; or `id` | the kinds that can be added, what is built in, what is added, what is offered and what was taken out; with `kind` that kind's contract in full with an example; with `id` one extension as kept |
| `try_extension` | `extension`, `diagram`? | "It passes." and, with a diagram, what it would show on that diagram's run, as text; or every fault at once. Keeps nothing |
| `set_extension` | `extension`; or `id` with `on`; `merge`? | a new one: `Kept as offered: "Costs". The person sees a card in the app and adds it with a button; until then it shows nowhere.` A change of one that is added: `Changed "Costs". The person sees it at once and can put it back.` A change of an offer: `Changed the offer "Costs". It still waits for the person's button on its card, which shows again.` A change of one that is switched off says that it shows nowhere until it is switched on. A switch: `Switched off "Costs".`; of an offer: `Switched on the offer "Costs". It still waits for the person's button on its card and shows nowhere until then.` |
| `remove_extension` | `id` | `Took out "Costs". The person can put it back in File, Extensions.` |

What is built in cannot be switched off or taken out ("Build is built in and cannot be taken out.").

## The command line

    superglass extension list
    superglass extension show x-costs
    superglass extension contract view
    superglass extension try costs.superglass-ext.json --diagram ticket-line
    superglass extension add costs.superglass-ext.json
    superglass extension off x-costs
    superglass extension on x-costs
    superglass extension remove x-costs
    superglass extension undo x-costs

`add` offers: the card in the app has the button. With a server running the command asks it, and the app
follows at once; on a workspace folder with no server (`--dir`) it works on the folder's `extensions/` itself.
`contract` needs neither.

## The bounds

40 extensions in a workspace. A name of 24 characters, one sentence of 120. A view of 20,000 characters, counted
as its JSON on one line without the stamps. Twelve faults are said of one extension, then "and {n} more.".

## The contracts

Each kind's contract is the text that `get_extensions` and `superglass extension contract` answer.

<!-- contract:view:start -->
## A view

A view is a tab of the AI factory beside Build, Story, Simulate, Observe, Bottleneck, Movie and Phases. A view that is added is a description: data (contract 1) that the app fills from the run on the stage. It reads the run and changes nothing in the drawing; no code of a description ever runs. Every number is the whole run's.

### The content

    "content": {
      "icon": "coins", "plays": "load", "lens": "cost",
      "hint": "Click a row to find its shape on the stage.",
      "card":   { "say": "...", "facts": [ { "name": "...", "value": "..." } ] },
      "dock":   { "title": "Costs", "open": true, "blocks": [ ... ] },
      "panel":  { "blocks": [ ... ] },
      "plates": { "of": "shapes", "by": "cost", "order": "most", "top": 3, "line": "..." } }

- `card` is required: `say` is one sentence of 200 characters at most, with up to 6 `facts` (a name of 24, a value of 60). Everything else may be left out.
- `icon`: one of puzzle, coins, clock, gauge, users, shield, layers, list, table, flag, timer, hourglass, activity, bot, brain, cpu, database, inbox, wallet, receipt, target, zap, scale, eye. Left out: puzzle.
- `plays`: "lead" (one piece of work), "load" (everything the scenario sends) or "keep" (what is on the stage). Left out: "load".
- `lens`: one of none, setup, by, memory, unattended, record, people, waiting, load, cost, time, outcomes, teams. Left out: none.
- `hint`: one sentence for the status bar, 120 characters at most.
- `dock` (under the stage): up to 3 blocks, a `title` of 40 characters, and `open` (left out: open). `panel` (the side tab): up to 6 blocks.
- `plates`: marks the first `top` (1 to 5; left out: 3) shapes by a field that is a number, the most first unless `order` is "least", each with a `line` of 120 characters; their shapes are lit. Nothing else is drawn on the stage.
- The whole content has 20,000 characters at most.

### Blocks

- { "block": "facts", "title"?, "facts": [ { "name", "value" } ] }: one to 6 facts.
- { "block": "table", "title"?, "of": "shapes", "columns": [1 to 8 fields], "sort"?: field, "order"?: "most" | "least", "top"?: 1 to 200, "where"?: { "field", "is": "over" | "under" | "is", "value" } }: sorted by "sort" (else by its first column), the largest first unless "order" is "least"; "where" keeps the rows whose field is over or under a number, or is a text or a number; "top" keeps the first few.

### Fields of shapes (a row for every shape that takes part in the run)

- `name`: The shape, by name.
- `kind`: What the shape is: its concept, by name.
- `by`: Who does the work there: agent, code, person or system.
- `layer`: The layer the shape is on.
- `arrived` (a count): How much work came to the shape.
- `finished` (a count): How many visits ended there.
- `longestLine` (a count): The longest line: the most that waited there at one time.
- `longestWait` (a time, in seconds): The longest one piece of work waited there.
- `waited` (a time, in seconds): Waited in all: all the waiting there, added up.
- `waitedClosed` (a time, in seconds): The part of the waiting that fell outside the hours of the shape, or of whoever serves it.
- `worked` (a time, in seconds): The time spent working there, added up.
- `busy` (a share, from 0 to 1): The share of its places in use while it was open.
- `cost` (a sum, in dollars): What the work there cost.
- `tokens` (a count): The tokens the work there used.
- `caught` (a count): Flawed work that was caught there.
- `share` (a share, from 0 to 1): Its cost as a share of the run's.
- `ended`: How visits ended there; sorts by the share that ended badly.

A table writes a number as the app says it ("4.1 min", "71%", "$22.60"); a "where" with "over" or "under" compares the number itself, in the unit its field names above: "waited more than an hour" is { "field": "longestWait", "is": "over", "value": 3600 }, "busy over 80%" is { "field": "busy", "is": "over", "value": 0.8 }. With "is" the "value" is that number, or the text as the table writes it.

### Sentences with places

A `say`, a fact's `value` and a plate's `line` are plain text with places in braces ({measure.<id>}, {scenario}, {count}, {top.<field>}):

- `{measure.<id>}`: a measure of the whole run: done (Done), failed (Failed), dropped (Dropped), open (Still open), leadTime (Lead time), leadTimeSlow (Lead time of the slow ones), waiting (Time waiting), cost (Cost), costPerDone (Cost for each one done), tokens (Tokens), peopleTime (People's time), touches (Times a person was needed), laps (Rework), longestWait (Longest wait), doneShare (Share that was done), escaped (Escaped).
- `{scenario}`: the scenario in hand, by name.
- `{count}`: how many rows the view's first table has.
- `{top.<field>}`: a field of the first row of the plates' rule, else of the first table.
- in a plate's `line`, `{<field>}`: a field of that plate's shape.

`line` and `busy` are measures of one shape, never of the whole run: write {top.longestLine} and {top.busy}, or the column in a table.
Nothing is worked out in a sentence: no sums, no conditions. A brace that is no place is refused. A place may come to 1 as well as to many: word the sentence so that it reads either way ("Finished: {measure.done}").

### What a view cannot be yet

- anything drawn on the stage but plates, the light on their shapes and its lens
- a button that changes the drawing or the scenario
- commands and keys of its own
- a what-if
- arithmetic in a sentence: no sums, no conditions
- rows of connectors or of findings
- two runs compared
- a camera of its own
- suggestions for the chat
- a view for Basic

Named by the contract and not built in this app yet (the check refuses each):

- a table of work
- a list
- a chart
- a board
- blocks in the side tab other than facts and a table of shapes
- sums by a group ("what does each layer cost")
- lead time over the day

For a wish beyond this, make the nearest view that CAN be made and say in one sentence what is missing. Never press the wish into a table and call it done. Where no view is near, make none: say what a view cannot do and what would answer the wish instead.

### Three asked sentences with their answers

1. "What does each of my agents cost in a run?"
   The view, its "content": `{"icon":"bot","lens":"cost","card":{"say":"The agents of this factory, the dearest first. The whole run cost {measure.cost}.","facts":[{"name":"Dearest agent","value":"{top.name}: {top.cost}"}]},"dock":{"title":"Agent costs","blocks":[{"block":"table","of":"shapes","columns":["name","kind","cost","share","tokens"],"sort":"cost","where":{"field":"by","is":"is","value":"agent"}}]}}`
2. "What does each layer cost?"
   Say: "I cannot add figures up by layer yet: sums by a group are not built in this app. The nearest view I can make lists every shape with its layer and its cost, sorted by layer, so the shapes of a layer stand together."
   The nearest view, its "content": `{"icon":"layers","lens":"cost","card":{"say":"The whole run cost {measure.cost}. Each shape is listed with its layer; the layers are not added up."},"dock":{"title":"Layers","blocks":[{"block":"table","of":"shapes","columns":["layer","name","cost","share"],"sort":"layer"}]}}`
3. "Give me a view with a button that adds a second reviewer."
   Say: "A view cannot change the drawing or the scenario: it reads a run. To try a second reviewer, ask me for a what-if in Simulate; I can make a view that shows what the reviewer costs and how long work waits there."
   Make no view.

### When a description is refused

Every fault is said at once, each in a sentence that names the field and what is allowed. Mend all of them and send the description again.

### An example: Costs

```json
{
  "format": "superglass-extension",
  "version": 1,
  "id": "x-costs",
  "kind": "view",
  "contract": 1,
  "name": "Costs",
  "about": "What each shape costs in a run.",
  "content": {
    "icon": "coins",
    "plays": "load",
    "lens": "cost",
    "hint": "Click a row to find its shape on the stage.",
    "card": {
      "say": "{measure.cost} in all. Finished: {measure.done}, at {measure.costPerDone} each.",
      "facts": [
        {
          "name": "Dearest shape",
          "value": "{top.name}"
        },
        {
          "name": "Its share",
          "value": "{top.share}"
        },
        {
          "name": "Tokens",
          "value": "{measure.tokens}"
        }
      ]
    },
    "dock": {
      "title": "Costs",
      "open": true,
      "blocks": [
        {
          "block": "table",
          "of": "shapes",
          "columns": [
            "name",
            "kind",
            "cost",
            "share",
            "worked",
            "waited"
          ],
          "sort": "cost",
          "order": "most",
          "where": {
            "field": "arrived",
            "is": "over",
            "value": 0
          }
        }
      ]
    },
    "plates": {
      "of": "shapes",
      "by": "cost",
      "order": "most",
      "top": 3,
      "line": "{cost}, {share} of the run"
    }
  }
}
```
<!-- contract:view:end -->

<!-- contract:icons:start -->
## An icon set

An icon set is the pictures that the shapes are drawn with: `"kind": "icons", "contract": 1`. Its "content" gives a "grammar", "pictures", or both; a picture wins for its concept.

    "content": {
      "grammar":  { "paper": "#0b3d91", "ink": "#ffffff", "pen": 2, "dash": true, "corner": 4,
                    "frames": { "Agents": "hexagon", "People": "person", "else": "square" }, "sign": "glyph" },
      "pictures": { "inbox": "<svg viewBox=\"0 0 100 100\">...</svg>" } }

**Begin with a grammar.** From it the app draws a picture for every one of the 608 concepts a set can draw, those that come later too, so the set is whole in one look from under 2,000 characters. Add pictures only for the concepts the person names: a few pictures drawn by hand beside the rest are two looks in one drawing.

### The grammar

- "paper": the body of every picture, and "ink": every line and sign on it. Both as "#rrggbb". Required.
  The ink stands 3 to 1 against the paper at least.
- "pen": how wide the lines are, 1 to 4 (2 where it is left out).
- "dash": true draws the line inside the frame in dashes (false where it is left out).
- "corner": how round the corners of a square frame are, 0 to 16 (6 where it is left out).
- "frames": a frame for each family of concepts, and "else" for every family it does not name ("rounded" where nothing says). A frame: "square" | "rounded" | "circle" | "hexagon" | "diamond" | "shield" | "cylinder" | "cloud" | "tab" | "person".
  The families: Agents, Agent processes, People, Channels, Triggers, Workflows, Harnesses, Models, Decisions, Context, Extensions, Tools, Work and code, CI/CD, Tests, Environments, Access and safety, Flow, Architecture.
- "sign": "glyph" puts the concept's sign in the middle; "none" leaves the frame empty, and is refused where two concepts then come out as one picture.

### A picture

Under the id of a concept (get_catalogue lists them), artwork text: a root `<svg viewBox="0 0 W D">` whose children are path, rect, circle, ellipse, polygon, polyline and line, back to front, with colours as "#rgb" or "#rrggbb". `data-role="body"` marks the element that takes the shape's own colour: one is required. `data-raise` on an element says how high it stands in 3D, and `data-height` on the root how tall the shape is.

- 24 elements at most, sides of 40 to 260 units, 12,000 characters as the app writes the picture out, and a data-raise of 0 to 5.
- No group, text, style, image, gradient, mask or transform, no script and no link: the format has no word for one, and a root says nothing but xmlns, viewBox, data-height and data-label.
- No picture for a zone (it is drawn as a frame), for a shape that stays plain in every set (the C4 model's), or for a concept that has its maker's own picture: AWS's icon is drawn for an AWS service in every set.
- No two pictures of a set are the same picture.
- 608 pictures and 600,000 characters at most in the whole set. Send many pictures in several calls: set_extension with "merge": true lays the sent pictures over the set that is kept.

### What a set is in the app

An added set is one more row wherever an icon set is chosen, between the built-in ones and Classic shapes, and it changes no drawing until the person chooses it. A concept the set has not drawn is drawn by its grammar, and by Icon tiles where it has no grammar. A drawing in the set keeps every shape while the set is switched off or taken out: Icon tiles stand in. A drawing names its set in its setting "shapeTheme", and an operation's answer calls it a shape theme.

A shape keeps the colour it was made with. After a change of the grammar's "paper" the app offers the person "Repaint this drawing"; tell them so.

### What a set cannot be

It cannot restyle a maker's own picture, carry a script, a link, an image or a font, bring colours for backgrounds or connectors, or add a concept. Where that is asked, say so and make the nearest set.

### An example: Blueprint grammar

```json
{
  "format": "superglass-extension",
  "version": 1,
  "id": "x-blueprint-grammar",
  "kind": "icons",
  "contract": 1,
  "name": "Blueprint grammar",
  "about": "White lines on blue, every concept from a grammar.",
  "content": {
    "grammar": {
      "paper": "#0b3d91",
      "ink": "#ffffff",
      "pen": 2,
      "dash": true,
      "corner": 4,
      "frames": {
        "Agents": "hexagon",
        "People": "person",
        "Context": "cylinder",
        "Access and safety": "shield",
        "Work and code": "tab",
        "else": "square"
      },
      "sign": "glyph"
    }
  }
}
```
<!-- contract:icons:end -->

### An icon set in a pack

An icon set can also come in a pack, a folder that a person installs. The pack's folder `iconSet/` holds the
grammar as `grammar.json` and each picture as `<concept id>.svg`, by the rules above (in a pack a picture
may also hold a short word, which is kept as the outlines of its letters, and so may the picture of a
shape and a picture to place by itself), and the pack's
`superglass-pack.json` says `"brings": { "iconSet": { "contract": 1 } }`. `superglass pack check <folder>`
checks it. `examples/packs/chalk` is such a pack to copy. More: [api.md](api.md#packs), "An icon set".

### Views and rules in a pack

A pack can also bring views and rules. Its `superglass-pack.json` says
`"brings": { "extensions": { "contract": 1 } }`, and its folder `extensions/` holds one file for each, the
same file that `superglass extension add` takes, named by its id: `extensions/x-costs.superglass-ext.json`.
A pack brings up to 12 such files, each up to 200,000 bytes. An icon set does not go there: it has its own
folder, `iconSet/`. Under `extensions` the pack file says `contract` and nothing else: the app reads no other
key there, and `superglass pack check` says so in one line when it finds one.

`superglass pack check <folder>` reads each file and prints a line for each view and rule, or says why a file
was left out. It leaves out what no install adds: a second view of one name, or a view with the name of one
that comes with Superglass. It counts the files in `extensions/` that do not have the ending
`.superglass-ext.json`, the extension files of a pack that does not say that it brings them, and those that
lie beside `superglass-pack.json`, in `icons/` or in `shapes/` and belong in `extensions/`. A key that
the app does not know in such a file gets a line and is passed over. Each line of a view or a rule says first
that the view or rule is in the pack and not added, then what it does once you add it. One more line says how
many there are, and that `superglass pack install` asks before it adds them. A check adds none. When nothing
was left out, its exit code is 0.

`superglass pack install` takes a folder or an address on GitHub. It asks about the packs first. When a pack
brings views or rules that you do not have, it asks a second time and says for each what your yes does:

- `Adds it, switched on.` A rule then flags in every drawing of the workspace. When you took one of this id out
  before, the line says that the one you took out is then gone for good. With `--yes` it is left, and so it is
  when another of that id was taken out after the question was shown.
- `Changes the one that is kept under this id.` This needs `--replace`. It stays switched on or off as it was,
  and "Put back" in File, Extensions brings the old one back.
- `Not added.`, with the reason. Without `--replace`, one of yours that differs is left as it is. Where the
  `extensions/` folder of the workspace is a link, none is added, by an install or by hand.

After y the packs are written, then the views and rules are added, and a line says what became of each. For
one that was not added it is the reason that holds after the install, which can differ from the one in the
list. When a pack could not be written, its views and rules are not tried, and the line of each says that its
pack was not installed. When one cannot be added, the
others still are. When the app does not answer for one, the ones after it are not tried, and the line of each
says so. Any other answer installs the packs without them. Afterwards File, Extensions switches each one off
or takes it out.

- **What is read:** the files in the pack's folder, or one zip file of the repository.
- **What is written:** the pack into `packs/`, and each view and rule into `extensions/` of the workspace. The
  app writes them out itself and copies no file of `extensions/` in the pack.
- **What is run:** nothing of the pack.

`--dry-run` adds nothing. `--yes` adds them at a terminal; in a script, with no terminal, the packs are
installed without them. To add them later, run the same line again at a terminal. A pack that is installed
already has nothing to write, so the command goes straight to the question about its views and rules: the ones
that you do not have, and with `--replace` also the ones that differ. Any answer but y changes nothing. By
hand it is File, Extensions, "Add from a file", or `superglass extension add <file>`.

"Install packs from GitHub" in Settings, Packs, lists the views and rules of a pack, and under them stands
"Also add its views and rules". It is never ticked for you. Tick it, and they are added after the pack is
installed, each switched on, and the window says what became of each. A pack that is installed already has the
same tick while you do not have all of them; its files are not written again. The window adds only the ones
that you do not have. To change one that differs, or to add one that you took out, use `superglass pack install`.

A pack that you copy into `packs/` by hand adds none.

<!-- contract:rule:start -->
## A rule

A rule of a drawing is what Build's list "To fix" flags, beside the rules the app ships, in every drawing of the workspace: `"kind": "rule", "contract": 1`. The extension's "name" is the rule's short name (it stands on the plate at a flagged shape) and its "id" names the rule's rows. Keep the id to 31 characters: a row is marked "That is intended" by a fact named "intended." and the id, and a file keeps 40 characters of a fact's name.

    "content": {
      "level": "warning",
      "shapes": { "does": "agent", "not": { "family": "Agent processes" } },
      "reaches": { "concept": ["production", "deploy", "release"] },
      "without": { "concept": "approval-gate" },
      "say": "{name} can write to {to} with no gate before it." }

### What it flags

- "level" (required): "warning" is listed under "Worth fixing", "hint" is listed under "Ideas". No other: only the engine knows that a drawing will not run.
- "shapes" (required): the shapes the rule looks at. It flags every shape that takes part in a run and that "shapes" names, in every diagram of the drawing, one row a shape.
- "reaches": what a shape would have to reach. It flags only the shapes from which a way leads to a shape that "reaches" names. A way goes along hand-offs, and its last step may be a call: a connector to a store, a tool or a model is a call, and "writes to" is exactly that.
- "without" (only with "reaches"): what the rule asks for on the way. It flags only where such a way passes no shape that "without" names, its two ends apart. A shape that calls the end is on the way. A shape that "reaches" names is an end of a way and is never one that bars it: where what the rule asks for on the way is itself such a shape (a gateway is of the family "Models"), leave it out of "reaches" with "not".
- A shape that takes no part in a run (scenery: a shared filesystem, for one) is never reached, whatever "reaches" names: a connector to it hands on no work and is no call. Where a rule flags nothing for that reason, the line a person reads names the shape.
- At a shape with a diagram inside a way goes in, as a run does: at the shape its connector says it goes in at, else where work goes into that diagram. So a shape inside is reached, and a shape inside that "without" names bars all that goes in there: a gate inside a pipeline is a gate on the way. A way leaves a diagram along a connector that says it comes out of a shape inside; and where no hand-off leads on from a shape inside, its work ends there and goes on along the hand-offs of the shape around it that say no shape inside.
- The shape a rule looks at is one shape, whatever is inside it: every connector that leaves it, or a shape inside it, leads on, and nothing inside it is on the way. A call that comes out of a shape inside is that shape's call; a shape with a diagram inside that a way goes through makes no call of its own, as in a run.
- "say" (required): the sentence of a row. One line of 200 characters at the most that ends as a sentence ends, with no "<" and no ">". Places: {name}, {to}. It must hold {name}, the flagged shape's name; {to} is the name of the shape reached by the shortest way, only with "reaches".
- One row for each flagged shape, 12 at the most for one rule in one drawing; one more row then stands for the rest.

### Which shapes

"shapes", "reaches" and "without" are each a filter. Every field given must hold, and a list means any of its values. Fields:

- "concept": what the shape is, by the catalogue's id or name, one or a list: "production", ["deploy", "release"].
- "kind": how the shape is drawn, one or a list: "cylinder".
- "family": the section of the catalogue the shape is of, one or a list: "Agents", "Context".
- "does": who does the work at the shape, one or a list: "agent", "code", "person", "system".
- "layer": the layer the shape stands on, by its name, one or a list; a drawing with no such layer has no such shape.
- "label": the shape's whole name, case ignored, with * for any run of characters and ? for one: "*production*".
- "in": the zone the shape stands in, by its name; a drawing with no such zone has no such shape.
- "connected": true for shapes with a connector, false for shapes with none.
- "hasSubDiagram": true for shapes with a diagram inside, false for shapes with none.
- "not": a filter again: the shapes it names are left out.

A label holds 3 of * and ? and 80 characters at the most, a list 20 values, and "not" stands inside "not" and no deeper. Not for a rule:

- "labelMatches": use "label" with * (it is read at every change of a drawing).
- "fill": what is added is not asked again when a colour changes.
- "locked": what is added is not asked again when a shape is locked.
- "state": what is added is not asked again when a state changes.
- "among": it names shapes of one drawing, and what is added reads every drawing.

### "An agent"

`"does": "agent"` names every shape an agent works: the agents and harnesses, an agent's steps (the family "Agent processes": "Ask a person", "Post to conversation") and a workflow or a service that runs like an agent. To leave an agent's steps out, add `"not": { "family": "Agent processes" }`. `"family": "Agents"` names that section of the catalogue alone, and leaves out everything else that runs like an agent.

### What a rule cannot be yet

Where one of these is asked, say so and make the nearest rule:

- A fix of its own: a row has "That is intended" and no other button.
- A rule about a connector, about a call in the middle of a way, or about what a shape uses: a way goes along hand-offs, and only its last step may be a call.
- A row at the END of a way, "from where work starts", or "what judges the work": the app's own rule "No review on the way" says those.
- What is said about a shape (its model, its owner, a fact), or counting ("more than three agents on a layer").
- A rule about a run (how long, how much it costs): that is a check, another kind.
- "Will not run"; a rule for one drawing only; one sentence for many shapes.

### An example: Gate before production

```json
{
  "format": "superglass-extension",
  "version": 1,
  "id": "x-gate-before-prod",
  "kind": "rule",
  "contract": 1,
  "name": "Gate before production",
  "about": "An agent should not write to production with no gate before it.",
  "content": {
    "level": "warning",
    "shapes": {
      "does": "agent",
      "not": {
        "family": "Agent processes"
      }
    },
    "reaches": {
      "concept": [
        "production",
        "deploy",
        "release"
      ]
    },
    "without": {
      "concept": "approval-gate"
    },
    "say": "{name} can write to {to} with no gate before it."
  }
}
```
<!-- contract:rule:end -->
