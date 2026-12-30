# Factory folders in the Open Factory Spec

Superglass draws a software factory written in the
[Open Factory Spec](https://github.com/warpdotdev/open-factory-spec), version 0.1. Its stages, gates,
workers, automations, runners and scorers become shapes on layers, joined by lines. Nothing in the folder
is run.

A factory folder is the folder that holds `factory.yaml`.

```bash
$ superglass new --from-open-factory ./ticket-line
A factory folder: 11 files read, 4,708 bytes.
"ticket-line", schemaVersion 0.1: 4 stages, 1 gate, 7 transitions; the foreman is "foreman".
factory.yaml; 3 workers: coder, foreman, reviewer; 2 automations; 1 runner; 1 webhook; 1 skill; 1 scorer.
Not read: README.md (not part of the spec).
Created "ticket-line" on http://127.0.0.1:4317 (4 layers, 17 shapes, 17 connectors)
Not opened yet. Open it with: superglass open "ticket-line", or give this address: http://127.0.0.1:4317/?doc=ticket-line
Stays in the folder, not drawn: 10 prompts, 1 rubric, 5 conditions, 7 inputs and outputs, 6 descriptions, 1 setup command and the text of 1 skill.
Kept in the drawing: 11 files, as they were read. Whoever gets this drawing gets those files.
```

The same drawing comes with the app as an example: open File, Browse examples, the tab "Factory specs", and
choose "A help desk's ticket line".

The diagram is named after the factory unless you give a name. The factory's name is only a name: the
diagram's id and its file in the workspace are named from it as from any name, and it is never taken as
the path of a file, also where it ends in `.json`. A name, `--id`, `--name`, `--file` and `--force` work as
they do for every new diagram ([cli.md](cli.md)).

With `--dry-run` the command makes nothing. It says what the folder holds, and what version 0.1 of the spec
refuses in the keys of its files:

```bash
$ superglass new --from-open-factory ./ticket-line --dry-run
A factory folder: 11 files read, 4,708 bytes.
"ticket-line", schemaVersion 0.1: 4 stages, 1 gate, 7 transitions; the foreman is "foreman".
factory.yaml; 3 workers: coder, foreman, reviewer; 2 automations; 1 runner; 1 webhook; 1 skill; 1 scorer.
Not read: README.md (not part of the spec).
The keys of these 9 files were checked against version 0.1 of the Open Factory Spec: this check found nothing to refuse. It looks at a part of what the spec asks, so the spec may still refuse this folder.
Nothing was made: --dry-run reads the folder and writes nothing.
```

The second line is what the files say: the factory's name and `schemaVersion`, how many stages, gates and
transitions its blueprint has, and which worker is the foreman. A folder with another `schemaVersion` is read
the same way. A diagram's name, `--id`, `--name`, `--file` and `--force` do not go with `--dry-run`.

With `--dry-run` the command also says what version 0.1 of the Open Factory Spec refuses in the keys of the
files: a key that the spec does not know, a key that it asks for and that is missing, and a value that it
fixes, such as the version. Each is a line with the file, the line of the file and the key:

```
Version 0.1 of the Open Factory Spec refuses 3 things in the keys of these files:
  factory.yaml, line 1: schemaVersion is "v1alpha1"; version 0.1 asks for "0.1".
  factory.yaml, line 3: "alias" is no key of version 0.1. A key of your own begins with x-.
  factory.yaml: the key "repositories" is missing.
```

The first 20 are printed and the rest are counted; `--json` has the first 1,000. Superglass checks this with
a checker of its own, against a copy of the spec's schemas.

The check looks at a part of what the spec asks. So the answer does not say whether the factory is valid by
the spec: it says what this check of the keys found. Where it found nothing, one line of the answer says so.

`--dry-run` also looks for things that the spec asks for and that no single file shows: a worker, a runner
or a stage that a file names, a way from the start to the end (in the blueprint, and in each stage that
holds stages), the rubric of a scorer, and a file for each task that a suite lists. Where one is not in the
folder, the answer says so in a line with the file and the line of the file. For a scorer with no rubric,
the answer names the file and no line number:

```
The keys of these 5 files were checked against version 0.1 of the Open Factory Spec: this check found nothing to refuse. It looks at a part of what the spec asks, so the spec may still refuse this folder.
The spec also asks for 5 things that this folder does not meet:
  factory.yaml, line 7: the transitions of the blueprint never lead from start to end.
  factory.yaml, line 13: the worker "thrower" is named here, and the folder has no worker of that name.
  factory.yaml, line 15: this transition goes to "yard". No stage at this level has that name, and it is not "end".
  workers/potter/worker.md, line 4: the runner "barn" is named here, and the folder has no runner of that name.
  scorers/gloss/scorer.md: this scorer has no rubric: no text follows its settings.
Nothing was made: --dry-run reads the folder and writes nothing.
```

It also says, in the same way: a task that a suite lists more than once; a task file that its suite does
not list; the key `spawnableBy` in a worker's file where `factory.yaml` has a blueprint; and a worker that
runs the blueprint and is not the foreman. For a task file that is not listed, the answer names the file and
no line number:

```
The keys of these 9 files were checked against version 0.1 of the Open Factory Spec: this check found nothing to refuse. It looks at a part of what the spec asks, so the spec may still refuse this folder.
The spec also asks for 8 things that this folder does not meet:
  factory.yaml, line 8: the worker "picker" runs the blueprint here. The spec asks for the foreman there, and this worker is not the foreman.
  workers/picker/worker.md, line 3: this worker has the key spawnableBy. The spec asks for none where factory.yaml has a blueprint: the blueprint says who starts whom.
  automations/at-dawn/automation.md, line 3: the stage "cellar" is named here, and the blueprint has no stage of that name.
  scorers/ripeness/scorer.md, line 5: the worker "carter" is named here, and the folder has no worker of that name.
  benchmarks/harvests/suite.yaml, line 6: the task "windfalls" is in this list, and the suite has no file of that name under tasks.
  benchmarks/harvests/suite.yaml, line 7: the task "early-apples" is in this list more than once. The spec asks for each task once.
  benchmarks/harvests/suite.yaml, line 11: the worker "loader" is named here, and the folder has no worker of that name.
  benchmarks/harvests/tasks/late-pears.yaml: this task file is not in the list of tasks of its suite.
Nothing was made: --dry-run reads the folder and writes nothing.
```

Of these too the first 20 are printed and the rest are counted, and `--json` has the first 1,000. Where the
check finds none, the answer has no such lines. A file that was not read is never said to be missing: where
the file of a worker could not be read, or you left one out with `--leave-out`, no worker is said to be
missing, and so it is for a runner. Where you left out a task file, no task of its suite is said to be
missing. A name that begins with a dot is not read, so a worker, a runner or a task of exactly that name is
not said to be missing. The spec asks for more across files than this.

## In the app

You can open a factory folder without the command line, while Superglass serves the app
(`superglass start` or `superglass serve`):

1. Copy the folder into `open-factory` in your workspace. Superglass makes that empty folder when it
   starts. The folder that you copy has `factory.yaml` at its top.
2. In the classic interface, open File, Open a factory folder (Open Factory Spec)….
3. Choose a folder with the arrow keys and press Enter, or click it.

The drawing opens in a new tab with every file of the folder kept in it, and the diagram that was in
front stays in its own tab. When the tab in front is empty and unchanged, the drawing takes that tab.
With 100 tabs open, the most there can be, it takes the tab in front and says so: the diagram that was
there is kept under File, Reopen previous. It is the drawing that `superglass new --from-open-factory`
makes. The folder is not changed.

The window lists 40 folders at the most. It says when it could not count the files of a folder, and
how many folders it does not list because of their names: a name that begins with a dot, is longer than
80 characters, begins or ends with a blank, or holds a line break or one of the other unseen marks that
Superglass knows. When a folder is not drawn, the window says why and names the first file that stopped it. When the server cannot list the folders at all, the window shows its reason in place of the list. A folder with a file that looks like it holds a secret is not drawn here: open it
with the command line and leave that file out with `--leave-out`.

## What is drawn

- The factory itself is one shape, "Factory configuration", with the factory's name.
- The blueprint is "Blueprint start", a "Blueprint stage" for each stage in the order of the file, and
  "Blueprint end". Each gate of a stage is a "Human gate". A stage that holds stages is one shape that says
  how many stand inside it.
- The foreman is the "Foreman". Every other worker is a "Factory worker".
- Each automation, webhook, runner, scorer and benchmark is a shape of its kind from the pack "Open Factory
  Spec", and each skill is a "Skill".

The shapes stand on up to four layers. From the top: Automations, Blueprint, Workers and Factory. Lines join
the start and each stage to the stages that follow, a stage to its gates and to the worker that does it, an
automation to what it starts, the factory, a worker and an automation to their runner, a worker to a skill
of its own, and a scorer and a benchmark to what they judge. A line has no words.

In the 2D view the stages stand in one row from left to right, with what starts the work above them and the
workers and the factory below.

A shape has the name that the folder gives it: the key of a stage or a gate, or the name of a file or a
folder. Short values of its file stand on it as facts, under the spec's own keys: `model`, `workerRole`,
`dockerImage`, `vcpus`, `memoryGb`, `passingScore`, `samplingRate` and their like. A value with a line
break in it is not drawn as a fact. YAML reads a block after `>-` as one line where none of its lines is
empty, and that line is drawn.

A shape's name of more than 200 characters is cut after 200 and ends with `…`. A fact of more than 200
characters is cut after 199 and ends with `…`. The diagram's own name is cut after 200 characters, as the
name of every diagram is.

Everything else stays in the folder and is not drawn. The last line of the answer counts seven kinds of
it: prompts, rubrics, the conditions of transitions, inputs and outputs, descriptions, setup commands and
the text of skills. Each is counted where Superglass looks for it, such as the `prompt` of a stage, the
text of a `worker.md` and the `description` at the top of a file. It is not a count of everything that
stays: the description of a scorer's label, a key that the spec does not have, a value that is none of
the facts, and a fact that is left out for its line break are not counted.

A line that would end at a stage inside another stage, or at something that is not in the folder, is not
drawn, and the answer counts those lines too.

Where the app warns of something in the drawing, such as a second line between the same two shapes, the
first five warnings are printed on standard error and the rest are counted. `--json` has them all, under
`warnings`.

The drawing is a picture of the factory: nothing in it says how work runs, so the findings about running
it are not listed. A folder is drawn whole or not at all. Where a file that the spec names could not be
read, nothing is made and the command ends with exit code 4: correct the file, or leave it out with
`--leave-out`. A folder that would need more than 500 shapes or 600 lines is not drawn.

## What the drawing keeps

The drawing keeps every file that was read, byte for byte: the prompts, the rubrics and the skills too. They
are in the drawing's file, under `factoryFolder`. Whoever gets the drawing gets those files, so share the
drawing as you would share the folder. The app shows nothing of them.

A folder in which a file looks like it holds a secret is not read, with `--dry-run` and without. The answer
names the file and the line, never the value:

```
workers/coder/worker.md, line 12 looks like it holds an access key. A factory folder holds names of secrets, never a secret. Nothing was read. Take the value out, or leave the file out: --leave-out workers/coder/worker.md
```

The check looks in the text of each file for the usual forms of a secret, by the forms it knows. It does
not find a value that is written in another encoding, a value in the name of a file or a folder, or a plain
value on the line under its name. It is a help and no promise: look at a folder before you draw it.

A file whose name holds a backslash, a colon or a mark that is not seen is read and drawn but not kept. The
same line then ends "Not kept: 1 file whose name holds a backslash, a colon or a mark that is not seen.", and
`notKept` of `--json` names each.

An agent that reads the drawing gets each kept file by its path and its size, and none of its text
([SECURITY.md](../SECURITY.md)).

To see what a drawing keeps:

```bash
$ superglass export ticket-line --what open-factory --dry-run
The factory folder of "ticket-line": 11 files, all as they were read.
```

After you change a fact of a shape under "About it", the same command says which files would change. Each
changed fact is one changed value in its file, and the rest of the file stays as it was read. A renamed worker,
automation, runner, webhook, scorer or benchmark moves its folder or its file. A renamed stage or gate is its
key in `factory.yaml`, and the name on the factory's card is the `name` there. A new name follows in the files
that name the shape. What the folder does not take is listed under "Not written", with what to do. A factory
folder has no place for the state of a shape or for the account id of an account zone: the first "Not written"
line counts the shapes that say one, and both stay in the drawing. Here the
model of the worker "reviewer" was changed, and the worker was renamed "checker":

```bash
$ superglass export ticket-line --what open-factory --dry-run
The factory folder of "ticket-line": 11 files, 9 as they were read.
Changed: factory.yaml (1 value), workers/checker/worker.md (1 value).
Moved: workers/reviewer -> workers/checker.
```

`--json` lists each file as `{ path, bytes }`. Nothing is written. A drawing that keeps no folder and has
no shape of the Open Factory Spec pack answers "This drawing holds no factory folder." and how to draw one,
with exit code 4.

To write the folder to your disk, give `--out` a folder in place of `--dry-run`. The folder is made if it is
not there:

```bash
$ superglass export ticket-line --what open-factory --out out/ticket-line
The factory folder of "ticket-line": 11 files, 9 as they were read.
Changed: factory.yaml (1 value), workers/checker/worker.md (1 value).
Moved: workers/reviewer -> workers/checker.
Wrote 11 files to out/ticket-line: factory.yaml, "automations/New ticket/automation.md", automations/nightly-sweep/automation.md, runners/linux-small.yaml, "scorers/Reply quality/scorer.md", skills/ticket-reply/SKILL.md, skills/ticket-reply/scripts/draft-reply, webhooks/helpdesk.yaml and 3 more.
Made so that it can be run: skills/ticket-reply/scripts/draft-reply.
```

A file that is there with the same bytes is left as it is. Where a file there differs, nothing is written and
the files are named, with exit code 4. Add `--replace` to write over them. A folder that holds other things
and no `factory.yaml` gets no file without `--replace` either. Nothing is deleted: the folder of a renamed
worker stays under its old name beside the new one, and the answer names it.

A diagram file that was changed by hand may hold a file that a factory folder cannot have: one with a path
outside the folder, one past the bounds of a folder, or one marked as a program where none may stand. Such a
file is not written. The answer says `Left out:` with the count, the reason and the first three names, and
the other files are written. If `factory.yaml` is left out, or the drawing keeps no `factory.yaml` at all,
nothing is written, with exit code 4.

A write that is cut short, by a full disk or a closed terminal, can leave a second name beside a file that is
whole: a dot, 12 letters and `.tmp`. The next write says `Second name that a write leaves where it is cut:`
with that name and its file, and leaves it. Remove it yourself; the file stays as it is.

### A factory that you drew by hand

A drawing that was not made from a folder can be written out too, if you drew it with the shapes of the
Open Factory Spec pack. The Factory configuration becomes `factory.yaml`, and the Foreman and each Factory
worker become a `worker.md`. A workflow that you drew goes into `factory.yaml` too, and each Factory
runner, Webhook source, Skill, Factory automation, Scorer and Factory benchmark becomes a file of its
own (see below). Look first:

```bash
$ superglass export bike-workshop --what open-factory --dry-run
The factory folder of "Bike workshop", made from the drawing: 5 files, 166 bytes.
Files: factory.yaml, workers/Lead-mechanic/worker.md, workers/Wheel-builder/worker.md, workers/Brake-fitter/worker.md, workers/Painter/worker.md.
Not written: speed of "Bike workshop". A factory folder has no place for it: it stays in the drawing.
Not written: 2 lines between shapes. They say no part of a workflow: they stay in the drawing.
Not written: a repository. The drawing names none: add yours in factory.yaml.
```

If something in the drawing cannot be written, the answer names each shape with what to change, and the
exit code is 4. Then write the files into a folder that is new or empty:

```bash
$ superglass export bike-workshop --what open-factory --out out/shop
The factory folder of "Bike workshop", made from the drawing: 5 files, 166 bytes.
Files: factory.yaml, workers/Lead-mechanic/worker.md, workers/Wheel-builder/worker.md, workers/Brake-fitter/worker.md, workers/Painter/worker.md.
Not written: speed of "Bike workshop". A factory folder has no place for it: it stays in the drawing.
Not written: 2 lines between shapes. They say no part of a workflow: they stay in the drawing.
Not written: a repository. The drawing names none: add yours in factory.yaml.
Wrote 5 files to out/shop: factory.yaml, workers/Lead-mechanic/worker.md, workers/Wheel-builder/worker.md, workers/Brake-fitter/worker.md, workers/Painter/worker.md.
```

Nothing is written over here: a folder that holds anything is refused, and so is `--replace`.

To write a workflow, draw one Blueprint start, the Blueprint stages and one Blueprint end, and join them
with lines:

- A line from the start to a stage, or from a stage to another stage, to itself or to the end, is a way
  on. The stages are written in the order of their shapes, and the ways on of a stage in the order of its
  lines.
- Where the start or a stage has more than one way on, type on each line when it is taken. Those words
  become the `when` of that way.
- A line from a stage to the Foreman or to a Factory worker says who does the stage. Each stage needs
  exactly one.
- Each stage needs the fact `prompt`: what its worker does there. The facts `inputs` and `outputs` are
  written too.
- A line from a stage to a Human gate puts the gate under that stage. A gate needs the facts `prompt` and
  `outputs`. Words on its line say when the gate opens.
- Begin the name of a stage or a gate with a letter. A name that begins with a digit or with one of
  `+ - . ~ =`, or that is y, yes, n, no, true, false, on, off or null in any capitals, is refused, so
  that every tool reads the name as a name.

```bash
$ superglass export bike-repair --what open-factory --dry-run
The factory folder of "Bike repair", made from the drawing: 4 files, 808 bytes.
Files: factory.yaml, workers/Lead-mechanic/worker.md, workers/Wheel-builder/worker.md, workers/Painter/worker.md.
Not written: colour of paint. A factory folder has no place for it: it stays in the drawing.
Not written: 1 line between shapes. It says no part of a workflow: it stays in the drawing.
Not written: the words on 1 line to a worker. Such a line says who does a stage, and no more.
Not written: a repository. The drawing names none: add yours in factory.yaml.
```

The workflow adds no file. It stands in `factory.yaml` under `blueprint`:

```yaml
schemaVersion: "0.1"
name: Bike repair
repositories: []
workerDefaults:
  model: fable-large
blueprint:
  worker: Lead-mechanic
  start:
    to: check-in
  stages:
    check-in:
      worker: Lead-mechanic
      prompt: Write down what the bike needs.
      to:
        - stage: true-wheels
          when: the wheels wobble
        - stage: paint
          when: the frame is scratched
        - stage: end
          when: nothing to do
    true-wheels:
      worker: Wheel-builder
      prompt: True both wheels.
      outputs: two wheels that run straight
      to:
        - stage: paint
          when: the frame is scratched
        - stage: end
          when: the frame is fine
    paint:
      worker: Painter
      prompt: Paint the frame.
      to: end
```

A line that is no way on, leads to no gate and names no worker for a stage stays in the drawing, and the
answer counts it.
A workflow that the files cannot hold is refused with one line for each shape: a stage with no prompt, no
way on or no worker, a second start or end, or a stage whose name holds a slash, stands twice or is one of
`start`, `end` and `foreman`. Superglass reads its own files back first: where the folder would not be
drawn again as the same workflow, nothing is written and the answer names the stage.

Each of these shapes becomes one file, named after the shape:

| Shape | File | Facts |
| --- | --- | --- |
| Factory runner | `runners/NAME.yaml` | `dockerImage`, unless `os` says `macos` or `windows`. `vcpus` and `memoryGb` go together and are whole numbers. `computerUse` is `true` or `false`. |
| Webhook source | `webhooks/NAME.yaml` | `secretName`. `signatureScheme` when `authMode` says `signature`, and only then. `enabled` is `true` or `false`. |
| Skill | `skills/NAME/SKILL.md` | `description`: when a worker uses the skill. The fact `prompt` becomes the text of the file. |
| Factory automation | `automations/NAME/automation.md` | `triggers`. `enabled` is `true` or `false`. The fact `prompt` becomes the text of the file. |
| Scorer | `scorers/NAME/scorer.md` | `labels`, `passingScore` (a number from 0 to 1) and `rubric`, which becomes the text of the file. `samplingRate` is a number from 0 to 100. `runner` names a Factory runner. |
| Factory benchmark | `benchmarks/NAME/suite.yaml` | None, or `scopeMode` with the word `task`. |

- A line from the Factory configuration, the Foreman or a Factory worker to a Factory runner says where
  that shape runs. From the Factory configuration it is the runner of all workers. Draw one such line
  from a shape at most.
- A line from the Foreman or a Factory worker to a Skill makes it the skill of that worker alone, in
  `workers/WORKER/skills/NAME/SKILL.md`. A Skill with no such line is for all workers.
- One line from a Factory automation says what it starts: the Blueprint start, a Blueprint stage, the
  Foreman or a Factory worker. A line from it to a Factory runner says where it runs. An automation
  that starts a stage names no model, no harness and no runner.
- Lines from a Scorer to workers, or to stages, say what it judges. With no line, give it the fact
  `scopeMode` with the word `task`: it then judges the whole task. A Factory benchmark judges one
  worker or one stage by one line, or the whole task by `scopeMode`.
- Words on these lines are not written.

```bash
$ superglass export star-watch --what open-factory --dry-run
The factory folder of "Star watch", made from the drawing: 8 files, 674 bytes.
Files: factory.yaml, workers/Night-lead/worker.md, workers/Plate-reader/worker.md, runners/Cold-shed.yaml, runners/Glass-desk.yaml, webhooks/Sky-alert.yaml, skills/Star-chart/SKILL.md, workers/Plate-reader/skills/Lens-care/SKILL.md.
Not written: the words on 1 line to a runner or to a skill. Such a line says which one, and no more.
Not written: a repository. The drawing names none: add yours in factory.yaml.
```

A whole number and `true` or `false` stand in the file without quotation marks, as in
`runners/Cold-shed.yaml`:

```yaml
platform:
  os: linux
  linux:
    dockerImage: sky-tools
instanceShape:
  vcpus: 4
  memoryGb: 16
```

The triggers of an automation and the labels of a scorer are one fact each, typed on one line:

- `triggers`: `github issue_labeled; schedule cron_fired (mondays: 0 6 * * 1)`. A trigger is a provider
  and an event. Only `schedule cron_fired` takes brackets: its cron, with the name of the schedule and
  a colon before it if you name it. One to twenty triggers, with a semicolon between them.
- `labels`: `on time 1; late 0`. A label is its value, then its score, a number from 0 to 1. Two to
  twenty labels: one scores at `passingScore` or above, and one below.

A prompt or a rubric that you type in a drawing holds 200 letters: type a longer one into the written
file. The tasks and the configurations of a benchmark are added in the folder too.

```bash
$ superglass export ferry-desk --what open-factory --dry-run
The factory folder of "Ferry desk", made from the drawing: 9 files, 986 bytes.
Files: factory.yaml, workers/Dock-lead/worker.md, workers/Deck-hand/worker.md, runners/Pier-shed.yaml, automations/Gauge-alarm/automation.md, automations/Monday-sweep/automation.md, scorers/Crossing-check/scorer.md, scorers/Whole-trip/scorer.md and 1 more.
Not written: the words on 1 line to what is started or judged. Such a line says which, and no more.
Not written: a repository. The drawing names none: add yours in factory.yaml.
```

A number with a point stands in the file without quotation marks, as in
`scorers/Crossing-check/scorer.md`:

```text
---
name: Crossing-check
passingScore: 0.8
workers:
  - Dock-lead
  - Deck-hand
labels:
  - value: on time
    score: 1
  - value: late
    score: 0
---
On time means within five minutes.
```

When you draw the written folder again with `superglass new --from-open-factory`, a skill, an
automation, a scorer and a benchmark come back with their names and their lines. The description and
the prompt of a skill, the triggers, the prompt, the labels and the rubric are read in their files
after that.

## What is read

- `factory.yaml` at the top of the folder
- `workers/<name>/worker.md`
- `automations/<name>/automation.md`
- `runners/<name>.yaml` and `webhooks/<name>.yaml`
- `scorers/<name>/scorer.md`
- `benchmarks/<name>/suite.yaml` and `benchmarks/<name>/tasks/<task>.yaml`
- every file under `stages`, under `skills/<skill>` and under `workers/<name>/skills/<skill>`

The command opens these files and no other, and enters no folder but those on the way to them.
`--leave-out <path>` keeps one of these files from being opened,
for example `--leave-out skills/ticket-reply/scripts/draft-reply`. `factory.yaml` cannot be left out.

## Which YAML is read

The `.yaml` files, and the settings between the two `---` lines at the top of `worker.md`, `automation.md` and
`scorer.md`, are read as YAML by a reader of Superglass's own. It reads keys with their values, lists, texts
on one line (plain, or in single or double quotation marks), block texts after `|`, `|-`, `>` and `>-`, a
list in brackets on one line, `[]`, `{}` and comments. A `worker.md`, `automation.md` or `scorer.md` that does
not begin with a `---` line is read as its text alone, with no settings. Every other file is opened and its
bytes are counted, whatever they are: nothing in it is read as YAML.

Of the files that are read as YAML or as settings with a text, one that uses another form is not read. Nor
is one that is not text in UTF-8, one that holds a list or a single text where keys with values are
expected, or one whose settings are never closed by a second `---` line. The forms that are not read
include an anchor, an alias, a tag, a merge key, a second document, braces with content, a text that goes
on over several lines without `|` or `>`, a tab that indents a line, a key in quotation marks, `|+` and
`|2`. YAML of more than 20,000 lines, 32 levels or 100,000 values is not read either. Nor is a file in
which a key is written twice at one level: the spec says that such keys must be rejected.

Such a file is passed by. So is a file of the list above that cannot be opened, is a link, has more than one
name (a hard link) or is past a bound, and a folder on the way to one that cannot be entered. The answer
names it under "Not read:" with the reason, says the rest of the folder, and the command ends with exit
code 4:

```
Not read: 1 file whose content could not be read:
  runners/box.yaml, line 3: this file uses an anchor (&name). Superglass does not read that form of YAML yet.
The keys of this 1 file were checked against version 0.1 of the Open Factory Spec: this check found nothing to refuse. It looks at a part of what the spec asks, so the spec may still refuse this folder.
Nothing was made: --dry-run reads the folder and writes nothing.
Exit code 4: 1 file that the spec names could not be read. Correct it, or leave it out with --leave-out <path>.
```

The two lines above "Not read:" then speak only of what was read: "no worker that was read has workerRole
foreman" where a worker could not be read and no other worker is the foreman, and what kind was not read,
such as "1 worker not read". The first five such files are named and the rest are counted ("and 2 more");
`--json` names them all. A worker's file is named first, then a file under `stages`. Where the file is
`factory.yaml`, the folder is refused.

What is never read is named or counted under "Not read:" and does not change the exit code: a file or a
folder that the spec does not name, a name that begins with a dot or is not text in UTF-8, and a file that
you left out.

## The answer of --json

`{ folder, files, bytes, factory, holds, notWhole, notRead, unreadable, made }`, and with `--dry-run` also
`spec` and `acrossFiles`. Where a diagram was made, the answer also has what `new` answers for every diagram ([cli.md](cli.md)), `stays`, `linesLeft`, `kept` and `notKept`:

- `files`: each file that was read, as `{ path, bytes }`, with `program: true` where the file's permissions
  let it be run. The `bytes` beside `files` is the sum of their sizes.
- `factory`: `{ name, schemaVersion, blueprint, stages, stagesInside, gates, transitions, foremen }`. `name`
  and `schemaVersion` are `null` where `factory.yaml` has none. A value of more than 200 characters is cut
  after 200 and ends with `…`. `blueprint` is `false` where `factory.yaml` has no blueprint. `stages` counts
  every stage, `stagesInside` those that stand inside another stage. `foremen` names each worker that was read
  whose `workerRole` is `foreman`.
- `holds`: `{ workers, automations, runners, webhooks, skills, scorers, benchmarks, stageFiles }`. Each is a
  list of names. A name is the name of the folder or of the file (`workers/coder/worker.md` is `coder`), not a
  `name` written in the file. A skill is named by the path of its folder. Only what was read is listed: a
  file under `notRead` is not in `holds`. `stageFiles` is the count of the files under `stages`.
- `notWhole`: the lists of `holds` that miss something that could not be read; all eight where the folder has
  more than 10,000 names. It is empty where the exit code is 0.
- `notRead`: what was not read, for each reason as `{ why, count, paths }`. `why` is `notPartOfTheSpec`,
  `leftOut`, `dot`, `link`, `tooMany`, `tooLarge`, `tooMuch`, `tooDeep`, `longPath`, `notAFile`, `unseen`,
  `unlisted`, `unopened`, `severalNames`, `unread` or `notLookedAt`: the line "Not read:" says each in words,
  and [SECURITY.md](../SECURITY.md) has the bounds. `paths` has the first five, or fewer: a name that is not
  text in UTF-8 has no path. `count` is `null` for the names after the first 10,000, which are not counted.
- `unreadable`: each file or folder that could not be read, as `{ path, line, reason }`. `reason` is a
  sentence; `line` is `null` where the reason is not of one line. A path is cut as a value of `factory` is.
- `spec`: with `--dry-run`, what version 0.1 of the spec refuses in the keys of the files, as
  `{ version, files, found, partial, things }`. `version` is `"0.1"`, `files` is how many files were checked
  and `found` is how many things were found. `partial` is always `true`: the check looks at a part of what the
  spec asks, so `found: 0` does not say that the spec takes the folder. `things` has the first 1,000, each as
  `{ file, keys, line, kind, sentence }`. `keys` are the keys from the top of the file down to the key
  itself; an item of a list is its number, counted from one. `line` is `null` for a key that is missing at
  the top of a file. `kind` is `unknownKey`, `missingKey` or `otherValue`. A key is cut as a value of
  `factory` is. The keys of one thing are 200 characters together at the most: where they are longer, the
  keys nearest the top are left out and `keysLeftOut` counts them.
- `acrossFiles`: with `--dry-run`, what the spec asks for that the folder does not meet, as `{ found, things }`.
  `found` is how many things were found: `found: 0` does not say that the spec takes the folder. `things`
  has the first 1,000, each as `{ file, line, kind, sentence }`. `kind` is `workerNotThere`, `runnerNotThere`,
  `wayOnToNoStage`, `endNotReached`, `noRubric`, `blueprintWorkerNotForeman`, `spawnableByWithBlueprint`,
  `stageNotThere`, `stageWithNoBlueprint`, `taskNotThere`, `taskListedTwice` or `taskNotListed`. `line` is
  `null` for `noRubric` and `taskNotListed`, which are of the whole file. The name that a file gives stands
  in `sentence`, 60 characters of it at the most.
- `made`: `true` where a diagram was made, else `false`.
- `stays`: `{ prompts, rubrics, conditions, inputsAndOutputs, descriptions, setupCommands, skills }`: how
  many of each stay in the folder and are not drawn.
- `linesLeft`: `{ inside, missing }`: the lines that are not drawn because they would end at a stage inside
  another stage, or at something that is not in the folder.
- `kept`: how many files of the folder the drawing keeps; `notKept`: the paths of the files that were read
  and are not kept.

## Exit codes

| Exit code | Means |
| --- | --- |
| 0 | the folder was drawn; with `--dry-run`, every file that the spec names was read, or left out with `--leave-out`. A name that begins with a dot or is not text in UTF-8 is never read and is only counted. What the spec refuses in the keys of the files, and what it asks for that the folder does not meet, change no exit code |
| 1 | failed: the command cannot come back to the folder that it was started in (run it from another folder), or that folder was moved or replaced meanwhile (run it again) |
| 2 | the options do not go together |
| 3 | there is no such folder |
| 4 | refused, with no answer: `<folder>` cannot be read, or its `factory.yaml` is missing or cannot be read, and one line says why; a path after `--leave-out` names no file that is read; the folder needs more than 500 shapes or 600 lines; or the diagram cannot be made (an id that is taken, a file that exists). Also, with the answer printed and nothing made, where a file or a folder that the spec names could not be read, or the folder has more than 10,000 names: the answer says which |
