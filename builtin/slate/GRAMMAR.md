# Slate

One quiet slate tile, one white line sign, one band of colour. Every picture in `builtin/slate/iconSet/` is
written by `node scripts/themes/slate.mjs` from the catalogue (`src/model/defaults.ts`), the shared glyph table
(`scripts/themes/glyphs.json`) and a few short tables in the script; nothing is drawn by hand. The script's two
helpers are `scripts/themes/slate-glyph.mjs` (a lucide icon as one placed path, and what it measures) and
`scripts/themes/slate-measure.mjs` (colour distances, a glyph's ink, how alike two glyphs are at 40%). The
set's page, [README.md](README.md), says how many shapes this set draws with a picture of its own and how the
others are drawn (a zone has none: it looks the same in every set).

A picture is four elements, always in this order: the plate, the band, the edge, the sign. Four things vary,
and each says one thing:

| What varies | What it says | Values |
|---|---|---|
| the corners | what kind of element | square: a thing · pill: an activity · cut: a rule |
| the band's colour | which part of the factory, or who does the work | eight colours |
| the band's cut | how it holds things | whole · a tab: one piece · slots: a queue · two layers: a store |
| the edge | how long it lives | whole · dashed: for one run |

The sign says which concept it is. Nothing else varies: one line weight (4), one glyph size (48), one band
depth (18), three neutrals (slate `#414f6c`, edge `#7f8ca6`, white). The footprint and the height in 3D follow
from the kind, so they say nothing of their own.

## The corners: what kind of element

The code an architect knows from ArchiMate.

| Corners | Kind | Stands |
|---|---|---|
| square (radius 6) | a thing: it exists (an actor, a system, a document) | 24 |
| pill (radius half the depth) | an activity: it happens (a process, a step, an event) | 12 |
| cut (20 off each side, the same at every size) | a rule: it checks, decides or limits (a test, a gate, a policy) | 18 |

A pill is 120 × 88 and a cut tile 104 × 104 (see the footprint), so the two are told apart by their
proportions as well as by their corners: on one footprint, a cut of a quarter of the depth would follow a
pill's round end within 2 px at 40%.

The kind is decided concept by concept, in this order:
1. `KIND_OF`, fourteen rows, each with its reason: the six systems that run pipelines are things among the
   steps of CI/CD; `lint` and `security-scan` are rules, as the tests are (a check the change must pass);
   `code-review` and `listener` are activities; `feature-flag`, `budget` and `steering` are rules;
   `system-step` ("an artefact or system of record") is a thing among the steps of Flow.
2. The catalogue's basic shape, where it says what the thing is (`BY_SHAPE`): an ellipse is an activity; a
   diamond or a hexagon (a decision, a gateway, a guard) is a rule; a box, a cloud, a note, a parallelogram, a
   cylinder, a pipe, a person are things.
3. The family's kind (`FAMILIES`), for a rounded box, which says nothing: activity in Agent processes, Triggers,
   Workflows, CI/CD and Flow; rule in Decisions, Tests and Access and safety; thing in the other eleven.
   52 concepts get their kind this way; `--list` marks each ("kind from its family"), to be read once.

So in CI/CD the stages are pills, the checks cut, the systems squares, the registry a store; in Access and
safety the policies are cut, the vault a store, the audit log a square; every gateway in every family is cut.

## The footprint

Two formats, by what the element is, and a third for a person with a role (`FORMATS`):

| Footprint | For | Why this size |
|---|---|---|
| 104 × 104 | what stands: a thing, a store, a rule | a square, which most Icon tiles are near (96 to 116) |
| 120 × 88 | what passes: an activity, a piece of work, a queue | 88 deep leaves 9 above and below a 48 sign over an 18 band (80 would leave 5); a pill 88 deep needs 120 to leave 8 round the sign's box at its round ends |
| 136 × 104 | a person with a role | two signs side by side, 12 between them |

Nothing is sized after its Icon tile. On a Slate tile the sign is the same 48 units at any size, so a larger
tile would only read as a more important one. A diagram switched to Slate keeps its places; a shape may be up
to 44% deeper or narrower than its Icon tile (`lint`, `security-scan`, `feature-flag`: 124 × 72 there).
`FORMAT_OF` is the table for a concept whose kind's format is wrong; it is empty.

What that costs, which the report prints at every run: against Icon tiles 105 of the 195 footprints are more
than 15% off in width or depth, 45 of them more than 25%, and 64 are larger by more than 15% (a person with a
role most: 96 × 112 there, 136 × 104 here). For comparison, three other themes move more: 122
(Pictograms), 127 (Factory floor) and 153 (Silhouettes) of 193 are more than 15% off, the worst by 53%, 51%
and 85%. Nothing collides in the samples (their tidy tests pass in Slate; in "Agent platform 2027" in the app:
no shapes overlapping, no connector obstructed, no name crossed). Keeping within 15% of Icon tiles is no
rule of this generator: the three formats are what tells a pill from a cut tile at 40%, and a concept is
brought back by a row in `FORMAT_OF`.

## The band: which part, who does it, how it holds things

**Colour.** The band (18 deep along the front edge) is the only colour in a picture.

| Band | L* | Part of the factory | Families |
|---|---|---|---|
| green `#45db95` | 79 | work done by AI agents, and nothing else | Agents, Agent processes |
| rose `#f674a2` | 66 | people, and where they meet the agents | People, Channels |
| amber `#f5b83d` | 78 | what starts work, orders it, decides its way | Triggers, Workflows, Decisions |
| orchid `#eab3ff` | 80 | models and the harnesses that drive them | Harnesses, Models |
| teal `#3cbac8` | 70 | what agents know and can reach for | Context, Extensions, Tools |
| blue `#8397fd` | 65 | the change on its way to users | Work and code, CI/CD, Tests, Environments |
| coral `#f0825f` | 66 | what limits and protects | Access and safety |
| grey `#d2d0d4` | 84 | general-purpose shapes | Flow, Architecture |

The colours differ in lightness as well as in hue, so that they stay apart for an eye without green or red:
every two are at least 20 apart as drawn (CIEDE2000; the nearest are rose and orchid, 20.5, then orchid and
blue, 21.5) and at least 10 apart with deuteranopia and with protanopia simulated (the nearest: orchid and
blue 10.6 with no red; orchid and teal 10.7 with no green). In a grey print rose,
blue and coral are still one grey (L* 65 to 66): eight greys do not fit between the 3 : 1 on the plate and
white, and the report prints the figure for each pair.

**Near colours.** Two band colours are near when they are under 25 apart as drawn, or under 12.5 with no green
or with no red (`NEAR`, `NEAR_WITHOUT`: a quarter above the least allowed). 11 of the 28 pairs are: orchid
with rose, blue, grey and teal; rose with coral, teal, green and grey; coral with amber and green; teal and
grey. Between two near colours the band alone does not tell two tiles apart at 40%, so on one tile shape
their signs are held to the rule of one colour (below, "What the generator refuses").

**Who does the work** (`DONE_BY`): a step, a process or a gate that somebody carries out takes the doer's
colour, not its family's. Green: `agent-step`, `decision-model`, `evaluator`, `agent`. Rose: `human-step`,
`approval-gate`, `ask-person`. So a workflow shows where the agents and the people are, and a gate a person
decides is not the gate a model decides. A trigger is an event and keeps amber whoever caused it. Two rows
name the usual doer where the catalogue leaves it open: `approval-gate` ("someone or something approves") is
rose and `evaluator` ("tests, evals or a model acting as judge") is green; whoever draws the other case
recolours the shape, and the band follows.

One picture is not made by these rules: Claude Platform is the picture of Claude Code with its band in the
colour of its own shape.

**Cut.** How the band is cut says how the element holds things:

| Band | Meaning | From |
|---|---|---|
| whole | it works: an actor, a system, a step, a place | the default |
| one tab at the left (40% of the width) | one piece: a document, a piece of work, an outcome | the catalogue's note and parallelogram; the four work items of Work and code (`FORM_OF`) |
| slots (about 27 wide, 6 apart) | a queue: things wait in line | the catalogue's pipe |
| two layers (5, a gap of 4, 5: the same 18) | a store: it keeps what is put in it | the catalogue's cylinder; `storage` (`FORM_OF`) |

No two concepts differ by the cut alone, so nothing is lost when it is not read; the theme's description in
the app names it. In 3D a piece and an activity lie low (12), a queue a little higher (16), a store stands
tallest (32).

The band is the `data-role="body"`: recolouring a shape changes its band, never the neutrals, so the sign
keeps its contrast whatever colour the user picks. The catalogue's own colours are not drawn.

## A person

A person's tile (the catalogue's `person` and `actor` shapes: the nine of People) shows the figure, lucide's
`user`, and the sign of the role beside it at full size, on a tile wide enough for both (136 × 104). `person`
is the figure alone (104 × 104). So every person's tile shows a person, and two roles differ by a whole sign,
not by the 5 px mark that tells lucide's `user-check` from `user-cog`.

