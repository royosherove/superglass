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

## Worked example: a ticket becomes a merged pull request

The two example files are in this skill's folder (`superglass skill path` prints it). With `--dir` the commands work
on files and no app shows them; with a server that a person started, leave `--dir` out and the app shows every step.
The figures below are those of one run of this example: they are simulated, and yours are the ones to quote.

**1. Draw the line, and give two shapes numbers.** `examples/ticket-line.ops.json`: the coding agent runs two at
once and gives up after three laps; the reviewer takes 30 minutes. The connectors out of CI and out of the
reviewer say which outcome sends work along them.

```json
[
  { "op": "addShape", "concept": "new-ticket", "label": "Ticket" },
  { "op": "addShape", "concept": "claude-code", "label": "Coding agent", "factory": { "workers": 2, "laps": 3 } },
  { "op": "addShape", "concept": "ci-pipeline", "label": "CI" },
  { "op": "addShape", "concept": "reviewer", "label": "Reviewer", "factory": { "takes": 1800 } },
  { "op": "addShape", "concept": "pull-request", "label": "Merged" },
  { "op": "connect", "from": "Ticket", "to": "Coding agent" },
  { "op": "connect", "from": "Coding agent", "to": "CI" },
  { "op": "connect", "from": "CI", "to": "Reviewer", "label": "green", "factory": { "on": "passed" } },
  { "op": "connect", "from": "CI", "to": "Coding agent", "label": "red", "factory": { "on": "failed" } },
  { "op": "connect", "from": "Reviewer", "to": "Merged", "label": "approved", "factory": { "on": "approved" } },
  { "op": "connect", "from": "Reviewer", "to": "Coding agent", "label": "changes", "factory": { "on": "changed" } },
  { "op": "layout" }
]
```

```bash
superglass new "Ticket line" --from-ops examples/ticket-line.ops.json --dir ./diagrams
superglass factory ticket-line --dir ./diagrams
```

`factory` reads the drawing back: the parts with what was set on them, the connectors that ask for an outcome,
and what is left to fix, each finding with its fixes by name (in a printed answer a line `…` stands for lines
left out):

```
This drawing runs as 5 shapes that take part and 6 hand-offs.
Work starts at Ticket and ends at Merged.
…
    n4 "Reviewer" [reviewer]: a person · 1 at once, 30 min · ends approved 80%, sent back with changes 20% · set: 30 min
…
    n2 "Coding agent" [claude-code]: an agent · 2 at once, 10 min · $0.90 a visit, 60,000 tokens · set: 2 at once, 3 laps at most
…
  e4 "red": n3 "CI" -> n2 "Coding agent": hand-off, on failed
…
To fix (1 worth fixing):
  1. Worth fixing: Coding agent can give up, and what it gave up on has no way on. (badEndsHere, shape n2)
     Fixes: "Send it to a person: Reviewer" · "Let it end there"
  To leave one as it is, mark it as intended: set the fact "intended.<its code>" to "yes" on its shape. "facts" replaces the shape's whole map: send its other facts with it.
…
```

**2. Write a scenario with steps, and give it a load.** `examples/ticket-line.scenario.json` tells one ticket's
path, CI red once. A hop is `"A -> B"`, or a connector's label or id; to tell a failure, take the connector
that asks for it.

```json
{
  "about": "One ticket becomes a merged pull request; CI is red once.",
  "steps": [
    { "hop": "Ticket -> Coding agent", "say": "The agent picks the ticket up and writes the change." },
    { "hop": "Coding agent -> CI", "say": "CI runs on the branch." },
    { "hop": "red", "say": "CI is red: the change goes back to the agent." },
    { "hop": "Coding agent -> CI", "say": "The agent fixes it and CI runs again." },
    { "hop": "green", "say": "CI is green: a reviewer gets the pull request." },
    { "hop": "approved", "say": "The reviewer approves, and it is merged." }
  ],
  "expects": [{ "measure": "leadTime", "is": "under", "value": 7200, "say": "Merged within two hours" }]
}
```

The second command adds the load: twenty tickets at once, the first of them named. `--from` replaces only the
fields the JSON gives, so the steps stay.

