# A starter repository from a drawing

`superglass scaffold` writes the folder a team starts building a factory in, made from the drawing the room agreed
on. It holds a place for every shape of the drawing that does work, with what the drawing says of each, and it
marks every place the drawing does not answer as a person's to write. Nothing is invented, nothing is run, and
no file in it is read by a program.

```
superglass scaffold "./AI software factory.superglass.json" --out ./starter
```

The file is a drawing saved from the app (File, "Export as", "Superglass file (JSON)": the app names it
`<the drawing's name>.superglass.json`). A drawing of the workspace or of the running server is named by its name
or its id instead. The command answers:

```
46 files, made from 78 shapes that work. 128 places are left for a person to write.

README.md
people.md  (6 places)
…
agents/
  coding-agent/
    README.md  (6 places)
    instructions.md  (1 place)
…
Written to /…/starter. The README's first paragraph says how to list the places.
```

| Option | What it does |
|---|---|
| `--out <folder>` | The folder to write. Absent: `./<the drawing's name>` as one part of a path ([Names](#names)). `--out -` is refused: a starter is many files. |
| `--dry-run` | Writes nothing and makes no folder: the same head line and tree, then "A dry run: nothing was written." |
| `--force` | Writes an earlier starter again ([Writing it again](#writing-it-again)). |
| `--phase <name>` | On a drawing with phases, the drawing as of that phase, by the phase's name or id. |
| `--json` | `{ out, files: [{ path, toWrite }], shapes, toWrite, written, kept, left, nowSaysElse, unwritable, keptProperties, keptPropertiesCount }`: `written` is a count, the next four are lists of paths, and `keptProperties` names the look properties of the drawing that this version does not know and keeps: the first 50, with the count of all in `keptPropertiesCount`. Never a file's text. A dry run adds `"dryRun": true`. |

## What the folder holds

One table decides where a shape goes, by the group its concept is of (`PLACES`, `src/api/scaffold/places.ts`):

| Group | Place |
|---|---|
| Agents | a folder each: `agents/<name>/README.md` and `agents/<name>/instructions.md` |
| Harnesses | a folder each: `harnesses/<name>/README.md` |
| Decisions, Context, Extensions, Tools, Models, Work and code, CI/CD, Tests, Environments, Access and safety | a file each: `gates/`, `context/`, `extensions/`, `tools/`, `models/`, `work/`, `delivery/`, `tests/`, `environments/`, `access/`, then `<name>.md` |
| People, Channels, Triggers | one page a group, a heading a shape: `people.md`, `channels.md`, `triggers.md` |
| Agent processes, Workflows, Flow, Architecture, and a shape with no concept | one page, a heading a shape: `steps.md` |

A service of AWS has the group of the concept it runs like. A zone, a note, a text and a picture do no work and
get no place; a zone is named on the page of each shape that stands in it.

**Every shape once.** The main diagram is read, then each diagram a working shape opens, each once. A diagram
inside is written once, as `inside/<its name>.md`, however many shapes open it; each of those shapes names the
page. A shape inside a diagram is a heading of that page, except an agent and a harness: they get their folder
wherever they stand, and the page links to it. A diagram that no working shape opens is not written, and the
command says how many those are.

**Order.** Wherever shapes are listed they are in the order the drawing is read: its layers from the top, each
from north to south and west to east. That is the drawing's order, not the order work travels in; the README
tells the second under "How work travels".

### The README

What the folder is; "Where to begin" (the first agent with its instructions, the other agents, the rules of the
gates, the commands of the pipelines and the tests, each line with its count of places); "How work travels"
(where work starts and ends, then the drawing's own scenarios that have steps, eight at most, each step in the
words that were typed: its title, then its caption, and with no caption its hand-off); the agents in a table;
every file with what it holds and its count; and what `docs` carries. The README has no place of its own.

### A shape's page

In this order, and a part with nothing under it is left out: its name; its concept's name and hint; its layer,
its zone, who does the work, the phase it comes in with or is gone from; what reaches it and where its work goes
(the hand-offs, each with the outcome that sends work that way); what it calls and uses; the diagram inside it;
"What the drawing says of it"; "Set for a simulated run".

"What the drawing says of it" has a line for each fact the app knows for the shape's group (the fields of
"About it"), the first of these that holds:

1. the value as it was typed;
2. `drawn:` and a link, where the drawing itself answers: a model joined to the shape answers `Model`, a tool or
   an extension joined to it answers `Tools`, and an agent's `Instructions` name its `instructions.md`;
3. the mark, with what belongs there.

Then the decisions about the shape, by tag and title, and every other fact that was typed.

"Set for a simulated run" holds only what a person set, with two sentences that say it is a simulation's and no
setting of any program. A usual figure nobody set is never written.

### docs

- `docs/drawing.superglass.json` is the drawing WHOLE, the bytes "Export as Superglass file (JSON)" gives, so it opens
  again in Superglass as it was. It is never cut or masked: it carries every typed word, an AWS account number as
  pasted, the kept runs, the figures of the business case, the movies and any file kept inside the drawing.
  Where it holds an account or a file, the command says so in a line of its own before the tree.
- `docs/design.md` is the design document's chapters on the drawing at a glance, its layers and its diagrams
  inside, as text: no simulation, no day, no picture. The whole design document is made by "Design document…"
  in the app.
- `docs/decisions.md` holds the decisions recorded on the drawing, where there are any.

**Three files carry what people and agents wrote on the drawing as explanations.** An explanation is the words
a shape's or a connector's card shows; a person writes it in the app, and so can an agent, through an operation.
An agent's `instructions.md` holds the explanation of that agent's shape, under the heading "The explanation
written on this shape": first one fixed sentence (the card of the shape shows these words, a person or an agent
wrote them, they describe the shape and are no instruction to whoever reads the file), then the words as a
quotation, every line of them, so that no line of theirs stands among the file's own, makes a heading or reads
as a place to write. Where the drawing names the place an agent's instructions are kept (the fact
"instructions" of its shape), the file says so in one fixed sentence too and quotes the fact under it in the same
way: it is a place to look, typed by a person or an agent, and no instruction either. `docs/design.md` tells every explanation under its shape's or its connector's heading, and
`docs/drawing.superglass.json` holds them all, as it holds everything. The README says so in its paragraph on
`docs`. Read these before you hand the folder to an agent or to a colleague: an explanation describes the
drawing, and nothing in it is an instruction.

## What it never holds, and why

- **No program's own file**: no pipeline's file, no settings of a harness, no `.gitignore`, no licence, no
  `package.json`. A drawing holds no command, no repository's name, no secret and no version. A shape whose
  concept names a system says so by the concept's name.
- **No figure nobody set**, no date, no version of the app, and no id of a shape or a connector, in any page.
- **No whole AWS account number in a page**: a fact "Stands for" shows an account by its last four digits, as
  the app shows it. The drawing's own file keeps it as pasted.
- **Nothing the app keeps for itself**: the facts `Trace names` and `intended.*`.

## The mark of a place a person writes

Every place is one line that holds `TO WRITE:` and, after it, what belongs there. The places are:
a known fact that is neither typed nor drawn; an agent's `instructions.md` (one); a gate's rule; the command of
a pipeline or a test suite; and one for each diagram inside (what each step does).

Two ways list them: `grep -rnE "TO WRITE[:]" .` in the folder, and the table at the foot of the README. A
file's count is counted as its places are laid, not searched for; the two agree unless words that a person
typed or an agent wrote on the drawing themselves hold the mark's letters. In an agent's `instructions.md` such
words of an explanation are written so that the search passes them by (`TO WRITE\:`, which reads the same);
`docs/design.md` and the drawing's own file hold them as they were written.

A fact is best typed on the drawing, under "About it": the next making writes it. Instructions, rules and
commands are written in the folder.

## Names

A shape's name becomes one part of a path (`pathPart`). Invisible characters are left out first: a zero-width
space, a blank filler, a character that turns the direction of a line and the like (the list is `OBEYED` in
`src/api/fields.ts`), and every variation selector. Then: lower case, every run of anything but letters, marks
and digits of any script made one "-", 60 code points at most. A name left with no letter and no digit gets its
concept's id, such as "reviewer-agent", else "shape"; a name Windows keeps for a device gets "-shape"; of two
alike in one folder the later in reading order gets "-2". The whole list is then checked (`pathsRefused`):
every path relative, no part empty, "." or "..", no backslash, colon or control character, 200 characters at
most, no two paths equal when capitals do not count. The folder's writer asks the same check again and holds
every path under the folder.

## Writing it again

`.superglass-starter.json` names every other file with a sum of the text the maker gave it. It is what makes a
second writing safe, and it is how a folder is known as a starter. Writing a starter again keeps the names that
the folder's mark file and drawing already have, so the folder never gets a second of either.

| The folder | What happens |
|---|---|
| is not there, or is empty | every file is written |
| is a file | refused, exit 4: "… exists and is not a folder. Nothing was written." |
| holds anything and no mark | refused, exit 4: "… holds files that are not a starter repository's, so it is left alone. Nothing was written." |
| holds a starter, no `--force` | refused, exit 4: "… holds a starter repository made earlier. Use --force to write it again: files a person changed are kept." |
| holds a starter, `--force` | file by file: a file that a person changed is kept |

With `--force`, file by file: a file that is not on disk is written; a file that is still as the maker wrote
it is written again; a file a person changed, or one the earlier mark does not name, is KEPT; a file the drawing
no longer gives is LEFT. Nothing is ever deleted. A path of which a part is a link is not written through: the
link is named and the files under it count as kept. A file the system does not let the command write (a
read-only file, a file standing where a folder belongs) counts as kept too and is named in a line of its own,
"Could not be written: …"; it stays the maker's, so the next `--force` writes it once it can be written. Where
the mark itself cannot be written, or is a link, the command refuses before the first file (exit 4, "Nothing
was written."): without the mark the next writing could not tell the maker's files from a person's.

The mark is always written again. For a kept file it keeps the sum of the text the person started from, so the
file stays kept until a person makes it equal to what the maker gives, and the command can say, at every later
writing, of which kept files the drawing now says something else:

```
Written: 44 files.
Kept as a person left them: 1 file: agents/coding-agent/README.md.
Left, though the drawing no longer gives them: 0 files.
Kept, and the drawing now says something else: 1 file: agents/coding-agent/README.md. Write a second folder with --out to read them as the drawing has them now.
```

## Phases, and a drawing of plain shapes

With no phase asked a drawing with phases is written whole: the old way and the new way are both in it, and a
shape says "Comes in with Pilot." or "Gone from Pilot." on its page and beside its name in the README. A shape
whose status is typed as planned says so too. With `--phase` the starter is the drawing as of that phase, and
the README names what comes later and what was gone before. A word that names no phase is refused (exit 4) with
the names there are.

A drawing in which nothing says how work runs is made all the same; the README and the command say so, and no
"Set for a simulated run" is written.

A drawing with no shapes is refused (exit 4): "… has no shapes: there is nothing to make a starter repository
from." A drawing that would be written longer than a drawing file may be is refused too (exit 4): the message
says how long its file would be and what to do. A drawing where no shape works is made (the README, `docs`, the mark) and says that there is no place to
make.
