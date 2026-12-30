# Factories and scenarios

A diagram in Superglass is also a **factory that runs**. Work (a request, a task, a pull request) enters at a
source and travels the connectors; every shape knows who works there, how many at once, how long it takes and
how a visit can end. You say how the factory behaves with **run properties** (`factory` on shapes and
connectors), tell a path as a **scenario** with steps, give the scenario a **load**, **run** it, try a change
as a **what-if**, and read what comes back: a headline, a verdict in one sentence and what is worth a look,
each finding with its fixes. No browser is needed for any of it, and the same diagram, scenario and seed
(`--seed`, `seed`: a whole number, 1 unless the scenario's `clock` says another) always give the same run.

Six rules:

1. To say how a factory behaves, set `factory` on shapes and connectors, not labels. A label "x8" changes
   nothing; `"factory": { "times": 8 }` does.
2. To tell a path, write a scenario with steps: one connector a step, written `From -> To`, each with a
   caption. To tell a failure, take the connector that asks for that outcome.
3. To try a change, add a what-if to the scenario and run it. Do not change the drawing unless asked. Add a
   what-if with `addWhatIf`. `whatIfs` replaces the whole list: use it only to give the list anew, with the ones
   it has. A scenario holds 24 what-ifs: when it is full, say so and drop nothing of the person's.
4. Before saying a design works, run it and read what comes back.
5. When you report a result, say that it is simulated. Every run's text ends by saying so.
6. Asked what holds a factory back or how to get more out of it: run the load with "plays" and answer with the
   bottleneck it names, in its words. Offer only the things to try it lists, in its order: what costs nothing
   first. Try one as a what-if (set_scenario "addWhatIf" with the change the text gives, then run_scenario with
   it), never in the drawing. One marked "idea" needs a change of the drawing: say so, make it as one undo step
   when the person asks, then run and compare. After each, read the bottleneck again: it may have moved. Never
   call something that only moves the line a gain, never add to a shape that is not the bottleneck, never
   praise a busy shape. Say that it is simulated, and show it (show_scenario, view "bottleneck"). On the
   command line: `superglass run <diagram> <scenario> --plays`, the line it gives as `{ "addWhatIf": … }` to
   `superglass scenario … --from -`, `superglass run … --what-if <its name>`, `superglass view … --view bottleneck`.
   The words: what holds a factory back is its bottleneck; work waits for it; it holds work up; an entry of
   the playbook is a thing to try.

## What there is

| | Command | MCP tool |
| --- | --- | --- |
| How the diagram will run, and what is left to fix | `superglass factory <diagram>` | `get_factory {id}` |
| Run properties of shapes and connectors | `superglass apply` with `factory` in `addShape`, `updateShape`, `connect`, `updateConnector`, `updateWhere` | `add_shapes`, `connect_shapes`, `update_where`, `apply_ops` |
| The scenarios | `superglass scenarios <diagram>`, `superglass scenario <diagram> <name>` | `get_diagram {id}` (the outline lists them) |
| Write or change a scenario, its load and its what-ifs | `superglass scenario <diagram> <name> --from <file\|->` | `set_scenario {id, scenario, steps, starts, addWhatIf, …}` |
| Change one step, or take one what-if away, and leave the rest (a step by its number or its id, `st4`) | `superglass scenario <diagram> <name> --add-step <words> [--at <shape> \| --hop "<A -> B>"] [--after <step>]`, `--set-step <step> [--say <words>] [--after <step>]`, `--remove-step <steps>`, `--remove-what-if <name>`; with `--dry-run` nothing changes | `set_scenario {id, scenario, addStep: {say, at \| hop, after?}}`, `{setStep: {step, say?, after?}}`, `{removeSteps: [steps]}`, `{removeWhatIf: name}` |
| Remove one | `superglass scenario <diagram> <name> --remove` | `remove_scenario {id, scenario}` |
| Run one | `superglass run <diagram> [<scenario>] [--part lead\|load] [--what-if <name>] [--compare no-what-if\|as-drawn\|<what-if>\|<kept run>] [--trace lead\|<n>\|slowest\|costliest\|failed] [--plays] [--at <seconds>\|worst] [--prove] [--seed <n>] [--lucks <n>] [--as-drawn] [--keep <name>] [--phase <name>]` (`--phase`: the drawing as of one phase; not with `--keep`) | `run_scenario {id, scenario?, part?, whatIf?, compare?, trace?, plays?, at?, prove?, seed?, lucks?, asDrawn?, keep?, phase?}` |
| The bottleneck, the things to try on it, what waits at a moment, the trials | `superglass run <diagram> <scenario> --plays [--at <seconds>\|worst] [--prove]` | `run_scenario {id, scenario, plays: true, at?, prove?}` |
| Show it to the user in the app | `superglass view <diagram> scenario <name> [--view build\|story\|simulate\|observe\|bottleneck\|movie\|phases] [--part] [--what-if] [--lens] [--work] [--pick] [--play \| --beat <n>] [--present]` | `show_scenario {id, scenario?, view?, part?, whatIf?, lens?, work?, pick?, play?, beat?, present?, slide?, interface?}` |
| A picture of the work on the stage | `superglass screenshot <diagram> --scenario <name> [--part] [--what-if] [--lens] [--work] [--beat <n> \| --time <s>] --out <file.png>` | `screenshot_diagram {id, scenario, part?, whatIf?, lens?, work?, beat? \| time?}` |
| The story, the results, a trace, the factory or the bottleneck as text | `superglass export <diagram> --what story\|results\|trace\|factory\|bottleneck --format md --out <file>` | `export_diagram {id, format: "md", what, options?}` |
| The design document of the whole drawing as text (every scenario run as the document runs it; no option of a run) | `superglass export <diagram> --what document --format md --out <file>` | `export_diagram {id, format: "md", what: "document"}` |
| Start from a pattern: answer a few questions and get a factory that runs | `superglass pattern list` (every pattern with its questions), `superglass pattern show <pattern>` (each question, what may be answered, the usual answer), `superglass pattern make <pattern> [--answer <question>=<answer>]… [--dry-run]` (makes the drawing and puts it into the workspace; a question with no `--answer` gets its usual answer; `--dry-run` keeps nothing and says what would be made) | `get_catalogue {patterns: true}` (every pattern with its questions), `create_diagram {name, pattern, answers?}` (makes the drawing and puts it into the workspace; a question with no answer gets its usual answer) |

**Run properties of a shape** (`factory`; all optional, times in seconds, money in dollars, shares 0 to 1):
`role` (`source`, `work`, `wait`, `none`), `by` (`agent`, `code`, `person`, `system`), `workers` (at once; 0 =
no limit), `takes`, `varies` (how much that time varies, 0 to 1), `hours` (`always`, `office`, `closed`: it does no work), `outcomes`
(`{ "passed": 0.9, "failed": 0.1 }`), `laps` (most visits of the same work), `makes` (a kind of work), `every`
(a source: seconds between arrivals), `cost`, `costPerHour`, `tokens`, `holds` (the most work that may wait there:
one more is turned away; 0 = no limit), `patience` (the longest a piece of work waits before it leaves as timed
out; 0 = for ever), `gathers` (this many are passed on as one), `joins` (`true`: waits for every part of a split
piece of work), `sends` (`one`, `all`), `fails` (the share of visits that crash), `resumes` (`true`: after a crash
the visit carries on where it was; else it starts again), `flaws` (the share of visits that leave the work flawed with nobody
knowing), `catches` (the chance that flawed work is caught here), `budget` (the most money the zone it stands in may spend
in a run; 0 = no limit), `facts` (`{ "model": "…" }`: said,
not simulated). A shape made from a concept already has usual numbers (an agent: one at once, 10 minutes,
$0.90; a reviewer: a person in office hours, approved 80%): set only what differs. `null` puts a field back to
its usual value.

**What a connector is** (`factory.role`): `flow` a hand-off (the work travels on), `call` a request and its
answer (the work stays: an agent asking a model or a tool), `uses` (holds a unit of what is at its end: a
computer), `link` a relation (nothing travels). Left out, it follows from what the connector joins (where an agent is
connected to a person or a channel and that is a call, the answer of `connect` says so; a connector that says what it `means` is a relation whatever it joins), and
`connect` draws it that way (a call thinner, uses dashed with a dot, a relation dotted, or dashed with its arrowhead when it says what it `means`). Also `on` (the outcome
that sends work this way: `"failed"`), `share` (a call: the share of visits that make it, 0 to 1; a hand-off:
its weight among the hand-offs for the same outcome, 0 to 100), `times` (a call: how often a visit makes it),
`carries` (the kind of work that travels there), `only` (a hand-off: taken only by work of this kind), `parks` (a
call: the caller lets go of its worker while it waits for the answer).

**An outcome is written by its name**, in `outcomes` and in `on`; the texts say it in words. The standard
ones: `done`, `passed`, `approved`, `kept`, `allowed`; `changed` ("sent back with changes"), `objected`,
`mixed`; `dropped`, `skipped`; and the bad ones, which travel on only along a connector that asks for them:
`failed`, `rejected`, `denied`, `timedOut` ("timed out"), `gaveUp` ("gave up": `laps` were used up),
`turnedAway` ("turned away"), `crashed`, `overBudget` ("over budget"). Any other name is an outcome of your
own.

**A scenario** is a situation. Its **lead** is the first piece of work it sends: one piece of work, told step
by step along `steps`, which takes the typical time at every shape. Its **load** is everything it sends, the lead among
them: all that `starts` lists (`{ "at": "Ticket", "count": 20 }`) and, with `"load": "stream"`, what the
sources send for as long as the run lasts. A scenario also has `changes` (the situation: what is different
from the drawing, such as a fault), `whatIfs` (named changes to try), `expects` (what should hold at the end)
and a `clock` (`day`: 0 Monday to 6 Sunday, `hour`: 0 to 24, `lasts`: seconds, 0 until the work has ended, `seed`).
An expectation is `{ "measure", "is": "under" | "over", "value", "say" }`, with `"at"` for one shape; the measures:
`done`, `failed`, `dropped`, `open`, `leadTime`, `leadTimeSlow`, `waiting`, `line`, `busy`, `cost`, `costPerDone`,
`tokens`, `peopleTime`, `touches`, `laps`, `longestWait`, `doneShare`, `escaped`. One whose steps are all captions and that lists nothing is a
**tour**: it tells the drawing and sends nothing. Every diagram has one scenario built in, "A working day": a
stream for eight hours.

**The operations** (`superglass apply`, `apply_ops`). `setScenario` takes `scenario` (its name or id) and the fields
of `set_scenario`; `removeScenario` (`scenario`!) removes one; `adoptWhatIf` (`scenario`!, `whatIf`!) writes a
what-if into the drawing and removes it. `setWorkKind` (`id`!, `name`, `color`, `glyph`:
`{ "op": "setWorkKind", "id": "tax-form", "name": "tax form", "color": "yellow", "glyph": "file-text" }`) adds a
kind of work of the document's own, or changes it; `removeWorkKind` (`id`!) removes one, and what named it goes
back to its default. `setFactory` sets the office hours, in which a shape with `"hours": "office"` works:
`{ "op": "setFactory", "office": { "from": 8, "to": 18, "weekends": false } }` (hours of the day, 0 to 24); until
it is set they are 9 to 17 with no weekends. Its `cover` (`for`, `by`, `intro`) fills the first page of the design document. All of these but `setScenario` refuse `"diagram"`.

**Showing it to the user.** `show_scenario` (`superglass view <diagram> scenario <name>`) takes the tab of whoever
has the diagram open to a scenario and a view, and changes nothing in the diagram: `part` (`lead` or `load`),
`whatIf` (its name; `none` takes it off), `lens` (what the shapes show and what is lit: `none`, `setup`, `by`,
`memory`, `unattended`, `record`, `people`, `teams`, and with a run `waiting`, `load`, `cost`, `time`, `outcomes`),
`work` (the piece of work to follow: `lead`, a number, `slowest`, `costliest`, `failed`), `pick` (what is
written on a shape: it is selected and brought into view), `play`, `beat` (a step, 1 the first), `present`, `slide`
and `interface` (a presentation that the person walks: `show-the-view.md`).
It needs the server and someone who has the diagram open; the command then answers `Done in the tab that has
"ticket-line" open.` (the tool: `Done in the tab that has the diagram open.`) and names the piece of work that is followed (`get_view`, or `superglass view <diagram>`,
says all of it in words: the view, the part, the what-if, the lens, the run's headline, what is followed):

```bash
superglass view ticket-line scenario "Ticket to merged pull request" --view simulate --part load --what-if "A second reviewer" --lens waiting --work slowest --pick Reviewer   # exit 5 while no server runs or nobody has the diagram open
```

**Many runs at once** (one run is one draw of the chances): `superglass run <diagram> [<scenario>] --lucks 40`, `run_scenario` with `lucks: 40`, or
`POST /api/diagrams/:id/runs` with `{ "lucks": 40 }`; a whole number from 2 to 200, and 40 is what the person's card counts. The answer
stays that of the one run (its number is `--seed`, `seed`), and so does the exit code; before its last line it says on how many of the
runs the verdict and each expectation hold, and where the one run stands among them. Ask for it before you call a factory safe on one
run; `run-a-factory.md`, step 6, says how to read and quote it. With `--json` and over HTTP the report has `lucks` (`of`, `from`, `to`,
`digest`, `verdict`: a row a group with its `lucks`, `checks`, `spread`, `luck`, `worst`, `typical`, `best`, and `without` with a what-if).
On the skill's worked example, with its built-in scenario:

```
superglass run ticket-line "A working day" --lucks 40
5 of 20 done, 3.1 h typical, $5.04 each
…
Over 40 runs (1 to 40):
- Falls behind at Reviewer on 31; keeps up with little to spare on 9 (runs 4, 9, 11, 14, 24, 25, 27, 35, 39).
- Lead time 47 min to 5 h typical; cost $1.62 to $9 each.
- Run 1, the one above: better than 9 of the 40, by how much gets done (5 of 20 done). The worst is run 38, the typical one run 20, the best run 4.

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

**A recorded run** (a trace file of a run that really happened: OpenTelemetry's traces as JSON, or what AWS X-Ray's BatchGetTraces answers;
`docs/traces.md`): `superglass run <diagram> --import <file|-> [--trace <which>] [--json]`, `run_scenario` with `import: { path }` or
`import: { text, name }`, or `POST /api/diagrams/:id/runs` with `{ "import": { "text", "name" } }`. Nothing is simulated: the answer begins
"Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the trace", lists the work (with `trace` the steps of one piece of work, in the
order they happened), what is worth a look, how many spans are placed on shapes, each name of the trace that has no shape and each pair of
shapes with no connector, and ends "Recorded …, read from <the file>. Nothing here is simulated." Say that it is a recorded run when you
report it. With `--json` and over HTTP the report has `recorded` (`names`: a row a name, with its shape's id or `null`). Only `trace` goes
with `import`: every other field or flag of a run is refused by its name. To give a name a shape, keep it with the shape and import again:
`{ "op": "updateShape", "shape": "Bedrock", "factory": { "facts": { "Trace names": "example-model-1, another" } } }` (`facts` replaces the
shape's whole map); `get_factory` then says the kept names on a line of their own, each in quotes, and `get_diagram` in the same quotes on
the shape's line. A path given to `run_scenario` must end
in `.json`, `.jsonl` or `.ndjson`; a relative one is taken from the workspace folder; a file that is no trace is refused in one sentence
that says what it is and nothing of what is in it. **What leaves the machine**: the file is read by the program you called, on the person's
machine, and its text is sent to no server; what comes back holds the names the trace uses for its agents, tools and models, and they go to
your model's provider with it, so import a file when the person asked for it. What was said in the run (prompts, answers, a tool's arguments)
is never read. The samples in `src/factory/traces/fixtures/` are made up.