```bash
superglass scenario ticket-line "Ticket to merged pull request" --from examples/ticket-line.scenario.json --dir ./diagrams
echo '{ "starts": [{ "at": "Ticket", "count": 20, "label": "Ticket 4711" }] }' | superglass scenario ticket-line "Ticket to merged pull request" --from - --dir ./diagrams
```

Each answers with the scenario as it now is. A step on a connector that is not there is refused, with the
connectors that are; a step that cannot happen on the drawing is accepted and reported. To begin again at
another shape, as a walk through a drawing part by part does, put `"startsAgain": true` on the step that
leaves that shape, a step of one hop: the work starts again there and nothing travels to it. `shows` adds
shapes to the stage: a shape comes on at the step that names it and stays, and no step takes a shape off.
`looks` changes how a shape looks in Story from a step on, with another name, another state
(`"state": "closed"`), another fill colour or several of them:
`[{ "node": "Account A", "label": "A: closed", "state": "closed", "style": { "fill": "#8a8f98" } }]`. It stays so
to the end, or until a later step gives it another look or puts it back as the drawing has it:
`[{ "node": "Account A", "asDrawn": true }]`. For a look that holds at one step alone, add
`"forThisStep": true` beside the name, state or colour: from the next step on the shape is as it was before.
The answers of `setStep` and `addStep` and the text of a scenario say how many looks of a step hold at that
step alone.
The drawing itself is not changed. The answer of `addStep` or
`removeSteps` names such a shape by the name it wears at that step and says its id after it.
`lights` names the shapes and connectors that are lit in Story at a step, with what the work touches, while
the work stays where it is:
`[{ "node": "Controller" }, { "connector": "Controller -> Account A" }]`. The list is of that step alone.
A step that is a call
and nothing else, out of a shape that makes no call of its own (it has a diagram inside, it starts work, or
work only waits there), is reported with that cause and its fixes: make it a caption at the shape, or join it
to the next step (to the step before, where it is the last). A caption shows on three lines of at most 64
characters (about 180 of ordinary words): the answer warns for each step whose caption or title will be cut.

```
…
Scenario "Ticket to merged pull request" (s1): 20 at once
  About: One ticket becomes a merged pull request; CI is red once.
  The lead: "Ticket 4711", one piece of work at n1 "Ticket"
  The load: 20 at once. Starts Mon 09:00 and runs until the work has ended; run 1
…
    3. n3 "CI" -> n2 "Coding agent" (e4): CI is red: the change goes back to the agent.
…
  Expected:
    - Merged within two hours (Lead time under 2 h)
…
```

**3. Run both parts.** `--part lead` runs the one ticket the story follows, alone; `--part load` runs
everything the scenario sends, the lead among them: all twenty. A run that names no scenario takes the diagram's
first one, else the built-in "A working day".

```bash
superglass run ticket-line --part lead --dir ./diagrams
```

```
Done in 1.2 h, $1.80

Worth a look:
- Ticket 4711 went round again, from CI back to Coding agent. The most laps were 2.

Expected:
- Merged within two hours: 1.2 h (met)

No work waited at any shape.

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

```bash
superglass run ticket-line --part load --dir ./diagrams   # exit 4: an expectation is not met
```

```
19 of 20 done in 1.3 days, $1.42 each

Scenario: Ticket to merged pull request, 20 at once
No what-if

19 of 20 done, 1 failed, in 1.3 days.

Done: 19 of 20
Lead time: 5.6 h typical, 1.2 days slow
Waits most: Reviewer, 15 in line, 1 day
People: 14 h, 1.2 times for each one done
Cost: $1.42 each, $27, 1.8M tokens

Few pieces of work: different chances change this a good deal.

Worth a look:
- 1 task gave up at Coding agent. Nothing leaves Coding agent for work that gave up, so the work stops there.
  Fixes: "Send it to a person: Reviewer" · "Let it end there"
- Expected: Merged within two hours. Lead time was 5.6 h, over 2 h.
- Work stood in line at Reviewer for 1 day at the longest, with up to 15 waiting. 90% of all the waiting in this run was here.
- 7 pieces of work went round again, most of them from CI back to Coding agent. The most laps were 3.

Expected:
- Merged within two hours: 5.6 h (not met)