The plate is slate, as everywhere. A white plate would be 15.6 : 1 on the navy where every other tile is
1.9 : 1 and 1.09 : 1 on paper where the others are 7.5 : 1, and no tone cures that:
the rose band needs 3 : 1 on the slate plate and on a person's plate, and no plate lighter than the slate
gives it both. With the figure on the tile the plate has nothing left to say.

## The edge: how long it lives

One line, 4 units, inside the tile all the way round (so on paper a band never meets the ground). Dashed
(12 on, 8 off, fitted to the outline, square ends) for what lives for one run or one session, which also
stands 8 lower: `ephemeral-agent`, `agent-session`, `short-term-memory`, `preview-environment` (`FOR_ONE_RUN`).

## The sign

- One lucide icon per concept from `scripts/themes/glyphs.json`, the table shared by the generated themes.
  White line, never filled, round ends, 48 units (lucide's grid doubled, so its own line weight: 4).
- It stands in the middle of the plate that shows, between the edge and the band: at the same height in every
  tile of one depth, a store's included. Its ink keeps at least 8 units (two lines) from the edge line and
  from the band; the least in the set is 10.9.
- `split` and `merge` are turned a quarter so they read the way a diagram flows. Nothing else is edited.
- A product (Slack, GitHub, Claude Code, Jenkins…) gets a sign for what it does, never its mark. Such a sign
  is a tag that tells the product from its siblings; the name under the picture says which product it is.
- No face and no robot. An agent is `circuit-board`; `brain-circuit` is the model's alone.
- No body part, vehicle or instrument where a plainer sign says the same: the moon, the ear, the fishing hook,
  the truck and the stethoscope are not drawn. The hand that stops (`ask-person`, `human-in-the-loop`) and the
  bell that rings (`on-call`) are drawn: nothing plainer says them.

### One idea, one sign (`SAME_IDEA`)

Six groups share a sign because they are one idea; the generator allows nothing else to:

| Concepts | The idea | What tells them apart |
|---|---|---|
| `agent`, `agent-step`, `custom-agent` | the agent: itself, a step it does, one defined in files | square, pill; `custom-agent` has the extensions' teal |
| `llm-inference`, `model` | the model: in its family and as the general-purpose shape | orchid, grey |
| `llm-gateway`, `tool-gateway`, `egress-gateway`, `gateway` | the gateway: a router on a cut tile in every family | the band says whose door it is |
| `person`, `human-step` | a person, and a step a person does | square, pill |
| `human-in-the-loop`, `ask-person` | the raised hand: who answers, and the step that asks | the figure beside it, pill |
| `handoff`, `agent-handoff` | the handoff: passing work on, and its arrival | green (an agent does it), amber (a trigger) |

### Glyphs taken otherwise than the shared table says (`GLYPH_OF`)

Each row gives the table's glyph and why it does not work in this set; the generator refuses a row whose
"table's glyph" is no longer what the table has, so a change there is noticed here.

| Why | Concept: table → Slate |
|---|---|
| a face | `agent`, `agent-step`, `custom-agent`: bot → circuit-board · `telegram`: bot-message-square → at-sign |
| an object where a plainer sign says it | `dreaming`: moon → clock-fading · `listener`: ear → satellite-dish · `hook`: fishing-hook → link · `cd-pipeline`: truck → arrow-big-right-dash · `smoke-tests`: stethoscope → heart-pulse |
| it says something else | `credential-vault`: landmark → vault (a bank, a ministry) · `budget`: scale → wallet (justice, compliance) · `user`: mouse-pointer-2 → mouse-pointer-click (the app's select tool) · `whatsapp`: check-check → message-square-lock (done, approved) |
| the figure already stands beside it | `domain-owner`: user-check → signature · `factory-engineer`: user-cog → sliders-horizontal |
| one picture but for the band's colour | `openrouter`: route → shuffle · `service`: server → container · `computer`: server → pc-case · `kiro-web`: globe → mouse-pointer-click · `agent-console`: monitor → layout-dashboard · `storage`: hard-drive → archive · `access-policy`: shield-check → shield-user · `egress-gateway`: external-link → router (the gateway's sign) |
| one frame with another small mark in it, on one tile shape under two near colours | `dev-environment`: terminal → construction · `aws-context`: cloud → tags · `sagemaker-endpoint`: server-cog → sliders-vertical · `rag-db`: database-search → text-search · `windsurf`: folder-code → diff · `function`: square-function → variable · `saved-command`: square-slash → copy-slash · `task-board`: square-kanban → layout-list · `table`: grid-2x2 → table-of-contents |
| one sign twice on a colour, or two alike at 40% | `tool-call`: wrench → plug · `evaluator`: gavel → scale · `decision-model`: brain-circuit → diamond · `triage-agent`: list-checks → list-filter · `system-step`: database → notebook-tabs · `security-tests`: shield-exclamation-point → crosshair · `azure-devops`: clipboard-list → list-tree · `feature-flag`: toggle-right → flag · `swarm`: boxes → component |
| too little ink, or a narrow mark | `decision`: question-mark → circle-question-mark · `terminal-agent`: terminal → square-terminal · `deepseek-harness`: chevrons-right → search-code · `traces`: chart-no-axes-gantt → chart-gantt · `code-push`: git-commit-horizontal → arrow-up-to-line · `self-learning-loop`: trending-up → chart-line · `cursor`: text-cursor → square-pen |

The last row but two is the rule about near colours at work. A cloud, a server, a drum, a folder or a framed
square with a small mark in it is, at 40%, the frame: `bedrock`'s cloud with a cog and a cloud with an arrow,
`jenkins`' server and a server with a cog, `database`'s drum and a drum with a glass, `folder` and a folder
with a mark, and six framed squares on orchid, teal, blue and grey. One of each two keeps the frame (the
concept the frame says best) and the other gets a sign with no frame: so `ide`, `terminal-agent` and `cursor`
keep their squares, and no other colour near orchid has one on a square tile.

## The description

`superglass-pack.json` says as `about`, where a theme is chosen: "Slate tiles. Corners: thing, activity, rule. Band colour: whose
work; its cut: piece, queue, store." (99 characters). The app shows two lines of a description there and cuts
the rest: beside the field of the rail (250 px wide) and in its list (292 px), in Barlow at 11 px. Two lines
of 250 px hold a hundred characters, so the generator refuses a longer one (`DESCRIPTION_MOST`); this one is
whole in both places.

## In 3D, and the name

- `data-height` by kind and form (the tables above).
- Plate and band are slabs side by side, all `data-raise="0"`: the top is flush and the band's colour runs
  down the front wall, so the part of the factory reads from the side as well as from above.
- The edge and the sign are lines lying on the top. Nothing else is raised.
- The name goes under the picture, always. No file sets `data-label`.

## What the generator refuses

It writes nothing and says why when:
- a colour is too weak: the sign on the plate under 4.5 : 1 (it is 8.2); a band on the slate plate or on the
  navy stage under 3 : 1 (3.05 to 5.4 and 5.8 to 10.2); the edge on the navy or on paper under 3 : 1 (4.6 and
  3.1); the plate on paper under 3 : 1 (7.5);
- two band colours are under 20 apart as drawn, or under 10 with no green or with no red;
- a sign's ink comes nearer than 8 units to the edge line or to the band;
- a sign's line is under 0.5 or over 1.7 of the median of the set (146 units: so 73 to 249), or its ink is
  under 28 of 48 across its narrow side, unless `INK_AS_IS` names the glyph with its reason (six: `infinity`
  and `section` are narrow by nature, `forward` and `arrow-right` are the plain arrows they should be, `globe`
  and `warehouse` are long outlines round empty space: 254 and 255, 2% over the rule);
- two concepts are one picture whatever the band's colour: same corners, band cut, edge, footprint and sign;
- one sign stands twice on one band colour;
- two signs are alike at 40% where the band does not tell their tiles apart: on one band colour, or on one
  tile shape (corners, band cut, edge and footprint) under two near colours. Alike is 0.78 or more on the
  measure of `slate-measure.mjs` (each glyph drawn white on black at 40%, softened as the eye does, and
  correlated; 1 is the same drawing). The measure cannot see a different outline under the same amount of
  ink, so `LOOKED_AT` lists the pairs it refuses that were looked at on the 40% strip and are told apart,
  each with what tells them apart (seven: on one colour `lint` and `monitoring`, `security-scan` and
  `checkpoint`; under two near colours `inference-endpoint` and `production`, `claude-code` and `sms`,
  `swarm` and `voice`, `custom-agent` and `inference-endpoint`, `voice` and `mcp-server`). One frame with
  another small mark in it is never passed that way: one of the two gets another sign;
- two families show one sign in the app's rail, which shows each family by its first concept;
- the description is longer than 100 characters, which is what the app shows of it where a theme is chosen;
- a concept has no glyph, or a glyph does not load from lucide; a row of `GLYPH_OF`, `SAME_IDEA`, `LOOKED_AT`
  or `INK_AS_IS` is no longer needed or no longer true.

The two rules about a shared sign (one picture, one sign twice on a colour) give way only to `SAME_IDEA`.

At each run it prints the contrasts, the nearest band colours and which are near, the number of pictures in
each code (37 codes; the three largest are orchid squares 22: Harnesses 16 and Models 6; amber pills 20:
Triggers 17 and Workflows 3; blue squares 19), the formats and how far they are from Icon tiles, the least
room, the lightest and heaviest signs, the ten most alike pairs on one colour and the ten on one tile shape
under two near colours (for a person to look at), the faces of the families, the overrides (48) and the
length of the description. `--list` prints every concept's row.

## Never

- A face, a figure with an expression, a robot, a mascot, a sparkle, an object drawn for charm.
- A body part, a vehicle or an instrument where a plainer sign says the same.
- A product's logo, or a glyph that imitates one.
- A second colour in a picture, a tint on the plate, a coloured or filled glyph, a gradient, a shadow, a
  transparency.
- A glyph drawn or retouched for one concept; a fourth kind of corner; a second line weight or glyph size; a
  footprint outside the three formats.
- A picture written by hand: change a table and run `node scripts/themes/slate.mjs`.
