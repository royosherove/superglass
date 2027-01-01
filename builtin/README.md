# Built-in packs

To choose shapes for a diagram, start at [The packs](#the-packs): each pack's page says what its shapes mean, and
each icon set's page says what the set looks like.

Each folder here is a pack that Superglass ships with, and the app's build takes these folders in: nothing here is
fetched while the app runs. A pack's small file, `superglass-pack.json`, has the frame of the one in a pack that a
person adds to the `packs/` folder of their workspace (`docs/api.md`, "Packs"; `examples/packs/hello/` is one to
copy). What a pack brings differs: a pack in a workspace brings pictures to place (`icons/`) and shapes
(`shapes/`, read by the same reader as the files below, and found in the list of commands behind the app's
own shapes, each kept in a drawing as `x-<folder>.<file>`). A pack in a workspace can also bring an icon set
(`iconSet/`): `superglass pack check` reads it, with `iconSet/grammar.json` where it has one, and a drawing wears
it once a person or an operation chooses it. Of a pack here the build reads the `*.svg` files of `iconSet/` alone.

A pack here brings one of two kinds:

- **Shapes**: every shape of the Library, one small file a shape. A family of the Library is a pack (`agents/`,
  `ci-cd/`, …), and so are the shapes of one product (`kiro/`, `strands/`), of the C4 model (`c4/`), of the
  Open Factory Spec (`open-factory/`), of a cloud (`cloud/`) and of a software factory with no product named (`abstract/`).
  [The packs](#the-packs) lists them, and [A pack of shapes](#a-pack-of-shapes) says what a file holds.
  One folder holds no file a shape: `aws/` holds AWS's services and the parts of those services as the rows of one
  table, `service-rows.json`, and its page says how many. It also holds the list of CloudFormation's resource
  types, `resource-types.json`, which `scripts/cfn-types.mjs` writes, and AWS's own icons under `official/`, with
  the notice of whose they are. A drawing keeps the AWS shapes it names: without the folder `aws/` each is a
  plain shape with its name, the app says so once and offers no AWS door, and each comes back as it was once
  the folder is there.
- **An icon set** (the other folders): [An icon set](#an-icon-set), [What a set does](#what-a-set-does),
  [A picture](#a-picture), [The sets that a script writes](#the-sets-that-a-script-writes) and
  [Adding a set](#adding-a-set).

## The packs

Each pack of shapes has a page in its folder: what the pack is, when to use it, how its shapes go together and
what each shape means.
Each icon set has one too, after the packs in the list: what the set looks like and how many shapes it draws.
How a shape is added, how two are joined, how one is put inside a zone and what can be set on one:
[Drawing](../docs/cli.md#drawing) for the command line, [addShape](../docs/api.md#addshape) and
[connect](../docs/api.md#connect) for the operations,
[The way to draw a diagram](../skills/superglass/SKILL.md#the-way-to-draw-a-diagram) for an agent.

<!-- packs:start -->
- [Abstract bindings](abstract/README.md) (`abstract`, 183 shapes): The parts of a software factory with no product named: stations, gates and slots to bind to
  products later.
- [Access and safety](access-and-safety/README.md) (`access-and-safety`, 8 shapes): What keeps agents in bounds: an identity, access rules, secrets, a network
  exit, an audit log, a budget, a kill switch.
- [Agent processes](agent-processes/README.md) (`agent-processes`, 13 shapes): What an agent does as it works: plan, call tools, reflect, tidy its memory, start
  sub-agents, hand off and ask people.
- [Agents](agents/README.md) (`agents`, 20 shapes): Agents by lifetime and by job, the runtime that holds one, and named always-on agents such as OpenClaw.
- [Architecture](architecture/README.md) (`architecture`, 18 shapes): Building blocks of software: clients, services, functions, data stores, a queue, an AI
  model and boundaries round them.
- [Azure services](azure/README.md) (`azure`, 42 shapes): Azure's services as shapes drawn by Superglass: code, data, networks, identity, monitoring and AI.
- [Business apps](business-apps/README.md) (`business-apps`, 30 shapes): The apps where a company keeps its data: a general shape for each kind, and well-known
  products by name.
- [C4 model](c4/README.md) (`c4`, 10 shapes): The C4 model as shapes, from a person and a software system down to a component, with a boundary and deployment
  nodes.
- [Channels](channels/README.md) (`channels`, 15 shapes): Where people and agents meet: chat apps, email, text messages, voice, an inbox of what waits for
  someone, and screens.
- [CI/CD](ci-cd/README.md) (`ci-cd`, 20 shapes): A change's road from build to release: pipelines, the systems that run them, their steps, a registry and
  monitoring.
- [Cloud](cloud/README.md) (`cloud`, 7 shapes): The frames of a cloud drawing as zones, from an account and a region down to a subnet and a security group.
- [Cloudflare services](cloudflare/README.md) (`cloudflare`, 39 shapes): Cloudflare's services as shapes drawn by Superglass: code, AI, stores, media, the edge
  before an origin and networks.
- [Context](context/README.md) (`context`, 11 shapes): What an agent knows and remembers: memory, a knowledge base, specs and notes in files, and the files that
  agents share.
- [Data parts](data-parts/README.md) (`data-parts`, 10 shapes): Parts of stored data as shapes: record, key, pointer, column, index, schema, query, expiry,
  ledger and change stream.
- [Data platforms](data-platforms/README.md) (`data-platforms`, 25 shapes): Shapes for data lakes and analytics: recordings, Parquet files, table formats, five
  platforms and eight general shapes.
- [Decisions](decisions/README.md) (`decisions`, 6 shapes): Where work is judged and sent one way or another: by a model, a rule, an evaluator, a guardrail or
  an approval.
- [Environments](environments/README.md) (`environments`, 8 shapes): Where software and agents run: the environments from dev to production, and the computers
  that agents work on.
- [Everyday things](everyday/README.md) (`everyday`, 16 shapes): Shops, goods, vehicles and money as shapes: a shop, a parcel, a van, a letter, a till and what
  stands beside them.
- [Extensions](extensions/README.md) (`extensions`, 9 shapes): What an agent is given so it can do more: skills, plugins, tools, hooks, standing rules, commands
  and custom agents.
- [Flow](flow/README.md) (`flow`, 8 shapes): Shapes for any process: steps by people, systems, automation or an AI agent, a decision, a result and a linked
  diagram.
- [Google Cloud services](gcp/README.md) (`gcp`, 38 shapes): Google Cloud's services as shapes drawn by Superglass: code, data, tasks, schedules, steps and what
  stands in front.
- [Harnesses](harnesses/README.md) (`harnesses`, 13 shapes): The programs that an agent runs in: named products for the terminal, the desktop and the editor,
  and general ones.
- [Identity parts](identity-parts/README.md) (`identity-parts`, 4 shapes): The parts of who may do what as shapes: a role, a token, a permission and a group.
- [Incident response](incident/README.md) (`incident`, 4 shapes): The shapes of an incident response playbook: what went wrong, the parts of the response, the
  actions and the evidence.
- [Kiro](kiro/README.md) (`kiro`, 9 shapes): Kiro's interfaces as shapes: the IDE, the CLI, web and mobile sessions, a crew, Kiro inside other editors and a
  Power.
- [Models](models/README.md) (`models`, 9 shapes): Where model calls go: hosted inference, a gateway in front of it, an endpoint you host yourself and an
  embedding model.
- [Network](network/README.md) (`network`, 11 shapes): The devices of a computer network as shapes, from a router to a server, with zones for a site, a rack and
  a VLAN.
- [Open Factory Spec](open-factory/README.md) (`open-factory`, 12 shapes): The parts of a software factory in the words of the Open Factory Spec: stages, gates,
  workers, automations and runners.
- [People](people/README.md) (`people`, 9 shapes): The people of a software factory by role: developer, product person, user, reviewer, on-call engineer, domain
  owner.
- [Files and programs](programs/README.md) (`programs`, 10 shapes): The programs of one computer as shapes, from a script to a process and a timer, with the
  files they read and write.
- [Strands](strands/README.md) (`strands`, 9 shapes): Strands' products as shapes: the harness and its SDK, a box, a shell, evals, a decider, a stash, Labs and
  the Factory.
- [Tests](tests/README.md) (`tests`, 12 shapes): Kinds of test, from unit to acceptance tests and evals of AI output, and a twin of an outside service to test
  against.
- [Text blocks](text-blocks/README.md) (`text-blocks`, 3 shapes): Words that stand on a drawing by themselves: a title, a block of code, the lines of a
  terminal.
- [Threat modelling](threat/README.md) (`threat`, 14 shapes): The shapes of a threat model: data flow diagrams with trust boundaries, process flow diagrams and
  attack trees.
- [Tools](tools/README.md) (`tools`, 6 shapes): Where agents' work waits, runs and is scored: a work queue, a sandbox, traces and evals, a stage of a software
  factory.
- [Triggers](triggers/README.md) (`triggers`, 18 shapes): What starts a run: a message, a new ticket, a schedule, a webhook, a code push, a failed build, an
  alarm, a manual run.
- [Work and code](work-and-code/README.md) (`work-and-code`, 16 shapes): The work a software factory takes in and the code it changes: issues, tasks, pull
  requests, reviews, repos, artifacts.
- [Workflows](workflows/README.md) (`workflows`, 6 shapes): Parts of a workflow: steps by an agent or in code, a wait, a batch, a join, and the durable workflow
  that holds them.
- [Icon tiles](tiles/README.md) (`tiles`, icon set): Coloured tiles with a bold symbol, in the manner of cloud architecture icons.
- [Signs](notation/README.md) (`notation`, icon set): The outline says who or what, the colour which side of the factory, a white sign which one.
- [Schematic](schematic/README.md) (`schematic`, icon set): Outlined frames and line symbols in one pen weight; the pen's colour says who does the work.
- [Slate](slate/README.md) (`slate`, icon set): Slate tiles. Corners: thing, activity, rule. Band colour: whose work; its cut: piece, queue, store.
- [Pictograms](pictograms/README.md) (`pictograms`, icon set): Every concept is its own bold little picture.
- [Factory floor](factory-floor/README.md) (`factory-floor`, icon set): The concepts as equipment on a factory floor: robots, operators, machines and stations.
- [Silhouettes](silhouettes/README.md) (`silhouettes`, icon set): Each family has an outline of its own; the name sits on the shape.
- [Hand-drawn](hand-drawn/README.md) (`hand-drawn`, icon set): Drawn by hand: pictures, shapes and connectors.

Grok Bot, Meta Muse and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo
files; the pictures of Grok Bot and Meta Muse recall the logos of their makers so that you can tell the products. Superglass is not affiliated with the makers
or endorsed by them. To use a logo that you have the right to use: Insert, From a file.

Microsoft, Azure and the names of the Azure services are trademarks of the Microsoft group of companies. PostgreSQL and MySQL are names of others, trademarks of
their own owners. The shapes in this pack are Superglass's own drawings, not Microsoft's icons. Superglass is not affiliated with Microsoft or endorsed by it.

Slack, Microsoft Teams, Telegram, WhatsApp and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings,
not the makers' logo files; in the Icon tiles set the pictures of Slack, Microsoft Teams, Telegram and WhatsApp recall the logo so that you can tell the
product. Superglass is not affiliated with the makers or endorsed by them. To use a logo that you have the right to use: Insert, From a file.

Cloudflare®, Cloudflare Workers®, Cloudflare Pages™, Durable Objects™, Cloudflare Tunnel™, Cloudflare Access™, Cloudflare Gateway™, Cloudflare Stream™,
Hyperdrive®, Argo Smart Routing™, Cloudflare WAN®, Cloudflare Registrar™, Cloudflare Spectrum™, API Shield®, Magic Transit®, Cloudflare Network Firewall®,
Workers AI®, WARP® and Page Shield® are trademarks and/or registered trademarks of Cloudflare, Inc. in the United States and other jurisdictions. The shapes in
this pack are Superglass's own drawings, not Cloudflare's icons. Superglass is not affiliated with Cloudflare or endorsed by it.

Notion and the other product names and logos belong to their owners. Apart from AWS's icon on AWS context, the shapes in this pack are Superglass's own
drawings, not the makers' logo files; the picture of Notion recalls the logo so that you can tell the product. Superglass is not affiliated with the makers or
endorsed by them. To use a logo that you have the right to use: Insert, From a file.

Google Cloud and the names of its services are trademarks of Google. The shapes in this pack are Superglass's own drawings, not Google's icons. Superglass is
not affiliated with Google or endorsed by it.

Claude Code and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo files; the
pictures of Claude Code, Gemini CLI, ChatGPT Desktop, VS Code with Copilot and Cursor recall the logos so that you can tell the products. Superglass is not
affiliated with the makers or endorsed by them. To use a logo that you have the right to use: Insert, From a file.

Claude Platform and the other product names and logos belong to their owners. The picture of Claude Platform is Superglass's own drawing, not the maker's logo
file; it recalls the logo so that you can tell the product. Superglass is not affiliated with the makers or endorsed by them. To use a logo that you have the
right to use: Insert, From a file.

E2B and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo files; the picture
of E2B recalls the logo so that you can tell the product. Superglass is not affiliated with the makers or endorsed by them. To use a logo that you have the
right to use: Insert, From a file.

Jira, Linear and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo files;
the pictures of Jira and Linear recall the logo so that you can tell the product. Superglass is not affiliated with the makers or endorsed by them. To use a
logo that you have the right to use: Insert, From a file.
<!-- packs:end -->

## A pack of shapes

```
builtin/<pack>/
  superglass-pack.json     the pack's small file: its name and its sentence
  shapes/<shape id>.json   one shape (kiro/shapes/kiro-ide.json, …)
  shapes/<shape id>.svg    may: the pack's own picture of that shape
  README.md                the pack's page, made from the files above
```

```json
{ "format": "superglass-pack", "version": 1, "name": "Kiro", "about": "Kiro's interfaces as shapes: the IDE, the CLI, web and mobile sessions, a crew, Kiro inside other editors and a Power.", "release": "1.0.0", "brings": { "shapes": { "contract": 1 } } }
```

The small file may also say `use`, when to use the pack (one line of 160 characters), and `together`, how its
shapes go together (one line of 240). The pack's page shows both.

A pack here may also say `"bar": false`: it then stays off the left bar until a person ticks it in the Library's
list "On the left bar". And it may say `notice`,
one line of 600 characters about the names of others that the
pack uses: the pack's page ends with it, and so does the list under [The packs](#the-packs). A pack that says
both is listed at the foot of the Library's sections, after AWS. A pack in a
workspace cannot say either.

```json
{ "name": "Kiro IDE", "hint": "Agentic coding in the Kiro IDE", "group": "Harnesses", "kind": "box", "style": { "fill": "#8e47ff" }, "size": { "width": 170, "depth": 104, "height": 16 }, "order": 730 }
```

The file's name is the shape's id: lower-case letters, digits and hyphens, 80 at the most. A saved diagram names
a shape by its id, so a file is not renamed. The file itself holds no id. What it may say:

| Key | | What it says |
| --- | --- | --- |
| `name` | must | What the Library and the app's sentences call the shape: one line of 40 characters. |
| `hint` | must | What the shape is for, in one sentence of 120 characters: its tooltip, and the search reads it. |
| `group` | must | Its family in the Library: one of `CONCEPT_GROUPS` in `src/model/defaults.ts` ("Agents", "Harnesses", "Extensions", …). |
| `kind` | must | Its outline: one of the keys of `KINDS` in the same file (`box`, `roundedBox`, `hexagon`, `cylinder`, …). |
| `like` | may | The id of a shape that comes with the app. The shape runs as that one, and takes its outline, its family, its size and its data flow wherever its own file leaves them out: with `like`, `kind` and `group` may be left out. |
| `label` | may | The name under a new shape, where that is not `name`. |
| `style` | may | `{ "fill": "#8e47ff", "opacity": 0.9 }`: a colour as `#rgb` or `#rrggbb`, and an opacity from 0 to 1. Also `strokeWidth` (0 to 100), `fontSize` (1 to 1000) and `bold` (true or false). And `stroke`, the colour of the shape's line, with `dash` for the line of a zone: `"dashed"` or `"dotted"`. And `font`: `"mono"` shows the words of a `text` or a `note` in the monospace font. On any other outline the font is ignored. And `labelMode`: `"billboard"` stands the name up over the shape, facing the reader in 3D, and `"flat"` lays it on the shape. Left out, the name is shown as the drawing shows its names. And `prompt`: a sign such as `"$"`, one line of 1 to 12 characters that the monospace font draws, with no blank at its start or end and no soft hyphen. Once the shape's label is typed over or sent, its first line that is not empty begins with the sign. The label that the file itself says is taken as written: write the sign into it. And `inks`: `"shell"` shows the label as the lines of a shell, in two colours: the first line and every line that begins with the prompt is a command, in the colour of the text with its sign in green, and every other line is an answer, in grey. `"code"` shows each comment, each quoted text and each number of the label in a colour of its own, picked by one fixed rule that knows no programming language. Left out, the label is one colour. |
| `size` | may | `{ "width": 170, "depth": 104, "height": 16 }` in the drawing's units, each above 0. A side left out keeps the outline's own. |
| `sim` | may | Its data flow in the Basic interface, such as `{ "delay": 0.4 }`. The fields, and what each takes, are the table `SIM_FIELDS` in `src/model/simRow.ts`. |
| `glyph` | may | The name of one of the app's glyphs (`src/glyphs`): the sign on the shape where no picture draws it. |
| `words` | may | Everyday words the shape is also found by, such as `"db sql postgres store table"`: one line of 120 characters. Only what people type that the name, the label, the outline and the hint do not already say. A word that ends a name written as one, such as `hub` in the file of GitHub, counts as the shape's name when it is typed whole. |
| `run` | may | Where the shape differs from its family when a diagram runs, such as `{ "takes": 0.1 }`. The fields, and what each takes, are the table `RUN_FIELDS` in `src/model/runRow.ts`. Three of them: `makes`, the work a shape that starts work makes, and `call`, the work a call into the shape carries, each name one of the kinds of work the app comes with (`request`, `event`, `signal`, `task`, `spec`, `change`, `pull-request`, `release`, `incident`, `result`, `lesson`, `approval`, `question`, `message`, `model-call`, `tool-call`, `context`, `memory`, `trace`, `file`); `outcomes` says how the work ends, such as `{ "passed": 0.8, "failed": 0.2 }`: 8 outcomes at the most, each a name of 1 to 24 letters, digits or spaces that starts with a letter, with its share from 0 to 1, and `{}` for work that ends one way. `as` names the family the shape runs as. |
| `order` | may | Its place among the shapes of the catalogue, the smaller number first, whatever pack each is of. A file that says none stands last. |
| `plain` | here only | `true`: in every icon set the shape is its outline, in its colour, its name where the outline puts it; no set draws a picture of it. Not together with `glyph`. |
| `aws` | here only | `{ "category": "Developer Tools", "short": "CodePipeline" }`: where AWS shelves a shape that is AWS's own, and the short word for it. A pack in a workspace cannot say it. |

A file is data, never code. A property the app does not know is left and said, and a file with a fault gives no
shape and says why in a sentence (`readShape` in `src/packs/shape.ts`).

A pack here may draw a shape itself: `shapes/<id>.svg` beside `shapes/<id>.json`, in the format of
[A picture](#a-picture), with a body, 24 elements at the most and sides of 40 to 260 units. The shape is then
that picture in every icon set and in Classic shapes, at the picture's size, and a `fill` in the shape's file
paints the picture's body. A picture with a fault is left and said, and the shape is its outline. A zone shows no
picture. `npx vitest run src/art/check.test.ts` holds each such file to these rules.

Adding a shape:

Decide these first. No command decides them for you:

- Its `name`, as its maker writes it today, and an id that nothing else has ([Names and ids](#names-and-ids)).
- What it is `like`: the shape it runs as. That also sets its family in the Library.
- Its sign (`glyph`): one that says what the shape is, and that no other shape wears.
- Its `hint`, `label` and `words`. The search reads every word, so each can change which shape comes first.
- Its place (`order`) among the shapes that a search finds together.
- For a cloud service, its twin: the AWS service that does the same job, if there is one.

Then:

1. Write `builtin/<pack>/shapes/<id>.json`, in a folder that is here or in a new one with its own
   `superglass-pack.json`. `node scripts/shape-files.mjs` writes every file in the form the others have. Add
   `--into <folder>` to write them into that folder instead and see which files would change.
2. `npm run shape:owes` reads the new file and writes nothing. It says what the app takes from the file, which
   shape already wears its sign, what its name finds today, which AWS services run the same way, and which
   files a command will write and which you still type. Then it lists what people type that would find the
   new shape first where another shape comes first today: in the Library, in an agent's search of the
   catalogue, for a shape's name in an operation, and in the four lists of commands, with the line that keeps
   the older one first. Put `SHAPE_TWIN=<an AWS service's id or name>` in front and it also says whether that
   twin runs the same way.
3. `npm run dev`, then "/" and the shape's name: it stands in the list. How it is drawn while no icon set has a
   picture for it is under [What a set does](#what-a-set-does).
4. `npm run packs:make` writes every file that is made from the shapes' files: the pack's `README.md`, the list
   under [The packs](#the-packs), the page of each icon set, the kept lists of ids, names and pictures, the
   kept texts of the examples, and the count of shapes that `docs/extensions.md` says. It ends with one sentence, such as "No made file changed." Its exit code
   is `0` when nothing changed or lines were only added, `1` when a line of an older shape changed, went or
   moved, or an example other than `factory-pack` changed (the sentence names each: read the difference before
   you commit it), and `2` when a test that makes the files failed.
5. Read the pack's `about`, `use` and `together` again and change what the new shape makes untrue: they are
   written by hand.

A shape of a cloud pack (`azure`, `cloudflare`, `gcp`) also needs a row typed by hand in
`src/testing/makerPacks.ts`. A shape of `azure` or `gcp` needs two more rows, in
`src/api/makerLabelsListed.test.ts`. A shape that joins the family Workflows or Access and safety needs its id
and the family's new count in `src/ui/rail/families.test.ts`. In each file, find the pack's newest shape and
do the same for yours. Only a shape that opens a new batch of shapes of its pack, or that people now find
first where an older cloud shape came first, adds a line to `src/commands/palette/makerPacksWalks.ts`. Step 2
lists what people type that finds the new shape first.

The newest shapes of these packs also added rows to a few more files. Look at what they added and do the same
where it fits your shape. Three tests keep what people found before the shape came: `src/api/olderLeads.test.ts`
for an agent's search of the catalogue, `src/ui/rail/aws.test.ts` for the Library and
`src/api/conceptNamed.offers.test.ts` for a shape's name in an operation. Two check that the shape opens:
`src/model/makerPacks.test.ts` for a diagram saved with its id, and `src/drawio/azureServiceNames.test.ts` or
`src/drawio/gcpServiceNames.test.ts` for a draw.io icon of Azure or Google Cloud. If the shape should come
first only when its whole name or its whole label is typed, add its id to `LEADS_ONLY_TYPED_OUT` in
`src/model/arrivals.ts`. If the shape should come first for a word of its own, add a row with its id and that
word to `own-words.json` in the pack's folder.

### Names and ids

A saved diagram keeps a shape's id, and a script or an agent may ask for a shape by its name. So both are for good:

- An id is never renamed, and a name stays with its shape. `src/model/kept/` holds both lists.
- A new shape takes an id and a name that nothing else has. Capitals and extra spaces do not count, and a name
  may not spell another shape's id (a shape named `Secrets` beside an id `secrets`).
- In a pack that is not a family of the Library, every id begins with the folder's name (`kiro-ide`,
  `c4-person`). A pack of named products and formats uses their plain names (`clickhouse`,
  `parquet-files`). In a pack for one product or notation, where the plain word is taken or is an everyday
  word, put the pack's word first in `name` (`C4 person`) and the plain word in `label` (`Person`).
- A new shape may come first in the search only for a word that is its whole name or its whole label
  (`Firewall` for "firewall"): change that word's row in the test that fails, in the same commit, and say so
  in the commit message. Its other words and its hint may not change which shape comes first for a word
  people type today.
- In the Library a shape of a new pack comes first only for a word typed whole: its name, a word of its name
  or of its label, or one of its `words`. A word that is only begun stays with the shape that came first
  before (`cat` stays with Context graph, `catalog` finds Data catalog). Add the folder of a new pack at the
  end of `CAME_LATER` in `src/model/arrivals.ts`. For a new set of shapes in a cloud maker's pack, add its
  first shape to the row of the pack in `MAKER_SETS` in `src/model/makerSets.ts`. The pack's rows name
  each whole word that moved, with the older shape, as `MOVED_IN_THE_LIBRARY` of
  `src/commands/palette/dataPlatformsLeads.test.ts` does.
- A new shape of the pack Abstract bindings comes first only for its whole name, its whole label or the
  word `abstract`, in the Library, in the list of commands and in a search of the catalogue, with no line
  of a test to change (`FIRST_SETS` in `src/model/arrivals.ts`).

## An icon set

An icon set, as the app calls it wherever one is chosen, is a set of artwork for the concepts in
`src/model/defaults.ts`, one SVG file per concept id.

```
builtin/<set>/
  superglass-pack.json       the pack's small file: the set's name, its sentence and its place among the sets
  iconSet/<concept id>.svg   the set's picture of a concept (pictograms/iconSet/slack.svg, …)
  README.md                  the set's page, made from the files above and the shapes' files
```

```json
{ "format": "superglass-pack", "version": 1, "name": "Pictograms", "about": "Every concept is its own bold little picture.", "release": "1.0.0", "brings": { "iconSet": { "contract": 1, "order": 5 } } }
```

The folder's name is the set's id. A saved diagram names its set by that id and a picture as
`<set>/<concept id>`, so a folder is not renamed. `name` is what the app calls the set where one is chosen,
`about` is the sentence beside it (the app shows two lines of it), and `brings.iconSet.order` is the set's place
in that list: a new diagram starts with the first. Of a set's pack the app reads only `superglass-pack.json` and
the `*.svg` files of `iconSet/`.

## What a set does

A diagram has one icon set; its file names the set in the field `shapeTheme` (`doc.settings.shapeTheme`): the
code calls a set a theme. Concepts that have a file in that set are drawn with it; the rest keep their
basic shapes. Switching the set re-skins the diagram without changing it. The set called `classic` has no
folder: it is the basic shapes.

One exception to "the rest keep their basic shapes": a concept that has a glyph (`ConceptSpec.glyph`: the parts
of an AI factory, and "External system") is never a bare shape in a theme with artwork. Where its theme has no
file for it, the file of the same name in `tiles/iconSet/` stands in, and where there is none either, a tile made
at run time (`src/art/tile.ts`). The shape still names its picture in its own theme (`<set>/<concept id>`), so
the day the theme gets the file, the shape is drawn with it (`src/art/registry.ts`).

A second one: a concept that not every theme has drawn (the table in `src/art/wears.ts`: today Kiro's newer
interfaces, the products of Strands, the shapes of `abstract/` and of `open-factory/`, and the Diagram shape)
wears, in a theme with artwork that has no file for it, the picture that theme has for the concept it is most
like, under its own id. A theme that has drawn it shows its own: `tiles/iconSet/` holds a file for each shape of
Kiro and of Strands, in the family's colour and with the shape's own sign, and a tile for each shape of
`abstract/` and of `open-factory/`. When every set holds its files, its row leaves the table.

A shape whose file says `plain` (the shapes of `c4/`) keeps its basic shape in every set: no set draws a picture
of it, and it wears none.

One exception to "concepts that have a file in that set are drawn with it": a concept that has an official
picture is drawn with that picture in every theme here, whatever the set holds. Official pictures are the icons a
maker publishes for its own services (today AWS's: `aws/official/`, with a notice of whose they are): a
product's mark is not restyled, so they are no theme and lie in no icon set. The shape still names its
picture in its own theme, and in `classic` it is its basic shape. So no theme draws a picture for such a concept,
and `node scripts/art-check.mjs builtin/<set>/iconSet` refuses one. Four such concepts do have files here
(`aws-context`, `bedrock`, `codepipeline`, `sagemaker-endpoint`): their files are kept in every set and
are never shown.

## A picture

The files follow the artwork format (see `src/art/parse.ts`): a root `<svg viewBox="0 0 W D">` with simple filled
and stroked elements as direct children, back to front; `data-role="body"` marks what takes the shape's colour and
`data-raise` sets how high an element stands in 3D. On the root, `data-height` sets how tall the shape's base
stands and `data-label="face"` puts the name on the shape instead of under it.

A picture's body stands in the middle of its box. Shapes side by side are held level by their boxes, so a body
that is off the middle looks out of line beside its neighbour. What stands beside the body (a robot's antenna,
a speech bubble's tail, the two rounds under a thought bubble) is drawn small enough for the body to be in the
middle. `src/art/level.test.ts` holds the default theme to it, within 3 units: every picture of the theme is
level or is named there, with its reason, as reading whole as it is drawn (a head over shoulders, a foot under a
screen).

## The sets that a script writes

Three sets are written whole by a generator and never by hand: `notation`, `schematic` and `slate`
(`node scripts/themes/<set>.mjs`, from the catalogue and the shared table of signs,
`src/art/signs.json`; a second run changes nothing). The generator writes the small file too. Each has
its grammar in words, the `GRAMMAR.md` in its pack: the generator of Signs writes it at every run, Schematic's
prints it (`node scripts/themes/schematic.mjs --style > builtin/schematic/GRAMMAR.md`), and Slate's is written
by hand.

`hand-drawn` is written whole by a script too (`node scripts/themes/hand-drawn.mjs`; a second run changes
nothing): it draws each picture of `pictograms` again with the app's pen. Its `GRAMMAR.md` is written by hand.

## Adding a set

1. Make `builtin/<id>/` (lower-case letters, digits and hyphens) with a small file, `superglass-pack.json`, like the
   one above, and give `order` the place the set takes in the list.
2. Draw `builtin/<id>/iconSet/<concept id>.svg`. The sets here each hold the same 196 files: `slate/iconSet/`
   shows which. `tiles/iconSet/` holds more: for shapes that wear another's picture in a set that has not
   drawn them, and for shapes of a product whose one picture every set takes from that file.
3. `node scripts/art-check.mjs builtin/<id>/iconSet` holds the files to the artwork format, and
   `node scripts/art-sheet.mjs builtin/<id>/iconSet --out tmp/<id>.png` draws them all on one sheet, as the app
   draws them.
4. `npx vitest run src/art src/extend/icons`: the tests name the sets the app ships and hold each to the check an
   added set passes (`src/art/check.test.ts`).
5. `npm run packs:make` writes the set's `README.md`, its line under [The packs](#the-packs), and the sets in
   their order and the id of every picture, which are kept as files in `src/art/kept/`. A new set changes
   them on purpose. Read the difference before you commit it.