Waited most:
- Reviewer: 8.1 days waited in all, the longest line 15, the longest wait 1 day
- Coding agent: 23 h waited in all, the longest line 18, the longest wait 1.6 h

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

Without `--part`, a scenario that has a load runs its load. `superglass run` exits with 4 when an expectation is
not met, so a script can stop on it: one ticket is merged within two hours, twenty at once are not.

**4. Add a what-if, and run it.** A what-if is a name and a list of changes, kept in the scenario; the drawing
stays as it is. A change is written out (`{ "shape", "set": { run properties } }`) or is a ready-made one:
`{ "preset": … }` with "Twice the work", "A second reviewer", "No human review", "A slower model" or "Free their
place while waiting for people", or for one shape `{ "preset": "Skip it", "at": "Reviewer" }`.

```bash
echo '{ "whatIfs": [
  { "changes": [{ "preset": "A second reviewer" }] },
  { "name": "A quicker review", "changes": [{ "shape": "Reviewer", "set": { "takes": 600 } }] }
] }' | superglass scenario ticket-line "Ticket to merged pull request" --from - --dir ./diagrams
superglass run ticket-line --what-if "A second reviewer" --dir ./diagrams   # exit 4: an expectation is not met
```

A what-if with no name takes the name of the ready-made change that is its first. The scenario now lists
`What if "A second reviewer" (w1)` with `Reviewer: 2 at once (drawn: 1)` and
`What if "A quicker review" (w2)` with `Reviewer: takes 10 min (drawn: 30 min)`. A run with a what-if is
compared with no what-if unless `--compare` says otherwise:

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
…
- Expected: Merged within two hours. Lead time was 3.3 h, over 2 h.
- Work stood in line at Reviewer for 2.9 h at the longest, with up to 11 waiting. 57% of all the waiting in this run was here.
- Work stood in line at Coding agent for 1.6 h at the longest, with up to 18 waiting. 43% of all the waiting in this run was here.
…
```

**5. Read the verdict and what is worth a look.** Top to bottom:

- The first line is the **headline**, the sentence the app's strip shows for that run, after `What if: <name> ·`
  when a what-if was run.
- Then, for a load, the scenario and its what-if, and the **verdict**: one sentence ("19 of 20 done, 1 failed,
  in 8.6 h."; a stream says "Keeps up.", "Falls behind at Reviewer: …" or "Most of the work fails: …"), and with
  a what-if a second sentence for what changed most ("Lead time of the slow ones 7 h, was 1.2 days.").
- The rows of the card: done, lead time, where work waits most, people's time, cost, each with "(was …)" when
  the run is compared.
- **Worth a look**: the findings, worst first, each one sentence. A finding that comes from the drawing names
  its fixes (`Fixes: "Send it to a person: Reviewer" · "Let it end there"`); `superglass factory` lists the same.
- **Expected**: each expectation with what was measured, "(met)" or "(not met)"; then where work waited most.
- The last line says that it is simulated, which run it is, and how many shapes run on usual numbers nobody
  set. Say so when you pass a figure on: "simulated: 19 of 20 merged in 8.6 h with a second reviewer".

So here: a second reviewer brings the slow tickets from 1.2 days to 7 h, the line then stands at the coding
agent as much as at the reviewer, and twenty at once are still not merged within two hours.

**6. Ask for many runs before you call it safe.** One run is one draw of the chances: how long each visit took and which way
each piece of work went was drawn by chance. `--lucks 40` (`"lucks": 40`; a whole number from 2 to 200, and 40
is what the person's card in Simulate counts) works the same scenario out under forty runs beside the run,
the scenario's own and the ones after it, and says before the last line on how many of them the verdict and
each expectation hold. The run above it, and the exit code, stay those of the one run.

```bash
superglass run ticket-line --what-if "A second reviewer" --lucks 40 --dir ./diagrams   # exit 4: an expectation is not met
```

```
What if: A second reviewer · 19 of 20 done in 8.6 h, $1.42 each
…
Over 40 runs (1 to 40):
- Some of the work fails on 33; everything is done on 7 (runs 2, 7, 12, 18, 19, 33, 38).
- Shorter lead time than with no what-if on all 40 runs.
- Expected: Merged within two hours: met on none.
- Lead time 3.1 h to 1 day typical; cost $1.21 to $1.97 each.
- Run 1, the one above: better than 32 of the 40, by how much gets done (19 of 20 done). The worst is run 20, the typical one run 29, the best run 38.

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

