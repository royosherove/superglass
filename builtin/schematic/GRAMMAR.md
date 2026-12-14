# Schematic: a technical line set

Every concept is an outlined frame with one line symbol in it, as on a drawing-office sheet. Four answers make
a picture, and each has one channel of its own:

| Channel | Says | Comes from |
|---|---|---|
| **Frame** (the outline) | what the thing is | the catalogue's kind, else the family (`KIND_FRAME`, `FAMILY`, `FRAME_OF`) |
| **Pen** (the line's colour, and its plate) | who does the work | the family, with a written list of exceptions (`FAMILY`, `WHO_OF`) |
| **Line** (solid or dashed) | how long it lives | a written list (`TRANSIENT`) |
| **Sign** (the symbol inside) | which one it is | `scripts/themes/glyphs.json`, shared by every generated set; this set's own rules where it draws another (`KINDS`, `NEVER_DRAWN`, `SIGNS_BY_RULE`) |

Made by `scripts/themes/schematic.mjs` into `builtin/schematic/iconSet/` (196 files, 183 KB; no two files are the same,
and 194 pictures differ by frame, pen, line or sign); no file is drawn by hand. A new concept needs a line in
glyphs.json and nothing in the generator, unless one of the checks below stops the run and says which rule its
sign breaks.

## The picture, back to front
1. **Block**: the frame's outline grown 1.9 units, filled with the pen: unseen in plan, the walls in 3D. `data-raise="0"`.
2. **Plate**: the frame, filled with the plate tint and stroked with the pen. `data-role="body"`, `data-raise="1"`.
3. **Parts**, on one frame only (the two lugs of a component): plate tint, pen line, `data-raise="2"`.
4. **Rules**, where the frame has them (title rule, turned corner, a node's faces, the rim of a drum, the mouth of a pipe): pen, no fill.
5. **Sign**: one path, ink, no fill.

## Line
One weight for everything: **4 units**, round caps and joins (1.6 px at 40% zoom). The frame's centre line
stands 2 units inside the footprint, so the line's outer edge is the footprint's edge. Two corners: a plain
corner has radius **4**; a corner made by a cut, a fold or the edge of a solid (a chip's corners, a turned
corner, every corner of a node, a lug, a callout's point) is sharp, radius **1**. A radius that is the frame
itself is its own (callout 10, shield 16, a person's shoulders).

## Frames: what the thing is
16 of them, each a symbol an engineer has seen, none made up for one concept. 13 are a trade's own
(flow chart, UML, C4, schematic). 3 are this set's use of a plain shape and are learned once: the hexagon (an agent), the stadium (the flow chart's start and end; here a step under way), the chip.

| Frame | Is | Who gets it | Stands |
|---|---|---|---|
| upright hexagon | an agent | Agents, `agent` | 24 |
| person: a head on rounded shoulders, one outline (C4's person) | a person | People | 24 |
| stadium, 3 wide to 2 deep | a step of work | Agent processes, Workflows (4 of 5), Flow (4 of 7) | 16 |
| signal: flat back, pointed front (a schematic's port) | a trigger | Triggers (17 of 18) | 8 |
| diamond (the flow chart's decision) | a gate: it decides, or lets a change through or stops it (a decision, a suite of tests) | Decisions, Tests (11 of 12), `join`, `decision` | 16 |
| callout, its corner drawn down | a channel: where something is said | Channels (10 of 14) | 16 |
| window: box with a title rule | a screen people open and work in: a harness in the model's pen, an app in the plain one | Harnesses, `review-app`, `app`, `agent-console` | 24 |
| chip: box with four cut corners | a model | Models, `model` | 24 |
| component: box with two lugs (UML) | an extension | Extensions (9 of 10) | 16 |
| sheet with a turned corner | a document, a piece of work | Context (5 of 9), Work and code (6 of 13), `release`, `secret`, `audit-log`, `result` | 8 |
| chevron | a stage of a pipeline | CI/CD (9 of 18) | 16 |
| shield | a safeguard | Access and safety (5 of 8) | 24 |
| box | a system: software that runs somewhere | Tools (1 of 2), Architecture (6 of 11), `source-control`, `github`, `gitlab`, `azure-devops`, `repo`, `task-board`, `cicd-system`, `github-actions`, `gitlab-ci`, `jenkins`, `azure-pipelines`, `codepipeline`, `monitoring`, `service-twin` | 24 |
| node: box with its top and side showing (UML deployment) | an environment: where software runs | Environments (6 of 7) | 16 |
| drum | a store | `short-term-memory`, `long-term-memory`, `rag-db`, `context-graph`, `skill-registry`, `artifact-registry`, `checkpoint`, `credential-vault`, `database`, `cache`, `storage` | 32 |
| pipe: the drum laid along the flow | a queue | `inbox`, `event-stream`, `merge-queue`, `work-queue`, `queue` | 32 |

**The rule, in this order.** (1) An exception written in `FRAME_OF`. (2) The catalogue's kind where it says what
the thing is: cylinder a drum, pipe a pipe, diamond a diamond, person and actor a person, note and parallelogram a sheet.
(3) The family's frame for that kind, where the family has one (`kinds`: in Channels a box is a window).
(4) The family's frame. The same rule serves all 19 families.

**The exceptions** (18), made by four rules. The plain member of a doer's family is that doer wherever it is
filed. In CI/CD and in Work and code only a stage of the line or a piece of work has the family's frame; the
system that runs the line, watches it or keeps the work is a box (a watcher that starts a run, as `listener` and
`monitor` do, is a trigger and keeps its family's signal). What holds state is a drum. And a thing filed in a
family for what it is used with, not for what it is, has the frame of what it is.

| Concept | Frame | Why |
|---|---|---|
| `agent` | hexagon | an agent is a hexagon in any family (Flow files it as a cloud) |
| `model` | chip | a model is a chip in any family (Architecture files it as a cloud) |
| `cicd-system` | box | a system that runs the line or watches it, not a stage of it |
| `github-actions` | box | a system that runs the line or watches it, not a stage of it |
| `gitlab-ci` | box | a system that runs the line or watches it, not a stage of it |
| `jenkins` | box | a system that runs the line or watches it, not a stage of it |
| `azure-pipelines` | box | a system that runs the line or watches it, not a stage of it |
| `codepipeline` | box | a system that runs the line or watches it, not a stage of it |
| `monitoring` | box | a system that runs the line or watches it, not a stage of it |
| `source-control` | box | where work is kept, not a piece of work |
| `github` | box | where work is kept, not a piece of work |
| `gitlab` | box | where work is kept, not a piece of work |
| `azure-devops` | box | where work is kept, not a piece of work |
| `repo` | box | where work is kept, not a piece of work |
| `task-board` | box | where work is kept, not a piece of work |
| `audit-log` | sheet | a record that is read, not a safeguard |
| `storage` | drum | object or file storage holds state: a store is a drum in any family (the catalogue draws this one as a box) |
| `service-twin` | box | a stand-in for an outside service, to test against: a system, not a suite of tests (the catalogue draws it as a cloud) |

## Pen: who does the work
3 pens and one alarm. A reader learns them once: where is the model, where are the people.

| Pen | Line | Plate | Means | Concepts | By family | By concept (`WHO_OF`) |
|---|---|---|---|---|---|---|
| slate | `#788496` | `#ecf0f7` | plain code does it | 125 | every other family | llm-gateway |
| green | `#048254` | `#cff2de` | a model or an agent does it | 52 | Agents, Agent processes, Harnesses, Models | agent-step, custom-agent, agent, model, decision-model, evaluator, agent-handoff |
| orchid | `#a94dc3` | `#ebd8f1` | a person does it | 15 | People | approval-gate, human-step, manual-run, chat-message, incoming-email, kill-switch |
| red | `#cb3904` | `#fed7bd` | something is wrong | 3 | none | failed-build, alarm, production-issue |

One picture is not made by these rules: Claude Platform is the picture of Claude Code with the line of its window in the colour of its own shape.

**One rule for the exceptions:** a step, a gate, a trigger or a safeguard takes the pen of who does it, decides
it, fires it or works it. So `incoming-email` is a person's as `chat-message` is (someone writes it), `kill-switch`
is a person's (the catalogue: "a way for a person to stop" the line) and `llm-gateway` is plain code (routing,
keys, quotas and logging in front of the models). **Red is for a fault and nothing else**: `rollback`, the remedy,
is plain code again. Nothing else is green, so green is the one mark for "a model works here". No pen is a
brand's colour.

- **Line**: the pens step in lightness (OKLCH 0.61 slate, 0.585 orchid, 0.56 red, 0.535 green): the plainest pen is the
  lightest and recedes. On its plate 3.3 to 4.0 : 1, on paper 3.5 to 4.7, on the navy 3.1 to 4.1.
  The generator fails under 3 : 1 on any of the three.
- **Plate**: the pen's hue, stepping down from the plainest: lightness 0.955 slate, 0.93 green, 0.905 orchid.
  The alarm's is the one plate that is not pale (0.905, chroma 0.09, turned towards orange), so a fault and a
  person are not one pink at a squint. The plate is opaque, so the drawing carries its own sheet onto any
  stage. It is the body: a shape's fill colour recolours the plate, never the line.
- **Ink** (sign): `#10233f`, the navy of the stage, 11.7 : 1 or more on every plate (the generator fails under 7).
- **For a reader who does not tell red from green**, and in grey: the nearest two pens are 14.9 apart
  (OKLab x 100) with full colour vision (slate ~ green), 9.4 with deuteranopia (slate ~ orchid) and 9.7 with
  protanopia (slate ~ green), simulated after Machado, Oliveira and Fernandes; another simulation gives a little
  less, so read these as about 9. Any two pens differ by 0.025 of lightness or more and the nearest two
  plates are 5.4 apart, so a grey print keeps an order (the plate says it more plainly than the line).
  The generator fails under 14, under 9, under 0.02 and under 5. The person's pen is orchid (hue 318), not rose
  (350), which a deuteranope sees as the slate (2.2 apart). It goes no further towards
  violet, where it would gain one more unit, because pink is a person and violet a model in the two sets that
  ship beside this one (Notation's and Slate's colours): one colour, one meaning across the sets. The pen is
  seldom alone in saying who works: a person is also the bust, an agent the hexagon, a model the chip. It is
  alone for the 15 other concepts of `WHO_OF` (a step, a gate, a trigger, a safeguard), and there the plate's
  lightness says it a second time.

## Line: how long it lives
A frame is **dashed** when the thing lives for one run and is then gone, and it stands one step (8) lower:
`ephemeral-agent`, `agent-session`, `short-term-memory`, `preview-environment`. The outline and the frame's rules are dashed alike (they are the same line
of the same thing): dashes 16 and gaps 10, middle to middle, evened out along each line so none is cut short;
with the round ends that is 20 of line and 6 of plate, about a quarter of the edge bare. The plate keeps its full
edge under the dashes, so on the navy the silhouette stays whole and the plate shows between them: that is
meant. A sign is never dashed, and a dash means nothing else. The catalogue has no field for this: the list is
in the generator (`TRANSIENT`), with the catalogue's own words as the reason.

## Sign and name
One lucide icon per concept, 4-unit line, centred on the frame's free face (below a title rule, behind a
signal's point, under a drum's rim, clear of a turned corner, on a person's body). It says what the concept is,
never whose product it is. The name is always under the picture (no `data-label`); nothing is written on the
plate.

**Size.** The sign is **52 units square**. Where 52 would be under 40% of the picture's longer side, it
is 64 or 72: the smallest step that reaches that share for which the frame has room (the step's whole square
8 units clear of every line of the frame). Today 161 signs are 52, 30 signs are 64, 4 signs are 72; the larger ones:
- 64: 16 150 x 106 windows, 13 136 x 90 stadiums, `human-in-the-loop`
- 72: 4 184 x 104 nodes

The line stays 4 at every size. At 32 px on the longer side (the rail, the pick list) a sign is then 13.0 px
or more, except where the frame has no room for a larger step: the 176 x 72 pipe (`merge-queue`: 9.5 px), the 170 x 72 chevrons (`ci-pipeline`, `cd-pipeline`: 9.8 px), the 184 x 104 nodes (`dev-environment`, `preview-environment`, `staging`, `production`: 12.5 px), the 140 x 80 nodes (`computer`, `local-computer`: 11.9 px), the 150 x 72 pipes (`work-queue`, `queue`: 11.1 px).

**Weight.** The sign's line covers between 8.9% and 38.5% of its square; today 9.0% to 37.2%.
A lighter sign looks unfinished in its frame, a heavier one clots at 40%. A dense sign drawn at a larger step
opens up, since the line stays 4.

**Room.** The middle of the sign's line stays 10 units from the middle of any line of its frame (a line and a
half of plate between them); today the nearest is 10.4.

**Which sign.** The shared table's, except for 54 of the 195 concepts, each by a rule of the generator.

**Products of one kind carry signs of one family** (`KINDS`). The 16 harnesses are one green window and the 6
CI/CD systems one box, so there the sign is all that parts them. It says the kind (something typed, something
of an editor), never whose product it is; the name under the picture says which product; and each product has
a sign of its own, so two of a kind side by side are still two pictures. Every harness has a kind, and a
product whose sign is not of its kind's family is refused. (The four kinds of harness are the four Notation
has.)

| Kind | Its signs are | Products and their signs |
|---|---|---|
| a command line | something typed: a prompt, a key, code | `terminal-agent` square-terminal, `kiro-cli` text-cursor-input, `claude-code` braces, `codex-cli` file-terminal, `deepseek-harness` arrow-right-to-line, `gemini-cli` keyboard, `opencode` code-xml |
| an editor | something of an editor: the pen, the caret, the folder of code and its tree, an add-on | `ide` folder-open, `kiro-ide` pen-line, `cursor` text-cursor, `vscode-copilot` puzzle, `windsurf` folder-tree |
| a desktop assistant | the balloon: the app you talk to | `claude-desktop` messages-square, `chatgpt-desktop` message-circle |
| a hosted session | where it runs: the web, the cloud | `kiro-web` globe, `cloud-session` cloud |
| a CI/CD system | something of a pipeline run: its loop, the event that starts it, its stages, its route, the build | `cicd-system` refresh-cw, `github-actions` zap, `gitlab-ci` workflow, `jenkins` hammer, `azure-pipelines` milestone, `codepipeline` route |
| a code host | the folder the code is kept in, or one of git's own signs | `source-control` folder-git-2, `github` git-fork, `gitlab` git-branch, `azure-devops` git-graph |

One pair is one picture on purpose, in two sizes (`SAME_THING`): `llm-inference` and `model` (Architecture's Model is the Models family's LLM inference: a hosted model, filed twice; 100 x 100 and 96 x 96, as their tiles are).

**One mark for each doer** (`NEVER_DRAWN`, 7 signs): a robot's head is a face and a brain is anatomy standing for
AI. An agent is this set's own hexagon, drawn small; a model is the chip, drawn small (`cpu`); a person is `user`.
- `bot` is drawn as `hexagon`: a robot's head is a face: an agent is this set's own hexagon, drawn small (`agent-step`, `custom-agent`, `agent`).
- `bot-message-square` is drawn as `hexagon`: a robot's head in a balloon: the callout is the balloon, the hexagon the agent people reach through it (`telegram`).
- `brain-circuit` is drawn as `cpu`: anatomy standing for AI: a model is this set's own chip, drawn small (`llm-inference`, `decision-model`, `model`).
The plain member of a doer's family carries that mark, which is its own frame drawn small (`PLAIN`: `agent` hexagon, `model` cpu, `llm-inference` cpu, `person` user).

**The lines of `SIGNS_BY_RULE`** (47), under the rule that refuses the table's sign; each has its reason beside it in the
generator, and `--table` shows each sign next to the table's.
- The frame is the sign already (`FRAME_IS`): the sign is then what is in it, what it holds or what it is for: `domain-owner` signature, `factory-engineer` sliders-horizontal, `access-policy` list-checks, `rag-db` search, `database` table-2, `audit-log` search, `web-chat` text-cursor-input, `conversation` list, `app` file-pen-line, `agent-console` layout-dashboard, `ide` folder-open, `claude-desktop` messages-square, `chatgpt-desktop` message-circle, `inference-endpoint` container, `file-context` notebook-text, `artifact-registry` package, `credential-vault` key-round, `skill-registry` graduation-cap.
- Two concepts would be one picture (a sign is used once in a frame): `storage` archive, `cache` zap, `jenkins` hammer.
- No sign of its kind's family (`KINDS`): `azure-devops` git-graph.
- Too light or too heavy a sign (`SIGN_WEIGHT`), or too near its frame (`GLYPH_CLEAR`): `terminal-agent` square-terminal, `dev-environment` square-terminal, `deepseek-harness` arrow-right-to-line, `swarm` copy, `decision` route, `spec` ruler, `join` git-merge.
- Too near another picture at a squint (`TOO_ALIKE`): `self-learning-loop` chart-line, `reviewer-agent` scan-eye, `voice` audio-waveform, `security-tests` crosshair, `windsurf` folder-tree.
- The agent's own outline beside the agent's mark (`LIKE_THE_AGENT`): `verifier-agent` search-check, `batch` square-stack.
- An object of another trade (`PROPS`): `hook` link-2, `listener` rss, `monitor` scan-search, `smoke-tests` activity, `unit-tests` focus, `staging` copy-check, `cd-pipeline` fast-forward, `production-issue` server-crash, `budget` wallet.
- A letter or a digit (`LETTERS`): `planning` list-tree, `lint` scan-text.

The rules in a line each: no balloon in a balloon, window or screen in a window, chip in a chip, sheet on a
sheet, person on a person, shield on a shield or store in a store; no fishing hook, ear, telescope, stethoscope,
microscope, flask, lorry, bank, scales or siren; no letter and no digit (a mark of notation, as # § / ! { }, is
a sign); in a frame where a concept carries the small hexagon, no sign that is a hexagon or a ring of its size.

## 3D
`data-height` is the frame's (table above) and says how long the thing stays: what passes through lies low
(8), a step of work or a part 16, what does the work or stands guard 24, what keeps things 32; a dashed thing
one step lower. 4 heights and their lowered steps, no other. The plate stands one step above the block, so
in the app the walls are the pen's colour and the top is the drawing; rules and sign lie on the plate.

## Footprint
The viewBox of the concept's picture in `tiles/`, turned towards the frame's own proportions by no more than
15% of a side (`FIT`), so the members of a frame are one shape in a few sizes; 132 of the 195 keep the tile's
footprint unchanged, and there are 46 footprints in all. Nothing is shallower than 72. A box, a sheet, a callout,
a signal, a shield and a node keep their tile's proportions; the others:
- a hexagon is 104 wide to 110 deep: 104 x 110 (8), 108 x 114 (1), 119 x 114 (1), 121 x 128 (1);
- a person 6 to 7: 96 x 112 (8), 120 x 140 (1);
- a step 3 to 2: 136 x 90 (13), 120 x 80 (8);
- a window 150 x 106: 150 x 106 (16), 115 x 106 (3);
- a chip is square: 100 x 100 (5), 113 x 96 (1), 88 x 88 (1), 96 x 96 (1);
- a component 11 to 9: 110 x 90 (8), 114 x 90 (1);
- a stage no wider than 124 to 72 deep: 124 x 72 (7), 170 x 72 (2);
- a drum 8 to 9 and at least 100 deep, for its rim, the sign and the room between them: 99 x 111 (2), 96 x 108 (2), 89 x 100 (2), 92 x 104 (1), 105 x 118 (1), 106 x 104 (1), 99 x 100 (1), 126 x 100 (1);
- a pipe 72 deep where the tile allows: 150 x 72 (2), 114 x 94 (1), 122 x 77 (1), 176 x 72 (1);
- a diamond 115 square, the one size every gate has (under that its slopes close on the sign; a suite of tests has a
  100-unit tile, which allows no more); where the tile is too shallow it keeps the tile's width: 115 x 115 (18), 120 x 92 (1).

A region (any zone) has no file: the app keeps it a region in every theme.

## What the generator refuses
It writes nothing when any of these fails, and writes the same bytes at every run:
- a pen under 3 : 1 on its plate, on paper or on the navy; the ink under 7 : 1 on a plate; two pens under 14
  apart, or under 9 for a reader without the green or the red cone; two pens under 0.02 of lightness apart;
  two plates under 5 apart;
- two concepts with the same sign in the same frame, whatever the pen, unless they are the one thing filed
  twice (`SAME_THING`);
- a harness with no kind; a product whose sign is not of its kind's family; a kind whose members come out in
  two frames (`KINDS`);
- two pictures under 0.45 apart at a squint (`scripts/themes/schematic-squint.mjs`): at 40% zoom two of one
  frame and one pen, at 32 px any two (`ALIKE` would name an allowed pair and is empty);
- a sign whose line comes within 10 units of a line of its frame, middle to middle, or reaches off the plate,
  measured on what the app's own parser and relief make of the sign;
- a sign lighter than 8.9% or heavier than 38.5% of its square;
- a sign that its frame already is (`FRAME_IS`), an object of another trade (`PROPS`), a letter or a digit
  (`LETTERS`), the agent's outline beside the agent's mark (`LIKE_THE_AGENT`);
- a line of `SIGNS_BY_RULE` that names the table's own sign, or a concept twice;
- a footprint more than 15% from its tile; a sign that does not load; a table naming a concept that is not one.

## Never
- A face, a mascot, a sparkle, an object drawn for charm or taken from another trade; a logo, a trademark, a
  brand's own colour. The one figure is the person's frame, the actor of an architecture diagram, and `user`,
  the same bust drawn small, is the person's mark.
- A second line weight, a gradient, a shadow, a solid colour fill on the plate; a dash that does not mean "one run".
- A second accent in one picture, a pen outside the four, a word, a letter, a digit or a badge in the picture.
- A frame invented for one concept, or a sign scaled to fit one: the size is the frame's, never the concept's.
- An outline that means another thing in a set that ships beside this one. The railed box (the flow chart's
  predefined process) is a product or a service in Notation: it is not drawn here, and a suite of tests is
  a gate, the diamond, as it is in Notation.

## Measured, and what is left
- **Told apart.** Every picture is drawn as the stage shows it at 40% and at 32 px on its longer side, on paper
  and on the navy, from the app's own parser and relief, blurred by 2 px, and given its nearest neighbour among
  all the others (OKLab x 100, mean over the cell; read the order, not the decimals;
  `node scripts/themes/schematic-squint.mjs` prints the same for any folder). 194 pictures for 195 concepts:
  the one pair above is left out.
  At 40%: least 0.47, median 0.78; the closest: developer ~ reviewer 0.47, review-app ~ app 0.50, filter ~ risk-router 0.50, skill ~ hook 0.52.
  At 32 px: least 0.45, median 0.97; the closest: deepseek-harness ~ opencode 0.45, ci-pipeline ~ cd-pipeline 0.47, reflection ~ context-compaction 0.47, kiro-cli ~ cloud-session 0.48.
- **Signs that are an object rather than a symbol**, and stay: `jenkins` hammer, `build` hammer, `dreaming` moon, `skill` graduation-cap, `skill-registry` graduation-cap, `evaluator` gavel, `approval-gate` stamp, `chief-of-staff` signpost-big, `contract-tests` handshake, `azure-pipelines` milestone.
  Each is the usual sign for its word; none has a better one that loads.
- **Placed by the grid, not by its ink.** A sign is centred by lucide's 24-unit grid, as lucide balances it
  (a play triangle sits right of its box's middle on purpose); the room it needs is kept by the 10-unit rule.
- **No sign is turned** to read along the flow: `split` and `git-fork` point up.
- `--table` prints one line per concept (frame, pen, line, sign and the table's sign where it differs, size,
  the sign's square and weight, how near it comes to its frame); `--near` prints the nearest pairs.

