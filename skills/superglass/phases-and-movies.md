# Phases, scenarios, stories, movies and decisions

What each of them is and what makes it.

## Phases, scenarios, stories and movies

- **Phases**: the drawing as it is today and as it will be. A drawing names its phases in order; a shape or a
  connector comes in with one (`phase`) and may be gone from a later one (`until`). `setPhase` makes or changes
  one and `removePhase` removes one (`superglass apply`, `apply_ops`). To show them: `superglass view <diagram>
  scenario <name> --view phases` / `show_scenario {id, view: "phases"}`; on a drawing with no phases the answer
  says how to add one. A picture or a file of one phase: `superglass screenshot <diagram> --phase <name>` /
  `screenshot_diagram` with `phase`.
- **A scenario**: a named run of the factory: the path of one piece of work (its lead) and everything it sends (its
  load). `superglass scenario <diagram> <name> --from <file>` / `set_scenario` writes it; `superglass run` /
  `run_scenario` runs it.
- **A story**: the steps of a scenario, each with its caption: one continuous path of one piece of work along
  existing connectors. It is written with its scenario; `--view story` / `view: "story"` shows it. A step may name the shapes that it brings onto the stage (`shows`); exported with `--what story --scenario <name> --format pptx`, such a story is a deck of its own that brings the drawing in step by step: each slide is one picture of the stage (2560 x 1440) with the step's caption on a band along the bottom, and a shape that no step names is on the stage from the first slide, so name every shape in a step.
- **A movie**: a film of a story along its camera marks: `setMovie` (below); `--view movie` / `view: "movie"` shows it.
- **A presentation**: the stage alone, with the interface hidden, which the person walks slide by slide with their own
  keys: a slide is a step of the story in AI factory, a saved view in Basic, a phase in the Phases view. Nothing is
  written for it: `superglass view <diagram> present` / `show_scenario {id, present: true}` starts it where the tab is,
  and the answer names the keys by which the person walks it.

Asked for phases, make phases, never a story with a step for each phase. A drawing brought in part by part is a story with `shows`; phases are for a drawing that changes over time.

## Movies

A movie is a film of a story with a camera you author: `setMovie` and `removeMovie` (apply_ops, `superglass apply`,
`POST …/ops`; every field: docs/api.md, "setMovie").

- **Make one**: `{ "op": "setMovie", "movie": "Launch film", "story": "<a story's name>", "make": "auto" }` (or `"run"` in place of `"story"`: a movie of that scenario's run): one
  camera mark a step, an opening on the whole diagram, an ending. The answer says its steps, its length and its
  camera marks.
- **Author it**: `"addMark": { "at": { "step": 4, "part": 0.5 }, "view": { "frame": ["Coding agent"], "viewpoint":
  "top" }, "then": "orbit" }`; `"setMark": { "mark": 5, … }`; `"removeMarks": [2]`. `at`: `"start"`, `"end"`, a
  step, or `{ "time": <seconds> }`. `view`: `"whole"`, `"step"`, shapes with a viewpoint, a camera `{ "position",
  "target" }`, or `{ "saved": "<a saved view>" }`. `way: "cut"`, `seconds`, `then`: `"orbit"` or `"follow"`. Also
  `name`, `opening`, `ending`, `shape` (`16:9`, `1:1`, `9:16`), `captions`, `mode`.
- **Read it back**: get_factory with `"only": "movies"` (`superglass factory <diagram> --only movies`): every camera
  mark by its number, its moment, the film's second, what it shows; what is too fast; what is not played. A
  camera mark that says `is on this view at <second>` is come to late (`arrives` in the data): look at that
  second, not at its own. In the whole answer a movie's line ends with what there is to look for:
  `; 2 ways in too fast; 1 camera mark not played`.
- **What is too fast** for the eye is said in the answer of the operation that made it, with how long would do:
  cure it (`seconds`, a later `part`, or `way: "cut"`) before you go on. Where it says
  `camera mark 8 follows at once and hurries it: give that one time first`, no length of this way's own would
  do: cure that camera mark.
- **Look at it**: screenshot_diagram with `"movie"` and `"second"` (`superglass screenshot <diagram> --movie <name>
  --second 12`) is one frame of the film, as its file has it; the second is needed (there is no default). Look
  at the seconds of your own camera marks.
- **The film**: export_diagram with `"what": "movie"` (`superglass export <diagram> --what movie --out film.mp4`):
  mp4, webm or gif. It takes about as long as the film lasts.

## Phases, decisions and the whole factory: the operations

`!` marks a required field. The rules of every batch: `shape-operations.md`, "Operations".

| `op` | Fields |
| --- | --- |
| `setPhase` | `name` (a new phase's name, or with `phase` its new name), `phase` (the id or the name of the one to change), `index` (its place in the order, 0 is the first; default: a new phase goes last), `about` (one sentence on what it is; `""` takes it off). A name that a phase has already finds that phase. The result gives its id (`p1`, `p2` …). A drawing has 12 phases at the most |
| `removePhase` | `phase`! (its id or its name), `into`: `before` \| `after`. Without `into` nothing is deleted: what came in with the phase comes in with the next one. With `into` the phase is merged into that neighbour, and what is then in no phase is deleted; the result names it |
| `setDecision` | `title` (what was decided, 140 characters at the most), `why`, `considered` (a list of eight at the most: an option in words, or `{what, why}`), `follows`, `state`: `decided` (default) \| `proposed` \| `replaced`, `replacedBy` (a tag, with `replaced`), `by`, `on` (a day as `2026-11-27`), `shapes` and `connectors` it is about (neither: the whole drawing); with `decision` (a tag as `"D2"`, or an id) that decision is changed: what is left out stays, `""` takes `why`, `follows`, `by` or `on` off, `[]` the options. A part that is too long or holds a mark that nobody sees is refused. The outline lists the decisions with their tags |
| `removeDecision` | `decision`! (its tag or its id); the number is not given again |
| `setFactory` | `office`: `{from, to, weekends}`, the hours of the day in which shapes with the hours `office` work; `cover`: `{for, by, intro}`, the first page of the design document (Prepared for and Prepared by, 80 characters at the most each; Introduction, 1,500): a part that is left out stays, `""` takes it off; one of the two is required |
| `markIntended` | No fields. Marks every finding under "To fix" that can be left as it is: each of its shapes, in every diagram, gets the fact `intended.<its code>` set to `yes` beside its other facts. It never marks a finding that will not run, one about a scenario, or an idea. The result gives `ids` (the shapes it wrote), `marked` (how many findings), `left` (the code and place of the first 12 that stay) and a sentence. Where nothing can be marked it changes nothing and says why |