The first line is the verdict's count, the most common first, each smaller group with its runs by number:
`--seed 20` runs the worst of them again, to look at. With a what-if the second line sets it beside the same
forty runs with none. Then each expectation, the range of the lead time and of the cost, and where the run
of the run above stands. Quote a count as it stands, with its noun: "on 33 of 40 runs some of the work
fails, simulated", never a share and never "always". Where chance plays no part (`--part lead`, a scenario of
one piece of work, a tour) it says "No runs were counted. One piece of work goes the main way: chance plays no
part."

## Then, short

**What is left to fix, and marking a finding as intended.** `superglass factory` (`get_factory`) lists the findings
as the app does: under `To fix` what will not run and what is worth fixing ("Will not run", "Worth fixing"),
and after them, under `Ideas`, what is only an idea; with nothing in the first two it says `Nothing to fix.`
Make a fix with the operation it stands for; under a finding about a step that is a call alone, a line gives its
fixes as operations (`ops` in `--json`): send that line. Here "Send it to a person: Reviewer" is a connector that takes
what the agent gave up on, the outcome by its name (`gaveUp`: `superglass factory --json` has it as the finding's
`outcome`). `--dry-run` tries it and changes nothing; without it `superglass factory` then says `Nothing to fix.`
For the list alone: `superglass factory <diagram> --only findings` (`get_factory` with `"only": "findings"`), and
with `--scenario <name>` the drawing's findings and that scenario's. **A drawing of plain shapes** (an
architecture drawing) needs no operation to say what it is: the app reads it from what the drawing holds. `superglass check` says of it in one sentence
that it is not read as a factory, and its outline (`get_diagram`) says: "Nothing in this drawing says how work runs: the findings
about running it are not listed, and no load is worked out unasked. It says how work runs once it holds a shape
that takes part in work, such as an agent, a workflow or a step of a flow, or a number of a run set on a shape.
One operation that does it: { "op": "addShape", "concept": "agent" }." What a story cannot do is still said, and a
run is still answered: its first piece of work, or with `"part": "load"` the load on the usual numbers. Send that
operation only where the person wants the drawing to run as a factory: an architecture drawing is right as it is.
Where a drawing that only explains holds agents, queues or steps, say so once: `{ "op": "setSettings", "explains": true }`.
Then nothing about running it is listed, and a story still plays. Do not set `intended.<code>` facts one by one for it.
Do not reverse a connector to quiet a finding when the person drew it that way, in a picture they gave you or in
their own drawing: leave it and tell them what the finding says.

```bash
echo '[{ "op": "connect", "from": "Coding agent", "to": "Reviewer", "factory": { "on": "gaveUp" } }]' | superglass apply ticket-line - --dry-run --dir ./diagrams
```

Or say that the drawing means it: the fact `intended.<code>` on the shape, with the value `"yes"`.
The operation `markIntended` (`[{ "op": "markIntended" }]`) does that for every finding that can be left as it is.

```bash
echo '[{ "op": "updateShape", "shape": "Coding agent", "factory": { "facts": { "intended.badEndsHere": "yes" } } }]' | superglass apply ticket-line - --dir ./diagrams
superglass factory ticket-line --dir ./diagrams
```

```
…
Nothing to fix.

Marked as intended
  n2 "Coding agent": Intended: failed work ends here (intended.badEndsHere)
…
```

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
and `interface` (a presentation that the person walks: `reference.md`, "The view: showing, not changing").
It needs the server and someone who has the diagram open; the command then answers `Done in the tab that has
"ticket-line" open.` (the tool: `Done in the tab that has the diagram open.`) and names the piece of work that is followed (`get_view`, or `superglass view <diagram>`,
says all of it in words: the view, the part, the what-if, the lens, the run's headline, what is followed):

```bash
superglass view ticket-line scenario "Ticket to merged pull request" --view simulate --part load --what-if "A second reviewer" --lens waiting --work slowest --pick Reviewer   # exit 5 while no server runs or nobody has the diagram open
```

**A story inside a shape.** A step whose connector is in the diagram inside a shape is written like any other
step, after the step that arrives at the shape; `"diagram"` is needed only when the same hop is in several
diagrams, and then on that step or hop, never on the whole scenario. A story that stays outside lets the
inside run by itself. Here CI gets a diagram inside, four checks in a line, and the story goes through it:

```bash
echo '[
  { "op": "createSubDiagram", "shape": "CI" },
  { "op": "addShape", "concept": "code-step", "label": "Build", "diagram": "g1" },
  { "op": "addShape", "concept": "code-step", "label": "Lint", "diagram": "g1" },
  { "op": "addShape", "concept": "unit-tests", "label": "Unit tests", "diagram": "g1" },
  { "op": "addShape", "concept": "unit-tests", "label": "Integration tests", "diagram": "g1" },
  { "op": "connect", "from": "Build", "to": "Lint", "diagram": "g1" },
  { "op": "connect", "from": "Lint", "to": "Unit tests", "diagram": "g1" },
  { "op": "connect", "from": "Unit tests", "to": "Integration tests", "diagram": "g1" },
  { "op": "layout", "diagram": "g1" }
]' | superglass apply ticket-line - --dir ./diagrams
echo '{ "steps": [
  { "hop": "Ticket -> Coding agent", "say": "The agent picks the ticket up and writes the change." },
  { "hop": "Coding agent -> CI", "say": "CI runs on the branch." },
  { "hop": "Build -> Lint", "say": "Inside CI: the build is fine, the linter runs." },
  { "hop": "Lint -> Unit tests", "say": "Then the unit tests." },
  { "hop": "Unit tests -> Integration tests", "say": "Then the integration tests." },
  { "hop": "red", "say": "CI is red: the change goes back to the agent." },
  { "hop": "Coding agent -> CI", "say": "The agent fixes it and CI runs again." },
  { "hop": "green", "say": "CI is green: a reviewer gets the pull request." },
  { "hop": "approved", "say": "The reviewer approves, and it is merged." }
] }' | superglass scenario ticket-line "Ticket to merged pull request" --from - --dir ./diagrams
superglass run ticket-line --part lead --trace lead --dir ./diagrams
```

The scenario's answer ends with `Warning: ops[0] (setScenario): Steps 3, 4 and 5 are inside "Inside CI" (g1).`,
and the trace shows the lead inside CI on both visits (the second by itself: the story does not tell it).
Inside CI no connector asks for `failed`, so the checks there pass; the failure is told by the connector out
of CI that asks for it (`red`), and the first visit to CI ends as failed:

```
Done in 1 h, $1.80
…
Trace
- Ticket 4711: done, 1 h, $1.80, 120k tokens
  - Ticket: entered, 0 s
  - Coding agent: done, 10 min, $0.90, 60k tokens
  - CI: failed, 6.2 min
    - Build: done, 5 s
    - Lint: done, 5 s
    - Unit tests: passed, 3 min
    - Integration tests: passed, 3 min
  - Coding agent, lap 2: done, 10 min, $0.90, 60k tokens
  - CI, lap 2: passed, 6.2 min
    - Build, lap 2: done, 5 s
    - Lint, lap 2: done, 5 s
    - Unit tests, lap 2: passed, 3 min
    - Integration tests, lap 2: passed, 3 min
  - Reviewer: approved, 30 min
  - Merged: done, 0 s
…
```

**With the MCP tools** the same session is `create_diagram {name, ops}` → `get_factory` → `set_scenario
{scenario, steps, starts}` → `run_scenario {part: "lead"}` → `run_scenario {part: "load"}` → `set_scenario
{scenario, addWhatIf: {name, changes}}` (one what-if more; `whatIfs` would replace the whole list) → `run_scenario {whatIf: "A
second reviewer"}`, and `show_scenario {scenario, view: "simulate", whatIf: "A second reviewer"}` puts it on
the user's stage. `run_scenario {trace: 7}` adds what happened to the piece of work with that number;
`compare` also takes `asDrawn` (without the scenario's own changes), another what-if's name or the name of a
run kept with `keep`. To write a what-if into the drawing, when the user asks: `apply_ops` with `{ "op":
"adoptWhatIf", "scenario", "whatIf" }`.
