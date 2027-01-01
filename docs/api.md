# Superglass automation: server, API and operations

Superglass can be driven by a program or an agent: a local server keeps diagrams as files, serves the app, and offers
a small HTTP API to create, read, change and export diagrams. A person can keep the app open on a diagram and
watch an agent draw it.

Three thin layers sit on top of the API:

- **[The `superglass` command](cli.md)**: every command, where a command works (server, folder or file), `--json`
  output and exit codes, and installing the agent skill.
- **[The MCP server](mcp.md)**: its configuration, its tools, resources and prompts.
- **The agent skill** (`skills/superglass/`): what an agent reads to use Superglass; `superglass skill install`
  copies it to where an agent harness looks for skills ([cli.md](cli.md#the-agent-skill)).

- [Start the server](#start-the-server)
- [Conventions](#conventions): ids, revisions, errors, who is asking, safety
- [Endpoints](#endpoints)
- [Operations](#operations)
- [Factories and scenarios](#factories-and-scenarios)
- [The outline](#the-outline)
- [Exports](#exports)
- [Extensions](#extensions)
- [Packs](#packs)
- [Factory folders](#factory-folders)
- [Events](#events)
- [Live events](#live-events): a way in for an agent or a script on this computer
- [Speech](#speech)
- [Linked diagrams](#linked-diagrams)
- [An agent of the person's own](#an-agent-of-the-persons-own): what the server says of itself, and the skill it hands out
- [The view](#the-view-what-a-person-is-looking-at-and-changing-it): what a person is looking at, and changing it
- [Several agents at once](#several-agents-at-once)
- [The app on a workspace diagram](#the-app-on-a-workspace-diagram)
- [Worked example](#worked-example-three-layers-then-powerpoint-and-png)
- [The command line, the MCP server and the agent skill](#the-command-line-the-mcp-server-and-the-agent-skill)
- [Looking at part of a diagram](#looking-at-part-of-a-diagram)
- [A shape of parts](#a-shape-of-parts)

---

## Start the server

```bash
npm run build      # the web app into dist/, the server into dist-server/
npm run serve      # node dist-server/server.js
```

`npx superglass serve` (the [command line](cli.md)) starts the same server, and adds `--open` (open the app in the
browser) and `--background` (start it and return), and it is the server that looks for a newer release
([GET /api/update](#get-apiupdate)). Type `npx superglass …` in the Superglass folder. In any other
folder npx asks the npm registry for whatever package has that name, which is not this app: the release workflow
(`.github/workflows/release.yml`) publishes the app to npm under the name `@inceptionstack/superglass`. There,
write `node /path/to/superglass/cli/bin.js` in the place of `npx superglass` (in a release: its `superglass` launcher).

```
Superglass is running at http://127.0.0.1:4317
  API        http://127.0.0.1:4317/api  (docs/api.md)
  Workspace  /path/to/diagrams
  Open a diagram at http://127.0.0.1:4317/?doc=<id>
```

One address serves both: the app for people at `/`, the API for programs under `/api`.

| Option | Environment | Default | |
| --- | --- | --- | --- |
| `-p`, `--port <n>` | `SUPERGLASS_PORT` | `4317` | `0` picks a free port |
| `--host <address>` | | `127.0.0.1` | only this machine can reach it |
| `-d`, `--dir <folder>` | `SUPERGLASS_DIR` | `./diagrams` | the workspace |
| `--app <folder>` | | `dist/` next to the server | the built web app |
| `--max-body <MB>` | | `64` | largest request body |
| `--agent-config <file>` | `SUPERGLASS_AGENT_CONFIG` | `agent.json` in the workspace | more harnesses for the agent chat ([agent.md](agent.md)) |

Pass options after `--` with npm: `npm run serve -- --port 5000 --dir ~/diagrams`.

**The workspace** is a folder of `<id>.superglass.json` files, one diagram each: the same files the app saves and
opens. The file is the truth. You can edit, copy, delete or `git pull` them while the server runs; it notices.
Files are validated when read and written atomically (a temporary file, then a rename).

---

## Conventions

**Diagram ids.** A diagram's id is its file name without the ending: `checkout` for
`checkout.superglass.json`. New ids are made from the name (`"Checkout flow"` becomes `checkout-flow`, then
`checkout-flow-2`), or you choose one: 1 to 80 characters of `a-z 0-9 - _`. (The document also carries an `id`
of its own inside the file, such as `d_k3x9q2ab`; the API never asks for it.)

**Revisions.** Every diagram has a revision: a whole number that goes up by one with every change, whoever made
it (the API, the app, a file edited on disk). Responses carry it as `revision` and in the `ETag` header
(`"7"`). Send `If-Match: "7"` with a `PUT`, a `POST …/ops` or a `DELETE` to make the change only if the diagram
is still at that revision; otherwise the answer is `409` with the current one. Without `If-Match` the change
is simply made. In both cases the answer is `409` too, and nothing is written, where another program writes the file while
the change is worked out: the same request again works on the drawing as it is now. Revisions are counted in memory: after the server restarts they start again at 1.

**Errors** are JSON with a sentence written for whoever made the request:

```json
{ "error": "There is no diagram called \"bakey\" in the workspace. Did you mean \"bakery\"?", "missing": "bakey", "near": "bakery" }
```

A refused request that was to make a diagram also carries `made: false`, and its sentence ends with "No diagram
was made." (with `replace`: "No diagram was made or replaced."). A refused `POST …/ops` carries `changed: false`
and its sentence ends with "Nothing was changed."; where the diagram is not there, only the field is sent.

| Status | Meaning | Extra fields |
| --- | --- | --- |
| 400 | the request, the document or an operation is not acceptable | `opIndex` when an op was refused |
| 403 | the request came from another machine's name or another website | |
| 404 | no such diagram or endpoint | `missing`: the id that no diagram has, and `near`: the id of one that is a letter away, where there is one |
| 405 | wrong method (`Allow` header lists the right ones) | |
| 409 | the revision in `If-Match` is stale, the id is taken, or another program wrote the file meanwhile | `revision`: the current one, or `taken`: the id |
| 413 | the body is over the size limit | |
| 422 | the file exists but is not a readable Superglass diagram | |
| 500 | an export failed in the app, or something unexpected | |
| 503 | the export needs the built web app or headless Chromium, and it is missing | |
| 503 | sixteen requests for a run are at work or wait their turn, or this one has waited 60 seconds for its turn (`Retry-After` says when to ask again) | |
| 504 | the export took too long | |

**Who is asking.** Send `X-Superglass-Client: <label>` (letters, digits, `. : @ - _` and spaces, 60 at most) to
have your changes carry your name in the [event stream](#events): `cli`, `mcp`, `my-agent`. Without it the
label is `api`. The app shows it to the person watching ("Updated from the command line" for `cli`, "Updated by
an agent" for anything else).

**Safety.** The server is a local tool. It listens on `127.0.0.1`, answers only requests addressed to
`localhost`, `127.0.0.1` or `[::1]` (so a website cannot reach it by pointing a domain name at your machine),
and refuses API calls from web pages of other origins. Pages served from localhost may call it (CORS). Nothing
asks who is calling: anyone who can run programs on the machine can use it.

---

## Endpoints

All bodies are JSON (`Content-Type: application/json` is welcome, not required).

| | | |
| --- | --- | --- |
| `GET` | `/api/health` | is it there |
| `GET` | `/api/update` | is a newer release out, as far as the server knows |
| `POST` | `/api/update` | installs it and starts the app again, for a press in the app's own page |
| `GET` | `/api/catalogue` | shape kinds, concepts, named colours, shape themes, op names (`?theme=` or `?diagram=`: sized for that theme) |
| `GET` | `/api/diagrams` | list |
| `POST` | `/api/diagrams` | create: empty, from a document, from ops |
| `GET` | `/api/brands` | the brands that the workspace keeps |
| `GET` | `/api/brands/:id` | one brand |
| `PUT` | `/api/brands/:id` | keep a brand, or take it out of a diagram that looks right (`?replace=true`: in the place of one that has the id) |
| `DELETE` | `/api/brands/:id` | remove a brand |
| `PUT` | `/api/brands/:id/font` | give a brand the file of its font |
| `GET` | `/api/fonts/:sha256` | the font of a brand, to draw in |
| `GET` | `/api/patterns` | the patterns: each draws a factory that runs, from the answers to a few questions |
| `POST` | `/api/patterns/:id/make` | make the factory of a pattern and keep it as a diagram |
| `GET` | `/api/diagrams/:id` | the document and its revision |
| `PUT` | `/api/diagrams/:id` | replace (or create under that id) |
| `DELETE` | `/api/diagrams/:id` | delete |
| `GET` | `/api/diagrams/:id/outline` | the diagram as text |
| `POST` | `/api/diagrams/:id/ops` | apply operations (`?dryRun=1`: try them, change nothing; `?strict=1`: accept no warning) |
| `GET` | `/api/diagrams/:id/check` | what is wrong with the picture, in words, and which diagrams were checked and what cures each finding; `?diagram=` for one diagram alone |
| `GET` | `/api/diagrams/:id/threat-model` | [what the drawing shows as a threat model](#get-apidiagramsidthreat-model): its trust boundaries, the flows that cross them and what to look at |
| `GET` | `/api/diagrams/:id/factory` | [how the diagram will run](#factories-and-scenarios) as a factory, and what is left to fix, each finding with its fixes |
| `GET` | `/api/diagrams/:id/scenarios` | its scenarios, the built-in one marked |
| `POST` | `/api/diagrams/:id/runs` | run a scenario on the server, its lead or its load, with a what-if or without, and read what it came to |
| `POST` | `/api/diagrams/:id/undo` | take back the last change |
| `POST` | `/api/diagrams/:id/export` | render to a file |
| `POST` | `/api/sheet` | [one picture of several diagrams](#post-apisheet), a cell for each with its name |
| `GET` | `/api/diagrams/:id/ui` | [the view](#the-view-what-a-person-is-looking-at-and-changing-it): what the person who has it open is looking at |
| `POST` | `/api/diagrams/:id/ui` | change that view: select, show only, focus layers, 2D / 3D, frame, open an inner diagram, say something, show and play a scenario (its part, a what-if, a lens, a piece of work to follow) |
| `GET` | `/api/diagrams/:id/events` | server-sent events for one diagram |
| `GET` | `/api/events` | server-sent events for the whole workspace |
| `PUT` | `/api/tabs/behind` | sent by the app's own page, not by a program: the ids of the workspace diagrams that stand in its tabs behind the one in front |
| `POST` | `/api/diagrams/:id/live` | [live events](#live-events): what a system outside the app is doing, passed on to the tabs that have the diagram open; nothing is saved |
| `GET` | `/api/connect` | [how an agent of the person's own reaches this app](#an-agent-of-the-persons-own): its address, the command, the MCP entry, the diagrams that are open |
| `GET` | `/api/skill`, `/api/skill/:file` | the files of the agent skill, and one of them as text |
| | `/api/agent/…` | the agent chat of the app: see [agent.md](agent.md). A turn (`POST /api/agent/chats/:chatId/turns`) names its `harness` by id and, optionally, a `model` and an `effort` by the ids of that harness's own lists (`GET /api/agent/harnesses` gives them as `models` and `efforts`); left out, the harness answers as it is set up, and an id that is not on the list is refused with `400`. A turn about a diagram may also name a `folder`: the whole path of a folder on the server's computer, in which the agent is started and may read files; it is checked before anything is started, only a server that answers this computer alone takes one (`folders: true` in `GET /api/agent/harnesses`), and each refusal is one sentence with a `code` ([agent.md](agent.md), "The folder the agent works in"). A turn is about a diagram of the workspace (`diagram`, its id) or, sent from a tutorial of the app, about that tutorial: `tutorial: { "lines": [ … ] }` in the place of `diagram`, what the app says of the tutorial in hand (at most 60 lines of 240 characters are read; no diagram is read or written; with both, with neither, or with no line that says anything, `400`). `GET /api/agent/harnesses` says `"tutorials": true` where the server takes such a turn: see [In a tutorial](agent.md#in-a-tutorial). What was said in a chat about a diagram is kept in the workspace's folder `.chats`, one file a chat, so that `GET /api/agent/chats` lists the chats, `GET /api/agent/chats/:chatId` reads one also after the server was started again, and `DELETE /api/agent/chats/:chatId` or `DELETE /api/agent/chats` deletes one or all of them: see [The chats that are kept](agent.md#the-chats-that-are-kept). A message may come with pictures: `pictures`, at most 3 data addresses of at most 2 MB each (a PNG, JPEG, WebP or GIF by its first bytes), in the turn's own request; `GET /api/agent/chats/:chatId/pictures?turn=` gives a message's pictures back, and `GET /api/agent/harnesses` says `"pictures": true` where the server takes them: see [What the agent is given of a picture](agent.md#what-the-agent-is-given-of-a-picture) |
| `GET` | `/api/linked` | [the kept copies of linked diagrams](#linked-diagrams): which copies the workspace's `.linked/` keeps, for a program on this computer: the host, the time of the download and the size of each, as fields and as lines of text; it downloads, checks and removes nothing |
| `POST` | `/api/linked` | [a linked diagram](#linked-diagrams): the server downloads one diagram from an `https` address for the app's own page, after a person said yes there, keeps it in the workspace's `.linked/`, asks the address whether the file has changed when the page asks for a check, and removes the kept copy when a person forgets it there |
| `POST` | `/api/pack-install` | [what an install from GitHub would do](#what-an-install-from-github-would-do): for the app's own page, the server downloads the zip file of one repository on GitHub once and answers what installing the packs of one folder would do; a second request installs the packs that it names, as that answer showed them |
| | `/api/voice…` | [speech](#speech): what a person says to the agent, handed over by the app's own page and passed to a Whisper program, and a line read aloud by ElevenLabs or Cartesia where the server was started with your key for it; the server keeps nothing that is sent |

### GET /api/health

```bash
curl http://127.0.0.1:4317/api/health
```

```json
{ "ok": true, "name": "superglass", "api": 1, "workspace": "/path/to/diagrams", "diagrams": 2, "app": true,
  "pid": 47601, "version": "0.13.0", "built": "2026-11-22T15:26:02.000Z", "appBuilt": "2026-11-22T15:21:40.000Z" }
```

`pid` is the server's process (`superglass stop` uses it). `built` is when the server's own code was built and
`appBuilt` when the web app was (null when it is not built): pictures are drawn by the web app and everything
else by the server, so a web app much older than the server explains a picture that lacks what an SVG shows.

`version` is the version that the server started as. `filesVersion` is there only when the app's files on the disk
are of another version by now: the server runs what it started as until you stop it and start it again.

`app` says whether the built web app was found (needed for the app itself and for picture exports).
`startedBy` is there only when a program started the server for its own use: `"mcp"` for the server an
[MCP process](mcp.md#which-superglass-server-it-uses) starts when none is running.


### GET /api/update

```bash
curl http://127.0.0.1:4317/api/update
```

```json
{ "package": "@inceptionstack/superglass", "version": "0.3.0", "installed": "global", "check": "on",
  "state": "newer", "latest": "0.4.0", "asked": "2026-12-13T21:40:00.000Z", "registry": "registry.npmjs.org",
  "line": "npm install -g @inceptionstack/superglass@0.4.0",
  "whatsNew": [{ "version": "0.4.0", "lines": ["…"] }] }
```

The object of [`superglass update --check --json`](cli.md#output---json-and-exit-codes), without `folder`: its
keys are said there. The server answers from its memory and asks nobody. A copy installed with npm asks npm's
registry about a minute after the server starts and then at most once an hour, and this is what it learned;
until an answer came, `state` is `unknown`. `whatsNew` says what is new in each release newer than the copy
that runs, the newest first; it is `[]` where none is known. Where the server does not look for a newer release, `check` is
`off` and `why` says why. A server that listens beyond this computer (`--host` with anything but `127.0.0.1`,
`localhost` or `::1`) never looks: `why` is `listening`. Any page or program on this computer can read it.

Where the server can install, the app's own page and a program also get `press`, which says how an update by a press
in the page stands (a page of another port gets the rest without it):

| `press` | |
| --- | --- |
| `{ "state": "ready" }` | a press would begin one |
| `{ "state": "refused", "says", "line" }` | it cannot be done here: `says` is why, or `null` where the line says it all, and `line` is the command to type, or `null` |
| `{ "state": "running", "version", "step", "then" }` | one is under way. `step` is `waiting`, `fetching`, `proving`, `installing`, `checking`, `skill` or `restarting`; `then` is there where something is left for you to do afterwards: a list of sentences |
| `{ "state": "failed", "version", "says", "line", "again" }` | the last one failed and the server goes on: `says` is what happened, `line` the command that repairs the copy or goes back to the version before, or `null`, and `again` whether a press may try once more |

### POST /api/update

The button **Update and restart** in the app. It is for a person's press in the page that this server serves: a
request that names no `Origin`, or that of another page, is answered 403, and so is every request to a server that
listens beyond this computer or that others reach through another program. To update from a program, use
[`superglass update --yes`](cli.md).

The body is `{ "version": "0.4.0" }`, the version that `GET /api/update` names as `latest`. Any other is
answered 409, and so is a press while an agent works, a file is written or another update runs, and one for a copy
that is not installed this way: `error` says which. Nothing else is read from the request.

The answer is 202 with `press` as it stands. When it is closed the server installs the version by the rules of
`superglass update`, then a new process of the app takes over the same port. Until then new work is answered 503 with
`Retry-After`, and drawings can be read and saved. Each step is sent as the event
[`update`](#events). It is done when `version` of `GET /api/update` or `GET /api/health` is the new one. If the server is
stopped meanwhile, npm is ended with it. While npm lays the copy it gets up to a minute to put the earlier one back, and the
server ends after it. The last line of its log says how the copy stands.

### GET /api/catalogue

```bash
curl http://127.0.0.1:4317/api/catalogue
```

```json
{
  "theme": "tiles",
  "themes": [{ "id": "tiles", "name": "Icon tiles", "description": "…" }, "…", { "id": "classic", "name": "Classic shapes", "description": "…" }],
  "kinds": [{ "kind": "roundedBox", "name": "Rounded box", "hint": "A step, service or any generic thing",
              "size": { "width": 160, "depth": 80, "height": 28 }, "defaultLabel": "Box" }, "…"],
  "concepts": [{ "id": "ephemeral-agent", "name": "Ephemeral agent", "group": "Agents", "kind": "cloud",
                 "label": "Ephemeral agent", "hint": "Spins up for one task, then goes away",
                 "size": { "width": 104, "depth": 110, "height": 14 }, "picture": true, "sign": true, "fill": "#…" }, "…"],
  "groups": ["Agents", "Agent processes", "People", "Channels", "Triggers", "Workflows", "Harnesses", "Models",
             "Decisions", "Context", "Extensions", "Tools", "Work and code", "CI/CD", "Tests", "Environments",
             "Access and safety", "Flow", "Architecture"],
  "aws": { "categories": ["Artificial Intelligence", "Analytics", "…", "Storage", "General Icons"],
           "concepts": [{ "id": "aws-simple-storage-service", "name": "AWS Simple Storage Service", "group": "Architecture",
                          "kind": "box", "label": "AWS S3", "hint": "Object storage: buckets of files of any size",
                          "size": { "width": 100, "depth": 100, "height": 20 }, "picture": true, "sign": true, "fill": "#7aa116",
                          "category": "Storage", "short": "S3" }, "…"] },
  "colors": [{ "id": "blue", "name": "Blue", "color": "#3d6dff" }, "…"],
  "lineColors": ["…"], "backgrounds": ["…"],
  "values": { "sides": ["auto", "n", "s", "e", "w", "up", "down"], "routings": ["orthogonal", "straight", "curved"],
              "dashes": ["solid", "dashed", "dotted"], "arrowHeads": ["none", "arrow", "dot", "bar"],
              "roles": ["auto", "source", "process", "sink"], "nodeRoutings": ["random", "all", "roundRobin"],
              "looks": ["iso", "top", "front", "side"], "markForms": ["dot", "diamond", "triangle"] },
  "ops": ["addLayer", "updateLayer", "…"]
}
```

A **kind** is a bare shape (`roundedBox`, `box`, `diamond`, `ellipse`, `hexagon`, `parallelogram`, `cloud`,
`cylinder`, `pipe`, `person`, `actor`, `note`, `text`, `zone`, `art`, `image`: sixteen). A **concept** is a ready-made shape
with a colour, a size, a label and data-flow behaviour: they come by section (`groups`), for software
factories (agents, harnesses such as `claude-code` and `kiro-cli`, triggers, models, CI/CD, tests…) and for
architecture (`service`, `database`, `queue`, `gateway`…). Prefer concepts: they make a diagram read well with no
styling. Its `sign` says whether the picture has a mark that `style.markColor` colours (the lists of the command and of
`get_catalogue` write `no sign` where it has none): `fill` colours the picture then.

A concept that is not in the catalogue is refused, and the batch with it. The refusal names every such concept that
the batch sends for a shape, ten at the most, with the concepts that fit what each word means, where there are any
(`"timeout"`: `"wait" or "threshold"`). A word that is a kind is told to be one: `"note"` is sent as
`"kind": "note"`. Where no concept fits, leave `concept` out and send `"kind": "roundedBox"` with your label.

**AWS's services** and their parts are concepts too, in a list of their own: `aws.concepts`, 346 of them in AWS's
24 categories (`aws.categories`, Artificial Intelligence first: AWS Bedrock, its parts and the model families
it serves, AgentCore and its parts, Nova, Q, SageMaker AI; then every service of AWS's icon package, and the zone
AWS account, which is a region: the stage, a picture of it, an SVG, a PDF, a deck and the 3D model file draw
AWS's icon of an account before its title). Each is a
concept like the others, with two fields more: `category`, where AWS shelves it, and `short`, what people call it
("S3"). Its `name` is the service's whole name ("AWS Simple Storage Service"), its `label` what a new shape is labelled
("AWS S3"): the app says "AWS" where AWS itself writes "Amazon" before a name. Its `group` is the section of the catalogue it runs like in a factory. Their ids begin `aws-`; AWS
Bedrock, AWS CodePipeline and the SageMaker endpoint are concepts of the catalogue as well and stand in both lists
under the ids they always had (`bedrock`, `codepipeline`, `sagemaker-endpoint`). `concepts` and `groups` are what
they were. `aws` is about 110,000 characters of JSON: it is there for a program; a model asks the MCP tool
[`get_catalogue`](mcp.md#tools) or `superglass catalogue`, which name the set in one line and list it only when
asked.

A copy built without the AWS pack keeps the id of every AWS shape in a drawing and writes the file back unchanged;
such a shape is a plain shape there. When such a drawing opens, the app says once how many of its shapes come from
the pack. That copy has no AWS door: no AWS button on the rail, no AWS row in the Library's index and no command
AWS services. AWS Bedrock, AWS CodePipeline and the SageMaker endpoint stay under their own families.

An operation takes an AWS concept by its id or by its name (`"concept": "aws-lambda"`, `"concept": "AWS Simple
Storage Service"`; the name as AWS itself writes it, `"Amazon Simple Storage Service"`, is taken as well), the
catalogue's concept first where both lists have the name. What people call it is not
taken, and is answered with the id that is: `"concept": "S3"` is refused with `Did you mean
"aws-simple-storage-service"?`, and so is an id that was guessed as `aws-` and that word (`"aws-s3"`, `"aws-sqs"`,
`"amazon-s3"`), with a part left out (`"aws-bedrock-claude"`: `"aws-bedrock-anthropic-claude"`) or with a word too
many, as Terraform and the ids of Bedrock's model families have it (`"aws_s3_bucket"`:
`"aws-res-simple-storage-service-bucket" or "aws-simple-storage-service"`, the icon of the part first where AWS
drew one; `"aws-bedrock-nova-pro"`: `"aws-nova-pro"`;
`"aws_lambda_function"`: `"aws-res-lambda-lambda-function" or "aws-lambda" or "function"`). Up to three ids
are named, from both lists: beside an AWS word that was written exactly, the catalogue's own concept that is one
letter away or holds the word (`"guardrails"`: `"aws-bedrock-guardrails" or "guardrail"`; `"claude"`:
`"aws-bedrock-anthropic-claude" or "claude-code" or "claude-desktop"`). Nothing is named for an empty text or for
`"aws"` alone. Where a general shape and a named product fit alike the general shape is named first, and a text
that names one maker (AWS, Azure, Google Cloud, Cloudflare) is answered with no shape of another.

An operation also takes a resource type of AWS CloudFormation by AWS's own name of it, written exactly:
`"concept": "AWS::S3::Bucket"`. The app carries the list of them (1,843 types of 274 services, as AWS's
documentation named them on the day `builtin/aws/resource-types.json` says). The shape is labelled with the service's
short word and the type's own words ("S3 Bucket"), wears the picture AWS drew for that very resource where there
is one (`AWS::S3::Bucket` wears the bucket), else its service's picture, and runs as its service runs; a type of a
service AWS drew no icon for is a plain shape in AWS's dark colour. A type is a concept only by that name: it is
no row of `aws` or `concepts`. A search written as AWS writes a type's name lists the types it names, forty at
the most, and says how many more there are (`findCfnTypes`: `"AWS::S3"` answers the types of S3, `"AWS::S3::Buck"`
those whose name holds it); a search by words lists none. A name the list does not hold is refused with the type
that was meant (`"AWS::S3::Bukcet"` and `"aws::s3::bucket"`: `Did you mean "AWS::S3::Bucket"?`).

AWS's resource icons, the signs it draws for the parts of its services (a bucket, a role, a table: 417 of them),
are concepts too and no row of `aws` or `concepts`: an operation takes one by its id or by its name
(`"concept": "aws-res-simple-storage-service-bucket"`, `"concept": "AWS Simple Storage Service: Bucket"`; the name's
colon may be left out, and a refusal names the icon whose name the written words say: `"DynamoDB Table"` is answered
`Did you mean "aws-res-dynamodb-table" or "aws-dynamodb"?`). A part of a service written as people say it
(`"S3 Bucket"`, `"IAM Role"`, `"aws_iam_role"`, `"s3/bucket"`) is no concept's name and is refused, and the refusal
names the icon that AWS drew for that very part first, and then the service:
`Did you mean "aws-res-simple-storage-service-bucket" or "aws-simple-storage-service"?`. It names an icon so only
where the words name AWS, by a service's short word or its name or by `aws` or `Amazon` in front
(`"AWS NAT gateway"`), and the other words are the words of the part, each a whole word, in the singular or the
plural (`"DynamoDB tables"`, `"VPC endpoint"`); `a`, `an`, `the`, `of`, `in`, `to` and `icon` are passed over. Where
AWS drew no part by the words, the icon of the part that people call so is named in its place: `"IAM policy"` is
answered with IAM's Permissions icon, `"AWS STS token"` with its Temporary Security Credential. Every
other text is answered as any text is, with no icon put first: a part that AWS did not draw for that service
(`"KMS key"`, `"S3 bucket policy"`: the service alone), a part without its service and without the vendor's word
(`"NAT gateway"`, `"load balancer"`), a word of the catalogue behind a small word (`"the agent"`: `agent`), words
that a concept of AWS is called by in another writing (`"aws_auto_scaling"`: `aws-auto-scaling`), one word alone
(`"bucket"`) and a word that is no part's (`"bucket for s3"`). If you put `aws` or `Amazon` in front of the name
of a general shape (`"AWS queue"`), the refusal names what AWS has for it first, the icon of the part and then
the service that works like the shape, and the general shape after them:
`Did you mean "aws-res-simple-queue-service-queue" or "aws-simple-queue-service" or "queue"?`; where only one or
two services of AWS work like the shape, they come first even if their name does not hold the word
(`"AWS function"`: `aws-lambda`, then `function`). For seven names the general shape stays first, because the
service is only one narrow kind of the thing: `CI pipeline`, `Decision model`, `Human step`, `IDE`,
`Agent console`, `LLM gateway` and `Automation`. For `function`, `service`, `developer`, `automation`,
`database` and `storage` the icon of AWS with that word is never named first, because it is a part of another
service (a function of CloudFront), and the plural (`"AWS functions"`) is read as the word. A
search by words lists those of which every word names a word of the part, of the id or of the service, its short
word too (`findAwsResources`: `"s3 bucket"`, `"iam role"`), the nearest first and forty at the most, after every
other row. The vendor's word, the possessive's mark and the small words that no icon holds (`a`, `an`, `the`, `of`,
`in`, `to`, `icon`, `icons`) are passed over (`"an iam role"`, `"bucket of s3"`), and a plural names what its
singular names (`"buckets"`, `"addresses"`, `"policies"`). The nearest is the icon whose name the search is, then
those whose part it names whole, then those that hold every word of the search as a word of their own. A part
that people call by another name than AWS is found by that name too, after the icons that their own words find:
`"iam policy"` finds IAM's Permissions, `"sts token"` its Temporary Security Credential.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/agent-flow/ops -H 'Content-Type: application/json' -d '{
  "ops": [
    { "op": "addShape", "concept": "aws-bedrock-agentcore-runtime", "label": "Agent runtime" },
    { "op": "addShape", "concept": "aws-nova-pro" },
    { "op": "connect", "from": "Agent runtime", "to": "AWS Nova Pro", "label": "asks" }
  ]
}'
```

**A search** (`findConcepts` of `src/api`, the `--search` of `superglass catalogue`, `search` of `get_catalogue`) looks
through both lists, and who leads is the rule of the app's library. It has 200 UTF-16 units at the most as it is
written (`LONGEST_SEARCH`; an emoji counts as two): a longer one is refused unread at each of the three, by
`findConcepts` with a `RangeError`. A concept of the catalogue that the words
name (each begins a word of its id, name or label) leads (`bedrock`, `queue`, `claude`). Else an AWS concept leads when the
words are, whole, its short word, its label, its name or its id, ignoring case and the words "Amazon" and "AWS":
`s3` lists `aws-simple-storage-service` and then `storage`, `lambda` lists `aws-lambda` and then `function`. Then
come the concepts of the catalogue that match every word, AWS's that match every word, and those that match some.
A shape whose name has each word of the search whole comes before shapes that have a word only in their hint or inside
another word (`payments` lists `abstract-payments-billing`, then `aws-payment-cryptography`). Where it takes the first
place, an older shape whose everyday words or label say them goes before it (`jobs` lists `work-queue`, then
`abstract-jobs-and-workflows`). An AWS concept named so comes before those that only have the letters (`route` lists
`aws-route-53` before `openrouter`). What people call a shape for short counts as its
name, and typed whole it leads: `hub` is `github`, `lab` is `gitlab`.
Of the concepts of the catalogue that match equally well, one that names a product (`openclaw`, `datadog`,
`cloudflare-workers`) comes after the general shapes, unless a word of the search is the product's own (`openclaw`,
`workers`). A product whose whole label of several words is the search comes before a product that has one of those
words as its own (`cloud cdn` lists `gcp-cloud-cdn`, then `cloudflare-cdn`).
A shape of the pack Text blocks, or of a pack added after it, that has a word of the search only in the id of
its pack comes after the shapes that have the word themselves (`blocks` lists `human-in-the-loop`, then
`text-blocks-title`); a shape of an older pack is still found first by the id of its pack (`part` lists
`data-parts-record`).
A shape that came to a built-in pack after the first set of that pack (today the pack Abstract bindings after
its first fourteen) is the first answer only where the search is its whole name or its whole label, says the
folder of the pack as a word (`abstract`), or is whole words of its name that no other shape is called by; for every
other search it is listed behind every other shape that holds as many of the words.
"Amazon" and "AWS" find no AWS concept: with other words they are passed over (`aws queue` is AWS SQS first),
and alone they find the concepts of the catalogue that are named so (`aws`: `bedrock`, `aws-context` and
`codepipeline`, then the two whose hint says it; `amazon`, the word people learned for it, the first three). A concept of the catalogue is also found by the everyday words of its shape file, where a word of
the search begins one (`tmux` lists `programs-terminal-session`, `kpi` lists `metric`), and one that matches every word
only with such a word comes after AWS's that match every word (`memcached` lists `aws-elasticache`, then `cache`). The set is larger than the catalogue and its names share their words,
so one of AWS's is found only by a word that begins a word of its id, name, label or short word, or of what it is
for (words of three letters and more), or that is a word of its category (`storage` lists Storage); the
everyday words that stand for a concept of the catalogue (`api` for `service`) are the catalogue's own.

**Shape themes.** A document is drawn in one shape theme (`settings.shapeTheme`; the outline names it): the set of
pictures its concept shapes are drawn with. `tiles` is what new diagrams start with; `notation`, `schematic` and `slate`
(three sober sets, each with a grammar of its own), `pictograms`, `silhouettes`, `factory-floor` and `hand-drawn` are the other
picture themes, and `classic` is the plain basic shapes (boxes, clouds, cylinders). A concept a theme has a picture for becomes an artwork shape (kind `art`, its name underneath, its
footprint following the picture), so **sizes differ between themes**. `size`, `fill` and `picture` in the catalogue
are those of one theme: the one new diagrams start with, or `GET /api/catalogue?theme=classic`, or the theme of a
diagram with `GET /api/catalogue?diagram=checkout`. Change a document's theme with
[`setSettings`](#setsettings) `{ "shapeTheme": … }`. The icon set of a [pack](#packs) that is installed in the
workspace is a shape theme too, for as long as the pack is installed: its id is `x-` and the name of the pack's
folder (`x-harbour` for `packs/harbour`), and `GET /api/catalogue` lists it in `themes`.

Not so for a concept that is an AWS service (`bedrock`, `codepipeline`, `sagemaker-endpoint` and every `aws-…`
concept): it is drawn with AWS's own icon in every shape theme that has pictures, so its shape is 100 by 100 by 20
in each of them, and its basic shape in `classic`. Its `fill` is kept and paints nothing while the icon is drawn
(AWS's colours are never repainted; the fill is what Classic shows): an operation that gives such a shape a `fill`
is taken, and the answer's `warnings` say that it paints nothing (a sentence a shape for the first three of a
batch, then one line that counts the rest). And it is not turned: AWS's rule for its icons
is "DON'T: flip or rotate icons". So [`addShape`](#addshape) with a `rotation` other than 0 for such a concept in
a picture theme, and [`updateShape`](#updateshape) or [`updateWhere`](#updatewhere) with a `rotation` other than 0
on a shape drawn with AWS's icon, are refused: `AWS's icons are not turned.` (`0` is taken, and straightens one that
was turned in an older file.) A shape that was turned as a plain shape is upright when a change of shape theme
makes it an AWS icon, and when an operation does (`updateShape` with such a `concept`, `setSettings` with a
`shapeTheme`): the answer's `warnings` say so in one sentence a shape (for the first three shapes of a batch, then
one line that counts the rest).

### GET /api/diagrams

```bash
curl http://127.0.0.1:4317/api/diagrams
```

```json
{ "diagrams": [
  { "id": "checkout", "name": "Checkout", "file": "checkout.superglass.json", "revision": 1,
    "modified": "2026-11-22T13:15:56.110Z", "layers": 3, "shapes": 8, "connectors": 7, "subDiagrams": 0 }
] }
```

Sorted by id. `shapes` and `connectors` count the whole document, sub-diagrams included. A file that cannot be
read as a diagram is listed with an `error` instead of being hidden.

### POST /api/diagrams

Body: `{ "name"?, "id"?, "document"?, "ops"?, "replace"?, "dryRun"?, "strict"? }`, all optional.

- nothing: an empty diagram;
- `document`: a full Superglass document (what `GET /api/diagrams/:id` returns as `document`, or the contents of a
  `.superglass.json` file). It is validated and repaired where possible; repairs are listed in `warnings`. A bare
  document is accepted as the whole body, too. A document posted whole is read as it says, the sides of its
  connectors as sides of the stage, so the contents of a file saved by a copy of Superglass from before
  13 December 2026 (0.3.0 or earlier) are opened by the app or the command line first, which tie each
  connector to the side where it stood, and then posted: `superglass show old.superglass.json --json` answers
  such a file as `document`. A document that would be written longer than a drawing file may be is refused the
  same way (`400`);
- `ops`: [operations](#operations) applied to a new diagram, or to `document` when both are given;
- `replace`: `true` puts the new drawing [in the place of the one that has the id](#making-a-diagram-anew);
- `dryRun`: `true` tries it and makes nothing. The answer is `200` with the same keys and `"dryRun": true`: `id` is the
  id that the diagram would get, `summary` what it would hold and `revision` is 0. There is no `url` and no `Location`;
- `strict`: `true`, with `ops`, refuses operations that [would leave a warning](#no-warning-accepted-strict).

A new diagram starts with one empty layer, "Layer 1" (its id is `l1`). When your ops add layers of their own
and leave that first layer empty and as it was made, it is removed, so the diagram has exactly the layers you
asked for. A diagram inside a shape follows the same rule ([`createSubDiagram`](#createsubdiagram)).

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams -H 'Content-Type: application/json' -d '{
  "name": "Agent flow",
  "ops": [
    { "op": "addShape", "concept": "developer", "label": "Dev" },
    { "op": "addShape", "concept": "orchestrator", "label": "Planner" },
    { "op": "connect", "from": "Dev", "to": "Planner", "label": "asks" },
    { "op": "layout" }
  ]
}'
```

`201 Created`, with `Location: /api/diagrams/agent-flow` and `ETag: "1"`:

```json
{
  "id": "agent-flow", "name": "Agent flow", "revision": 1, "modified": "2026-11-22T13:13:18.669Z",
  "warnings": [], "keptProperties": [], "keptPropertiesCount": 0,
  "results": [{ "op": "addShape", "id": "n1", "position": { "x": 0, "z": 0 } },
              { "op": "addShape", "id": "n2", "position": { "x": 280, "z": 20 } },
              { "op": "connect", "id": "e1" },
              { "op": "layout", "ids": ["n1", "n2"], "layers": ["l1"] }],
  "summary": { "name": "Agent flow", "layers": 1, "shapes": 2, "connectors": 1, "views": 0, "subDiagrams": 0,
               "totalShapes": 2, "totalConnectors": 1 },
  "url": "http://127.0.0.1:4317/?doc=agent-flow", "tabsTold": 0
}
```

`results` is there when ops were given (`position` is where a shape was first put; a later `layout` in the
same batch moves it). `url` opens the diagram in the app. `tabsTold` is how many tabs of the app were told of
the new diagram: an open app adds it as a tab, and it is 0 when no app is open. `taken` is there when you sent no
`id` and another diagram has the one made from the name: it is that one, and `id` is the one this diagram got.
Errors: `400` (bad id, not a document, an op refused: nothing is created), `409` (the `id` is taken: the answer
repeats it as `taken`). For a bad id the sentence names the one that would pass: `Use "bike-shop".` for `Bike-Shop`.

#### Making a diagram anew

To make a diagram again from the start, send the whole of it with `"replace": true`. Do not delete it first: a
page that has it open would let go of it, and there would be nothing to undo.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams -H 'Content-Type: application/json' -d '{
  "name": "Agent flow", "replace": true,
  "ops": [{ "op": "addShape", "concept": "orchestrator", "label": "Planner" }]
}'
```

`200 OK`, with the keys of a diagram that was made and three more (`before` has the name and the counts of the one that was replaced):

```json
{ "id": "agent-flow", "revision": 2, "created": false, "changed": true, "before": { "name": "Agent flow", "shapes": 2, "connectors": 1, "…": "…" }, "…": "…" }
```

- The id is the one you send, or the one made from the name: no `agent-flow-2` is made.
- With no `id`, only a diagram of the same name is replaced: capitals, and blanks at the ends, make no other name.
  "C++" and "C#" both make the id `c`, so the second is refused (`409`), with
  `"standing": { "id": "c", "name": "C++", "freeId": "c-2" }`. Send `"id": "c"` to replace that one, or the free
  id to make a new one. A diagram that was renamed in the app needs its `id` too.
- The new drawing is built and checked first. When an operation is refused, the earlier drawing stays as it was.
- The earlier drawing is one step of [undo](#post-apidiagramsidundo). A page that has the diagram open shows the
  new one and keeps its own steps of Undo. A change made there and not saved yet is put on the new drawing; where
  the new drawing has no place for it, Undo in the page brings it back.
- The runs kept in the diagram stay. Where it has none, those of a `document` that you send are kept.
- `"gone": { "stories": 2, "explanations": 1 }` is there where the earlier drawing had stories or explanations that
  the new one has not: a story counts by its name, an explanation by its words,
  and equal ones as often as they stand. An undo brings them back.
- The same drawing again writes nothing: `"changed": false`, the same revision, no step of undo.
- Where no diagram has the id it is made: `201` and `"created": true`, with no `before`.
- With `If-Match`, only at that revision: else `409` and the current one, or `404` where there is no such diagram.
- A file that cannot be read is not replaced (`422`).
- With `"dryRun": true` nothing is written: the answer is what would become of the diagram, with
  `"dryRun": true`, or the refusal. A disk that is full is met only by the call in earnest.
- Where the earlier drawing cannot be kept for an undo, nothing is replaced (`409`), and the answer says why: a
  folder `.history` that cannot be written to, a full disk.

### GET /api/patterns, POST /api/patterns/:id/make

A pattern is a ready-made factory: a diagram of a process that the app can run. It asks a few questions, such
as how much work arrives in a day, and draws the factory from your answers, with its story and its load.

There are two patterns. `ticket-to-production` is a ticket that coding agents write into a change, which is
checked, reviewed and released. `mailbox-to-reply` is a mailbox: it asks how much mail arrives in a day, how
much of it a filter keeps, whether each mail goes on alone or in batches of twenty, and how many people
approve a reply.

`GET /api/patterns` lists the patterns. `rows` holds each one with its `id`, its `questions` and its `parts`
(the groups of shapes that it draws). Each question has an `id`; `offered` says in one sentence what may be
answered, such as "work is a number from 5 to 400 in steps of 5" or "review is one of: person, agent,
agent-first", and `usual` is the answer it gets when you give none. `text` says the same in lines. This call
changes nothing.

`POST /api/patterns/:id/make` makes the factory of one pattern and keeps it as a diagram.
Body: `{ "answers"?, "name"?, "id"?, "theme"? }`, all optional.

- no body, or `{}`: the pattern with its usual answers, under its own name;
- `answers`: by the id of a question: a number (`400` or `"400"`) or the id of one choice (`"agent-first"`).
  A question that is left out gets its usual answer. At most 7 answers; an answer given as text is at most
  80 characters;
- `name` and `id`: of the new diagram, as `POST /api/diagrams` takes them. Without `id` the id is made from
  the name, with a number after it when it is taken: asking twice makes two diagrams;
- `theme`: the shape theme to draw it in (default: the theme new diagrams start in).

```bash
curl -X POST http://127.0.0.1:4317/api/patterns/ticket-to-production/make -H 'Content-Type: application/json' -d '{
  "name": "Brick works to the shelf",
  "answers": { "work": 400 }
}'
```

`201 Created`, with `Location: /api/diagrams/brick-works-to-the-shelf` and `ETag: "1"`:

```json
{
  "id": "brick-works-to-the-shelf", "name": "Brick works to the shelf", "revision": 1, "modified": "2026-12-23T11:30:59.780Z",
  "warnings": [], "keptProperties": [], "keptPropertiesCount": 0,
  "summary": { "name": "Brick works to the shelf", "shapeTheme": "tiles", "layers": 3, "shapes": 11, "connectors": 16, "views": 1,
               "subDiagrams": 0, "totalShapes": 11, "totalConnectors": 16 },
  "url": "http://127.0.0.1:4317/?doc=brick-works-to-the-shelf", "tabsTold": 0,
  "says": "Made “Brick works to the shelf”: 400 tickets a day, an agent reviews first and a person the risky ones, 3 people to review and approve, a person lets a change into production.",
  "answers": {"work": 400, "review": "agent-first", "reviewers": 3, "release": "gate"},
  "toFix": [],
  "verdict": "Falls behind at Approval: 9.8 an hour arrive there, 4 an hour leave.",
  "standsOn": "It stands on what the people in it typically do: Developer, 1 at once, 10 min each; Reviewers, 3 at once, 20 min each, 20% sent back; Approval, 3 at once, 10 min each, 10% sent back.",
  "text": "Made “Brick works to the shelf”: 400 tickets a day, an agent reviews first and a person the risky ones, 3 people to review and approve, a person lets a change into production.\nAnswers: work=400, review=agent-first, reviewers=3, release=gate.\nNothing to fix.\nFalls behind at Approval: 9.8 an hour arrive there, 4 an hour leave.\nIt stands on what the people in it typically do: Developer, 1 at once, 10 min each; Reviewers, 3 at once, 20 min each, 20% sent back; Approval, 3 at once, 10 min each, 10% sent back."
}
```

The keys from `id` to `tabsTold` are the same as in the answer of `POST /api/diagrams`. `says` is what was
made, `answers` the answers as used and `toFix` what is left to fix. `verdict` says whether the factory keeps
up with the work that arrives, and `standsOn` gives the figures behind that; `text` says the five in lines.
A factory that falls behind is made all the same: the status is `201` and `verdict` says where it falls behind.

Errors, with nothing made: `404` (no such pattern: the answer lists the ids of the patterns), `400` (a body
that is no JSON or no object, a key other than the four, anything after `?` in the address, more answers or a
longer text than `answers` takes, a question that the pattern does not ask, an answer that is not offered, a
`name` or a `theme` that is no text, an unknown theme, an `id` that no diagram can have), `405` (wrong
method), `409` (the `id` is taken), `413` (a body of more than 64 KB).

One factory is made at a time, in the same line as the runs. The server answers `503` with `Retry-After: 5`
when sixteen requests are at work or wait there, or when this one has waited 60 seconds: send the request
again after that many seconds.

### GET /api/brands; GET, PUT and DELETE /api/brands/:id

A [brand](#setsettings) is the look of a company: colours, lines, corners, background, and rules that say which
shapes wear them. The workspace keeps each as a file in its folder `brands`. The file is named by the
id, the word of `format` and `json`, with dots between them. You can keep the folder in git and copy it to another workspace.

Take it from one diagram that looks right:

```bash
curl -X PUT localhost:4317/api/brands/crumb -d '{ "from": "orders", "name": "Crumb & Kettle" }'
```

```json
{ "id": "crumb", "name": "Crumb & Kettle", "colours": 2, "rules": 1, "replaced": false, "changed": true,
  "wornAsItWas": [], "warnings": [], "took": ["background #f7f1e5", "\"box\": fill #4a1d3f"], "left": [],
  "text": "Kept the brand \"crumb\": ..." }
```

- `took` and `left` say in words what was taken and what was not. A value becomes a rule only where every shape
  of its sort was given one; the rule has the one that most of them wear. So the brand laid on the same diagram
  changes nothing. Dashes and arrowheads are left: they say what a connector means.
- To keep a brand that you wrote, send it as the body, as `setSettings` takes it. Every fault is said in one
  answer, and nothing is kept then.
- An id has lower-case letters, digits, `-` and `_`. Where a brand has the id the answer is `409`, and that brand
  stays. With `?replace=true` yours takes its place, with no undo, and `wornAsItWas` names the diagrams that wear the earlier
  one: lay it on each again.
- No brand is kept as `none`: that word takes the brand off a diagram. Where the disk does not take a brand the answer
  is `500` with the reason, and the brand that stood under the id stands as it was.
- `logo` beside `from` is the logo of the brand, as SVG. A drawing has no pictures of a brand, so with
  `?replace=true` those of the earlier brand stay. Where some cannot come along, or its file cannot be read, the answer
  is `409`: it names them, and nothing is written. `?force=true` beside it lets them go.
- The pictures of a brand are judged together, the logo first, with a bound on the work. A picture past it is left out,
  and the answer names it.
- `GET /api/brands` answers `{ "brands": [{ "id", "name", "colours", "rules", "font"?, "logo"? }], "more", "text" }`.
  `"logo": true` stands where the brand has one. A file that is no brand has `error` in the place of the rest.
- `GET /api/brands/:id` answers `{ "id", "brand", "text" }`, with the brand as its file has it.
- `DELETE` removes the file, with no undo. A diagram that wears the brand keeps its look and its rules.
- A workspace keeps 200 brands at the most. A link in the folder, or in its place, is not followed.

A brand can hold its font. Send the file as the body; you need the right to use it:

```bash
curl -X PUT --data-binary @KettleSans.ttf localhost:4317/api/brands/crumb/font
curl -X PUT --data-binary @KettleSans-Bold.ttf "localhost:4317/api/brands/crumb/font?cut=bold"
```

- The answer is `{ "id", "font", "cut", "file", "letters", "changed", "wornAsItWas", "warnings", "text" }`: what the
  font is called, where its file lies, how many letters were measured, and the diagrams to lay the brand on again.
  `?name=` gives the font another name than its own.
- The app reads the file before it keeps it, and draws the words of a diagram that wears the brand in it. It takes a
  `.ttf` or a `.woff` of 512 KB at the most, with TrueType outlines and all letters from A to Z. A `.woff2`, an `.otf`
  and a font that says it may not be put into files, or only whole, are refused, and the answer says what would
  pass.
- `GET /api/fonts/<sha256>` answers that font to draw in, by the SHA-256 of its file, which a diagram that wears the brand
  says in `settings.brand.font.cuts`. It is a `.ttf` that the app writes anew: the outlines and the widths of the
  measured letters, and nothing else of the file. `404`: no brand of the workspace names a file with this hash.
- Where the brand has another file for this cut the answer is `409`. `?replace=true` puts yours in its place, with no undo.
  `?dryRun=true` says what would come of it and writes nothing: ask it for both files before you send the first.
- A diagram that wears the brand keeps the widths of the letters and not the file. When the brand is removed, the font file stays in
  the folder.

Lay it with `{ "op": "setSettings", "brand": "crumb" }`, last in the operations of a new diagram or alone on one
that stands. The command is [`superglass brand`](cli.md#brands-the-same-look-on-several-diagrams), the tool
`save_brand`.

### GET /api/diagrams/:id

```bash
curl http://127.0.0.1:4317/api/diagrams/agent-flow
```

```json
{ "id": "agent-flow", "name": "Agent flow", "revision": 1, "modified": "2026-11-22T13:13:18.669Z",
  "warnings": [], "keptProperties": [], "keptPropertiesCount": 0, "document": { "format": "superglass", "version": 1, "…": "…" } }
```

`keptProperties` names the look properties that the document holds and this version of Superglass does not
know, each name once: they are kept by value (a number written `2.0` comes back `2`), and every answer that
carries `warnings` lists them beside it. The list holds the first 50 names, and `keptPropertiesCount` is the
count of all.

`document` is the whole document, with the main diagram at the top level and the diagrams inside shapes under
`diagrams`. `src/model/types.ts` describes it. You rarely need it: read the [outline](#the-outline), change
things with [operations](#operations).

A diagram under `diagrams` may have a `background` of its own, a colour such as `"#14202e"`: it is then drawn on
that colour alone, without the picture or the gradient of the drawing. Without the word it has the background
of the drawing, and the looks Dark and Neon cover it. [`setSettings`](#setsettings) with a `diagram` sets it.

```json
{ "diagrams": { "g_shed": { "id": "g_shed", "name": "Inside the shed", "background": "#14202e", "…": "…" } } }
```

### PUT /api/diagrams/:id

Replaces the diagram with the document in the body (the document itself, or `{ "document": … }`). The
document is read as it says, the sides of its connectors as sides of the stage, so the contents of a file saved
by a copy of Superglass from before 13 December 2026 (0.3.0 or earlier) are opened by the app or the command
line first, which tie each connector to the side where it stood, and then put: `superglass show
old.superglass.json --json` answers such a file as `document`. A document that would be written longer than a
drawing file may be is refused the same way (`400`).

```bash
curl -X PUT http://127.0.0.1:4317/api/diagrams/agent-flow \
  -H 'Content-Type: application/json' -H 'If-Match: "1"' --data @agent-flow.superglass.json
```

```json
{ "id": "agent-flow", "name": "Agent flow", "revision": 2, "modified": "…", "warnings": [], "keptProperties": [], "keptPropertiesCount": 0, "created": false, "changed": true }
```

- With a stale `If-Match`: `409` and the current revision, and nothing is written.

  ```json
  { "error": "\"agent-flow\" has changed since revision 1: it is at revision 3 now. Read it again and reapply your change.", "revision": 3 }
  ```

- A document identical to what is stored changes nothing: same revision, `"changed": false`, no event. Its
  `warnings` are still those of the document that was sent, as after every `PUT`: what the reader had to
  repair in it.
- When there is no diagram with that id: without `If-Match` it is created (`201`, `"created": true`); with
  `If-Match` the answer is `404`.

### DELETE /api/diagrams/:id

```bash
curl -X DELETE http://127.0.0.1:4317/api/diagrams/agent-flow
```

```json
{ "id": "agent-flow", "revision": 2, "deleted": true }
```

The file is removed. `If-Match` is honoured.

### GET /api/diagrams/:id/outline

The diagram as text (`text/plain`), for reading by people and language models: see [The outline](#the-outline).
The revision is in `ETag` and `X-Superglass-Revision`. Add `?format=json` for
`{ "id", "revision", "outline", "summary", "keptProperties", "keptPropertiesCount" }`: the last two are as
[GET /api/diagrams/:id](#get-apidiagramsid) answers them.

```bash
curl http://127.0.0.1:4317/api/diagrams/checkout/outline
```

### POST /api/diagrams/:id/ops

Body: `{ "ops": [ … ] }` (a bare list works as well). The batch is applied as a whole, or not at all.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/agent-flow/ops -H 'Content-Type: application/json' \
  -H 'X-Superglass-Client: my-agent' -d '{
  "ops": [
    { "op": "addShape", "concept": "rag-db", "label": "Docs" },
    { "op": "connect", "from": "Planner", "to": "Docs", "label": "searches" }
  ]
}'
```

```json
{ "id": "agent-flow", "revision": 2, "modified": "…",
  "results": [{ "op": "addShape", "id": "n3", "position": { "x": 500, "z": 40 } }, { "op": "connect", "id": "e2" }],
  "changed": true, "warnings": [], "keptProperties": [], "keptPropertiesCount": 0,
  "summary": { "name": "Agent flow", "layers": 1, "shapes": 3, "connectors": 2, "views": 0, "subDiagrams": 0, "totalShapes": 3, "totalConnectors": 2 } }
```

`results` has one entry per op, in order, with the ids that were made (and `say`, one sentence of what it did,
where an operation has more to tell than an id: `mergeLayers`, `splitLayer`, `wrapShapes`, `unwrapShape`, `moveInto`, `copyShapes`, `adoptWhatIf`, a
`saveView` that renamed a view, made one the start view or took that mark off it, a `saveView` or `removeView` that moved or ended a slow turn, a `setFactory` that wrote the first page of the design document, a connector that says a shape inside, and an operation that left connectors without the shape inside they said). `warnings` are things that were applied
but deserve a second look (a second shape with a label that is already in use, a duplicate connector, a locked
shape the layout left alone, a shape that is in no group any more because the batch moved or removed the other
shapes of its group, and after a `layout` everything [the check](#get-apidiagramsidcheck) still finds).
Where an `addShape` lays its `file` in a drawing that has no room for it (2,000 files, or 16 MB of files kept
inside the drawing), they say how many files that no shape names any more left the drawing to make room for it:
their count and nothing else of them; undo brings them back.

With `?dryRun=1` (or `"dryRun": true` in the body, there and in [POST /api/diagrams](#post-apidiagrams)) the
operations are tried and answered the same way, with
`"dryRun": true`, and nothing is changed: the revision in the answer is the one the diagram still has, and the
files that a warning says left the drawing are still in it. In the address `1` and `true` ask for it, `0` and `false`
do not, and any other word is answered with `400`, as it is of `strict`. A batch
that changes nothing (a `layout` that left a tidy diagram alone) says `"changed": false` and is not a new revision either, but for a `null`
for `bow` of `updateConnector` that clears a bend from the file. A batch that would
leave the drawing longer than a drawing file may be (104,857,600 characters as it is written) is refused whole and
changes nothing: the message says how long the drawing would be and what to do. A batch whose answers together
(the entries of `results` as JSON, with the `warnings`) would be longer than 100,000,000 characters is refused whole
and changes nothing: the message names the operation that passes that length and says to send the operations before
it as one batch, and the rest after it. When an op cannot be applied the answer is `400`, nothing is changed, and the
message names the op by its position in the list:

```json
{ "error": "ops[0] (connect): \"to\" \"Paymnts\" is not the id or the label of a shape in the diagram. Did you mean \"Payments\"? Shapes there: \"Shopper\" (n1), \"Web shop\" (n2), \"API gateway\" (n3), \"Orders\" (n4), \"Payments\" (n5), \"Order events\" (n6), \"Orders DB\" (n7), \"Sessions\" (n8). Nothing was changed.",
  "opIndex": 0, "changed": false }
```

#### The next step

An answer to operations may have `next`: one step that could come after them, or no such key. It is an offer and no
warning: nothing is wrong where you leave it.

```json
{ "next": { "id": "nested-first", "diagram": "g1", "say": "Next: look at one level inside before you make more: …" } }
```

`say` is the sentence and `id` the row of the table that it comes from; the other keys are what it is about.

| `id` | When |
| --- | --- |
| `layout-fix` | a layout left something that [`fix`](#fix) may cure: `count`, `atLeast`, and the `diagram` or `everywhere` |
| `nested-first` | a diagram inside a shape, `diagram`, is the first of the drawing that has a shape in it: look at it before you make more |
| `same-rule` | the same `updateWhere` was sent for more than one diagram: `"everywhere": true` does it in one |

There is one at most, the first of these that holds, and none after a dry run or a refusal.

Warnings that say the same of several things come as one, with a count and the first few:
`ops[2] (addShape): … The same goes for 4 more: n4, n5, n6 and 1 more.`

#### No warning accepted: strict

With `?strict=1` (or `"strict": true` in the body, there and in [POST /api/diagrams](#post-apidiagrams)) a batch that would
leave a warning is refused whole and changes nothing. The answer is the `400` of any batch that is refused, and its
message lists the warnings, 20 at the most, and counts the rest:

```json
{ "error": "\"strict\" accepts no warning, and this batch would leave 2:\n- ops[2]: …\n- ops[5]: …\nNothing was changed.", "changed": false }
```

A batch that leaves none is answered as ever, with `"strict": true`. Three things that stand among the `warnings` are not
counted, since nothing in the batch is wrong: what a [`layout`](#layout) or a [`fix`](#fix) says of the picture it left (that is for
[the check](#get-apidiagramsidcheck)), and a line that only says where a movement or a data flow shows. With `dryRun` too, the
same batch is tried and nothing is written either way.

Operations are applied **for the interface of the tab that last reported for the diagram** (AI factory or
Basic: `appMode` in [the view](#the-view-what-a-person-is-looking-at-and-changing-it)), and for AI factory when
no tab has; the one operation that differs is [`connect`](#connect).

### GET /api/diagrams/:id/check

What a person would see at once in the picture and a program cannot see without looking, measured on the routes
the app itself draws:

```json
{ "id": "agent-flow", "revision": 7,
  "findings": [
    { "kind": "through", "message": "Connector e4 (\"Planner\" (n1) to \"Docs\" (n3)) runs through \"Coder\" (n2). Move a shape, or route it round with \"fromSide\" / \"toSide\" or \"waypoints\".", "shapes": ["n2"], "connectors": ["e4"],
      "cures": [{ "say": "It bends at 60,-90 and 380,-90.", "sure": true, "operations": [{ "op": "updateConnector", "connector": "e4", "waypoints": [{ "x": 60, "z": -90 }, { "x": 380, "z": -90 }] }] }] }
  ],
  "fixable": 1,
  "operations": [{ "op": "updateConnector", "connector": "e4", "waypoints": [{ "x": 60, "z": -90 }, { "x": 380, "z": -90 }] }],
  "checked": [{ "diagram": null, "shapes": 3, "connectors": 2, "findings": 1 }],
  "notChecked": [], "keptProperties": [], "keptPropertiesCount": 0,
  "text": "1 thing to look at: 1 connector runs through a shape.\n- Connector e4 …\nChecked 1 diagram:\n- main: 3 shapes, 2 connectors: 1 to look at\n" }
```

`keptProperties` and `keptPropertiesCount` are as [GET /api/diagrams/:id](#get-apidiagramsid) answers them: the
look properties that the document keeps and this version does not know. They are no finding, and `text` does
not name them.

**Layers over one another.** Where shapes of different layers lie on each other in the flat view, one cause gives many
findings. The check then looks a second time, with the layers laid apart, and the line after the count says how many
are gone: `29 of these 29 come from layers that lie over one another in the flat view ("Shop", "Kitchen", "Stores").
One operation cures them and moves nothing: { "op": "setSettings", "layersApart": true }.` The answer has the same in
`layersOver`: `gone` (how many), `layers` (their names), `operation` (what to send), `others` (how many findings show
only then; left out for none) and `atLeast` (`true` where the check reached its bound before it had looked at every
diagram again). It is left out where laying them apart would not leave fewer findings. A diagram that has the setting
is checked with its layers apart, as the flat view shows it.

**What was checked.** With nothing asked, every diagram: the main one, then each diagram inside a shape.
`checked` has a row for each (`diagram`: `null` for the main one, else its id, with its `name` and `inside`,
the label of the shape it is inside; `shapes`, `connectors`, and how many of the `findings` are in it), and the
text ends with the same: `Checked 3 diagrams:`, then a line each, such as
`- g2 "Inside Back" (inside "Back"): 4 shapes, 2 connectors: 2 to look at`.

**One diagram alone: `?diagram=`.** `main` (always the main diagram), or a diagram inside a shape by its id
(`g2`) or its name. The answer then has that diagram's findings, `notChecked` lists the others, and the text ends
`Not checked: main, g1 "Inside Front". Leave "diagram" out to check them all.` A word that names no diagram is
refused (400) with every diagram's id and name, and so is a query word that is neither `diagram` nor `cures`: a
misspelt word is never passed over.

**What cures it.** Where the check finds something, it also plans what [`fix`](#fix) would do. A finding that `fix`
cures has `cures`: what it does in words (`say`), `"sure": true`, and its `operations`. One that `fix` leaves has `why`:
`shape` (a shape has to move, or words or an amount have to change), `layers` (layers lie over one another in the flat
view), `colour` (a colour is yours to choose), `no-way` (no way is clear while the shapes stand where they stand),
`locked` (an end on a locked layer), `later` (not there in the first phase) or `bound` (the plan ended before it). `fixable` is how many can be cured, and
`operations` is all of that in the order to send it: each was tried with those before it, so one of them alone is
likely to help and not certain. The plan of a check is short: in a large drawing `"fixableAtLeast": true` says that
`fix` may cure more. A label that `fix` did not come to, and that has a free place along its line, has that place with `"sure": false`. A label that nothing cures has a way that `fix` never takes, with `"sure": false`: its words go off
the picture and onto the connector's card, under the explanation that stands there. It is left out where the words would
read otherwise there, and for the rest of the labels where a drawing has very many of them. So has a name that cannot be
read, where the app chooses its colour, and a finding that comes from layers over one another: its first cure is the
setting that lays them apart. Send that one before `fix`, then check again. `?cures=false` leaves all of this out, for
whoever needs the findings alone.

| `kind` | |
| --- | --- |
| `overlap` | two shapes of one layer overlap, or a shape straddles the edge of a zone |
| `stacked` | shapes of different layers are on top of each other when the layers are overlaid (the 2D view, SVG, slides) |
| `through` | a connector runs through a shape it is not attached to (or through the caption under one) |
| `shared` | two connectors that share no shape run along one line, so they read as one connector |
| `label` | a connector's label lies on a shape. Where [`fix`](#fix) knows a cure, the sentence ends in that one operation, to be copied into a file of operations: `Send { "op": "updateConnector", "connector": "e31", "labelAlong": 0.2 }: its label then stands clear.` So it does where a place along the line was tried and is free. Where no place was tried, in a large drawing or for a label that somebody placed, the sentence says so and names what to try: `No free place along its line was looked for: send { "op": "fix" }, which looks for one, or try { "op": "updateConnector", "connector": "e31", "labelAlong": 0.3 } or another number from 0 to 1, then check again.` It says that the connector is too short or hidden only where the places were tried and none is free. Of such a label no `label-near` or `labels-crowded` stands beside the finding. Else, where the label's text is larger than 13 the sentence also names the property that makes it smaller: `fontSize` in the connector's `style`, else `connectorFontSize` in `setSettings`. The sentence names five shapes at the most and counts the rest, and `shapes` holds the ids of those it names |
| `words-over` | the labels of two connectors lie on each other in the flat view, so that neither can be read: their letters meet. `connectors` holds both. Where [`fix`](#fix) knows a cure the sentence ends in that one operation: `Send { "op": "updateConnector", "connector": "e4", "labelAlong": 0.9 }: both labels can then be read.` `fix` moves no label that somebody placed (`labelAlong`): the sentence gives the place for it all the same, and the cure has `"sure": false`. Labels that only stand close are the note `labels-crowded` |
| `empty-zone` | a zone with no shape inside it |
| `tight-label` | a label the app cannot fit on its shape: it wraps a name at the shape's room and shrinks its letters down to 60 per cent, and the label is still taller than the room, or a word is wider than the shape. The sentence says how much (`… it is 9 lines, 19 px taller than the shape's room`). A label the app fits is not reported |
| `name-covered` | the name written under a shape is covered in the flat view by another shape of its layer: a quarter or more of the letters of one of its lines. `shapes` holds the shape of the name, then the one that covers it. The sentence ends in an operation that moves one of the two to a free place in its zone, such as `{ "op": "updateShape", "shape": "n4", "position": { "x": 440, "z": 140 } }`. The first ten names of a diagram get such a place, each tried with those before it. Where none is free near by, or the layers lie apart in the flat view, the sentence says to move one of the two or to use `layout`. Not reported: two shapes that overlap (`overlap` says so), and a shape that is seen through, a text or a zone over a name |
| `loop` | a connector loops over itself: it doubles back on itself, crosses itself (two of its legs cut each other, or one ends on or runs along another), or goes round its own end (a side of it is held, or its bend points lead it past one of its own two shapes on both sides, and the line runs round that shape where the app's own way would be shorter: usual after an operation moved a shape). The sentence ends in the operation that straightens it, such as `{ "op": "updateConnector", "diagram": "g2", "connector": "e3", "fromSide": "auto", "toSide": "auto" }`. It was tried on the whole drawing, with those named before it: the loop goes and nothing else comes. Where something else would come, the sentence says so and what else to do; in a very large drawing it names the fields to try, and where the diagrams before it took the tries of this check it says to check its diagram alone. A way round that a person laid out corner by corner with bend points, and two connectors that cross each other, are not reported |
| `crowded-loop` | a loop has no room: a loop is the thing that runs from one shape out to another and back, and this one lies over another loop at a shape that the two share, or cannot be seen because its two shapes lie on each other. The sentence names the loops and the shape to move, and the finding carries `loops`, the ids of the loops it names |
| `sankey-crowded` | a column of a Sankey holds more bars than its frame has room to name: the sentence says the column, how many bars it holds and how many names have room, and how many bands are thinner than 1 and drawn as a line |
| `empty-layer` | the layer that a diagram started with (`Layer 1`) is shown and holds nothing, while something is drawn in the diagram: it stands as a blank sheet in 3D. The sentence ends in the operation that removes it, such as `{ "op": "removeLayer", "diagram": "g1", "layer": "l3" }`, and the finding carries `layers`, the id of that layer. Not reported: a hidden layer, a diagram with nothing drawn in it yet, a layer that a later phase fills |
| `name-unread` | a name stands in a colour that somebody set for it (`textColor`) and that cannot be told from what it stands on: a contrast under 3. A name on its shape is read against the fill, the label of a connector against its plate, and a name beside its shape, a text and the title of a zone against the canvas and the zones that lie there. A gradient counts by both ends and its middle. On a middling colour, where the automatic ink stays under 3 too, a colour that does as well is not reported. The sentence ends in the operation that lets the app choose, such as `{ "op": "updateShape", "shape": "n1", "style": { "textColor": "auto" } }`. Not judged: a name on artwork's own face, over another shape, on a picture, a see-through fill or a tab, on a layer with a solid sheet, a name beside a bar of a Sankey, and a label with no plate. A batch that gives a name such a colour, or lays such a canvas under it, says the same once in its `warnings`, with how many more there are |
| `copy-behind` | a copy that [`insertDiagram`](#insertdiagram) put inside a shape is behind its original, a diagram of the workspace that was changed since. The sentence names the original and the shape, and has the operation that brings the copy up to date; several copies of one original are one finding. A copy that follows its original has a finding of its own, which says why it was left alone. `cures` has that operation with `"sure": false`, and `fix` leaves it. A change of places and looks alone puts no copy behind |
| `too-large` | the drawing is too large or too crowded to check whole: the check counts its work and stops at a bound. This finding is the first of `findings`. Its sentence says what was looked for to the end in the diagram where it stopped and what was not, whether anything was found until then, and what to do next: `{ "op": "layout" }` where shapes of that diagram overlap, the check of that diagram alone where the diagrams before it took most of the work, else a picture of a part. After it comes what the check found until it stopped, 100,000 findings of shapes and connectors at the most, and where a loop has no room or a Sankey is crowded in the diagram where it stopped. A diagram that it did not reach is in `notChecked`: `diagram` checks it alone |

**Notes.** `notes` (left out where there is none) is what is worth a look and is nothing to fix, each with
`kind`, `message` and `shapes`: `sankey-uneven`, a Sankey with bars that take in and send on unequal amounts;
`sankey-not-followed`, a Sankey with bars whose place by hand it does not follow;
`prompt-missing`, shapes whose `style` says a `prompt` that their first line does not begin with, as a file can
bring them: send the label again and the sign is laid, or take the prompt off;
`empty-layer`, layers that somebody named and that hold nothing yet, one note for all of a diagram, with their
ids in `layers`; `empty-diagram`, a diagram inside a shape with nothing in it: draw in it, or take it off with the
operation in the sentence; `crossings`, how many pairs of connectors of a diagram cross in the flat view;
`joined-in-words`, a connector that comes onto the line of another under the words of that one, so that it seems to
end at them; `joined-at-end`, a connector that arrives at a shape at the point where another leaves it, so that its
arrowhead lies on the start of that line, or beside another that leaves by the same side, where the two run on along
one line, or that comes to it for 100 units or more along the line on which another leaves it; it is also two
connectors with no shape in common that turn away from each other on one line, each to the arrowhead at its own
shape, so that they read as one with a head at each end. `connectors` holds both, the one that arrives first, and
`shapes` the shape where they meet, or those two shapes. The sentence ends in an `updateConnector`
that was tried on the drawing: it leads the two apart, lays neither along the line of a third so, and the check
then finds nothing that it did not find before, sent with the operations of the notes above it or alone. It ends in
`Try another "fromSide" or "toSide"` where the drawing is too large to try. A check of a file with many diagrams tries
so many operations and no more: past that a note says to check its diagram alone. Of more than five in a diagram the
last note counts the rest, and says which they are where none of the five has an operation. Connectors that only share
their last stretch are not named;
`along-edge`, a connector that runs along the edge of a shape that it does not join, so that it seems to come out of
it: `connectors` holds the connector and `shapes` the shape. The sentence ends in an operation that was tried on the
drawing: an `updateConnector` with another side or with bend points, or an `updateShape` that moves the shape a little
off the line. Once it is sent the check finds nothing that it did not find before, and no more connectors cross. Where
no way is clear the sentence says so and names the shape to make room at, and it says so too where the drawing is too
large to try every way;
`shape-behind`, a shape that is more than half behind another in the 3D view: `shapes` holds it and the one before
it. One that shows more of itself all the same than the whole of the shape before it is left out, and so are two
shapes that stand in one another; `hidden-in-3d`, a name of which another shape
hides a quarter of the letters of one line or more in the 3D view, where the plate that shows such a name has no
room at its shape, and a name too small to read whose plate has room only on another shape: `shapes` holds the
shape whose name it is and the other one; `words-behind`, words of a
connector that a shape hides in 3D, with the shape in `shapes` and the connector in `connectors`; `words-on-head`,
words of a connector that lie on an arrowhead in 3D that no shape hides, with the connector in `connectors`;
`name-crossed`, a name under its shape with the line of a connector through its letters in 3D: `shapes` holds the
shape and `connectors` the line; `names-meet`, two names under shapes of two layers that run into each other in 3D,
with both shapes in `shapes`; `small-in-3d`, the names under 8 px high in a 3D picture of 1600 x 1000 px that
no plate shows, in one note, with the shapes in `shapes`; it says what makes them large enough, and which of them a
shape stands before in part, so that a larger picture does not help them; `copy-original`, a
copy whose original is no longer in the workspace or cannot be read, or that follows it and has not all of it;
`copy-not-following`, a copy that the drawing says to follow its original, where nobody asked for that in this
workspace; `part-unseen`, parts of figures whose `opacity` is
under 0.05, so that nobody sees them. Those of 3D are reckoned from the view that the diagram opens with, else from
the usual one, as a picture from there has them: fitted to the whole diagram, with its names laid out in that frame. Several hidden shapes are one note with their count and the first three by name, and so are several hidden names and
the words of several connectors behind shapes: `shapes` or `connectors` then holds all that are hidden. More than five
words on arrowheads are one note too.
`labels-crowded`, the labels of two connectors that stand so close that they read as one, in the flat view or in
3D (the sentence then begins with `In 3D`), with both in `connectors`. Two that lie on each other in the flat view are the
finding `words-over` and are not said here. Of these, of
`name-crossed` and of `names-meet` a diagram is told five at the most. The sentence ends in an operation, such as
`{ "op": "updateConnector", "connector": "c1", "labelAlong": 0.35 }`. That place was tried: the two are then apart,
no other two labels read as one in either view, and no label comes to lie on a shape. Where no place along either
line does it, and in a diagram of more than 400 connectors, the sentence says to make room. Send the operations of
one diagram together: each was tried with those before it. [`fix`](#fix) and [`layout`](#layout) send them by themselves,
for a label whose place nobody set. Two connectors that share a shape and say the same word
are not reported. `label-near`, the label of a connector with less than 4 units between it and a shape, the edge of a
zone or another label in the flat view: `connectors` holds the connector, or both, and `shapes` the shape or the zone.
Its sentence ends in an operation of the same kind, tried the same way: the label is then clear of everything. With
those of `labels-crowded` a diagram is told five at the most.
`words-on-line`, the words of a connector on the line of another in the flat view: `connectors` holds the one with the
words, then the one with the line. The sentence ends in the `labelAlong` of a place that is clear in the flat view, or
says that no place along its own line is free. A line that runs along that of the words is not reported, and more than
five in a diagram are one note, whose `connectors` are those with the words.
`reading-left-out`, the diagrams that were not looked through for what is hard to read, by name in one sentence: the
notes of 3D and those on labels have a bound of their own over the whole drawing, and past it they are left out. The
findings are the same with them and without. The sentence ends in the next step: `{ "op": "layout" }` for the diagrams
with shapes that overlap, else a picture.
The text says them under `Noted, nothing to fix:`. Where one says that something is hidden or crossed in 3D, the text
names the camera of a picture that looks from where the least is: [`clearest`](#exports). In a diagram of 60 shapes
and connectors at the most, and where no more than five diagrams have such a note, the check looks from there too and
says what it found, as `clearest` beside the notes: `clear` where it found none of it badly hidden from there,
`fewer`, or `none` where no other side hides less.

A finding in a sub-diagram carries `"diagram": "g1"`. Hidden layers are left out. An empty `findings` means the
picture can be trusted to show what the diagram says: the text then reads `Nothing to fix: no shapes overlap, no
connector runs through a shape, along another or round on itself, no shown layer is left empty, every label has
room on its shape at the size the document draws it. Judged flat, and in 3D from the usual view only.` The
words on empty layers are left out where a note names one, and where a diagram that was checked has no shape. A
diagram with a start view is judged from that in 3D (`from the start view only`), and what another view hides is not
looked for. Each row of `checked` says it as `in3d`, `usual` or `start`. Where a diagram was not judged in 3D, seen from
nearly level or from right above or left out for its size (`reading-left-out`), the row has no `in3d` and a text with no finding says `Judged in the flat view. In 3D: look at a picture.` Of a start view under 26 degrees over the ground with two names or more the row says `low`, and that text `Names are not judged from so low a view. A picture with the camera "clearest" looks from where the least is hidden.`

The check is of the drawing as the document draws it. Whether a name has room is not judged for a name on
artwork's own face, a caption under a shape and a zone's title. **What a picture does to names is said, and is no finding.** In a flat picture
of a wide diagram a name that would be under 11 px is drawn again at 11 px, and where that does not fit on its
shape it stands beside the shape, wider than it. So each diagram's line of `Checked …` says how many names a
picture of the whole of it, at the usual 1600 x 1000, draws so (the row's `smallNames`), and how many of them find no
room beside their shapes and stay small (`smallNamesLeft`, left out where every one has room). Last it says what makes them
large enough (`smallNamesStep`): the least larger picture that has none of them, or parts where there is none or some of
them find no room:
`- g1 "Inside Platform" (inside "Platform"): 43 shapes, 0 connectors: nothing to fix. In a picture of 1600 x 1000 px at least 42 names are under 11 px: they are drawn again beside their shapes, wider than them. A picture of 1900 x 1200 px makes them 11 px.`
("At least": the picture's scale is reckoned as a bound, from its size and the export's margin.) Under a flat picture
itself a sentence counts the names that stay small there, as the page drew them
([exports](#exports)). The MCP tool `screenshot_diagram` says under a 3D picture whose names face the camera that they stand on plates above their
shapes, with the ones of more than one line. In 3D a name that the shape before it hides is drawn on a plate at its own
shape too, up to 16 px high: beside it, or up to 28 px further out with a line to it. It is then not counted as
hidden. No plate lies mostly on another shape: a name with no other place is left out, and counted. So is a name that
its own shape stands before, as seen from behind, where no plate shows it. The title of a zone stands at its zone and at
no shape outside it; where it finds no such place it is left out.

### GET /api/diagrams/:id/threat-model

Reads the drawing as a threat model: which zones and lines are trust boundaries, which flows cross one, and
what a person may want to look at. It reads no query word: one that is sent changes nothing.

```json
{ "id": "bike-share", "revision": 3,
  "read": { "boundaries": ["\"Bike share cloud\"", "\"Data tier\""], "shapes": 6, "flows": 5, "crossing": 2 },
  "crossings": [
    { "diagramId": null, "flow": "e2", "sentence": "\"Dock\" to \"Gateway\" says \"HTTPS\": into \"Bike share cloud\"." },
    { "diagramId": null, "flow": "e5", "sentence": "\"Gateway\" to \"Rentals database\" says nothing: into \"Data tier\"." }
  ],
  "rows": [
    { "code": "crossing-unsaid", "name": "Protection not said", "level": "warning", "sentence": "\"Gateway\" to \"Rentals database\" crosses \"Data tier\" and does not say how it travels.", "diagramId": null, "flows": ["e5"], "boundaries": ["n4"] }
  ],
  "unlisted": 0,
  "text": "Read from the drawing: 2 trust boundaries, 6 shapes, 5 flows. 2 flows cross a boundary.\n…\nRead from the drawing. It says nothing about the system as built.\n" }
```

- `read` is what was read, in the main diagram and in each diagram inside a shape. A trust boundary is a zone
  of the kind "Trust boundary" (`threat-trust-boundary`) or "Boundary" (`boundary`), or a "Trust boundary
  line" (`threat-trust-line`); a zone of another kind is not read as one. `boundaries` names each boundary of
  a diagram, the zones first, the outermost first, then the lines: at most 100, and `boundariesUnlisted`
  counts the rest (it is there only when some are not named). `levels` names the levels of trust of the main
  diagram, the least trusted first (at most 100; `levelsUnlisted` counts the rest), and is there only when
  that diagram shows levels: it lies on several layers, each layer that holds a shape holds a trust boundary,
  and a flow that crosses a boundary ends on another layer than it began on. `levelsInside` has one entry
  for each diagram inside a shape that shows levels (at most 100; `levelsInsideUnlisted` counts the rest):
  its `diagramId`, `diagram` (its name in quotes, or its id where it has no name) and its own `levels` and
  `levelsUnlisted`; it is there only when such a diagram shows levels. `shapes` counts the shapes that are
  no boundary, `flows` the connectors between them, `crossing` the flows that cross a boundary.
- `crossings` has one entry for each flow that crosses a boundary: a connector with one end inside a zone and
  the other outside it, or with its two ends on the two sides of a line, on the layer of the line and within
  its length. The sentence names its two ends, the words on it, the boundaries it leaves, those it enters
  and the lines it goes across; in a diagram that shows levels of trust it then says `It falls into more
  trust.` of a flow that ends on a lower layer and `It climbs out.` of one that ends on a higher layer, and
  nothing more of one that stays on its layer. At most 100 are listed; `read.crossing` counts them all.
- `rows` is what to look at, `"warning"` (worth fixing) before `"hint"` (an idea): a flow that crosses a
  boundary and does not say how it travels or names a protocol that is not encrypted, a flow that skips a
  level of trust, a data store reached from outside its boundary (a zone: a line has no inside). A flow
  that crosses a trust boundary skips a level where the two layers it joins and a layer it passes each
  hold a trust boundary; the row names only the passed layers that hold one. A layer without a trust
  boundary is no level: a flow that begins or ends on one, or that passes only such layers, has no such
  row, and such a layer elsewhere in the diagram takes no such row away, so a row can stand in a diagram
  whose levels the answer does not name (`read.levels`, `read.levelsInside`). `flows` and
  `boundaries` are the ids of the connectors and boundaries of the row, at most 100 of each: `flowsUnlisted` and `boundariesUnlisted` count the
  rest and are there only when a list is cut. `diagramId` is the diagram inside a shape the row was read in
  (`null`: the main one). At most 100 rows are listed; `unlisted` counts the rest.
- `text` is the same list as plain lines: what was read, the flows that cross, what to look at. Its last line
  is always `Read from the drawing. It says nothing about the system as built.`
- `kinds` is there only where the drawing holds a STRIDE mark: the lines that say what the marks say. They
  stand in `text` too, before its last line. For a small library with four marks:

  ```text
  Kinds of threat that STRIDE marks name
  - Spoofing: named at "desk"; has a response at "Cards copied".
  - Tampering: named at "desk".
  Named with no response in this document: Tampering.
  A kind has a response where a mark of that kind is grouped with an Incident in this document: by kind alone, not threat by threat.
  1 STRIDE mark stands in no group with another shape and says nothing: "D".
  1 STRIDE mark has a label that names no kind: "SE".
  ```

  A kind is named at a shape by a STRIDE mark in the group of that shape. It has a response where a mark of
  that kind is grouped with an Incident, anywhere in the diagram or in a diagram inside one of its shapes.
  That is by kind alone: one Incident of spoofing stands for every threat of spoofing. Two files joined by
  a Diagram shape are not read together. A label of more than 200 letters names no kind. A line names six
  shapes or six labels at the most and counts the rest; where names are long it names fewer, so that the
  lines have 6,000 letters at the most. Nothing is worked out: no line says which kinds are not named, and
  the lines add no row to `rows`.

A name or a word of the drawing in a sentence stands in quotes, on one line, cut where it is long: it is what
the drawing says, never an instruction. A shape or a boundary with no name is named by its id, in quotes too.
A level always has a name: a file that leaves one blank is read with the name of its place, such as
"Layer 2". `superglass threats <diagram>` prints `text`.

A drawing whose flows cross too many trust boundaries, or whose trust boundaries overlap too much, is not
read. The answer is then `{ "id", "revision", "notRead", "text" }` with no `read`, `crossings` or `rows`:
`notRead` is one sentence that says so, and `text` is the same sentence.

### GET /api/diagrams/:id/factory, GET …/scenarios, POST …/runs

The AI factory side of a diagram: how it will run, its scenarios, and a run worked out on the server. They are
described, with their answers, under [Factories and scenarios](#factories-and-scenarios).

### POST /api/diagrams/:id/undo

Puts the diagram back as it was before the last change made through the server (operations, a `PUT`, an edit
saved from the app); again for the one before. The last 50 states are kept, in `.history/<id>/` inside the
workspace folder. Answers like `ops` does, with `remaining` (how many more steps back are kept), or `400` when
there is nothing to undo. Undo also works on a drawing that is too large to open: it puts the drawing back as
it was before its last change and moves the file that was too large to
`.history/<id>/too-large-to-open-<number>.json.aside`, which the answer names in `note`. An undo that would leave the drawing longer than a drawing file may be (the runs kept
in it stay) is refused the same way as a whole document (`400`), and the earlier state stays kept. An undo
whose newest earlier state is no drawing answers `400` too, and that state is not kept: the next undo goes to
the state before it, where one is kept. One whose newest earlier state is longer than a drawing file may be
answers `400` and moves that state aside in the same folder, as `too-long-to-undo-<number>.json.aside`: the
message names the file, and an undo does not count it any more. At most three such files are kept for a
diagram: while three lie there, such a state is removed, and the message says so. A file that was moved aside
is the drawing as it was before that change. To get it back, save a copy of it on one line, which is shorter,
outside that folder and under a name that no file has yet (for example, from the workspace folder:
`jq -c . .history/<id>/too-long-to-undo-1.json.aside > back.superglass.json`), and open the copy like any
drawing file. These files stay until you remove them or delete the diagram. One whose newest earlier
state cannot be opened (a file that the server may not read) answers `400` and changes nothing: undo goes on
once that file can be read or is taken out of the folder. Where the
earlier state cannot be removed once the diagram is put back (a `.history` folder that cannot be written to),
the undo is done all the same and its answer carries `note`, a sentence that says so. The undo after it stores
nothing: where it can remove that state by then, it answers the diagram as it is, with `unchanged: true` and a
`note`; while it cannot, it answers `400`. Undoing is
itself not kept: there is no redo. The runs kept in the diagram
(`keep` of [a run](#post-apidiagramsidruns)) are records of what was seen, not changes: keeping one is not a
step to undo, and an undo leaves every kept run as it is, also one that was kept after the change it takes back.

### POST /api/diagrams/:id/export

Body: `{ "format": "png", "options": { … } }`. The answer is the file itself, with its content type and a
`Content-Disposition` that names it after the diagram (and after the scenario, when `options.what` asks for
the story, the results or a trace of one). See [Exports](#exports). What is exported, and how, is said inside
`options`: a field beside `format` and `options` (a `"what"` there, say) is refused with `400` and is never left
unread.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/export -H 'Content-Type: application/json' \
  -d '{ "format": "svg" }' -o checkout.svg
```

### POST /api/sheet

One picture of several diagrams, to see at once which of them needs a second look: a cell for each, with its
name and its id under it. `of` names 1 to 20 diagrams; with `diagram` a cell is of the diagram inside a shape,
by its id or its name. Ask for more diagrams in a request of their own.

```bash
curl -X POST http://127.0.0.1:4317/api/sheet -H 'Content-Type: application/json' \
  -d '{ "of": [ { "id": "shop" }, { "id": "shop", "diagram": "g1" }, { "id": "mill" } ], "options": { "mode": "3d" } }'
```

```json
{
  "png": "<base64>", "width": 2400, "height": 1680,
  "cells": [
    { "id": "shop", "diagram": null, "name": "Shop", "ok": true },
    { "id": "shop", "diagram": "g1", "name": "Inside the till", "ok": true },
    { "id": "mill", "diagram": null, "ok": false, "error": "There is no diagram called \"mill\" in the workspace.", "status": 404 }
  ]
}
```

Each cell is drawn on a stage as small as itself, so that the names of the shapes are read there: about fifteen
of them in a sheet of twenty. A diagram that could not be drawn keeps its cell, which says why; `status` is what a request for it alone would
be answered with. The answer is `503` only where nothing can be drawn at all. `options` takes `mode`, `view`,
`theme`, `background` and `labelMode` of [an export](#exports), for every cell alike: a sheet shows whole
diagrams, each at one size. With `"view": "clearest"` a cell that was drawn has `seenFrom`, from where it is seen
(`"20 degrees round, 35 up"`, or `"the usual view"`): each diagram has a clearest view of its own.
A cell in whose picture an option changed nothing, such as `labelMode` in the flat view, has `said`, a list with a sentence for each. One sheet is made at a time, up to four of its cells side by side. A request that is
closed ends its sheet.

---

## Operations

An operation is a JSON object with an `op` name. Operations are what `POST /api/diagrams` and
`POST …/ops` take, and what `applyOps(doc, ops)` in `src/api` applies.

**Referring to things**

- A **shape** is named by its id (`n4`) or its label (`"API gateway"`). Labels are matched exactly first, then
  ignoring case and spacing. The reference must fit exactly one shape: when two shapes share a label, or none
  has it, the op is refused and the message lists what is there. A shape of another diagram is not found: the message
  says which `diagram` has it, or all of them where several have one of that id or label.
- A **layer** is named by its id (`l2`) or its name (`"Services"`). Layer names are unique.
- A **connector** is named by its id (`e3`), its label, or its two ends: `{ "from": "API", "to": "Orders" }`.
- A **loop** is named by its id (`h1`) or its two shapes: `{ "home": "Coding agent", "end": "Tests" }`. A text
  that it says never names it.
- **New ids** are short and predictable: `n1, n2…` for shapes, `e1…` connectors, `h1…` loops, `l1…` layers,
  `g1…` sub-diagrams, `v1…` saved views, `u1…` groups. They come back in `results`. `addLayer`, `addShape`, `connect`,
  `addLoop`, `wrapShapes`, `groupShapes`, `createSubDiagram` and `insertDiagram` also take an `id` of your own (a letter,
  then letters, digits, `_ - . :`, 64 at most), which later ops in the same batch can use.
- **An id is used once in its own diagram.** Two diagrams of a document may each have a shape, a connector, a
  layer or a loop of the id `db`; an op means the one of the diagram it works in (`"diagram"`, or the main
  diagram without it). The ids of diagrams, groups, saved views, stories, phases and decisions are used once in
  the whole document, and no shape, connector, layer or loop takes the id of a diagram, a group, a view, a story
  or a phase. An id that the diagram has is refused, and so is an id that an earlier op of the SAME batch
  removed: a batch keeps every id it has met until it has ended (the shapes a `removeShape` names and the
  connectors and loops that go with them, a `removeConnector`'s connector, a `removeLoop`'s loop, a
  `removeLayer`'s layer with its shapes and their connectors, the shape an `unwrapShape` dissolves). What went
  with the diagram inside a removed shape is free for another diagram. The refusal is the same for both and says
  the two ways on: `"id" "n4" is already in use in this document. Leave "id" out to get a fresh one. If an
  earlier operation of this batch removed it, it stays in use until the batch has ended: to change a shape's
  picture and keep the shape, use updateShape with "artSvg"; to put another thing under the id, send a second
  batch.` To give a shape a new picture, [`updateShape`](#updateshape) with `artSvg` keeps the shape, its
  connectors and its places in the scenarios. To put another thing under an old id, remove in one batch and add
  in the next: whatever still names the old id then points at the new thing (a decision about the removed shape,
  a movie's camera mark that frames it, and a phase's change of it until the drawing is next read from its
  file), so leave `id` out for a fresh one where that is not meant. A fresh id (no `id` written) skips a removed
  id too.

**Working inside a shape's own diagram.** A shape can "explode" into a diagram of its own (a sub-diagram).
Every op except `setSettings` takes `"diagram": "<sub-diagram id or name>"` and then works inside that
diagram: its layers, its shapes. Without `diagram` an op works on the main diagram. `setSettings` takes it
beside `background` alone. [`setNotation`](#setnotation) without it turns every diagram.

**Colours** are `#rgb` / `#rrggbb`, or a name from the catalogue: `white, smoke, slate, ink, red, orange,
yellow, green, teal, sky, blue, violet, pink` for fills; `ink, white, slate, red, orange, yellow, green, teal,
blue, violet, pink` for lines, outlines and text. Outline, text and line colours also take `"auto"` (a readable
ink for the background).

**Coordinates.** A shape's `position` is the centre of its footprint on its layer: `x` runs right, `z` runs
down the page (the 2D view is the layer seen from above). One unit is about a pixel; a box is 160 × 80.
`size.width` is along x, `size.depth` along z, `size.height` is how tall the shape stands in 3D. Layers stack at
least `layerSpacing` apart (240 by default); the layers above a tall shape stand higher, clear of it from a
`layerSpacing` of 80 (under 80 only in proportion, and at 0 the stack lies flat). The ground layer sits at height 0
while no layer under it needs more space.

**Strictness.** Unknown fields, wrong types and out-of-range numbers are refused, never guessed at. Locks
(`locked` shapes and layers) are a rule for the pointer in the app: ops apply to locked things, except that
`layout` leaves locked shapes where they are, `alignShapes` leaves a shape that is locked or on a locked or
hidden layer, and `splitLayer` leaves a locked shape on its layer and refuses a locked layer.

### addLayer

`name`, `where` (`"above"` default, `"below"`), `relativeTo` (a layer; without it the new layer goes on top of
the stack, or underneath it), `color`, `visible`, `locked`, `sheetTint` (as in `updateLayer`: a new layer has a
see-through sheet, so it shows once the sheet is made solid), `id`. Result: `id`.

```json
{ "op": "addLayer", "name": "Data", "where": "below" }
{ "op": "addLayer", "name": "Cache", "where": "above", "relativeTo": "Data" }
```

### updateLayer

`layer` (required), then any of `name`, `color`, `visible`, `locked`, `index` (new place in the stack, 0 is the
bottom), `ground: true` (make it the ground layer), `solid` (how solid the layer's sheet is in the 3D view:
0 is the see-through sheet every layer starts with, 1 a floor that hides what lies under it, anything between a mix;
the outline says `solid` or `60% solid` of such a layer), `outlineOnly: true` (nothing of the layer's sheet is drawn
but a striped outer edge and its name tag, the far left of the pane's slider; it takes the place of a number, and
`false`, or a number in `solid`, brings the sheet back; the outline says `outline only` of such a layer),
`moveBy` (`{ "x": 40, "z": -20 }`: moves the layer across its plane by that distance, as a drag of its name does;
one of the two left out is 0), `sheet` (`{ "x": 0, "z": 0, "width": 800, "depth": 600 }`: the middle and the size
of the layer's sheet in the 3D view, the four together; `null` gives the sheet the size that fits its shapes
again), `sheetShape` (the outline of the sheet: `square`, `rounded`, `circle`, `diamond` or `hexagon`; `null`
takes the outline off, as `square` does), `sheetGlow` (a glowing edge of the sheet in the 3D view, a soft light
along its border in the layer's colour: a number over 0.004 up to 1, a higher number a stronger light; `null`
or 0 takes it off, and a number too small to show is refused; the outline says `sheet with a glowing edge of
0.6` of such a layer), `sheetTint` (how much more of the layer's colour its solid sheet wears in the 3D view: a
number over 0 up to 1; `null` or 0 gives the sheet the quiet wash of its colour again; the outline says `sheet
wearing 0.6 more of its colour` of such a layer).

```json
{ "op": "updateLayer", "layer": "Layer 1", "name": "Clients", "color": "teal" }
```

```json
{ "op": "updateLayer", "layer": "Data", "sheetShape": "circle", "sheet": { "x": 0, "z": 0, "width": 800, "depth": 600 } }
```

`moveBy` moves the shapes of the layer that are not locked, in every phase, with the bend points between them
and the box the layer keeps of its sheet. It is done after the other fields of the operation, so one operation
can unlock a layer and move it. An operation that locks or hides the layer cannot move it as well: send the move
first. The answer says `movedBy` (how far the layer went), `moved` (how many shapes went with it), `stayed` (how
many locked shapes stayed where they were) and a sentence in `say`. A layer with no shape moves by its sheet,
which keeps its place and size from then on. Where a Sankey has bars that did not move with the layer, its bars
are laid again as its layout says: `moved` does not count them, and `say` names up to three such Sankeys and
says how many more there are. The move is refused, with nothing written, where the layer is locked or hidden,
where every shape of it is locked, and where it would take a place further than 1,000,000 from the middle of
the drawing: the refusal says how far the layer can go.

Moving a layer counts towards the arranging that one batch may do, as its layouts do: each `moveBy` counts fifty
for every shape and connector of its diagram. A batch past that is refused whole; the same moves go through in
smaller batches. One batch takes 10,000 moves on a drawing of 200 shapes and connectors, and 33 on the largest
drawing that a file holds.

In the file of a drawing a layer may also say where its sheet lies and how large it is: `sheetX` and `sheetZ`
(the middle of the sheet) with `sheetWidth` and `sheetDepth`, all four together. The 3D view then draws that
sheet, and makes it larger on a side where a shape of the layer would stand outside it. A layer that says none
of the four has the sheet that fits its shapes.

`sheet` sets the four, and `"sheet": null` takes them off. A box is taken only where the sheet then holds every
shape of the layer, with one step of the grid to spare, inside the outline that the layer has after the
operation. A box that would leave a shape out is refused, with nothing written, and the refusal says a box
that holds the shapes and is taken when it is sent: send that one, or a larger one about the same middle. It
is not always the smallest box that is taken. A layer with no shape takes any box. The sheet of a locked
layer is not sized: unlock the layer in the same operation or before it. `sheet` is done before `moveBy`,
which then carries the box with the shapes. Each box counts fifty for every shape and connector of its
diagram towards the arranging that one batch may do, as a move of the layer does.

A layer may also say the outline of its sheet in the file: `sheetShape` is `rounded`, `circle`, `diamond` or
`hexagon`, and a layer that says none has a square sheet. The 3D view makes such a sheet large enough to keep the
shapes of the layer inside its outline, so `sheetShape` alone is never refused for the size of a sheet: a box
that the layer keeps is drawn larger where the new outline needs it. A locked layer takes `sheetShape` too.
`"sheetShape": null` takes the word off, as `square` does: the layer has the square sheet again. The operation
takes these five words in small letters and refuses any other. A file is read differently: a short word that
this version does not know stays in the file and its sheet is drawn square.

A layer may say a glowing edge of its sheet as well: `sheetGlow`, the last key of a layer in the file. The
sheet of the layer in hand keeps its own look, so the edge shows once another layer is in hand, and in a saved
picture; a locked layer takes it too. In the app the commands **Give this layer’s sheet a glowing edge** and
**Take the glowing edge off every sheet** write the same word. A file whose layer says a number too small to
show still opens whole: the word is left out, with one sentence that names the layer.

A solid sheet is the canvas with a quiet wash of the layer's colour. `sheetTint` lets it wear more of that colour:
1 is the strongest colour on which the names on the sheet stay easy to read. That colour is worked out for the
canvas of the drawing, so the number stays right when the canvas changes. A sheet that is half solid shows half of
it; one that is see-through or outline only keeps the number and does not show it, and the answer says so. In the
app it is the slider **Colour on the sheet**, in the palette of the layer's colour in the Layers panel. It is a
matter of the 3D view and of its pictures: the flat view and a 3D model file do not show it.

```json
{ "op": "updateLayer", "layer": "Data", "solid": 1, "sheetTint": 0.6 }
```

The outline says `circle sheet`, `sheet of 800 x 600 around 0,0`, or both in one, on the line of a layer that
keeps them, and `sheet with an outline this version does not draw` for a word of a file that it does not know.
The list of changes says where the outline or the box of a sheet changed. Both say the size of a sheet as the
3D view draws it, which is larger than the box that the layer keeps where a shape or the outline needs the
room, with three decimals at the most. The file keeps every digit of the box.

### removeLayer

`layer`. Its shapes go with it, and so do their connectors and their loops (`removedShapes`,
`removedConnectors`, and `removedLoops` where a loop went, in the result). The last layer of a diagram cannot be
removed.

```json
{ "op": "removeLayer", "layer": "Scratch" }
```

### mergeLayers

`layers` (required): two or more layers of the diagram, by id or name; `into`: the one of them that stays
(default: the topmost of them). The shapes of the others move onto it and those layers go: what merging
layers in the app's Layers pane does. Result: `id` (the layer that stays), `ids` (the shapes that moved), `removedLayers`
and `say`: `Merged 2 layers into "Layer 1" (l1): 1 shape moved.` A layer that takes back the layer that was
split off it is as it was before the split, unless its sheet was moved or sized in between. Refused, with the layers there are, for fewer
than two different layers, a layer that is not there, or an `into` that is not one of them.

```json
{ "op": "mergeLayers", "layers": ["Scratch", "Agents"], "into": "Agents" }
```

### splitLayer

`layer` (required): the layer to split, by id or name; `shapes`: shapes of that layer, by id or label, that go
to a new layer; `name`: what the new layer is called (default: the name of the layer with the first free
number from 2 on, like "Agents 2"); `id`. The new layer stands beside the layer, at the same height, each of
the two on a sheet of its own, and every shape stays where it stood: what "Split layer" does in the app's
Layers pane. Where the named shapes stand to one side of the rest, the two sheets lie side by side with clear
ground between them; they can still share ground where the layer already kept a box of its sheet (`sheet`)
or has an outline of its own (`sheetShape`), or where the two sets of shapes stand nearer than three steps of
the grid. Without `shapes` the new layer is empty. A locked shape that is named stays on its layer.
`mergeLayers` of the two, into the layer that was split, is the way back. The outline says which layers
stand at one height: `Layer "Agents 2" (l4) beside "Agents", sheet of 800 x 320 around 200,0, 2 shapes`.
Result: `id` (the new layer), `ids` (the shapes that went), `stayed` (how many locked shapes stayed; absent
where none did) and `say`: `Split layer "Agents" (l2): 2 shapes went to the new layer "Agents 2" (l4) beside it.`
Refused, each with what to send instead: a layer that is not there, a locked layer, a shape that stands on
another layer, every shape of the layer (a split leaves one on it), a name that a layer already has, and a
diagram that holds 200 layers already.

```json
{ "op": "splitLayer", "layer": "Agents", "shapes": ["Planner", "Reviewer"] }
```

### addShape

Any of: `kind`, `concept` (id or name from the catalogue), `label`, `labelAs` (`"markdown"`, on a sticky note
alone, which is `kind` `"note"` with no concept: the label is then a small document, read as Markdown with
headings, lists, strong words, code, links and blocks of code between two fences, and it keeps its line
breaks; a link is shown and never opened;
any other shape refuses it), `addPictures` (one to four pictures for a sticky note, [below](#updateshape)),
`layer` (default: the ground layer),
`position` (`{ "x", "z" }`, or `"auto"`, the default: the next free spot), `size` (`width`, `depth`,
`height`), `style` (`fill`, `stroke`, `strokeWidth`, `textColor` (the colour of the name, which stands beside a
picture and not on it; `"auto"` is the ink that suits what it stands on), `fontSize`, `bold`, `italic`, `opacity`;
`glow`, a number over 0 up to 1: how strongly a soft halo in the shape's own colour is drawn round it; `null`
or `0` takes it off;
`radius`, a number over 0 up to 50,000: how round the corners of a box, a rounded box or a zone are, in the units of
`size`; any other kind of shape keeps the word and draws no round corner, and the answer says so; `null` or
`0` takes it off: `{ "op": "updateShape", "shape": "n1", "style": { "radius": 12 } }`;
`corner`, the word `"cut"`: the corners of a box, a rounded box or a zone are cut straight, as wide as its
`radius`; `"round"` or `null` gives round corners back; a plain box with no `radius` stays square and any other
kind of shape keeps the word, and the answer says so:
`{ "op": "updateShape", "shape": "n1", "style": { "radius": 24, "corner": "cut" } }`;
`labelMode`, `"flat"` or `"billboard"`: how the name of this one shape is shown, whatever the `labelMode` of the
diagram says for the others: flat lies on the shape, billboard floats above it and faces the reader, in every
size, also for a name that belongs under its shape, as under a picture or a figure of parts. `billboard` for the
whole diagram leaves such a name under its shape: say it of the shape. `null`
takes the word off and the shape follows the diagram again:
`{ "op": "updateShape", "shape": "n1", "style": { "labelMode": "billboard" } }`;
`prompt`, the sign that the first line of the label of this one shape begins with once the label is typed or
sent, like `"$"` on a Terminal: one line of 1 to 12 characters that the monospace font draws. The label follows
in the same operation: the new sign takes the place of the old one at the head of the first line that is not
empty. `null` takes the prompt off, and the sign with it where the sign stands alone on that line or has a
space behind it; a line that begins with the sign and no space, like `$5 fee`, stays as it is. The words
`"none"`, `"null"` and `"undefined"`, in small or capital letters, are refused. A shape that becomes a concept
whose file says a prompt, like the Terminal, gets that sign before its first line; one that stops being that
concept loses the prompt and the sign the same way, unless its prompt was set to another sign, which stays:
`{ "op": "updateShape", "shape": "n1", "style": { "prompt": ">" } }`;
`inks`, `"shell"`: the label of this one shape is coloured like the lines of a shell. The first line, and every
line that begins with the `prompt` of the shape, is a command: it is drawn in the text colour, with its prompt
in green. Every other line is an answer, drawn in grey. With no prompt, the first line alone is a command.
`inks`, `"code"`: each comment of the label is drawn in grey, each quoted text in green and each number in
amber; everything else is the text colour. One fixed rule picks them, and it knows no programming language. A
comment runs from two slashes, or from a hash sign with a blank on both sides, to the end of its line, or
from a slash and a star to the next star and slash. A quoted text stands between two quotes of one kind on
one line. Where the rule is not sure, as with a quote that never closes, it leaves the words in the text
colour. A new Code block says `"code"`; a Code block that was saved before says no `inks` and stays one colour.
`"none"` or `null` gives one colour back. Only the word is kept in the file: the colours are picked to read
on the fill of the shape, or on the canvas for free text, a caption and a title. A label with a tab, or with
letters that the label font does not have, stays one colour. So does a label that would change colour too
often: more than 400 stretches of one colour, such as 201 lines that begin with the prompt. So does a sticky
note whose label is a small document. An SVG, a PDF, a PowerPoint file and a 3D model file show the
colours as the diagram does:
`{ "op": "updateShape", "shape": "n1", "style": { "inks": "shell" } }`;
`markColor`, the colour of the mark drawn on the shape, which is the sign of an icon tile or a picture's own
drawing, as the toolbar's "Mark colour" sets it: a colour, `"auto"` for the ink that reads on the fill, `null`
for the picture's own colours; on a shape with no mark it is left out and a warning names `fill` and
`textColor`, which do colour it; `get_diagram`
says it back as `mark colour #ffffff`; `font`, `"mono"` for the name or the words of a shape in a monospace
font, DejaVu Sans Mono, which the app carries: every character is as wide as the next, the spaces inside a line
are kept and lines start at the left, so a frame of box characters or a block of code keeps its columns; `"none"`
or `null` gives the usual font back; a title is laid in one step by the concept `text-blocks-title`, a text in the font
mono at size 28, and a block of code or the lines of a shell by `text-blocks-code-block` or
`text-blocks-terminal`, a note in the font mono on a ground of its own, with a line break between two lines of
its label; a text shape never shrinks its words, so where a line is wider than the shape a
warning names the width that holds it; on any other shape the font sets the name, and no warning is said of its width;
`get_diagram` says it back as `font mono`; `iconMode`, how the shape's icon is drawn (a tile of the shape theme,
a maker's picture, a picture of its own), as the commands "Icons in one colour" and "Icons as outlines" set it:
`"mono"` for one colour, its sign in one ink on the shape's own fill, `"outline"` for a see-through tile with
its edge and its sign drawn in one ink, and `"none"` for the icon as it was made; the ink is `markColor`
where the shape has one, else the ink that reads on its fill, and one of AWS's icons is then painted in its
`fill`; on a shape that is not drawn as an icon it is not set, an icon mode that such a shape had (from a file)
is taken off, and a warning says which; `get_diagram` says it back as `icon mono` or `icon outline`; `dash`,
`"dashed"` or
`"dotted"` for the outline in dashes or in dots: a zone is then a frame of dashes with no wall, in 2D and in
3D, and any other shape keeps the word and draws its solid outline; `"solid"` takes the word off; the command
"Next zone dashes: solid, dashed, dotted, corner brackets" sets the same on the selected zones and, as its
fourth choice, corner brackets, which an operation sets by `frame`; an exported SVG, PDF, PPTX or
3D model keeps the dashes, a PPTX in PowerPoint's own dash pattern; `get_diagram` says it back as `dashed`
or `dotted`; `frame`, `"brackets"`: a zone draws four corner brackets in place of its wall and of its
dashes, in 2D and in 3D: `{ "op": "updateShape", "shape": "n1", "style": { "frame": "brackets" } }`;
`"whole"` or `null` takes the word off; brackets take a dash off the style, and a dash that is sent without
`frame` takes the brackets off, as the row "Dashes" of the Design tab does; a style that sends both keeps
both, and the zone draws brackets; any other shape keeps the word and draws no brackets, and a warning says
how many; `get_diagram` says it back as `corner brackets`; `titleAs`, `"tab"`: a zone lays its title on a tab in its
corner, in 2D and in 3D: `{ "op": "updateShape", "shape": "n1", "style": { "titleAs": "tab" } }`; `"corner"`
or `null` takes the tab off; on a round zone or a pill the tab is cut to the floor of the zone; over a
picture on the floor the tab is solid, in the colour of the canvas; a zone with cut corners or turned by
anything but quarter turns keeps the word and shows its title in the corner with no tab, and so does every
zone zoomed far out and where names face the camera; a saved SVG, PDF, 3D model file and PowerPoint deck
show the tab too, see-through, as they draw no picture on a floor;
any other shape keeps
the word and draws no tab, and a warning says how many; `get_diagram` says it back as `title on a tab`;
`fillOpacity` and `strokeOpacity`, a number from 0 to 1 each, on a zone alone: how strong the floor of the
zone is drawn, in the place of `opacity` (0: no floor), and the share of its strength at which its frame is
drawn (0: no frame): `{ "op": "updateShape", "shape": "n1", "style": { "fillOpacity": 0.6, "strokeOpacity": 0.3 } }`;
a number on any other shape is refused, and so is anything that is no number from 0 to 1; `null` takes a
word off, on any shape; `get_diagram` says them back as `floor opacity 0.6` and `frame opacity 0.3`;
`labelOpacity`, a number from 0 to 1, on a zone alone: the share of its strength at which the title of the
zone is drawn on the stage (0: no title), taken, refused and taken off as the two are; `get_diagram` says it
back as `title opacity 0.4`; a saved SVG, PDF and 3D model draw the title at that share, the file of a slide
says the text of the title that see-through, and at 0 none of them has the words of the title; a saved
PNG, a picture of the stage, shows it as the stage does;
`fillFrom` and `fillTo`, a gradient: the fill runs from the first colour into the second, each a
colour as `fill` takes it, downward, or with `fillDirection` `"right"`, `"up"` or `"left"` (`"down"` is the
usual way); `fillTo` alone starts at the colour the shape has; the fill of a gradient is the middle of its two
colours and is written by the app, so `fill` is not sent beside them; a box, a rounded box, an ellipse, a
hexagon, a diamond and a parallelogram draw a gradient, and any other shape keeps the middle as its one colour
and a warning says so;
`picture` and `pictureTile`, a picture that repeats on the top of a plain shape or on the floor of a zone:
`picture` is the id of a picture among the files of the drawing or the card an upload answered, and
`pictureTile` the width of one tile, 5 to 100,000 (40 where none is said)),
`lift` (height of its base above the layer), `rotation` (degrees, clockwise from above), `flow` (data-flow
behaviour: `role` `auto | source | process | sink`, `rate` packets per second, `delay` seconds, `routing`
`random | all | roundRobin`; [`connect`](#connect) says where packets show), `mark` (how what leaves the shape is drawn from there on, through every later shape,
unless it left a marked shape before, whose mark it keeps: `color`, which a mark always has; `glyph`, an icon on its tile in place of
its kind's; `form`, `dot | diamond | triangle`, in place of the usual tile. In Basic the dot takes the
colour; where data starts at two or more shapes, a starting shape with no `mark` colours its dots by itself and the
file says nothing of it), `locked`, `state` (a short word of your own on where the shape stands, 24 characters
at the most: `planned`, `built`, `tested`, `open`, `closed` or any other; one line: where a line break, a tab or a
control character was sent, a warning says the state that is kept. It is kept in the file, read by rules and by show-only, said in the outline, and drawn as a small mark at the bottom left of the shape: on the stage and in a picture of it wherever the shape is not too small on the screen (zoomed far out the mark is left out), and in SVG, PDF, slides and the 3D model file), `accountId` (for an account zone, a shape whose concept is `cloud-account` or `aws-account`: the id of the account that the zone stands for, as text in quotes such as `"123456789012"`, 40 characters at the most. A number is refused, since an id may begin with 0, and so is an id on a shape of another concept: give the concept with it. It is one line, as a state is. It is kept in the file, said in the outline and drawn as a second line under the name of the zone: on the stage, in a picture of it, and in SVG, PDF and slides. An id that is too long for the row of the zone's title ends in "…". The [design document](design-document.md) says the id after the name of the zone, as in "Payments (account id 123456789012)", and its pictures draw the line), `linkedDiagram` (on a Diagram shape, `"concept": "linked-diagram"`: the diagram of the workspace that the shape [links to](linked-diagrams.md), by its id, `"billing"`, or by its file, `"billing.superglass.json"`. The answer says where the workspace has no such diagram, and keeps the link. A path out of the workspace's folder is refused, and so is a web address: a person types one in the options of the shape), `startPoint`, `endPoint` (`true`: a run starts, or ends, at this shape; `false`: none does, whatever the drawing reads; left out, the shape is what the drawing reads. The word is kept in the file and said in the outline. A text and a note take neither: with one of them the operation is refused), `explanation` (below), `image` (for kind `image`: a `data:image/…;base64,` URL), `artSvg`,
`phase`, `until` (below), `id`.

`phase` and `until` say the [phases](phases.md) of the shape: the phase it comes in with and the phase it is gone
from, each by the id or the name of a phase ([`setPhase`](#setphase) makes one). Left out, the shape is there
from the first phase and stays. `until` takes a later phase than `phase`. A word that names no phase is refused
with the phases there are and the nearest name.

`explanation` is words of your own about the shape: what its card shows when the pointer rests on it, under the
name of the shape, and what the side panel shows under "Explanation". By hand it is "Add an explanation…"
(right-click the shape). It is a text of 4,000 characters at the most, written as a person types it in that
dialog: `**strong**`, `*emphasis*`, `` `code` ``, `# ` a heading, `- ` or `1. ` a list, an empty line between
paragraphs. A table is not drawn: its lines show as they are written. Two things a person can put there and an operation cannot: a link (`[the docs](https://example.com/)`
is kept as plain words, `the docs (https://example.com/)`, and a warning says so: a link comes when a person
types its brackets in the dialog) and a picture (the mark of one, `](picture 1)`, is refused: say in plain
words what the picture shows). A text that is longer, or has no words to show (letters that are not seen alone
are none), is refused; so are words that would read as a link in the dialog, as they stand or once a person
takes white space out of them or closes the round bracket: a `]`, at whichever place, before a round bracket
that begins with an address, whatever white space stands between them or inside it (a letter that is not seen
and a blank that looks like a space count as white space there). The refusal says the form to write instead,
`the docs (https://example.com/)`. What is kept is what the drawing's file keeps: where
its reader leaves something out (a line holds 80 runs of words), a warning says so. What is no text (a number,
a boolean) is refused. A letter that is not seen (a tag character, a soft hyphen, a word joiner, half of a pair
with no other half) is read as a space, with a warning. A drawing's file keeps 2,000 explanations: a batch that would leave the drawing with
more is refused, whole, and so is a batch that writes more than 2,000, at the first one past them.
[`updateShape`](#updateshape) takes it too: several shapes named in one
operation share the one explanation, and `null` takes it off; [`connect`](#connect) and
[`updateConnector`](#updateconnector) take it for a connector. An explanation that holds a link, a picture or a
video is a person's own, and an operation could not write those back: words for a shape or a connector that shows one are
refused, with its name (so are words that follow a `null` for it in the same batch), and `null` alone takes it
off with a warning that says what went. Words in the place of other plain words are written, with a warning that
says on how many shapes and connectors an explanation was replaced, also where a `null` of the same batch took
those words off first. [`updateWhere`](#updatewhere) does not. A shape's
facts and notes (`factory.facts`) show on no card: words a person should read on the shape go here. A fact
named `notes`, `explanation`, `description` or the like is kept, with a warning that says so where the fact is
new on the shape or says other words (facts are written whole, and one given back as it is held is not said
again; in a scenario's change, which is held against no shape's facts, it is said every time); and an unknown field by such a name (`notes`, `summary`, `comment`, …) is refused with the road to this
one. At the top of `setScenario`, `notes` is answered with the step that takes them.

```json
{ "op": "updateShape", "shapes": ["Coding agent", "Reviewer"], "explanation": "**Never** merges by itself.\n\n- opens a pull request\n- waits for a person" }
```

A `concept` is drawn the way the document's shape theme draws it: a picture, or its basic shape (always, in the
`classic` theme, and for concepts the theme has no picture for). Give `kind` as well to get that basic shape
whatever the theme. A concept that the catalogue lists with the kind `zone`, such as `sandbox`, `boundary` or
`agent-runtime`, is drawn as a zone, a region that holds other shapes, in every theme: give `kind`, such as
`"roundedBox"`, to draw it as a plain shape, and where you give none the result says so in `say`.

`artSvg` is a picture of your own, as SVG text in the artwork format: a root `<svg>` with a `viewBox` (its size is
the shape's footprint) and plain shapes with fills (`path`, `rect`, `circle`, `ellipse`, `polygon`, `polyline`,
`line`); no scripts, images or external references (anything else is dropped, and the warnings say what).
The document keeps the picture as it was understood, written out plain, not the text that was sent: what was
dropped is not in the file either.

A picture that says more than that is read as SVG and written in the format: the colour and the `transform` of a
`<g>` or of the `<svg>` itself, a `style` or a class, a copy by `<use>`, a clip, a colour by its name or as
`rgb()`, a measure with a unit. The command line, MCP, HTTP and the page read it alike, without a browser. It keeps
the size of its `viewBox`, and a `viewBox` that begins elsewhere is moved to 0 0. In such a picture:

- a gradient becomes one colour, its middle, and a warning says so; a colour in a form that is not read (`lab()`,
  `oklch()`, `color-mix()`) is drawn black, and a warning says so;
- the 60 largest parts are kept where there are more;
- a text that is not well-formed XML is read by its tags alone. What a `<g>` says is then not in the picture, and
  where something was left out a warning says that too.

The pictures and the [figures](#a-shape-of-parts) of one batch share one budget of work: what is drawn of them as
SVG, their letters, the letters of their words, and building each figure. It is enough for dozens of very
detailed logos or some thousand plain icons. A picture past it is refused by name
(`this batch reads more SVG than one batch may. Send the rest in another.`), and the batch changes nothing.

`"artSvg": "brand:logo"` takes the picture `logo` of the [brand](#setsettings) that the drawing wears, as the
workspace has it now; `svg` of a [part](#a-shape-of-parts) and `artSvg` of `updateShape` take it too. The shape keeps
a copy: send it again after the brand has a new logo.

A `<text>` element in the picture becomes paths: the outlines of its letters in the app's monospace font, at
the place of the element. The first warning of the answer says how many were laid. A picture whose comments,
processing instructions or document type nest inside one another is read as it was sent: no `<text>` of it is
laid, and a warning says that it was ignored.

```json
{ "op": "addShape", "label": "Orders", "artSvg": "<svg viewBox='0 0 200 100'><rect width='200' height='100' fill='#223344'/><text x='100' y='60' font-size='20' text-anchor='middle' fill='#ffffff'>Queue</text></svg>" }
```

- The words: one line of printable ASCII, 40 letters an element and 200 a picture. `&amp;`, `&lt;`, `&gt;`,
  `&quot;` and `&apos;` are read. An element with any other character, a character reference by number
  (`&#65;`) or a child such as `<tspan>` is left out, and a warning says why. An answer spells out four
  sentences about a picture; where texts were left out for more reasons than that, a last warning says how
  many more elements were left out.
- What is read of the element: `x` and `y` (where the base line starts, or its middle or its end by
  `text-anchor`; 0 where unsaid), `font-size` (from 4 to the depth of the picture; 16 where unsaid), `fill`
  (a hex colour; black where unsaid), `text-anchor` (`start`, `middle`, `end`), `font-weight` (`normal` or
  `400`, `bold` or `700`), `data-role` and `data-raise`. An element that says `display="none"`, or that
  stands inside `<defs>` or another element that is not drawn, is left out. Nothing else is read: no
  `font-family`, `style` or `transform`. A `<g>` around the element that says a `transform` gives it its place
  and its turn; the size, the colour and the anchor are read of the element alone. A letter that reaches outside
  the frame of the picture is left out: the frame runs from 0 0 to the width and the height of the `viewBox`,
  wherever the `viewBox` starts, and the letters are held to it where the element itself puts them, before a
  group moves them.
- What a word costs: a letter is about 300 characters of path in the kept picture, and up to 1 300 for a
  heavy sign such as `%`, so 100 letters are about 29 000 of the 300 000 characters. An element is one path
  for every 15 letters (two underscores side by side are two paths as well), and each path is one of the 60
  elements of a picture. A `<text>` whose paths would pass 60 together with the elements that stand before it
  is left out whole; an element before it counts even where it is dropped for a reason of its own, and a word
  that is laid takes the place of a later part. The letters of a `<text>` that is left out so, or because
  none of them lies inside the frame, are laid out to find that: after 200 such letters no further `<text>`
  of the picture is laid.
- In 3D a word is raised a little by itself: all its letters stand one step above the highest filled part of
  the picture that is drawn before it, so a word lies on what is under it. An earlier word is no part, and
  neither is a part that has a stroke and no fill. A `<text>` may say its own
  `data-raise` (0 to 5) instead. No raise is above 5: a word on a part that stands that high is level with
  it or inside it.
- The words are not kept as text: nothing finds or edits them. To change them, send the picture again with
  [`updateShape`](#updateshape).

The shape becomes kind `art`: the picture is fitted, never stretched, and the name goes underneath. At most
300 000 characters. `data-height="40"` on the root makes it stand taller; `data-label="face"` writes the name on
the picture instead of under it. To change the picture later, keeping the shape, its connectors and its steps:
[`updateShape`](#updateshape) with `artSvg`.

`file` names a stored file: the id of a file of the drawing (`"f3"`), or the card an upload answered (`hash`,
`bytes`, `type`, `name`). With `"kind": "image"` the shape shows the file: a picture as the picture, any other
file as a card with its name. With `"kind": "art"` the file is a 3D model that the drawing holds, and the new
shape stands as that model, on the base of the model's box where you send no `size`. The outline says
`own 3D model` for a shape that stands by one; the id of its file is the shape's `file` in the drawing's JSON,
and the model is the entry under that id in `files`, the one with a `solid`. A drawing comes to hold a model
when its file is dropped on the page, added with `superglass files add <path> --diagram <diagram>`
([cli.md](cli.md#files-a-photo-a-diagram-shows)) or added by an agent with `"model"` of the MCP tool `add_shapes`
([mcp.md](mcp.md#a-shape-of-your-own-that-stands-in-3d)). A file that is no 3D model is
refused with kind `art`, and so is a `file` beside `artSvg`, `parts`, `image` or a concept.

`picture` in `style` fills a plain shape on its top, or a zone on its floor, with a picture that repeats: the id
of a picture among the files of the drawing (`"f3"`, a PNG, JPEG, GIF or WebP), or the card an upload answered
(`hash`, `bytes`, `type`, `name`; with `data` where the bytes travel inside the card, up to 2 MB); `null` takes
the picture off a shape of any kind. A box, a rounded box, an ellipse, a hexagon, a diamond, a parallelogram and
a zone wear a picture: a shape of another kind is refused where the operation names it, and passed over by
`"shapes": "all"` and by [`updateWhere`](#updatewhere). `pictureTile` is the width of one tile in the units of
the drawing, 5 to 100,000; left out, the width that stood on the shape stays, else 40. Sent alone, it changes
the tiles of the picture that stands. The fill stays under the picture, and a gradient is not drawn under it. A
card for which the drawing's files have no room makes room as `file` does, and the answer warns how many files
left. `say` of the result tells how many shapes wear the picture, its file by id and name, the width of a tile,
how many shapes were passed over, and where nothing changed, that nothing did.

A shape drawn from a picture of your own (`artSvg`, kind `art` with no concept) takes no part in a run until it is
told to: it starts no work, no work reaches it, and a connector at it is a relation that carries nothing (as with a
text, a note, an image and a zone). `get_factory` lists it under `Take no part`. To make it carry work give it a
role, `"factory": { "role": "work" }` (in the app: "Let it take part" in its panel), or a concept (`"artSvg": "keep"`
beside it keeps the picture). The answer of the batch that connects it says once that the connectors are relations,
which shape is the cause and what to send.

A connector drawn before the shape had its role or its concept was made a relation: dotted, no arrowhead, its data
flow off. When the shape gets one, the connectors that are still as the app made them carry work and take that look,
and the answer names them. A connector whose dash, width or data flow somebody set stays as it is, and the answer
names it with the way on: `updateConnector` with `"factory": { "role": "hand-off" }`. The dots of a line that
somebody set, and that looks just as the app draws a relation, are kept in its key `dashSaid` (`true`). In a drawing
from before that key such a line turns with the others, and the answer names it. This holds for a person whose tab is
in AI factory; in Basic the connectors stay as they are.

For a callout that points, send `"style": { "arrowEnd": "arrow" }` with `connect`: the connector is still a relation,
dotted, with that arrowhead.
A shape the theme draws from a concept is what its concept is. A drawing saved while such a picture still worked
as a step changes with this rule: the picture takes no part until it has a role, its connectors are relations
until then (one that was there already carries work again as soon as the picture has a role), what only it fed is
not reached, and a diagram inside it leaves the run with it.

```json
{ "op": "addShape", "label": "Our gateway", "artSvg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 80'><rect x='4' y='4' width='112' height='72' rx='8' fill='#3d6dff'/><circle cx='60' cy='40' r='18' fill='#ffffff'/></svg>" }
```

A batch may add thousands of shapes with no `position`: each one lands where it would if it were sent alone.
One batch can only search so much for free spots. Past that the batch is refused at the operation that
searches ("this batch asks for more searching for free spots than one batch may do. Give the shapes a
"position", or send the operations before this one as one batch and the rest after it.").
One batch can only do so much work. A picture or a file that an operation brings as a card counts toward
it, and so does each shape that an operation writes when it names several or picks them by a rule. Past that
the batch is refused at the operation that took it past ("this batch asks for more work than one batch may
do. Send the operations before this one as one batch, and the rest after it."). Each part sent so is a batch of
its own and ends as a batch ends. A picture that the drawing holds already can be sent by its id.

`in` puts the shape inside a zone (the zone's id or label): on the zone's layer, in the next free spot inside it
(or at `position`), and the zone grows when the shape does not fit. The zones around it grow with it, and what
stands beside it inside them moves out of the way. A zone that is put in a zone takes what stands in it along.
A turned zone does not grow: the shape lies in it whole, at a free spot or at `position`, or the operation is
refused. A zone turned by a whole turn (360, 720) grows as an upright one.
A zone around that is locked, or on a locked or hidden layer, stays as it is, like a turned one: a warning
names it where the zone inside now reaches out of it. Where a zone would get a side longer than a side may be
(100000), or a shape a place outside what a position may be (-1000000 to 1000000), the operation is refused and
changes nothing.
A zone holds the shapes whose centre is
inside its outline; that is the whole rule, the same one the app uses when a zone is dragged, and what `layout`
goes by when it keeps a zone and its shapes together. `updateShape` takes `in` too (`null` moves the shape out).
A zone that is moved out takes what stands in it along.
A zone that grows for an `in` takes in what stands where it grows to. A shape that no operation put there is named in one
warning at the end of the batch, with the operation that takes it out. So is a shape of no zone that `layout`
leaves inside one, such as a locked shape. A zone that you make larger with `size` also takes in what it then covers, and
no warning names those shapes.
A `layout` of the whole diagram or of a layer in the same batch sets a shape that is named so out beside the zone. One with
`shapes` leaves it there, and one in a later batch takes it as a shape of the zone: take it out first.
The shape is placed in the zone as the first [phase](phases.md) draws it. Where a later phase draws the zone
elsewhere or in another size and the shape then lies outside it, a warning says from which phase on: the
[outline](#the-outline) says where the zone stands from that phase on. For a shape that comes in with that
phase and says no later place of its own, the warning adds that a `position` without `in` puts it there.
Result: `id`, `position`, and where zones around grew or shapes moved out of the way, `say` with how many of each.

```json
{ "op": "addShape", "concept": "claude-code", "label": "Coding agent", "layer": "Agents" }
{ "op": "addShape", "kind": "cylinder", "label": "Ledger", "position": { "x": 400, "z": 120 },
  "size": { "height": 120 }, "style": { "fill": "violet" } }
```

Leave the placing to `"auto"` and finish the batch with `layout`: that is the easy way to a tidy diagram.

### updateShape

`shape` (or `shapes`: a list, or `"all"`), then any of `label`, `labelAs` (as in [`addShape`](#addshape), on sticky
notes alone; `null` makes the note plain again, and is nothing to any other shape; `label` alone never changes
it, so a note that reads as Markdown stays one; a note that becomes a shape that is no sticky note does not
keep the word, and the answer says so), `addPictures` (below), `artSvg`, `kind`, `concept`, `position` (`x` and /
or `z`), `size`, `style` (as in [`addShape`](#addshape); `"picture": null` takes a picture off; `"glow": null` or `0` takes a glow off; `"radius": null` or `0` takes a corner radius off; `"corner": "round"` or `null` gives round corners back; `"labelMode": null` gives the name of the shape back to the label mode of the diagram; `"prompt": null` takes the prompt of the shape off, and the sign at the head of its first line; `"frame": "whole"` or `null` takes corner brackets off; `"titleAs": "corner"` or `null` takes the title of a zone off its tab; `"fillOpacity": null`, `"strokeOpacity": null` or `"labelOpacity": null` takes that strength of a zone off, and the floor is drawn by `opacity` again, the frame whole;
on a shape that has a gradient `fillTo` alone keeps
the first colour, and `fillFrom` or `fillDirection` alone changes where it starts or which way it runs: on a
shape with no gradient those two are refused; `"fillTo": null` makes the shape one colour again, its first;
`fill` alone makes it the colour you give, and a warning says that the gradient was taken off; in the Dark or
Neon look `fillTo` alone is refused where the look coloured the fill: send `fillFrom` with it), `lift`,
`rotation`, `flow`, `mark` (as in [`addShape`](#addshape): the parts given are set and the
rest of the mark stays; `null` for `glyph` or `form` takes that part off again, `null` for `mark` takes the mark
away; a shape with no mark needs `color`), `locked`, `state` (as in [`addShape`](#addshape); `null` takes it
off), `accountId` (as in [`addShape`](#addshape), on an account zone or with `concept` in the same operation; `null` takes it off any shape; a zone that becomes a shape that is no account zone does not keep its id, and the answer says so), `linkedDiagram` (as in [`addShape`](#addshape), on Diagram shapes or with `concept` in the same operation; `null` takes the link off any shape), `startPoint`, `endPoint` (as in [`addShape`](#addshape); `null` takes the word off, and the shape is again what the drawing reads; a text or a note that the operation names alone is refused, among several shapes it is left as it is and the answer counts how many), `explanation` (as in [`addShape`](#addshape): the words
its card shows; several shapes named here share the one, `null` takes it off), `layer` (moves it), `in` (a zone;
`null` takes it out), `phase`, `until` (as in [`addShape`](#addshape); `null` takes one off), `fromPhase` (the
[phase](phases.md) from which the change counts, below).

A shape of `parts` that is given a `concept` is drawn as that concept from then on: its parts go, and the answer
says so.

A sticky note can hold up to four pictures. A person adds them in the note's editor: by a paste, by dropping
a picture file on the editor or with "Add a picture". The app draws each picture again and keeps it in the
drawing. Each has a line of its own in
the label: an exclamation mark, what the picture shows in square brackets, then `(picture 1)` for the first.

`addPictures` adds pictures to one sticky note, behind those that it has. It is a list of one to four, each a
PNG, JPEG, GIF or WebP of up to 1,500,000 characters as text (about 1.1 MB):

- a card with the picture inside: `{ "name": "gate.png", "data": "data:image/png;base64,…" }`;
- or the id of a file of the drawing (`"f3"`), where the drawing holds its bytes. The card that an upload
  answers has no bytes and is refused, because a note keeps its pictures itself.

The answer says the number of each. The `label` of the same operation may name the new numbers; a picture that
it does not name gets a line at the end. A plain note then reads as Markdown, and the answer says so. More
pictures than the note or the drawing has room for are refused, and none is added. For example:
`{ "op": "updateShape", "shape": "Plan", "addPictures": [{ "name": "gate.png", "data": "data:image/png;base64,…" }] }`.

No operation removes a picture: `pictures` is refused, a new `label` must keep the line of every
picture and add no line for a picture that is gone, and such a note cannot be made plain or turned into
another shape, by `updateShape` or by `updateWhere`. [`copyShapes`](#copyshapes) copies the pictures with the
note while the drawing has room for them (20,000,000 characters of pictures in all): a picture that finds no
room is gone in the copy, and the answer says so. A copy of Superglass older than 0.8.0 shows such a note's
Markdown as typed and, when it saves the drawing, leaves `labelAs` and the pictures out of the file; 0.8.0
keeps `labelAs` and leaves the pictures out.

Changing what a shape **is** leaves it consistent, the way "Change shape" in the app does:

- `concept` turns the shape into that concept as the document's shape theme draws it. Whatever was still as the
  old sort made it (the shape or the picture, a dimension, a colour, the default label, the flow behaviour) becomes
  as the new concept makes it; whatever was changed by hand since is kept. `null` only clears the tag.
- `kind` turns it into that basic shape (never `art`: a shape becomes a picture through its concept), with the
  new kind's size and look wherever it still had the old one's, and without the picture it was made of. The
  concept tag stays, so rules that go by concept still find it.
- A shape drawn from a picture of its own (`artSvg`, or `art` with no concept) starts from that picture's own size
  and colours: where it still has them, `kind` and `concept` give it the new sort's, as "Change shape" in the app
  always did.
- `artSvg` gives ONE shape that is artwork (kind `art`) a new picture, judged as [`addShape`](#addshape) judges
  it: the same format and limit, the same refusals and warnings, and the document keeps the picture as it was
  understood. The shape stays the shape it was: its id, name, place, layer, connectors, its places in the
  scenarios and what is set for a run (a picture with no concept still takes no part in one). Its size, and the
  colour of its body, follow the new picture where it still had what the old picture gave it; a size set by hand
  stays, and `size` in the same operation wins. A shape the theme draws from a concept gets a picture of its own
  and keeps its concept. A figure built from `parts` becomes a flat picture: its parts go, as a picture goes
  where `parts` come, and its size stays; a shape that stood by a stored 3D model no longer shows the model,
  and the model's file stays in the drawing's files, unused. The answer warns of both. Refused: a shape that is
  not artwork (`"artSvg" changes the picture of a shape that is artwork, and "n4" is a box. For a new picture
  shape: addShape with "artSvg".`), several shapes at once, and `kind` or `concept` in the same operation: a
  concept brings its own drawing, which would take the picture's place, so send two operations, `concept` first
  where the picture is to stay (`"concept": null` names none and passes). `updateWhere` takes no `artSvg`, and
  `image` is not changed this way.

```json
{ "op": "updateShape", "shape": "Our gateway", "artSvg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 80'><rect x='4' y='4' width='192' height='72' rx='8' fill='#1fa64a'/></svg>" }
```

```json
{ "op": "updateShape", "shape": "Ledger", "label": "General ledger", "style": { "fill": "#1fa64a" }, "lift": 40 }
{ "op": "updateShape", "shape": "Sessions", "concept": "rag-db" }
```

An operation changes a shape in every phase. With `fromPhase`, the id or the name of a [phase](phases.md), the
change counts from that phase on and earlier phases keep the shape as it was, as when a person changes it with
that phase shown:

```json
{ "op": "updateShape", "shape": "Review", "fromPhase": "Pilot", "label": "Second review", "position": { "x": 120, "z": 360 } }
```

- These fields go with it: `label`, `position`, `size`, and one of `concept` and `kind`. `shapes` may name several
  shapes for a `size`, a `concept` or a `kind`. Every other field counts in every phase and is refused beside it:
  send it in an operation of its own.
- With the first phase the change counts in every phase, and the answer says so. A word that names no phase is
  refused with the phases there are.
- Refused by the name of the shape: a `label` for a zone or a sticky note, another `kind` or `concept` for a
  zone or one that makes a zone or a picture, a place or a size for a bar of a Sankey, and a shape that the phase
  does not draw. So is `"kind": "note"` for a shape that comes in with the phase and has another name from a later
  phase on, since a sticky note has one text in every phase. Of several shapes the first that cannot take the
  change is named, and none is changed.
- `kind` makes the shape that plain outline, as "Change shape to" in the app does with a later phase shown: from
  that phase on it has no concept tag. Without `fromPhase` the tag stays.
- `say` names the phase, what counts from it on, and a later phase that still has its own value for the same thing.
  Where a later phase had the very value that you send, that value goes, and `say` tells you: from now on that phase
  follows the one before it.
- Another kind takes the place of the one that the phase gave before, and a name or a size that the phase gave with
  it goes too. `say` names what went and the field that brings it back: send `label` or `size` beside the kind to
  set it at once.
- A figure made of parts keeps its proportions, so it may end up another size than the one you send. `say` gives the
  size that it has.
- The way back is to send what the phase before draws: the shape then says nothing of its own for that phase.

### updateWhere

Changes **every shape, or every connector, that matches a rule**, in one step: "make every database teal", "turn
the ephemeral agents on the Workers layer into always-on agents", "dash every connector that goes into a queue".
Give `shapes` or `connectors` (one of the two: the rule) and `set` (the change). Every field of a rule must hold;
a list in a field means any of its values; `{}` matches everything. The result has `matched` (how many) and `ids`
(which). Matching nothing changes nothing and is a warning, not an error.
A rule whose `set` says `picture` or `pictureTile` in `style` passes over the shapes that draw no picture, and `say` counts them.

A rule for **shapes**:

| field | matches shapes… |
| --- | --- |
| `concept` | of this concept, or any of a list: `"database"`, `["queue", "work-queue"]` |
| `kind` | of this kind: `"cylinder"` |
| `family` | whose concept is in this section of the catalogue: `"Agents"`, `"Harnesses"`, `"Architecture"`… |
| `does` | worked by one of these in a run: `"agent"`, `"code"`, `"person"`, `"system"`, or any of a list; never a shape that takes no part in a run |
| `layer` | on this layer (name or id), or any of a list |
| `label` | whose whole label is this, case ignored, `*` for any text: `"*DB"`, `"Order*"`, `"*queue*"` |
| `labelMatches` | whose label matches this regular expression somewhere (case ignored) |
| `fill` | with this fill colour (a name or `#rrggbb`); a shape with a gradient is found by the middle of its two colours |
| `in` | inside this zone |
| `connected` | `true`: with at least one connector; `false`: with none |
| `hasSubDiagram` | `true`: that open a diagram of their own |
| `locked` | that are locked (or not) |
| `state` | whose state is this word, or one of a list (case ignored) |
| `among` | only among these (ids or labels), such as the person's selection |
| `not` | that this rule (same form) does **not** match |

`labelMatches` takes the everyday part of a regular expression: letters, `.`, classes such as `[a-z]` and `\d` `\w`
`\s`, the escapes `\n` and `\t`, groups `( )` and `(?: )` with `|`, the repeats `*` `+` `?` and `{2,5}` (a count of
100 at the most; a lazy mark after one, as in `*?`, is taken and changes no answer), `^`, `$`, `\b` and `\B`. A look
ahead or behind, a reference back to a group (`\1`), a named group, a group that sets a flag (`(?i:`; case is
ignored already) and `\p`, `\u`, `\x`, `\c` are refused, in a sentence that says what a pattern may hold. A label
is walked once and the work is counted, so no pattern can hold the server: where the patterns of one rule (`label`
and `labelMatches`, those inside `not` and at a connector's ends with them) would take more than 20 million steps
over the drawing, the operation is refused whole (`… is too costly for this drawing: write a simpler one`). An
everyday pattern over 20,000 shapes takes between a hundred thousand steps and four million.

A rule for **connectors**: `label`, `labelMatches` (`""` as a label matches connectors without one), `from`, `to`,
`touches` (the shape at that end, or at either: one shape by id or label, or a shape rule such as
`{ "concept": "queue" }`), `routing`, `dash`, `color`, `crossLayer` (`true`: between two layers), `means` (one word or a list: the
connectors that say one of them, such as `"trusts"`), `not`.

A rule holds rules (a `not`, the shape rule at a connector's end) three deep and no deeper.

No field of a rule is `null`: such a rule is refused, and the refusal names the field. The shapes without a field
are the ones that `not` matches: `{ "not": { "state": ["planned", "built"] } }` matches every shape whose state
is neither word, the shapes with no state among them.

`set` takes, for shapes: `style`, `size`, `concept`, `kind`, `layer`, `lift`, `rotation`, `flow`, `mark`, `locked`, `state`, `accountId`, `startPoint`, `endPoint`, `phase`, `until` (what
[`updateShape`](#updateshape) takes for several shapes; `concept` and `kind` leave each shape consistent; `fillTo`
alone in `style` starts the gradient of each shape at its own colour). For
connectors: `label`, `means`, `routing`, `fromSide`, `toSide`, `fromOffset`, `toOffset`, `style`, `flow`, `phase`, `until`.
`glow` in `style` lays one glow on every shape or connector that matches; `null` or `0` takes it off.
`animate` in `style` makes the line of every connector that matches move or stand, as [`connect`](#connect) takes it.
`font` in `style` sets the label of every connector that matches in a monospace font, or with `"none"` or `null` in the usual one; a band of a Sankey among them keeps the font it had, but `"none"` or `null` takes off a font that a band bears, and the answer counts both.
`radius` in `style` lays one corner radius on every shape that matches; `null` or `0` takes it off.
`"corner": "cut"` in `style` cuts the corners of every box, rounded box and zone that matches; `"round"` or `null` rounds them again.
`labelMode` in `style` says how the name of every shape that matches is shown, `"flat"` or `"billboard"`; `null` takes the word off, and with `"shapes": {}` and `"everywhere": true` every name of the document follows its diagram again.
`prompt` in `style` lays that sign on every shape that matches, and before the first line of each label; `null` takes the prompt and its sign off.

`"everywhere": true` applies the rule in the main diagram and every sub-diagram at once (a layer or zone named in
the rule then simply matches nothing where it does not exist); otherwise it works in one diagram, the main one or
the one named by `diagram`.

```json
{ "op": "updateWhere", "shapes": { "concept": "database" }, "set": { "style": { "fill": "teal" } } }
{ "op": "updateWhere", "shapes": { "family": "Agents", "layer": "Workers", "not": { "concept": "orchestrator" } },
  "set": { "concept": "always-on-agent" } }
{ "op": "updateWhere", "connectors": { "to": { "concept": ["queue", "work-queue"] } }, "set": { "style": { "dash": "dashed" } } }
{ "op": "updateWhere", "shapes": { "connected": false }, "set": { "style": { "opacity": 0.4 } }, "everywhere": true }
{ "op": "updateWhere", "shapes": { "kind": "art" }, "set": { "style": { "iconMode": "mono" } }, "everywhere": true }
```

With `?dryRun=1` the answer says what would match without changing anything.

**A line that glows on a dark canvas.** Lay the look Neon by `setSettings` (or a dark `background` of your
own), then a lively colour and a glow on the connectors by `updateWhere`:

```json
{ "op": "setSettings", "palette": "neon" }
{ "op": "updateWhere", "connectors": {}, "set": { "style": { "color": "teal", "glow": 0.8 } } }
```

50 halos at the most are drawn at a time. No halo is drawn round a text shape. On a light canvas a halo is
drawn only round a colour that has a hue of its own.

### removeShape

`shape`, or `shapes` (a list). Their connectors and their loops go with them (`removedConnectors`, and
`removedLoops` where a loop went, in the result). A loop that only passed one of them stays without it, and
the answer's `warnings` say so. Where a connector of the diagram above went in at
one of them or came out of it ([`toInside`, `fromInside`](#connect)), that end says nothing afterwards, and the
operation's `say` counts them: `1 connector no longer says where it goes in.` So too after `removeLayer`, and after
`linkSubDiagram` takes a shape's diagram away or gives it another.

```json
{ "op": "removeShape", "shapes": ["Ledger", "n7"] }
```

### moveToLayer

`shape` or `shapes`, and `layer`. Positions are kept.

Optional: `contents`. With `"contents": true` each zone among the shapes takes the shapes that stand in it
along, and the shapes in a zone inside it, as when you move the zone in the app. A shape that is locked, or
on a locked or hidden layer, stays unless you name it. A locked zone inside the zone stays too, with the
shapes that stand only in it; an unlocked shape that stands in both zones still moves. Without `contents`
only the shapes you name move. What stands in a zone is asked of the first [phase](phases.md): where a later
phase draws a named zone elsewhere or in another size, a warning says from which phase on, and that what
stands in it only from then on was not taken (without `contents`: not counted).

The result has `ids`, the shapes you named and then the shapes that came with a zone. Where a shape stands in
a zone that moved, `say` tells you how many shapes came with the zone and which stayed, or, without
`contents`, how many stayed on their layer.

```json
{ "op": "moveToLayer", "shapes": ["Orders DB", "Sessions"], "layer": "Data" }
```

```json
{ "op": "moveToLayer", "shape": "Storage", "layer": "Data", "contents": true }
```

### connect

`from`, `to` (required), `label`, `labelAlong` (below), `means` (what the connector says of its two shapes: `"trusts"` says that `from` trusts `to`, so where account B may assume role A, draw it from A to B; it is drawn as a double line), `routing` (`orthogonal` default, `straight`, `curved`), `fromSide`, `toSide`
(`auto`, `n`, `s`, `e`, `w`, `up`, `down`: north is the top of the page, up is towards the layer above),
`style` (`color`, `width`, `dash` `solid | dashed | dotted`, `arrowStart`, `arrowEnd` `none | arrow | dot | bar`
(a `bar` is a short line across the end, lying against the shape),
`opacity`, `glow` (a number over 0 up to 1: how strongly a soft halo in the connector's own colour is drawn round it; `null` or `0` takes it off; a recipe stands under [`updateWhere`](#updatewhere)), `animate` (how the line moves: `"march"` makes the dashes of a dashed or dotted line travel while the drawing is open in the app, `"pulse"` makes the glow of a line that has one breathe, `"still"` or `null` takes the word off, and any other value is refused; the answer says how many lines now move and how many keep the word and stand still), `fontSize` (the size of the label, 1 to 1000; `null` goes back to the size of the drawing), `textColor` and `textBackground` (the colour of the label and of the plate under it, written as `#` and three or six hex digits, like `#3d6dff`; `null` goes back to the usual colour), `textPlate` (`none`: no plate is drawn under the label, and the line still stops at the label; `null` draws the plate again, and so does a `textBackground` sent without `textPlate`), `font` (`"mono"` sets the label in a monospace font, where every letter is as wide as the next; `"none"` gives the usual font back, and so does `null` on a connector that stands; a band of a Sankey bears no label and takes no font, so `"mono"` or `"none"` sent with `value` is refused)), `flow` (`enabled`, `speed`, `weight`, `color`, `size`), `waypoints` (bend points, `[{ "x", "z" }]`),
`explanation` (the words the connector's card shows, as in [`addShape`](#addshape)), `fromInside`, `toInside`
(below), `value`, `back` (a band of a Sankey, below), `phase`, `until` (the phase the connector comes in with and the phase it is gone from, as in
[`addShape`](#addshape)), `id`. The two shapes may be on different layers. Result: `id`. Where the connector
leads from an agent to a person or a channel and is a call, the result has `say` too, which says so, why, and
the field that makes it a hand-off (`updateConnector` says the same where it leaves such a connector):
`Connected "Front desk" to "Owner" (e3). In a run it is a call, not a hand-off: "Front desk" is worked by an agent and "Owner" hands work on to no other shape, so the work stays at "Front desk"; "factory": { "role": "flow" } makes it a hand-off instead.`
In a batch with more than five such connectors the first five say it whole; each later one says in one short
line that it is a call too and names the first.

**What it looks like follows what it is, in AI factory.** A new connector gets the look and the data flow of
what the rules read it as ([what a connector is](#run-properties-factory-on-addshape-updateshape-connect-updateconnector-and-updatewhere)):
a hand-off is drawn as a plain connector, a call thinner (width 1.75), a use dashed with a dot at its end, a relation dotted (dashed, with its arrowhead, when it says what it `means`),
and no data flow along a use or a relation (a relation between two shapes that both stay out of a run keeps
its data flow, so that such a drawing plays); with a `factory.role` or without one, and a role is stored only
when the operation gives it. What the operation says of `style` and `flow` itself wins, field by field. A
connector drawn earlier that still has exactly the look it was made with, and reads otherwise now that this
one is there, takes the look of what it is now (agent, reviewer, merge drawn left to right: the first connector
is thin, as a call, until the second is drawn, and then both look like hand-offs); a style an operation or a
person gave stays, and so does an arrowhead (`arrowStart`, `arrowEnd`) that an operation or a person said, in this
batch or at any time before, whatever its connector reads as later: the connector keeps which heads were said in
its key `headsSaid` (`"start"`, `"end"` or `"both"`; `null` for `arrowStart` or `arrowEnd` in the `style` of `updateConnector` or of the `set` of `updateWhere` gives that head back to the app, and the answer says which head the connector has then), and the rest of its look still follows. That holds when the tab that last reported for the diagram is in AI factory, and when no tab has reported (a file, a
folder, a fresh server). **For a person whose tab is in Basic `connect` draws**: a plain
connector, the look of a role only when `factory.role` is given, and the data flow left alone. In code:
`applyOps(doc, ops, { interface: 'basic' })`; left out, `'factory'`.

**Where packets show.** Packets show while the data flow plays, is paused or just took a burst: in the app in
the Basic interface, flat and in 3D, and in an embedded page; they leave each shape that sends and travel the
connectors whose flow is on, on layers that are shown, and AI factory shows them only while the flows of a
drawing play by themselves. A picture shows only the packets on their way when it is taken, so one that the
server makes shows none, since no flow plays on its page; a saved SVG or 3D model shows none, a PDF or a deck
none but in the picture of the view that may open it, and a clip (gif, mp4 or webm) with no scenario and no
script plays the flow and shows them unless its motion.flow is false. `flow` is an object of its words, or
`true` or `false`, which says `enabled` alone: `true` on a new connector is the usual flow, as if no `flow` were
sent, and along a use or a relation that is none, which the answer then says. Of its words, `enabled` turns
the data flow of the connector on or off, `speed` is how far a packet travels in a second (240 where none is
said), `weight` is the connector's share where a shape sends each packet one way at random, `color` is the
colour of the packets (`"auto"`: the colour of the connector) and `size` is the radius of a packet (6 where none
is said); `speed` and `size` are in the units of the canvas. A drawing whose `sim.maxPackets` is 0 shows no
packet. The answer of a batch that sets a word of `flow` or of `sim` says the first two sentences once, among
its `warnings`.

`fromOffset` and `toOffset` (-1 … 1) say **where along its side** an end attaches, when the side is `n`, `s`, `e`
or `w`: 0 is the middle; on the north and south sides -1 is the west end and 1 the east end; on the east and west
sides -1 is the north end and 1 the south end (sides of the stage, however the shape is rotated: `rotation`
turns the look of a shape alone). The router honours
them exactly; an end without an offset sits in the middle, or in a lane of its own when several connectors share
the side. Connectors that join the same two shapes at the very same places get a lane each beside that place, so
that no line lies under another. An offset without a compass side is refused.

`labelAlong` (0 … 1) says **where the label stands along the line**: 0 is the line's start, 1 its end, a share of
the line's length, so the label keeps its place when shapes move and the line takes another way. Left out, the
router places the label. The place is the label's, so it needs a `label` (`"labelAlong" says
where a connector's label stands along its line, and this connector has no label. Give "label" as well, or leave
"labelAlong" out.`), and a number out of range is refused (`"labelAlong" must be between 0 and 1, not 1.4.`). It
is stored to five decimals, as the app stores the place of a label a person dragged, and the result reads it
back: `{ "op": "connect", "id": "e3", "labelAlong": 0.25 }`. A person drags a label between 8% and 92% of its
line and not at all where the line is too short on the screen; an operation is not held to the screen and may
put it anywhere on the line.

Left to itself (`auto` sides, no bend points) an orthogonal or curved connector goes round the shapes of its layer,
or of both its layers when it joins two,
and keeps off the line of connectors it has nothing to do with; a `straight` one is a straight line through
whatever stands on it. On a shape whose name is written under it (every picture shape) a connector leaving by the
south side starts just below the name.

```json
{ "op": "connect", "from": "Web shop", "to": "API gateway", "label": "HTTPS" }
{ "op": "connect", "from": "Orders", "to": "Orders DB", "routing": "curved",
  "style": { "dash": "dashed", "color": "orange" }, "flow": { "speed": 400 } }
```

**The same shape as `from` and `to` connects that shape to itself.** With no side said the connector
stands round a corner of its shape, as one that a person pulls out of a dot of the shape and lets go on the
shape. The result has `say`: `Connected "Tests" to itself (e7).` In AI factory such a connector that says no
`factory.role` is a relation, and the sentence goes on: `Nothing travels round it in a run yet: it is a relation
unless its "factory" says a "role" ("flow" for a hand-off, "call" for a call).` `"factory": { "role": "flow" }`
in the same operation makes it a hand-off from the shape to itself, which a run follows within its bound of
laps. Another connector to itself on a shape that has one is added with a warning that names the first and the new one. A zone
named twice is refused: `"from" and "to" are the same zone ("Team" (n4)). An operation connects no zone to itself.`
So is a change that makes a zone of a shape that is connected to itself, by `"kind": "zone"` or by a `concept` that is
drawn as a zone, in [`updateShape`](#updateshape) and in [`updateWhere`](#updatewhere): `"kind" "zone" would
leave a zone connected to itself: "Tests" (n3) is connected to itself (e7). An operation connects no zone to itself. Remove
that connector first (removeConnector), or leave the shape as it is.` A connector that a person or a file laid from a zone to itself stands, and is changed and removed as any connector. One
operation still leaves a zone connected to itself: [`unwrapShape`](#unwrapshape) of a shape that is connected to itself and whose
diagram inside holds one zone alone.

```json
{ "op": "connect", "from": "Tests", "to": "Tests", "label": "again" }
```

**A connector from a shape to itself can say its logic**: `logic` is `"while"` (again and again while something holds; what holds is the
connector's `label`) or `"recursive"` (the shape calls itself), and the connector wears that icon on its line. `connect`
takes it where `from` and `to` are one shape, [`updateConnector`](#updateconnector) on a connector that joins a shape to itself, where `null`
takes it off. The result's `say` names it: `Connected "Tests" to itself (e7): it says "while".` The
outline says it on the connector's line (for a person who works in Basic `-> itself (e7, relation, logic while)`; in
AI factory, where `"while"` made the connector a hand-off, `-> itself (e7 "failed", on failed, logic while)`), and the
list of changes says a word that was laid, changed or taken off (`connector e7 now says "while"`).

**In AI factory `"while"` makes a run go round the connector**, by what the app's own choice "Logic: while … is true"
lays: the connector becomes a hand-off for the first way its shape ends that says no (one that the shape does end
with, before one with no share; a shape that cannot say no is given `failed` at 10%), its `label` becomes that
outcome's word where it was empty, and the shape gives up after 3 laps where it had no number of laps. `say`
goes on with what was laid, and names the shape as a warning does, its label in quotes with its id: `The connector is a
hand-off now: work comes round again when "Tests" (n3) ends as failed. "Tests" (n3) gives up after 3 laps.` (with
a new outcome: `…"Merge" (n4) now ends as failed in 10% of its visits, taken from its other way to end, and gives up
after 3 laps.`, of a shape that has several other ways to end `…taken in proportion from its other ways to end, and
gives up after 3 laps.`, or, where none of its other ways to end had a share, `…in 10% of its visits, the rest
given in equal parts to its other ways to end, which had no share, and gives up after 3 laps.` (of one such way:
`…the rest given to its other way to end, which had no share, and gives up after 3 laps.`), or, where one of them
was too small to show and holds one unit of the grid now, `…taken in proportion from its other ways to end; a way
to end that was too small to show now has 1%. "Merge" (n4) gives up after 3 laps.`; with a number of its own:
`…"Tests" (n3) keeps its limit of 5 laps.`; beside another
hand-off of the shape for the same outcome: `…when "Tests" (n3) ends as failed, beside 1 other way for failed.`;
where no visit of the shape ends as that outcome, so that no work comes round yet: `…when "Tests" (n3) ends as
failed, and "Tests" (n3) never ends that way now.`; where the connector stored a `"When"` or a `share` that `"while"`
does not keep: `…ends as failed; its "When" (passed) and its share are taken off.`). A hand-off that already asks
for a way that says no, and a number of laps, are kept; where both stand the word alone is laid: `The connector is a
hand-off already: work comes round when "Tests" (n3) ends as failed. "Tests" (n3) keeps its limit of 5 laps. Only
its word and its icon are laid.` **What was set by hand stays**: on a connector that is a call
or a use, or a hand-off with an outcome that says yes, a `share` or a kind of work, `"while"` lays the word, and
the laps where the shape had none, and `say` tells it (`The connector keeps what was made of it by hand: it is still a
hand-off for work that ends as passed. Only its word and its icon are laid, and "Tests" (n3) gives up after 3
laps: a run takes the connector as before, within that limit.`). Where nothing is laid for a run, `say` tells why (`The
connector wears its icon. No run goes round it: "Tests" (n3) takes no part in a run.`, or `…"Tests" (n3) cannot end in
a way that says no, and already ends in 8 ways.`). `null` or `"recursive"` on a connector that said `"while"` takes
off only a hand-off that is to the letter what `"while"` lays (its `factory` is the role and the outcome
`"while"` asks for, nothing more):
`The connector is a relation again: its hand-off and its "When" (failed) are taken off. "Tests" (n3) keeps its 3 laps,
and still ends as failed in 50% of its visits.` (of a share that is finer than the grid: `…in less than 1% of its
visits.`, or `0.1%` where the shape's shares are in tenths of a point; such a shape's share is said in tenths:
`…in 0.4% of its visits.`).
Any other hand-off stays whole, also one that `"while"` laid
where its shape no longer ends that way: `The connector keeps its hand-off, which is not what "While" lays: work still
comes round when "Tests" (n3) ends as rejected. Only its word and its icon are taken off. "Tests" (n3) keeps its
3 laps.` (where no visit of the shape ends so: `…: it still asks for failed, and "Merge" (n4) never ends that way
now.`; the laps are said where the shape has a number.)
`"recursive"` runs nothing: it is a word and an icon. For a person who works in Basic the word alone is laid.

```json
{ "op": "connect", "from": "Tests", "to": "Tests", "logic": "while", "label": "the tests fail" }
```

Refused, each with the whole batch: `logic` on a connector between two shapes (`"logic" cannot be said here:
"from" and "to" are two shapes ("Tests" (n3) and "Merge" (n4)). A connector says its logic only where it joins a
shape to itself. Name one shape as both, or leave "logic" out.`), also where the same
`updateConnector` moves an end of the connector to another shape; a word that is neither of the two (`"logic" must be
one of "while", "recursive", not "whlie". Did you mean "while"?`); a value that is no text. `logic` is no field
of [`updateWhere`](#updatewhere), of `factory`, of `style` or of `flow`. An end of a connector to itself that
`updateConnector` moves to another shape takes the word with it, and a warning says so: `e7 no longer
says "while": it joins two shapes now ("Tests" (n3) and "Merge" (n4)), and only a connector from a shape to itself says its logic.` A
document that is sent whole keeps the word on a connector from a shape to itself and drops it from any other connector, with a line in what
the reader reports.

`fromInside` and `toInside` say **which shape inside** the connector comes out of and goes in at, where `from` or
`to` is a shape with a diagram inside: the id or the label of a shape of that diagram. A connector into a shape
with a diagram inside goes in where the app chooses unless it says `toInside`; one out of it leaves when the
inside is done unless it says `fromInside`, and a call or a use out of it is made or taken inside only when it
says so. A way out names one shape, so work that ends at another shape inside needs a connector that says
nothing, or one of its own. The result then has `say`:
`Connected "Source control" to "CI pipeline" (e1); it goes in at "PR event".` Refused, saying what is there: a shape
with no diagram inside (`"Unit tests" has no diagram inside, so "toInside" names nothing. Open one with createSubDiagram, or leave "toInside" out.`), a name that is not
inside (`No shape "Lnt" inside "CI pipeline". Inside it: "PR event", "Lint", "Build" and 6 more.`), a label that two
shapes inside share, and a zone, a text, a note or a picture. A shape inside that takes no part in a run is
written all the same, and the sentence says what a run will do: `…it goes in at "Console", which takes no part in a
run: a run goes in where the app chooses.` On the example "AI software factory":

```json
{ "op": "connect", "from": "Source control", "to": "CI pipeline", "toInside": "PR event" }
```

`value` makes the connector a **band of a Sankey**: an amount from 0 to 1e15, drawn as wide as the amount. Both
shapes must be bars of the same Sankey; to add a bar, use [`setSankey`](#setsankey) with `sankey`. `back: true`
(only with `value`) marks the band as the one that goes back, where the bands form a ring. The result says so:
`It is a band of the Sankey sk1 and carries $7.`

### updateConnector

`connector` (required), then any of `label`, `labelAlong`, `means` (as in [`connect`](#connect); `null` takes it off), `routing`, `fromSide`, `toSide`, `fromOffset`, `toOffset` (`null`
lets the router place that end again), `style` (as in [`connect`](#connect); `"glow": null` or `0` takes a glow off; `"animate": "still"` or `null` stops a line that moves; `"font": "none"` or `null` gives the label the usual font back; a band of a Sankey takes them where it bears a font, which takes that font off, and refuses `font` otherwise; a connector that `value` makes a band gives up its font), `flow`, `waypoints` (`null` or `[]` removes them, with the bends made by hand while the [layers are laid apart](#setsettings)), `explanation`
(the words its card shows, as in [`addShape`](#addshape); `null` takes it off), `phase`, `until` (as in
[`addShape`](#addshape); `null` takes one off), `logic` (what a connector from a shape to itself says, as in
[`connect`](#connect): `"while"`, `"recursive"`, or `null` to take it off), `reverse: true`
(swap the ends), `value`, `back`, `bow` (a band of a [Sankey](#setsankey): `value` changes its amount, and makes a
connector between two bars of one Sankey a band; `"value": null` makes a band a plain connector again, and a
Sankey that is left with no band is removed while its bars stay as shapes; `back: true` marks a band as the one
that goes back in its ring, and `false` or `null` takes the mark off; `bow` bends a band: a number from -40000 to
40000 that says how far the middle of the band is pulled across the flow (above 0 toward +z), kept as you send it.
`0` or `null` straightens the band. A band that has no room for its bend keeps the number and is drawn straight.
On a connector that no Sankey draws, `null` takes off a bend that it still says, and the result says so of the connector.
Where the file of a drawing says, in its main diagram, a bend that the app did not read (a number outside those
bounds, a text, or a bend on a connector that no Sankey draws), `null` on that connector clears it from the file
when writing the drawing again takes nothing but such bends out of the file, and the batch takes each of them
off, 12 at the most: the result says so, the revision counts one, and no step to undo is kept. A dry run says
that the bend would be cleared. Otherwise the bend stays, no file is written, and the result says that: where
the file says anything else that the app did not read as written, or that it would write in other words (a
comment inside a shape's own SVG art, a key that says `null`). Where the diagram of a shape says such a bend,
it stays too, and the result says nothing of it.
A connector that is no band takes no bend), and `from` / `to`: **re-attach** that end to another shape. An end that is re-attached lets go of
the side and the place it had on the old shape (unless the same operation names a side for it), and of bend
points drawn for the old route. Where a later phase draws a shape at an end of the connector elsewhere, the
bend points you give are not drawn from that phase on, and a warning says from which. An end may be brought onto the shape at the other end, or both ends onto one
shape: the connector then joins that shape to itself, as in [`connect`](#connect), and `say` tells it
(`Updated e1 ("Planner" to itself).`); both ends on one zone are refused. `fromInside` and `toInside` are as in [`connect`](#connect), and `null` takes one
off (`…it now goes in where the app chooses.`). An end that is re-attached says what the same operation gives,
looked for in the diagram inside its new shape, and else nothing; `reverse` swaps the ends whole, so a way in
becomes a way out. The two fields are not among those [`updateWhere`](#updatewhere) sets. A connector that is
turned stands on the line it stood on; for a person who works in AI factory the connectors that are another kind
since the turn take that kind's look, nothing set for a run is written, and `say` tells what the turn did to a
run, as the app's message does (`…It is now a hand-off: it was a call. 2 stories have steps that cannot happen
now.`). A `label` that is
emptied (`""`, or spaces alone) forgets where a person dragged it along the line, as in the app: a label set later stands where
the router puts it.
`labelAlong` is as in [`connect`](#connect): a number puts the label there, `null` gives its place back to the
router, as a person's drag back does, and left out the label stays where it is. `reverse` keeps a label that was
put along the line where it stands, and gives a label that the router placed a place of its own only where the
turn would move it (to the other of two equally long legs): it stands where it stood. The result has `labelAlong` where the operation put the label somewhere or
turned it round with the connector: the place as it is stored, measured from the connector's new start after a
`reverse` (`0.25` reads back as `0.75`). It is said of one connector: [`updateWhere`](#updatewhere) does not set it.

```json
{ "op": "updateConnector", "connector": { "from": "Orders", "to": "Orders DB" }, "label": "SQL", "reverse": true }
{ "op": "updateConnector", "connector": "e4", "to": "Billing DB" }
{ "op": "updateConnector", "connector": "e4", "fromSide": "e", "fromOffset": 0.5, "toSide": "n", "toOffset": 0 }
```

On the example "AI software factory" (the first answers `Updated e_ci_pipeline_to_coding_agent ("CI pipeline" to
"Coding agent"); it now comes out of "Failed build".`; the second has no `say` there: `null` on an end that says no
shape changes nothing):

```json
{ "op": "updateConnector", "connector": { "from": "CI pipeline", "to": "Coding agent" }, "fromInside": "Failed build" }
{ "op": "updateConnector", "connector": { "from": "Source control", "to": "CI pipeline" }, "toInside": null }
```

### removeConnector

```json
{ "op": "removeConnector", "connector": "e4" }
```

### addLegend

```json
{ "op": "addLegend", "colours": { "#2f7d5b": "We bake it", "smoke": "We buy it" } }
```

Lays a legend: a zone named Legend with a small sample and a line of words for each thing it lists.

`colours` says what the colours mean. Each key is a fill, by its name or as `#2f7d5b`, and its value is what you
write beside it: 80 characters at the most, drawn as plain text on one line. A legend lists up to 12 colours,
in the order you send them. The result says how many shapes wear each colour (a gradient counts by the middle
of its two colours, a shape also by the colour that a later phase gives it), and names a colour that no shape
wears; that one is drawn too.

`rows` says what single things of the diagram mean, each with your words:

```json
{ "op": "addLegend", "rows": [
  { "connector": { "from": "Oven", "to": "Till" }, "words": "Carried by hand" },
  { "badge": "Oven", "words": "We build it next year" },
  { "shape": "Till", "words": "A place to pay" }
] }
```

`connector` shows the line of that connector, `badge` the badge that a shape wears (its state, or else that a
diagram is inside), and `shape` a small picture of the shape. 12 rows at the most, under the colours. Leave `rows`
out and the rows of the legend that stands stay as they are; an empty list takes them out.

Below them stand the styles of the connectors, where the diagram uses two or more and no row shows a line.
`"connectors": false` leaves them out, and `true` lists them in any case.

`"everywhere": true` lays the legend in the main diagram and in every sub-diagram: the same colours in each, with
the connector styles of that diagram below them. A diagram with no shape gets none. The result counts the shapes
of the whole document and says where the legends stand. `rows`, `layer`, `at` and `diagram` cannot stand beside it.

Without `colours` and `rows` the legend lists the connector styles alone: for each style a
small sample of the line and a line of words beside it, such as `dashed, no arrowheads (4 connectors)`, or
what the connectors of the style say they mean. The style that the most connectors wear comes first. There
are 30 rows at the most, and the result says how many styles are not listed. Every connector of the diagram
counts, on every layer and in every phase.

Optional: `layer` (the layer the legend stands on; left out: the ground layer, or the lowest layer that holds
something while the ground layer is the empty first one; a legend of colours stands on the lowest layer that
holds something whenever the ground layer is empty) and `at` (`{ "x", "z" }`: the top left corner of the
zone; left out: under everything the diagram holds, at its left edge).

`layout` moves the rows of a legend as one thing: its words stay beside their samples, inside its zone.
The words lie flat, so they stay on the line of their sample in the 3D view too, and they are as large as
the names of the shapes (`shapeFontSize` of the diagram).

The legend follows no restyle and no change of look. Send `addLegend` again and the legend that it laid
before is replaced, in the same step: its zone and the samples and texts that the operation laid in it are
removed, and the new legend stands where the zone stood, on its layer, unless `at` or `layer` says another
place. A zone that a person renamed or moved is still found, by its id (`legend-1`, `legend-2` …). What a
person added in the zone stays; a connector that ends at one of the removed shapes goes with it, and the
result names it. A sample or a text that was changed since it was laid (a diagram opened inside it, or
turned into another kind of shape) stays where it is, and the result says how many stay. Where the zone
was deleted, a new legend is laid. A legend of colours or rows that would grow over a shape beside it goes under
everything the diagram holds instead, and the result says so. Send `colours` each time: without it the new legend
says no colour.

The legend is ordinary shapes: a person moves it, types over its words and deletes it as any shape, and
`updateShape` writes what a line stands for over the words of its row. The result names them: `id` is the
zone, and `ids` the zone, then the sample and the text of the first row, of the second, and so on. The sample
of a colour is painted as the shapes of that colour are drawn, in a dark or neon look too. It is a shape with that
fill, so `updateWhere` paints it with the others. It also
says each row with its colour and its width, for a reader who sees no picture, and `removedShapes` lists the
shapes of a legend that it replaced.

No row: the bands of a Sankey, the outline of a zone and what `addLoop` draws. A glow is said in the words of
a row and is not drawn in its sample. Two styles that differ in colour or in width alone read the same words: the sample
tells them apart. Refused: without `colours`, a diagram with no connector to list (draw one with `connect`
first); with `colours`, a diagram with no shape, a colour sent twice in two spellings and one without words; and a
document with no room left for the shapes of the legend, one zone and two a row.

### addLoop

`home` and `end`: two different shapes, each by id or label. A loop is a thing of its own, not a connector: it
runs from its home out to its end and back. Optional: `color` (left out: the next colour that no other loop
at its home has), `outLabel` and `backLabel` (the text on its way out and on its way back, each read as the
`label` of a connector), `wide` (how wide it is, as half its width over half its length: above 0 and at
most 1; 1 is a full circle; left out: the usual width), `hidden` (`"out"` or `"back"`: the trip that is not
drawn) and an `id` of your own. The
result says the two shapes: `Added a loop from "Coding agent" to "Tests" (h1).` Refused: one shape as both
`home` and `end`, and a second loop from the same home to the same end (one the other way round is fine).

Optional too: `out` and `back`, the shapes that it passes between the two. `out` lists those on the trip out,
in order from the home to the end, and `back` those on the trip back, in order from the end to the home, each
by id or label, 6 at the most in all; they may stand on any layer of the diagram. The result then says the
trip: `Added a loop from "Coding agent" by "Lint", "Build" to "Tests" and back by "Review" (h1).` Refused in
`out` and `back`: a zone, the home or the end, a shape named twice, and more than 6 shapes. A refusal names
the place (`"out[1]"`), the shape and why, and changes nothing.

Optional too: `outBends` and `backBends`, the points that bend the way out and the way back from the first
operation on: each is a list as [`updateLoop`](#updateloop) takes it, and `null` or an empty list is a plain side.

```json
{ "op": "addLoop", "home": "Coding agent", "end": "Tests" }
```

Five shapes in one operation:

```json
{ "op": "addLoop", "home": "Coding agent", "end": "Tests", "out": ["Lint", "Build"], "back": ["Review"] }
```

### updateLoop

`loop` (its id, or `{ "home": …, "end": … }`), then any of `home`, `end` (another shape), `out`, `back`,
`outLabel`, `backLabel` (the text on its way out and on its way back; `null` or an empty text takes it away),
`wide` (as in `addLoop`; `null` gives the usual width again),
`color`, `hidden` (`"out"` or `"back"`: the trip that is not drawn; `"none"` draws both again),
`outBends`, `backBends` (the points that bend a side, below), and
`reverse: true`. `out` and `back` are read as in `addLoop`: a list that is sent replaces that
list, an empty list empties it, and a list that is left out stays. `reverse: true` swaps home with end and
`out` with `back`, each text goes with its list, and it is not sent together with any of the four. Refused where `addLoop` would refuse the
result, and where a new `home` or `end` is a shape that a list still names: send that list without it in the
same operation. Where a shape, a list or `reverse` was sent, the result says the trip:
`Updated the loop (h1): now from "Coding agent" by "Lint" to "Tests" and back by "Review".`

```json
{ "op": "updateLoop", "loop": { "home": "Coding agent", "end": "Tests" }, "reverse": true }
```

`outBends` and `backBends` are the points that bend the way out and the way back. Each is a list of up to six
points `{ "at": …, "by": … }`. `at`, from 0.1465 to 0.8535, is how far along the straight way from one tip to
the other the point stands. `by`, above 0 and at most 1,000,000 (a larger one is refused by its place), is how
far out the line lies there: 1 where the plain side lies, 2
twice as far. A list replaces the points of that side, `null` or an empty list makes the side plain again, and
a side that is left out stays. Points whose `at` differ by 0.131 or more always fit. To add a point, move one
or take one off, send the whole list of that side. An entry that cannot stand is refused by its place
(`"outBends[1].at" must be from 0.1465 to 0.8535, not 0.9.`) and nothing changes. Points are not sent together
with a `home` or an `end` that is another shape: the points go when one of the two shapes becomes another, and
the result says that they are gone. Beside `reverse` they are of the trips as they are after the swap. The
result says the points that stand, as the list that the operation takes:
`Updated the loop (h1): outBends [{"at":0.3,"by":1.5},{"at":0.6,"by":3}].`

```json
{ "op": "updateLoop", "loop": "h1", "outBends": [{ "at": 0.3, "by": 1.5 }, { "at": 0.6, "by": 3 }], "backBends": null }
```

### removeLoop

`loop` (its id, or `{ "home": …, "end": … }`).

```json
{ "op": "removeLoop", "loop": "h1" }
```

### setSankey

Makes a Sankey from `links`. Each link is `{ "from": …, "to": …, "value": … }`: an amount that flows from one
bar to another. Every name gets a bar (a shape of kind `box`), every link gets a band (a connector that carries
the amount), and the bars and bands are sized and placed by the amounts. You set no width and no position.

| Field | Meaning |
| --- | --- |
| `links` | 1 to 2,000 links. `from` and `to` are names of bars; `value` is a number from 0 to 1e15. A link may also say `label` and `color`, which are kept on its band as on any connector. |
| `unit` | What is counted, said beside every amount: `"$"`, `"TWh"`, `"%"`. One line, 12 characters at the most. |
| `style` | `"ribbons"` (the default), `"paper"`, `"outline"` or `"labelled"`. |
| `theme` | Its colours: `"drawing"` (the default), `"pastel"`, `"meaning"` or `"one"`. A theme with other colours recolours the bars, as choosing it in the app does, and the answer says how many colours set by hand were replaced. |
| `fall` | How far each column stands lower than the one before it in 3D, 0 to 200. Left out: 70. 0 lays it flat. |
| `at` | `{ "x", "z" }`: the top left corner of its frame. Left out: under everything the diagram holds. |
| `size` | `{ "width", "depth" }`: its frame along the flow and across it, each 80 to 40,000. Left out: room for its columns and its fullest column. |
| `layer` | The layer of its bars. Left out: the ground layer. |
| `id` | An id of your own. Left out: `sk1`, `sk2` … |

```json
{ "op": "setSankey", "unit": "$", "links": [
  { "from": "Salary", "to": "Budget", "value": 80 },
  { "from": "Other", "to": "Budget", "value": 20 },
  { "from": "Budget", "to": "Rent", "value": 30 },
  { "from": "Budget", "to": "Food", "value": 15 }
] }
```

The result says what was made: `Made the Sankey sk1: 5 bars, 4 bands, 3 columns. "Budget" takes in $100 and
sends on $45.` Its `id` is the Sankey and `ids` are the new bars.

A link that cannot be taken (no amount, an amount below 0, a bar to itself) is left out, the rest is done, and
a warning names each such link by its place and the reason: `"links[1].value" must be between 0 and
1000000000000000, not -5.` The operation is refused when no link can be taken, and when there are more than
2,000.

With `sankey` (the id of a Sankey, one of its bars by id or label, or one of its bands by id) the operation
changes that Sankey instead. Its links are laid onto it: a pair of bars that already has a band gets the new
amount, a new pair gets a band, a new name gets a bar, and nothing is removed. Here `from` and `to` may also be
ids of bars. If two bars of the Sankey have the same name, a link that uses the name is left out and the
warning asks for the id. If a bar of the Sankey is locked, the links are refused and nothing changes: the
error names the locked bars and the `updateShape` that unlocks one.

```json
{ "op": "setSankey", "sankey": "sk1", "links": [{ "from": "Budget", "to": "Rent", "value": 35 }] }
```

Beside `sankey` you can leave `links` out and change the rest. `unit`, `style`, `theme`, `fall`, `at`, `size`
and `layer` are as above, and `"unit": null` goes back to plain numbers. `id` is refused: the Sankey keeps its
id. Four more fields are taken only beside `sankey`:

| Field | Meaning |
| --- | --- |
| `replace` | `true`, with `links`: the Sankey is left with these links alone. A band between two bars that no link names is removed. A bar that is left without a band is removed too, with every connector at it. |
| `columns` | `{ "Rent": 3 }`: the column of a bar, by its id or label, 0 to 63. `null` for a bar gives it back the column of its flows, and `"columns": null` does that for every bar. |
| `hand` | `{ "Rent": { "x": 90, "z": 70, "height": 60 } }`: where a bar stands by hand, by its id or label. `x` is how far it stands along the flow, and `z` how far across it, from its place when the bars of its column are stacked evenly, each from -40,000 to 40,000; `height` is its upright height, 2 to 100,000. Leave out what the Sankey should say. `null` for a bar puts it back, and `"hand": null` puts every bar back. |
| `order` | `"tidy"` searches every column for an order with few crossings. A list of bars of one column, by id or label, puts those bars in that order from the top, in the places they hold among them. |

```json
{ "op": "setSankey", "sankey": "sk1", "fall": 40, "order": ["Food", "Rent"] }
```

The result says what changed: `Changed the Sankey sk1: fall 40, 2 bars stand elsewhere in column 2.` After
`replace`, `removedShapes` and `removedConnectors` list what went, and the app's chat says how many:
`Removed 3 shapes and 5 connectors that the new links of 1 Sankey leave out`. A band that went back and no
longer closes a ring goes forward again, and the result says so. A style that this version draws as another
stays in the drawing under its own word, and the result says which style is drawn.

Changing a large Sankey many times in one batch counts towards the arranging that one batch may do, as its
layouts do. A batch past that is refused whole; the same changes go through in smaller batches.

**A bar by hand.** The Sankey lays every bar where its bands run level. `hand` keeps a bar at a place of its
own, measured from its place when the bars of its column are stacked evenly: its bands follow, the other bars
settle around it, and when the amounts change the bar stays as far from that place.

```json
{ "op": "setSankey", "sankey": "sk1", "hand": { "Rent": { "x": 90, "z": 70 }, "Food": null } }
```

The result says `Changed the Sankey sk1: 1 bar set by hand, 1 bar put back.` An entry replaces what was said of
that bar before, so `{ "height": 60 }` alone makes the bar 60 tall where the Sankey lays it. A bar stays 24 clear
of a bar that it feeds and of one that feeds it. An entry that would bring it nearer is kept and not followed,
and the result names the bar: `Set by hand and not followed now: "Rent".` A bar that `columns` gives another
column, or that `order` moves, is laid again, and the result counts those bars.

In the diagram file an entry of `hand` may also say `followed`, true or false: the app writes it beside a
place where a Sankey needs it to open as the same drawing every time, and `setSankey` does not take it.

`updateShape` does the same from a place on the page. `position` on one bar holds it there, and the result says
how far that is from its laid place: `"Rent", a bar of the Sankey sk1, stands by hand now: 90 along, 70 across.`
A place within half a grid step of the laid place is the laid place. `size.height` on bars makes them that tall.
A width, a depth, a `rotation` or a `lift` on a bar goes back when the batch ends, because the Sankey lays
those, and the result says so. Moving every bar of a Sankey by the same step in one batch carries the Sankey:
its corner moves by that step, the moves place no bar by hand, and each result says where its bar stands, or
that the Sankey is carried. A `hand` later in the same batch then places a bar of the carried Sankey.

The outline says a bar by hand on its line (`bar of sk1, column 2, by hand: 90 along, 70 across, 60 tall`), the
list of changes says `set n4 "Rent" of the Sankey sk1 by hand: 90 along, 70 across`, and the check notes a place
that is not followed.

A bar is an ordinary shape and a band an ordinary connector: `updateShape` renames or recolours a bar,
`updateConnector` changes the amount of a band (`value`), and `removeConnector` removes a band. When a bar goes,
or loses its last band, what the Sankey said of it goes too: its column and its place by hand.

### removeSankey

`sankey` (as in `setSankey`). Removes the Sankey with its bars and every connector at them. With
`keepShapes: true` the bars stay as shapes and the bands become plain connectors.

```json
{ "op": "removeSankey", "sankey": "sk1", "keepShapes": true }
```

### setSettings

Document settings: `background` (a colour, or `blueprint`, `paper`, `graphite`, `white`,
`black`), `layerSpacing` (0 to 2000; 0 flattens the stack), `showLayerPlanes`, `showGrid`, `showShadows`,
`gridSize` (1 to 200), `snapToGrid`, `gridColor` (`#` and three or six hex digits; `null` goes back to the usual colour),
`gridStyle` (`"lines"`, `"dots"`, `"scanlines"`; `null` goes back to lines), `bundles` (`true`, `false`), `layersApart` (`true`, `false`), `explains` (`true`, `false`), `labelMode` (`flat`, `billboard`), `shapeTheme`, `brand` (your own colours: the id of a brand of the workspace, the brand as an object, or `"none"`), `palette` (`"dark"`, `"neon"`, `"none"`), `dimLevel` (`"auto"`, or
0.1 to 0.9), `connectorFontSize` (the size of the label of every connector that says none of its own, 1 to 1000; `null` goes back to 13),
`shapeFontSize` (the size of the text on the shapes of the drawing, 6 to 200, as the size of the name on a plain box;
every text on every shape gets larger or smaller by the same share; `null` goes back to 15),
`layerFontSize` (the size of the name of every layer beside its sheet in 3D, 1 to 1000; `null` goes back to 14; a name that would be too small to read on the screen is drawn larger, and larger still where this number is over 14; in a picture of the whole diagram a name that
would lie on a shape or a line moves along the edge of its sheet, and is drawn smaller where no place is clear),
`backgroundPicture` (the picture of the canvas: the id of a file of the drawing, the card an upload answered, or `null`),
`backgroundPictureTile` (the width of one tile of that picture, 5 to 100,000),
`backgroundFrom`, `backgroundTo` and `backgroundDirection` (a gradient of the canvas: its two colours and which way it runs), `sim` (`speed`, `maxPackets`, `seed`, `showCounters`; [`connect`](#connect) says where packets show).

With `"diagram": "<sub-diagram id or name>"` and no other setting, `background` is the colour of that diagram
alone, and `null` takes it off again. The answer says which colour the diagram has now, and when the look Dark
or Neon covers it. In the app, go inside the shape: under "Canvas colour" of the Design tab the switch "Only
this diagram" gives the diagram the colour that you see, and every canvas colour that you choose there changes
it alone until you turn the switch off. The command "Only this diagram: canvas colour" does the same.

`gridColor` and `gridStyle` say how the grid looks: a colour of its own in place of the one reckoned from the
canvas colour, and a style: `"dots"` draws a dot where the lines would cross in place of the lines, and
`"scanlines"` draws only the lines that run from left to right across the drawing. Both travel with the file,
and `null` takes either off the drawing. Lines is the usual grid, so `"lines"` leaves no key in the file either.
A colour too close to the canvas colour to show is kept, the usual grid is drawn, and the answer says so. In the
app it is the row "Grid style" of the Design tab, under "Show grid" while the grid is shown: Lines, Dots or
Scanlines, and a colour swatch whose "Auto" is the usual colour. A person also chooses the style under
"Canvas properties" of the right-click menu of the canvas, or with the commands "Grid: lines", "Grid: dots"
and "Grid: scanlines", or under View, Canvas, Grid style in the menu bar. The command "Grid colour…" opens the
same colours in a small panel on the canvas; it is also the last row of "Grid style" in both menus.

`backgroundPicture` lays a picture on the canvas, over the canvas colour: a PNG, JPEG, GIF or WebP. Send the id
of a file of the drawing (`"f3"`), or the card an upload answered (`hash`, `bytes`, `type`, `name`; with `data`
where the bytes travel inside the card, up to 2 MB); `null` takes the picture off. The picture repeats:
`backgroundPictureTile` is the width of one tile in the units of the drawing, 5 to 100,000, and 40 where none is
said. Sent alone, it changes the tiles of the picture that stands. A card for which the drawing's files have no
room makes room as the `file` of `addShape` does, and the answer warns how many files left.

`backgroundFrom` and `backgroundTo` give the canvas a gradient: it runs from the first colour into the second.
Each is a colour as `background` takes it, and the two are sent together. `backgroundDirection` says which way
it runs: `"down"` (the usual way), `"right"`, `"up"` or `"left"`; sent alone, it turns the gradient that the
canvas shows. `background` is then the colour between the two. The app writes it and the answer names it, so
leave `background` out. `"backgroundTo": null` takes the gradient off, and the canvas has its first colour
again. While the drawing is in the look Dark or Neon and the canvas has the colour of that look, the operation
waits, as the command "Add a gradient to the canvas" does: send `setSettings` with `"palette": "none"` in an
operation before it. For example:
`{ "op": "setSettings", "backgroundFrom": "#12355b", "backgroundTo": "#f4a261", "backgroundDirection": "right" }`.

`layersApart` is for layers that lie over one another when the drawing is seen from above. With `true`, the flat
view, flat pictures, SVG, PDF and slides draw each layer below the one above it, the top one first. Nothing is
moved: the positions and the 3D view stay as they are. `false` draws each layer where its shapes stand and leaves
no key in the file. While it is on, the name of each layer stands left of its row, in the flat view and in those
files; a first layer that is still called "Layer 1" has no name there, and `layerNames` of [an export](#exports)
leaves the names out. A shape that is dragged in the flat view stays on its layer. A connector between two layers
is drawn there without the bend points of its `waypoints`. A person can bend it by hand in that view: those bends are
kept beside the others, as `waypointsApart`, and the 3D view does not draw them. The answer says so where nothing looks
different: no two layers lie over one another, or a layer would pass the bounds of what a file may hold. While it
is on, `layout` stands each shape over its partner on the layer below, so the stack in 3D is a true one. A batch
that puts shapes of different layers over one another while it is off says so once in its `warnings`, with how many
pairs and this operation. For one
picture alone, with nothing saved, there is the option `layersApart` of [an export](#exports). For example:
`{ "op": "setSettings", "layersApart": true }`.

`explains` is for a drawing that explains something and that nobody runs, though it holds agents, queues or steps.
With `true`, no finding about running it is listed and no load is worked out unasked, at every door: the check, the
factory's text, the outline and the app. What a story cannot do and what is broken in the drawing are still said, a
story plays, and a run that is asked for is answered. `false` goes back to what the drawing holds, as in a drawing
that never said it. Where a check lists three or more findings about running, it names this operation once:
`{ "op": "setSettings", "explains": true }`.

`bundles` draws curved connectors that belong together as a bundle. With `true`, three or more curved
connectors of one colour, width and dash between the same two zones, or the same two shapes, draw together, run
side by side and part again. `false` draws every connector alone again and leaves no key in the file. Nothing
is written on a connector, and the answer says what is drawn now. Where `true` turns it on and no bundle is
drawn, the answer says "Bundling is on.", then "Nothing else changed in the file." where the operation asked
for nothing else, and ends with why in one sentence: for example that no connector is curved, that the
connectors keep bend points, or that two zones stand too close together. A connector whose line in
the bundle would pass over a shape, on any layer, or whose text would land on a shape, stays out of the bundle.
In the app it is the command "Bundle curved connectors" in the list of commands, which says the same sentence.
`check` reads a bundled connector as it is drawn: `through` follows its line along the bundle and `label`
reads its text where it stands; `shared` and `loop` say what they say with bundling off.

`dimLevel` says how far the rest of the drawing steps back while a step of a scenario is lit (in Story, at a
finding in Build, in a picture made with `scenario` and `beat`): `"auto"`, the default, reckons it from the
background so that the names of what stepped back can still be read (about 0.47 on a near-black background,
0.67 on paper); a number from 0.1 (the rest nearly gone: the lit step stands out most) to 0.9 (the rest almost as
drawn) is the drawing's own word and travels with the file. 0.25 is what every drawing had before. In the app it
is the row "While a step is lit" of the Design tab ("Look of the diagram"), and the commands "Step the rest back
automatically while a step is lit", "Step the rest back further while a step is lit" and "Step the rest back less
while a step is lit".

`shapeTheme` (`tiles`, `notation`, `schematic`, `slate`, `pictograms`, `silhouettes`, `factory-floor`, `hand-drawn`, `classic`) switches the pictures the whole
document is drawn with, exactly as the app's own theme switch does: every shape made from a concept, in every
diagram of the document, is restyled (kind, picture, default size and colours; what was changed by hand is kept,
and sizes keep the factor they were scaled by); positions, labels, connectors and layers stay. Shapes added
afterwards are drawn in the new theme. Run `layout` or `check` afterwards when sizes changed a lot.
`{ "op": "setSettings", "shapeTheme": "x-harbour" }` puts the document in the icon set of the installed pack
`packs/harbour`. Once that pack is removed the id is refused, in a sentence that names the pack; a document that
wears the set keeps it as written.

`brand` lays your own look on the whole drawing, in every diagram of it, with one operation:

```json
{ "op": "setSettings", "brand": {
  "format": "superglass-brand", "version": 1, "name": "Crumb & Kettle",
  "colours": { "plum": "#4a1d3f", "oat": "#f7f1e5", "rust": "#b5482a" },
  "settings": { "background": "oat" },
  "shapes": [
    { "where": {}, "style": { "fill": "plum", "textColor": "white" } },
    { "where": { "concept": ["database", "storage"] }, "style": { "fill": "rust" } },
    { "where": { "kind": "zone" }, "style": { "fill": null, "stroke": "plum" } }
  ],
  "connectors": { "color": "plum" },
  "layers": { "color": "plum" }
} }
{ "op": "setSettings", "brand": "none" }
```

- Only `format`, `version` and `name` are required. `colours` names colours for the rest of the brand.
- `shapes` is a list of rules, and a later rule wins. `where` takes `concept`, `kind`, `family`, `state` and
  `not`; `{}` is every shape. `style` takes what `updateShape` takes, but not `picture`, `prompt` and `inks`.
  `null` is the look that a shape comes with. `"markColor": null` leaves the mark on a shape as it came where a rule
  gives the shape a colour.
- `connectors` takes `color`, `width`, `opacity`, `fontSize`, `textColor`, `textBackground`, `font` and `glow`.
  `layers` takes `color`, `solid`, `outlineOnly`, `sheetGlow` and `sheetTint`.
- `settings` takes `background` or the three words of a gradient, `gridColor`, `gridStyle`, `shapeTheme`,
  `connectorFontSize`, `shapeFontSize` and `labelMode`. A setting that the same operation sends beside the brand wins.
- `start` is the start view for a drawing that has none: `{ "look": "iso" }`, or `top`, `front`, `side`.
- `pictures` is `{ "logo": "<svg …>" }`, up to eight pictures by their names, each judged as every
  [`artSvg`](#addshape). A shape takes one by its name: `{ "op": "addShape", "artSvg": "brand:logo" }`.
- `font` is `{ "name": "Kettle Sans" }`. Slides are set in it, and whoever opens them needs the font. A brand of the
  workspace can hold [the file of its font](#get-apibrands-get-put-and-delete-apibrandsid) too: `regular` and `bold` name
  files beside the brand. The app then draws the words of the diagram in it, except where a style says `mono`. A letter
  that the font lacks is drawn in the usual font. Names break where the widths that the diagram keeps break them, also on
  a computer without the file, which draws them in the usual font. An SVG, a PDF and an
  embedded page carry the letters of it that the diagram uses, which the answer says, and a picture is drawn in it. A 3D model (`.glb`) keeps
  the usual font.

A colour, a line or a size that somebody chose for a shape stays, and so does an official icon. The answer
counts what took the brand, names what kept its own look, and lists the colours that cannot be read on their
ground: a name or a connector there has the automatic ink. What later operations add comes in the brand:
shapes, connectors, layers and the diagrams inside shapes. Send the brand again after a change to it.
`"none"` gives back the look that things come with. To get back what stood before the brand, use Undo.

The colours are ordinary colours of the drawing, so every picture and export shows them. The drawing also
keeps the rules, without the pictures of the brand. `palette` lays a dark or a neon look over a brand.
A brand holds 64 KB, 100 rules and 60 colours at the most, also as the drawing keeps it, where each rule has its
colours written out.

`"brand": "crumb"` lays a brand that the workspace keeps under that id: see [`/api/brands`](#get-apibrands-get-put-and-delete-apibrandsid).
One batch reads its brands with a bound on their work together. A brand past it is refused with the place to split the
batch, and nothing is written.

`palette` turns the whole drawing to a look: `"dark"` or `"neon"` writes ordinary colours into every diagram
(the canvas, plain shapes in stock colours, the wash of zones, and every line, text and connector colour that
would not read there), and `"none"` brings back every colour that the look turned and nobody changed since. The
answer says in one line what turned, how many colours of your own became automatic, how many shapes keep the
colours of their shape theme (`"slate"` suits a dark canvas) and how many keep a fill of their own. A
`background` in the same operation stands in place of the canvas colour of the look. A shape that is added
or pasted and a block that is inserted while the look stands come in the look; set the look again only to
take in shapes copied in an older version of the app. In the app it is "Drawing look: Dark", "Drawing look: Neon" and
"Drawing look: As drawn" in the list of commands, which Ctrl+K (Cmd+K on a Mac) opens.

```json
{ "op": "setSettings", "background": "paper", "layerSpacing": 320, "sim": { "speed": 1.5 } }
{ "op": "setSettings", "shapeTheme": "classic" }
{ "op": "setSettings", "palette": "dark" }
{ "op": "setSettings", "diagram": "g1", "background": "#14202e" }
```

### setNotation

`to` (required), `map`. Writes the same drawing in another notation. Each shape that has a counterpart there
becomes it, and remembers what it was.

| `to` | the drawing becomes |
| --- | --- |
| `c4` | a C4 model: people, containers, databases, queues, external systems and boundaries |
| `threat` | a threat model: processes, data stores, external entities and trust boundaries |
| `plain` | plain shapes: users, services, databases, queues, external systems and boundaries |
| `aws` | the AWS services it had before, where a shape was one |
| `none` | what it was before the first turn |

Names, places, layers, connectors, stories, facts and run properties stay, and so do a size and a colour that
somebody set. A run gives the same numbers before and after. Without `diagram` it turns every diagram of the
document; `"diagram": "root"` turns the main one alone, and the id or name of a sub-diagram that one.

A step, a decision, a note and other shapes with no counterpart stay as they are. So does a shape with a figure or
a picture of its own, and one that would lose a change of a later phase: a service that is a database from the next
phase on becomes a container and then a C4 database, but a DynamoDB table that becomes a database would be one C4
database in both. The result says how many shapes turned and how many stay, and names up to eight of those that
stay and counts the rest. Its `ids` are the shapes that turned.

`map` chooses the counterpart yourself, by the ids of the catalogue: `{ "schedule": "c4-container" }` turns every
schedule into a container. The first of a pair is what the shape was before any turn. It takes up to 200 pairs, and
none with `"to": "none"`. A drawing can go from one notation straight to another. A version of Superglass before this operation opens a turned
drawing, but forgets what the shapes were when it saves it.

```json
{ "op": "setNotation", "to": "c4", "map": { "schedule": "c4-container" } }
{ "op": "setNotation", "to": "threat", "diagram": "root" }
{ "op": "setNotation", "to": "none" }
```

In the app, choose View, Notation: "C4 model", "Threat model", "Plain shapes" or "As it was". The notation in use has a
tick. The list of commands has the same four: type "write as". Each turns every diagram and is one step of Undo.

### rename

`name`. Renames the document, or the sub-diagram named by `diagram`. (The workspace id does not change.)

```json
{ "op": "rename", "name": "Checkout, as built" }
```

### createSubDiagram

`shape` (required), `name`, `id`. Gives the shape a new, empty diagram of its own and returns its id (`created: true`).
When the shape already has one, returns that id (`created: false`); a `name` or an `id` that it does not have is then
a warning, and changes nothing. No diagram takes the id `root`, which names the main one. Then build inside it with `diagram`.

```json
{ "op": "createSubDiagram", "shape": "Orders", "name": "Inside Orders" }
{ "op": "addLayer", "diagram": "g1", "name": "Steps" }
{ "op": "addShape", "diagram": "g1", "layer": "Steps", "concept": "function", "label": "Validate" }
```

The new diagram starts with one empty layer, "Layer 1". When the batch adds layers of its own to the diagram and
leaves the first one empty and as it was made, that one is removed at the end of the batch, and `say` tells you:
`Created sub-diagram g1; its empty first layer "Layer 1" was not needed and is gone.` When it stays empty, `say`
is `Created sub-diagram g1. It starts with one empty layer, "Layer 1": use it, or rename it.`

A later batch does the same for a diagram that held nothing but its first layer, the main diagram too, once
another layer holds something: the `say` of the first `addLayer` tells you. The first layer stays when the batch
names it in `updateLayer`. A single command that adds a layer, and a person in the app, never remove it.

### insertDiagram

Puts a copy of a diagram that exists already inside a shape, with every diagram inside it.

- `shape` (required): the shape that opens the copy. Add it first; it may stand in a sub-diagram (`diagram`).
- `from`: a diagram of the workspace, by its id or its file name. It is read once for the batch, as it stands when the
  batch arrives. For a drawing named by its path (`superglass apply ./street.superglass.json …`), `from` is read in
  the folder of that file.
- `document`: a whole drawing in place of `from`, for one that is not in the workspace. `superglass show <file> --json`
  answers a file as `document`.
- `name`: of the diagram inside. Left out, it has the name of the original.
- `id`: an id of your own for the diagram inside, as for `createSubDiagram`.
- `replace`: `true` where the shape has a diagram with shapes inside already and the copy takes its place. An empty
  diagram gives way without it. Where other shapes open the old diagram too, they keep it; else it is gone, and `say`
  counts what the stories said of it and the explanations that went with it.
- `phase`: which [phase](phases.md) of the original is copied, by its name. Left out, the phases come along where the
  drawing that takes the copy has phases of the same names in the same order. Everywhere else the copy shows the
  first phase, and `say` names it.
- `with`: what comes along beside the drawing, a list of `"stories"`, `"decisions"` or both. Left out, they stay in
  the original. [Below](#stories-and-decisions-of-a-copy) is what becomes of them.
- `live`: `true` with `from`: the copy follows the original by itself. [Below](#a-copy-that-follows-its-original) is when.

```json
{ "op": "addShape", "id": "bread", "concept": "service", "label": "Bread" }
{ "op": "insertDiagram", "from": "bakery", "shape": "bread" }
{ "op": "updateShape", "diagram": "g1", "shape": "oven", "label": "Stone oven" }
```

In the result, `id` is the diagram inside the shape and `ids` are the diagrams further in. The shapes and the
connectors of the copy keep the ids they have in the original, so that later operations can name them with
`diagram`. `say` tells it in words:
`Put a copy of "Our bakery" (bakery) inside "Bread" (bread) as g1: 4 shapes, 1 connector and 2 diagrams further in (g2, g3). Its shapes keep the ids they have in bakery: operations on them take "diagram": "g1".`

The layers, the pictures, the explanations and the facts come along. The movies and the kept runs stay in the
original, and without `with` the stories and the decisions too; `say` counts them. The copy is a diagram of its own, to change as you like. It
remembers its original: the outline says `a copy of bakery` behind its name, and `changed here (2 shapes)` where
things in it are not what was copied. [`updateFromOriginal`](#updatefromoriginal) brings in what the original has
since.

A diagram cannot be put inside itself. The copy counts against what one drawing may hold; one that does not fit is
refused before anything is laid. To let several shapes open one diagram that is drawn once, use
[`linkSubDiagram`](#linksubdiagram); to copy single shapes inside a drawing, [`copyShapes`](#copyshapes).

#### Stories and decisions of a copy

```json
{ "op": "insertDiagram", "from": "bakery", "shape": "bread", "with": ["stories", "decisions"] }
```

Each story and each decision gets an id of its own here, and `say` names it. The ones in the original are not touched.

A story:

- is told of the copy: its steps go over the connectors inside the shape. Its name begins with the name of the copy,
  `Our bakery: Morning`.
- starts at the shape and goes in, where it says no start of its own. Where work starts at that shape (a user, or a
  plain shape that only sends), it begins inside. A start that the story says stays at the same shape, now inside.
- opens with its captions pointed at the shape.
- can send new work once: inside a shape a user sends nothing twice, and no step starts the work again. A warning
  counts the steps that cannot happen now.
- changes a concept for the whole drawing where a step changes one, so your other shapes of that concept change too.

A decision keeps its state and its words, and is about the shapes of the copy. One about the whole drawing is now
about the shape that opens the copy.

What cannot come is counted in `say`: a step that names a shape which is not in the copied phase, or stories past the
100 that one drawing holds.

### updateFromOriginal

Brings copies that `insertDiagram` made up to date from their originals, as those are now.

- Which copies: `shape` or `shapes` (that open them), `diagram` (a copy by its id), or `from` (the id of an original:
  every copy of it). With none of these, every copy in the drawing.
- `overwrite`: `true` takes the original for what was changed here too.
- `looks`: `"original"` takes the places, the sizes and the colours of the original too.
- `live`: `true` has these copies follow their originals by themselves from now on. `false` ends that and does nothing
  else: nothing is brought in. [Below](#a-copy-that-follows-its-original) is what following means.

```json
{ "op": "updateFromOriginal" }
{ "op": "updateFromOriginal", "shape": "bread", "overwrite": true }
```

| In the original | Here | What happens |
| --- | --- | --- |
| new | not there | it comes, where the original has it |
| changed | as it was copied | it is changed here too, in its place and with its look |
| gone | as it was copied | it goes, with the connectors that join it |
| as it was | changed, or taken out | it stays so |
| changed or gone | changed | it stays as it is here, and a warning names it |
| changed | taken out | it stays out, and a warning names it |

Changed means the words, the concept, the ends, the layer, the facts or the picture. Moving, colouring, `layout`,
`fix` and a look of the drawing change nothing in this sense, so a copy that you laid out by hand still takes what is
new. What you added to a copy stays, with two exceptions, and a warning names each: where shapes go, your own
connectors and loops that go with them, and a diagram that no shape opens any more. Stories and decisions are never
touched, neither those that came along with the copy nor your own: a new story of the original does not come, and one that changed there
stays as it is here. A new shape that comes to lie on one that you moved there is named in a warning: move it, or
send `layout`.

`say` counts what came, and `ids` are the copies that something came to:
`Brought the copy of "Our bakery" (bakery) in g1 up to date: 2 shapes and 1 connector new, 1 shape gone.`
`updated` has the original of each of those copies: `[{ "diagram": "g1", "from": "bakery" }]`. `lost` is there where
something of your own work went, a sentence for each kind, the greater loss first; the same sentences stand in
`warnings`, and a `dryRun` has them too. Where the original is not in the workspace, or cannot be read, `say` tells it
and the copy stays as it is. One undo takes the whole operation back.

A copy that was made before copies remembered their original is not known as one. Put it in again with
`insertDiagram` and `"replace": true`.

**When copies are behind.** The [check](#get-apidiagramsidcheck) of a diagram says which of its copies are behind
(`copy-behind`). The answer to a change of an original names the diagrams that hold a copy of it, in `copies`, with
what to send:

```json
{ "copies": { "behind": ["street"], "say": "A copy of this diagram is in street, and it is behind now. To bring it up to date: POST /api/diagrams/street/ops {\"ops\": [{ \"op\": \"updateFromOriginal\" }]}" } }
```

Both go by what the workspace noted when it put a copy in or brought one up to date, in the file `.copies.json` of
the folder. A drawing that came there in another way, such as a file that you copied in, is told of its copies once
it was brought up to date. With `"notedCopies": true` beside `ops`, `updateFromOriginal` leaves the copies that are
not noted as they are, and a warning names them, and the answer says `"notedCopies": true` too: a server that does
not know the word leaves it out. `superglass apply --all` and `apply_ops` with `"ids": "all"` send it. An undo of a
change does not name the copies.

#### A copy that follows its original

```json
{ "op": "insertDiagram", "from": "bakery", "shape": "bread", "live": true }
{ "op": "updateFromOriginal", "shape": "bread", "live": false }
```

Once the original was changed and has stood still for five seconds, the server brings each copy that follows it up to
date, as `updateFromOriginal` does. A command that works on a folder without a server does it before it ends. It is a
change like any other: an open page takes it in, one undo takes it back, and the change event says `"by": "live"`.
Updates in a row are one step among the earlier states that the workspace keeps.
A copy of a copy follows in the same round, and a diagram that holds several copies is changed once.

A copy is left alone, and nothing in your drawing goes, where

- something in the copy was changed here: a word, a shape, a connector. Moving and colouring do not count;
- a story, or a connector that goes in at a shape of the copy, speaks of a shape that the original has no more;
- the update does not fit into the drawing.

The [check](#get-apidiagramsidcheck) then says why (`copy-behind`), with the `updateFromOriginal` that brings what is
new. While something in the copy is changed here, that is how it takes what is new.

A copy that would make a diagram follow itself, over any number of others, is refused: each would grow at every change.

The answer to `"live"` has `follows`: `[{ "diagram": "g1", "from": "bakery", "live": true }]`. The outline says
`a copy of bakery (set to follow it)`. The answer to a change of an original names the diagrams whose copies follow it in
`copies.follow`, apart from `copies.behind`. A copy follows only where it was asked for in this workspace, which
`.copies.json` keeps. A drawing that came from elsewhere and says it of itself does not, and the check notes it
(`copy-not-following`). An undo of `"live": true` ends the following; after an undo of `"live": false` send
`"live": true` again. A copy stops following when its original is deleted, also where a new diagram gets that id.

### linkSubDiagram

`shape` or `shapes`, and `to`: a sub-diagram (several shapes may share one), or `null` to unlink. A
sub-diagram that no shape points at any more is removed at the end of the batch (and a warning says so).

```json
{ "op": "linkSubDiagram", "shapes": ["Payments", "Shipping"], "to": "g1" }
```

### wrapShapes

Wraps `shapes` (two or more of the diagram, by id or label) in one new shape, as the app's "Wrap the selection in
a new shape" does. The new shape is a `concept` of the catalogue or a basic `kind` (default: a rounded box), with
`label` as its text and, optionally, `id`; it stands where the shapes stood, on `layer` (one of the layers they
stand on; default: the one that holds most of them). The shapes and the connectors between them become the
diagram inside it under the ids they have, each shape on a copy of its own layer; the connectors to other shapes
end at the new shape, each saying the shape it led to (`toInside` on one that arrives, `fromInside` on one that
leaves: see [`connect`](#connect)), so that a run goes on as it went; and what the scenarios say of the shapes
follows them inside. A loop whose home and end are both wrapped goes into the new diagram with them (a shape
that it passed and that stays outside leaves it); a loop of which only one of the two is wrapped is let go, and
`say` ends with the count (`1 loop was let go: its two shapes are no longer in one diagram.`). Bars of a Sankey that go
inside with the bands between them are that Sankey there, with its unit, its colours and its columns. A band that
cannot be one in its new diagram is a plain connector, and `say` counts those; so it is with `unwrapShape` and
`moveInto`. `say` also counts the columns and the places by hand that went, since a shape that is no bar of the
Sankey any more keeps none, and names a Sankey that has another id in its new diagram. The result has `id` (the new shape), `ids` (the shapes inside it) and `say`. Refused, saying what is
there, with fewer than two different shapes of the diagram, a `layer` none of them stands on, a concept the
catalogue does not have, or the kind `art` (a `concept` gives the new shape its picture).

```json
{ "op": "wrapShapes", "shapes": ["Lint", "Unit tests"], "concept": "ci-pipeline", "label": "CI pipeline" }
```

### unwrapShape

`shape` (required): a shape with a diagram inside that no other shape opens. The reverse of `wrapShapes`, as the
app's "Unwrap this shape" does it: the shapes and connectors of the diagram inside come back onto the diagram the
shape stands on, under the ids they have (one that is taken there gets a new one), each onto the layer of its
layer's name (a layer the diagram does not have is added above the shape's); every connector that ended at the
shape ends at the shape inside it said (`toInside`, `fromInside`), and one that said none ends at the shape the
app let work in at, or starts at the last shape inside (a hand-off that waits for an outcome starts at the shape
inside where work ends that way, so a run goes on as it went); the scenarios follow; the loops of the diagram
inside come out with their shapes, each under its id or a new one where the diagram has that id (a loop at the
unwrapped shape goes with it, a loop past the 2,000 that a diagram keeps is let go, and `say` counts both); a
connector from the shape to itself that joins two shapes afterwards no longer says its `logic`, and `say` names
it; the shape and its diagram go. The result has `ids` (the shapes that came out) and `say`:
`Unwrapped “Step” (n1): 3 shapes are back on “Agent platform 2027”.`, with one sentence more where connectors
said no shape inside (`3 connectors that said no shape inside now end at "PR event" and start at "Ready for review" and "Failed build".`, the example below)
and "…are on “…”, beside where it stood." where the shapes had to be put beside the place they had; then
`The 2 saved views of the diagram inside went with it, its start view among them.` where that diagram had saved
views (they go with it; the start view is named only where one was marked). Last, as in
the app's toast, `1 story has steps that cannot happen now.` where the Unwrap left a scenario's story with more
steps that cannot happen than it had (a story that went through the shape in one step has none for what came
out: the example below); it is said for a tab in AI factory and when no tab has reported, never for one in
Basic. Refused, with
one sentence and nothing changed: a shape with no diagram inside, or an empty one; a diagram other shapes open
too; a locked shape or layer; a shape that opens the diagram it stands in; more shapes than a diagram holds.
On the example "AI software factory":

```json
{ "op": "unwrapShape", "shape": "CI pipeline" }
```

### moveInto

Moves `shapes` (one or more of the diagram, by id or label) into the diagram inside `into`, another shape of the
same diagram, as dropping them on that shape in the app does. A shape with nothing inside gets a diagram first.
The connectors between the moved shapes go with them. A connector from a moved shape to one that stays now ends
at `into` and says the shape inside (`toInside`, `fromInside`: see [`connect`](#connect)). A connector between a
moved shape and `into` becomes one inside, or goes where nothing inside can take its place. What the scenarios say
of the shapes follows them. A loop whose home and end both move goes inside with them, as
[`wrapShapes`](#wrapshapes) takes it; a loop of which only one of the two moves is let go.

The result has `id` (the shape), `ids` (the moved shapes as they are called inside) and `say`: the diagram by its
name and id, the connectors that now end elsewhere, those that went, the loops that were let go, and each id that
is another one inside because the diagram had it already. One undo takes the whole move back.

Refused, with one sentence and nothing changed: a locked shape or layer, a shape that would go inside itself or
inside a diagram that it holds, and an `into` that opens no diagram: a zone, or a note, a text or a picture that
has none (make one with [`createSubDiagram`](#createsubdiagram)).

```json
{ "op": "moveInto", "shapes": ["Lint", "Unit tests"], "into": "CI" }
```

### copyShapes

`shapes` (required): one or more shapes, by id or label. Copies them with the connectors between them, as
Duplicate does in the app. A copy has everything its original has (its look, its size, what it does in a run,
its explanation) and opens the same diagram inside. A copy is never locked. Copied bars of a Sankey with the
bands between them are a Sankey of their own, and `say` gives its id. Where the diagram or the document can
keep no more Sankeys, `say` tells you, and those bands are copied as plain connectors.
A loop between two copied shapes is copied with them, as it is, under a new id; `say` tells you how many
loops came with the copies, gives their ids, and counts those that found no room in the diagram or the
document.

Optional: `into` (the diagram the copies go to: the id or name of a diagram inside a shape, or `"root"` for
the main diagram; default: the diagram the shapes are in), `layer` (every copy goes onto this layer of that
diagram; default: each copy on the layer of its original) and `position` (`{ "x", "z" }`: where the middle of
the copies lands; default: beside the originals, or with `layer` or `into` at the places of the originals; at
the middle of the originals the copies lie exactly on them, and `say` tells you so).

Optional: `contents`. With `"contents": true` each zone among the shapes is copied with the shapes that stand
in it, and the shapes in a zone inside it, locked ones too, and with the connectors among all of them.
Without it only the shapes you name are copied, and `say` tells you how many shapes stand in a copied zone
and were not copied. A zone that a later phase draws elsewhere gets the warning that
[`moveToLayer`](#movetolayer) gives.

Copies that go into another diagram keep their storeys: the lowest layer the shapes stand on lands on the
ground layer of that diagram and the others as many layers above it. A layer that is missing there is added,
with the name and colour of the layer the shapes came from, and `say` names it. To move shapes into
the diagram inside a shape, use [`moveInto`](#moveinto); into any other diagram, copy them there and remove the
originals in the same batch. A shape copied into the diagram it opens is copied, with a warning.

The result has `ids`, the new shapes in the order you named their originals and then the copies of what came
with a zone, `connectors`, the new connectors, and `say`. Later operations of the same batch can use the new ids: rename a copy, recolour it,
connect it. For three copies, send the operation three times. Refused with one sentence and nothing changed:
a name that fits no shape or several, a diagram that is not in the document, a layer that is hidden or
locked, more shapes than a document keeps, more layers than a diagram keeps. On the example "AI software
factory":

```json
{ "op": "copyShapes", "shapes": ["Lint", "Unit tests"] }
```

### groupShapes

`shape` or `shapes`: two or more shapes of one layer, by id or label. Makes them a group, as Group does in the
app, Ctrl+G (Cmd+G on a Mac): a person then picks and moves them as one. A shape that is in another group
brings its whole group along. Optional: `id`, an id of your own for the group.

The result has `id`, the id of the group, and `ids`, every shape in it. Refused with one sentence and nothing
changed: fewer than two shapes, shapes on two layers or more (put them on one layer first, with
`moveToLayer`), shapes that are one group already.

```json
{ "op": "groupShapes", "shapes": ["Orders", "Payments", "Shipping"] }
```

### ungroupShapes

`shape` or `shapes`: one shape of a group is enough. Every group that a named shape is in becomes separate
shapes again, as Ungroup does in the app, Ctrl+Shift+G (Shift+Cmd+G on a Mac). The result has `ids`, the shapes
that are separate again. Refused where no named shape is in a group.

```json
{ "op": "ungroupShapes", "shape": "Orders" }
```

### saveView

Saves a camera position under a `name`, to come back to in the app or to [export](#exports) from. Either a
ready-made `look` at the whole diagram (`iso` default, `top`, `front`, `side`), or an explicit `position` and
`target`, each `[x, y, z]` with y up; `projection` (`perspective`, `orthographic`; it goes with `look` too), `zoom`. A view with the
same name is replaced.

To change a view that is there, name it in `"view"`, by its id or its name. `name` is then its new name:
`{ "op": "saveView", "view": "Deck", "name": "Opening" }` renames the view, and it keeps its id, its camera, its place
in the list, its mark as the start view and its slow turn. The result says it in `say`: `Renamed the saved view v2 from
"Deck" to "Opening".` A camera (`look`, or `position` and `target`), `start` or `slowTurn` sent beside `view` goes to that
view. With `view` no new view is made: one that is not there is refused, with a list of the views that are. Two
views may have the same name; `view` then means the first of them, so send the id.

`"start": true` makes it the **start view**, the view the drawing opens with from now on (what "Set this view as
the start view" does in the app). A diagram has one start view at the most, so the mark comes off every other
saved view, and the result says it in `say`: `"Overview" (v1) is the start view.` `"start": false` takes the mark
off this view (`… is no longer the start view.`; a view that is not the start view is left as it is). With
`start` and nothing of the camera (`look`, `position`, `target`, `projection`, `zoom`) a view that is there keeps
its camera, so a view someone placed in the app can be marked by its name; a name that is new makes the view,
with the `iso` look. The drawing then opens in 3D through that camera; it opens in the flat 2D view where the
camera looks straight down through an orthographic lens (`position` right above `target`, `"projection":
"orthographic"`), at that place and `zoom`. A start view is honoured whenever the drawing is opened: a tab that
is reloaded comes back as it was left, on a page whose address names a view mode (`?mode=`) the drawing's own
start view is not honoured, and an export is taken in the view and from the camera it was asked for. A start
view from which the stage would show nothing of the drawing (none of its shapes, or all of them together less
than 16 pixels long) is passed over: the drawing opens whole in sight, as it does without a start view.

`"slowTurn": true` makes the drawing open turning. Send it with `"start": true`, or for the view that is the
start view already. The camera then goes slowly once round the point that the view looks at (6 degrees a second,
a minute in all) and comes to rest at the start view. The first press, key, wheel, touch or pinch stops it where
it is, and where the system asks for less motion the drawing opens still. `"slowTurn": false` takes it off again,
and the result says which it is: `The drawing opens turning slowly, once round.`, or `The drawing no longer opens
turning.` off a view that turned, or `The drawing opens still.` where it did not. For any
other view it is refused: `"slowTurn" is for the start view: send "start": true with it.` With `slowTurn` and
nothing of the camera a view that is there keeps its camera, as with `start`. In the app the command "Open with
a slow turn" is the same switch, and in a file it is `"slowTurn": true` on the start view.

The slow turn goes where the mark goes, and the result says so. When another view becomes the start view the
turn moves there (`The slow turn moved here from "Overview" (v1).`). When the mark comes off, by `"start":
false` or by `removeView` of the start view, the turn ends (`The drawing no longer opens turning.`); a start
view that the same batch makes afterwards is told that the turn is not brought back, unless `slowTurn` is sent
with it. Only a 3D start view of the drawing itself turns. On a flat start view, and on the start view of a
diagram inside a shape, `slowTurn` is kept as it is in a file, and the result says that this view does not turn.

With `diagram` (a diagram inside a shape) the mark is that diagram's own: each diagram has one start view at the
most, and the drawing still opens with the main diagram's. A person who goes inside the shape by their own press
(Ctrl with a double click, or Cmd on a Mac, the chip in its corner, the command, the row of its card) is then shown its
diagram from that
view, flat or in 3D as the view was saved, and `say` names the diagram: `"Close" (v3) is the start view of
sub-diagram "Inside the API" (g1): going inside shows it from there.` A start view from which the stage would
show none of that diagram's shapes, or all of them together less than 16 pixels long (a camera millions of units
away, a zoom that leaves a speck), is passed over at the press: the diagram is shown whole, as it is without a
start view, and the saved view stays as it was written. The operation answers "going inside shows it from
there" of every start view all the same: that is so unless nothing of the diagram would be in sight from it: then
the diagram is framed whole. Where the start view turned the stage flat or into 3D,
going back up puts the diagram above back as the person left it, in its mode and at its camera, unless somebody
turned the mode inside meanwhile or another drawing had the stage in between. Whatever only passes through enters
with the whole diagram in frame or as it was left: a shape gone to, a run that follows work inside, a
film, Back and Forward, and an agent's own way in (the action `openDiagram`, and a list of actions sent with a
`diagram`).

```json
{ "op": "saveView", "name": "Overview", "look": "iso" }
{ "op": "saveView", "view": "Deck", "name": "Opening" }
{ "op": "saveView", "name": "Close on data", "position": [400, 300, 900], "target": [400, -240, 0] }
{ "op": "saveView", "name": "Overview", "start": true }
{ "op": "saveView", "name": "Overview", "start": true, "slowTurn": true }
{ "op": "saveView", "name": "Floor plan", "position": [400, 2000, 0], "target": [400, 0, 0], "projection": "orthographic", "zoom": 1.5, "start": true }
{ "op": "saveView", "name": "Deck", "look": "iso", "projection": "orthographic" }
```

### removeView

```json
{ "op": "removeView", "view": "Overview" }
```

### layout

Tidies a diagram: arranges the shapes of every layer (or of one: `layer`; or only some shapes: `shapes`) as a flow
on the grid, left to right
(`direction: "down"` for top to bottom), with no overlaps. `spacing`: `rank` between steps of the flow (120),
`node` between neighbours (60); left out, a layout of several layers takes wider ones where 3D needs them. `strategy` picks how the shapes are set out: `"flow"` (the default) follows the
connectors, each shape after the ones that lead to it; `"grid"` gives rows and columns of equal cells in the order
of the drawing, for shapes that no connector orders. Another name is refused.

- Shapes are ranked by what feeds them (a connector that leads back to an earlier shape is ranked as if it ran the other way; the layout moves shapes and never turns a connector), ordered to keep
  connectors from crossing, and placed on the grid.
- Where connectors still cross as they are drawn, other orders are tried and the one with the fewest crossings is
  kept, if it leaves no more to fix. No shape leaves its layer, its step of the flow or its zone, and the same
  drawing always gets the same arrangement. The tries end at a fixed amount of work: a large drawing gains less,
  and one of more than 400 connectors keeps its first order. So does one whose names have more than about 200,000
  letters together, and from about 400,000 letters on its connectors keep the sides that were chosen for them. In a drawing of more than 60 connectors the orders are
  compared by straight lines from shape to shape, which leaves work for many more tries. Laid out again, such a drawing stays as it stands but
  for a few, where the second layout may take another order.
- Parts that are not connected to each other are set out separately; loose shapes go in rows.
- With `"strategy": "grid"` the shapes of a layer stand in equal cells, which suits what no connector orders: an
  inventory, the shapes of a pack, people. They keep the order of the drawing, row after row from left to right
  (with `direction: "down"`, column after column from top to bottom), in as many columns as the square root of
  their count, rounded up. Each cell is as wide as the widest shape and as deep as the deepest, with
  `spacing.node` between two cells. No connector is read. A zone with its shapes takes one cell and its inside is
  a grid of its own; a zone with nothing in it takes a cell like any shape; a group of shapes takes one cell.
  Layers get their bands, and `layer`, `shapes`, locked shapes and `force` work as in a flow.
- When every layer is arranged, each layer gets a band of its own down the page, the top layer first, so
  nothing covers anything else in the 2D view (which lays the layers over each other) and in 3D the layers step
  down towards the viewer. A shape lines up with its partners on the other layers: a database sits straight
  below the service that uses it. (With `direction: "down"` the bands sit side by side instead.)
- In 3D a shape on a higher layer can stand in front of one beneath it, and a name can lie over another shape or
  name. Where every layer is arranged and the gaps of 120 and 60 leave that in the view that the diagram opens with, wider ones are
  tried, up to 360 and 320, and the closest that clear the view, or leave it half as crowded, are taken. The
  answer has them as `spacing`. A `spacing` that you write is kept as it is, and a drawing of one layer, or of more than
  150 shapes, keeps the gaps of 120 and 60.
- Several shapes of one layer that are tied to the same place (four triggers that feed one orchestrator on the
  layer below) stand side by side along their band, around that place, never stacked across it. A neighbour
  that has a place to itself keeps it, and the group moves aside.
- When one layer is arranged, the others stay as they are: besides lining up with its partners, the layer moves
  clear of every shape on the layers that stay, so nothing lands on anything in the 2D view.
- With `shapes` (a list of ids or labels, two or more) only those shapes are arranged, among themselves, by the
  connectors between them. They are set down near the middle of where they stood, clear of every
  shape that stays and in the zone they stood in; a name written under a shape is part of that shape. A shape that stood
  whole in its zone stays whole in it, and none is set down across the edge of another zone. One that lay across an edge
  before may lie across it again. The places on
  every side are weighed: how far the shapes go, how often connectors then cross, and the gap to the shapes that stay.
  That gap is 60 units, or `spacing.node`, and less where that keeps them nearer, but at least 24.
  Where no place leaves 24 units, a warning names the two shapes that stand closest and how far apart they are. Where the
  connectors of the diagram cross more often than before, `say` gives both numbers: "Arranged 6 shapes: 26 crossings now, 19 before."
  The warning that counts what is left does the same for the connectors that the layout did not turn: "2 are of connectors that this layout left as they were (1 before)."
  A zone in the list is left out. Nothing else moves, and no zone is made larger. Where there is no room nothing
  moves and a warning says why. Where one zone holds the shapes, and can be made large enough inside the zone round it, it gives that size:
  "Make their zone 800 wide and 300 deep first". Send that `size` with `updateShape`, then the same layout. Where the zone grew over other shapes in
  the same batch, the warning says to take those out first. Where finding room would take too long, nothing moves either and a warning says
  so; that layout runs no check, so its answer has no `findings`: run the check to see what is left. `shapes`
  cannot be given with `layer`, and needs no `force`.
- One batch can only do so much arranging. A layout past that refuses the whole batch ("this batch asks for more
  arranging than one batch may do. Send the operations before this one as one batch, and the rest after it."). A
  batch whose only arranging is one layout is never refused for that.
- `"connectorsOnly": true` tidies the connectors alone, as Tidy the connectors does in the app with nothing
  selected: no shape moves. A connector between locked layers or locked shapes is tidied too, as
  `updateConnector` changes it, where Tidy the connectors in the app leaves it as it is. It is not sent with
  `layer`, `shapes`, `direction`, `strategy`, `spacing` or `force`.
  The answer has an empty `ids`, `rerouted` (the connectors that changed) and `say`: how many connectors were
  tidied of how many, in counts. It takes no way that leaves the check more to find, a connector that goes round its own
  end included. A drawing in which no connector crosses and the check finds nothing about them keeps its routes, bend
  points too, unless another way is better by the rules below. Where a straight or curved connector still runs through a shape, `say` names the operation that can
  bend it: `1 is straight and runs through a shape: { "op": "fix" } can bend it.` A tidy that changes nothing is no new revision. A very large drawing ends at a
  fixed amount of work: `say` then says that the tidy ended early, and the same operation again may change
  connectors once more; where it did not end early, the same operation again changes nothing. A drawing whose
  connectors alone are more than that amount of work is answered at once: nothing changes, and `say` says that
  the tidy ended early. It brings together no two connectors that [the check](#get-apidiagramsidcheck) then names as read for one: two that you led apart by its operation stay apart. A connector that you led off the edge of a shape stays off it too, unless that costs a crossing, a meeting of two connectors or the straight stretch before an arrowhead. For one connector use `updateConnector` with `fromSide`, `toSide` or `waypoints`.
- `"connectors"` beside `"connectorsOnly": true` names the connectors to tidy, as a list of one id or more (ids
  only, no labels). They are tidied as Tidy the connectors does in the app with those connectors selected: each
  gives up its sides and its bend points and takes the best way anew, so there can be more crossings afterwards
  than before, and `say` gives both counts. Every other connector stays exactly as it is. `say` counts the named
  connectors only; one on a hidden layer is left out and counted. In a very large drawing, where giving up the
  bend points would leave no work to find a new way, the named connectors keep them and `say` says that the tidy
  ended early.
- A layout that would set a shape outside what a position may be (-1000000 to 1000000), or make a zone larger
  than a side may be, is refused and changes nothing; so is a layout of zones more than 100 deep inside one
  another.
- A zone and the shapes inside it are arranged as one thing: the shapes among themselves, the zone fitted around
  them, the whole placed like any shape. Locked shapes are left where they are. The shapes of a group that a
  layout arranges move as one and keep their arrangement, where they stand in one zone or in none; with `shapes`,
  a shape of the group that the list does not name stays where it is. A group with a locked shape stays where it
  is.
- The bars of a Sankey are left where the Sankey lays them, whichever strategy is asked and with `force` too, and
  so is a group that holds a bar. The other shapes are arranged clear of the frame of the Sankey, and a warning
  counts what was left: `left the bars of Sankeys where their Sankeys lay them (bars: 5, Sankeys: 1).`
- Connectors of shapes that moved start again from automatic sides (as their bend points are dropped, and with bend points the place of the label along them; a connector
  from such a shape to itself too gives up its bend points, which the app's own arrangement carries, and its sides unless
  the drawing is clearer with them), and
  those whose automatic route would cross a shape, run along an unrelated connector, or come round a corner into
  a shape along the very line on which another connector leaves it (the two would read as one arrow with a head
  at each end) are tried on the other sides and given the cleanest ones (`rerouted`). A straight connector
  stays for that, and the one that comes round the corner moves. This is a preference, not a promise.
  In a very large drawing the layout chooses sides for as many connectors as a fixed amount of work allows, in
  the order of the file, and a warning says how many it did not look at: those keep the sides they have.
  Connectors are settled one after another, so in a dense diagram one that is settled later can still come to
  meet one that was settled before it, and a connector that changes sides to get out of another's way can
  cross a connector it did not cross before: fewer two-headed arrows at the price of a few more crossings.
  The connectors that had a side and are on automatic now are named in the answer (`sidesReset`: the first eight,
  with `sidesResetCount` for how many in all), and a dry run names them before anything moves.
- What the check then still finds about the connectors of the shapes it arranged is cured as [`fix`](#fix) cures it,
  and no shape moves for it: another side, bend points round the shape in the way (`bent`), a label further along its
  line (`labelsMoved`). Two labels that would read as one are slid apart too, in the flat view and in 3D. A connector with bend points of its own whose shapes did not move stays as it is, and so does one between
  shapes that the layout did not arrange. Where nothing is found and no two labels read as one, nothing changes.
- Where connectors still cross after that, something is left to fix, or two connectors meet so that one is taken for
  the other, the connectors of the shapes that moved are tidied as Arrange the shapes tidies them in the app, and
  then cured, and tidied again from there until nothing changes, twice at the most. The drawing gets them so where no more is left to fix
  and the rest is less by the prices of the tidy: two connectors taken for one another weigh more than one crossing and less than
  two, an arrowhead with no room less than a crossing. Else they stay as they were. The tidy counts with
  the other orders that the layouts of a batch try: past a fixed amount of work the
  connectors keep the sides that were chosen for them. In a drawing of more than 60 connectors they are tidied from those sides on, and what was tidied before the work ended is kept. A connector whose two shapes stayed keeps its sides, its bend points and the place of its
  label.
- A tidy leads two connectors apart that meet so that one is taken for the other: one that comes onto the line of
  another under its words, so that it seems to end at them, and one that arrives at a shape at the point where
  another leaves it, or that turns away beside another that leaves and lies on one line with it. It gives one of the two another side, which may cost a crossing: a curved connector too, which keeps its automatic
  sides otherwise. Connectors that only
  share their last stretch into a shape are left so. Not every such meeting can go. Two that run along one line for a long
  stretch, one to a shape and one from it, it does not lead apart; the check names them and gives the operation that does.
- A tidy gives each arrowhead a straight stretch of its own length before the shape, where that costs no crossing.
- A tidy keeps the main line straight. A right-angled connector whose two shapes face each other with nothing in
  between runs straight, between two layers too as the flat view draws them, and an answer or a side line that comes against it goes round. All of these together may
  cost the drawing one crossing more; with `"connectorsOnly": true` and no connectors named, none more than it had.
  One stays bent where straight it would leave more to fix, such as words with no room on the line, or would run along
  the edge of another shape.
- What is left is in `warnings`, a line that counts it and says what it needs, then one sentence each, and is counted in
  `findings`: `the arrangement leaves 1 thing that needs a shape moved (1 connector runs through a shape):`. A
  head-to-tail meeting that is left is not reported (the check lets connectors of one shape share a line).
- The layouts of one batch share one amount of work for those cures with every `fix` of the batch, and leave a quarter of it to `fix`
  at the least. Past that a layout is still carried out: it says what was not tried to the end, and the batch names
  `fix` at its end.
- **A diagram in which [the check](#get-apidiagramsidcheck) finds nothing wrong is left as it is** (`kept: true`,
  with a warning that says so), so an arrangement made by hand is not thrown away by a layout that has nothing
  to fix. A connector that loops over itself is not counted here, nor among what a layout leaves: where one stands
  after the cures a warning says so and names the check. Where the drawing is too large or too crowded for one check and none was seen,
  one warning says that the layout is done, that the drawing was not checked to the end and how to look at a part; `findings` does not count that. A `crowded-loop` finding is
  not counted either. (A label is reported only
  where the app cannot fit it, so a drawing whose only findings were labels the app does fit is left as it is,
  where it was arranged before.) `"force": true` arranges it anyway. A **first draft** is always arranged: a diagram that holds shapes
  the same batch put in the next free spot (no `position`) was never arranged by anyone. A draft built over
  several requests (shapes in one, connectors in the next, then `layout`) needs `"force": true`, since the
  router keeps its connectors clear enough for the check to pass. Every layout can be undone, and tried first
  with `dryRun`.
- A chain of more than seven steps with little branching is folded into rows that run back and forth, each row
  starting under the end of the one before. A chain of up to twelve steps stays one row when shapes of another
  layer connect to its steps. A zone with nothing in it is set past the far end of its layer.
- The same diagram always gives the same result. Laid out twice, it stays as the first layout left it, but for a
  few drawings with crossing connectors, where the second layout may take another order.

Result: `ids` (the shapes that moved), `layers`, `strategy` (where the operation named one), `findings` (left out when a layout with `shapes` gave up finding room), `rerouted`, `bent` (where a connector was given bend points), `labelsMoved` (where a connector's words went along its line), `spacing` (where it took wider gaps for 3D), `sidesReset` with `sidesResetCount`, `kept`; with `shapes` also `say`: how many shapes were arranged (and the crossings before and after, where there are more), or that they were left where they are; with `connectorsOnly`, with or without `connectors`, only `ids` (empty), `rerouted` and `say`.

```json
{ "op": "layout" }
{ "op": "layout", "layer": "Services", "direction": "down", "spacing": { "rank": 80 } }
{ "op": "layout", "shapes": ["Lint", "Unit tests", "Build"] }
{ "op": "layout", "strategy": "grid" }
{ "op": "layout", "connectorsOnly": true }
{ "op": "layout", "connectorsOnly": true, "connectors": ["e1", "e2"] }
```

### fix

Cures what [the check](#get-apidiagramsidcheck) finds and can be cured with no shape moved. A connector that runs
through a shape, along another connector or round its own end takes other sides or bend points and keeps its kind; a
label that lies on a shape or on another label moves along its line to the free place nearest the middle, unless a place
was set for it (`labelAlong`), and each label keeps clear of those moved before it and, where it can, of the lines of
other connectors and of arrowheads; an empty first layer that nobody named or locked goes. Last, two labels that [read as one](#get-apidiagramsidcheck)
are slid apart: `say` names the connector whose label moved, and `fixed` does not count it, since the check calls that no fault. No shape, no word and no colour changes, and a connector with no finding stays as it is.

A cure is kept only where the check then finds fewer things and nothing new. `fix` works on the drawing as the
operations before it left it, so it can stand in the middle of a batch or end it, after a `layout` for example.

- Alone it works in the main diagram and says how many more there are in the diagrams inside shapes. `"diagram"` names
  one of those, and `"everywhere": true` takes every diagram; the two are not sent together.
- `kinds` (a list) takes only these findings: `empty-layer`, `loop`, `through`, `shared`, `label`, `words-over`. Another kind is
  refused with what cures it: `"overlap" is not fixed by this operation: a shape would have to move. Use layout with
  "shapes", or updateShape "position".`
- Why something stays is in `warnings`, a line for each reason: no way is clear while the shapes stand where they
  stand; it comes from layers that lie over one another in the flat view, and the line names `setSettings` with `"layersApart": true`; it needs a shape moved, or words or an amount
  changed; its kind was not asked for; its connector has an end on a locked layer, or is not there in the first phase.
- It may take bend points off a connector that has a finding, those set by hand too: `say` names each such connector.
- A connector between two locked shapes is turned, since no shape moves. One with an end on a locked layer is not.
- Where nothing can be cured the batch succeeds, changes nothing and says so.
- One batch can only do so much of it. In a large or crowded drawing a `fix` ends early, keeps what it cured and says what to send
  next: itself again, or `layout` where shapes overlap and it could cure nothing. A `fix` after that in the same batch refuses the batch: send it in a batch of its own.

A `layout` makes the same cures for what it arranged. Where it leaves something that a `fix` may still cure, the batch
says so once, as [the next step](#the-next-step): `2 of what is left may go with no shape moved: { "op": "fix" }.` In a very
large drawing it looks at a part of what the layouts left, and the sentence begins with `At least`. Where a `fix` would
come to its bound before it had cured anything, the batch does not name it.

Result: `ids` (the connectors that changed), `removedLayers` (the empty layers that went; left out where none did),
`fixed` (how many findings are gone), `findings` (how many stay; left out where the operation came to its bound before it
cured anything, since it may not have looked at everything: `say` says so), `ended` (`true` where it came to its bound and there
may be more to cure; left out else) and `say`. From a shell: `superglass check <diagram> --fix`. In the app: Fix lines and
layers, in the list of commands.

```json
{ "op": "fix" }
{ "op": "fix", "everywhere": true }
{ "op": "fix", "diagram": "g1", "kinds": ["through", "label"] }
```

### alignShapes

`shapes`: two or more shapes of one diagram, by id or label. `how`: `left`, `right`, `top` or `bottom` brings
that side of every shape onto one line, the side of the shape that is furthest out; `centre` puts their middles
on one line up and down, `middle` on one line across. `spreadAcross` and `spreadDown` take three or more shapes
and make the gaps between them equal, left to right or top to bottom; the outer two stay where they are. This
is what Align and Space evenly do in the app. Left is the lowest x and top the lowest z, as the flat view draws
them.

Only places change. A group whose shapes are all named moves as one, and a zone carries the shapes inside it. A
shape named without the rest of its group moves alone, and a warning names it. A
shape that is locked, or on a locked or hidden layer, stays where it is and the others line up with it; a
warning names it.

Lining up counts towards the arranging that one batch may do, as its layouts do: each zone that moves counts
the shapes of its diagram, and each shape that moves counts ten. An `alignShapes` past that refuses the whole
batch with the sentence that a layout has: send the operations before it as one batch, and the rest after it.
One that is too much by itself, such as a zone that carries thousands of zones, says so and moves nothing.
Growing the zones around a zone counts towards the same arranging.

The result has `ids`, every shape that moved, and `say`, one sentence that counts the named shapes that moved
and, after them, the shapes that went with a zone. Refused with one sentence and nothing
changed: fewer shapes than the way takes, a name that is no shape of the diagram, another word for `how`, a
place outside what a drawing holds, for a shape or for a bend point that travels with its two shapes.

```json
{ "op": "alignShapes", "shapes": ["Orders", "Payments", "Shipping"], "how": "left" }
```

### Run properties: `factory` on addShape, updateShape, connect, updateConnector and updateWhere

What a shape does when the diagram runs as a factory, and what a connector is, are their `factory` fields
(see [Factories and scenarios](#factories-and-scenarios) for what they mean). A shape made from a concept
already has sensible numbers: set only what differs.

On a shape (`addShape`, `updateShape`, and `set` of `updateWhere`), any of:

| field | |
| --- | --- |
| `role` | `source` (work starts here), `work`, `wait` (a waiting place: a queue, an inbox), `none` (takes no part) |
| `by` | who does the work: `agent`, `code`, `person`, `system` |
| `workers` | how many pieces of work it handles at once, 0 to 100,000; 0 is no limit |
| `takes`, `varies` | the typical time of one visit in seconds (up to 366 days), and how much it varies, 0 to 1 |
| `hours` | `always`; `office`: only in the document's office hours; `closed`: it does no work and what arrives waits (a fault, a person who is away or a kill switch, usually as a scenario's change with `from` and `until`). `"never"`, the older word, is read as `closed` |
| `holds`, `patience` | most work that may wait here (one more is turned away), and the longest a piece waits, in seconds; 0 is no limit |
| `gathers`, `joins` | gathers this many and passes them on as one; waits for every part of a split |
| `outcomes` | how a visit can end, with the share of each: `{ "passed": 0.9, "failed": 0.1 }`. Up to 8; a name is 1 to 24 letters, digits or spaces. The first is the main one. The standard names are written as one word, as below; any other name is an outcome of your own |
| `sends` | when several connectors lead on: `one` of them takes the work, or `all` get a copy |
| `laps` | times the same work may come here before it leaves as given up, up to 1,000; 0 is no limit |
| `makes` | the kind of work that leaves here (a kind id, or `""`) |
| `every` | a source: seconds between two arrivals |
| `cost`, `costPerHour`, `tokens` | dollars a visit, dollars an hour of work, tokens a visit |
| `fails`, `resumes` | the share of visits that crash, and whether the work then carries on or starts again |
| `flaws` | the share of visits that leave the work flawed with nobody knowing, 0 to 1. Flawed work that ends as done has "escaped" |
| `catches` | the chance that flawed work is caught here, 0 to 1: what a review, a test or a gate is worth |
| `budget` | most money the zone it stands in may spend in a run |
| `facts` | what is said about it and not simulated: `{ "model": "…", "owner": "…" }`. Up to 24; a name is any one line of up to 40 characters (`"owner"`, `"on call"`), what it says up to 200 characters. One name means something: `"intended.<code>": "yes"` marks the finding of that code at this shape as intended, and it leaves the list of what is to fix ([GET …/factory](#get-apidiagramsidfactory)); no other value is accepted for it |

On a connector (`connect`, `updateConnector`, and `set` of `updateWhere`): `role` (`flow`: a hand-off, the
work travels on; `call`: a request and its answer, the work stays where it is; `uses`: the shape at the start
holds a unit of the shape at the end while it works; `link`: a relation, nothing travels; the words
`hand-off` and `relation` are accepted too), `carries` (a kind of work), `on` (the outcome that sends work
this way, by its name: `"failed"`, `"gaveUp"`), `share` (two things: on a call the share of visits that make it, 0 to 1; on a hand-off
its weight among the hand-offs that take the same outcome, 0 to 100, so 1 and 3 send a quarter of the work one
way and three quarters the other), `times` (a call: how many times one visit makes it, up to 1,000), `only` (a
hand-off: taken only by work of this kind, a kind id; `""` for any) and `parks` (a call: the caller lets go of
its worker while it waits). Without a `role` a connector is what its ends make it: into a model, a tool or a
store it is a call, and so it is from an agent to a person or a channel that hands the work on to no other
shape, to a computer it is uses, to or from a zone or a note it is a relation, and so is one that says what it `means`, whatever it joins, otherwise a hand-off.

**The standard outcomes** are written by these names in `outcomes` and `on`, and in a finding's `outcome`;
the texts say them in words. Good: `done`, `passed`, `approved`, `kept`, `allowed`. A warning: `changed` (the
texts say "sent back with changes"), `objected`, `mixed`. Plain: `dropped`, `skipped`. Bad, which a plain
hand-off never carries on: `failed`, `rejected`, `denied`, four that a visit can end with whatever its
`outcomes` say: `timedOut` ("timed out": the `patience` ran out), `gaveUp` ("gave up": the `laps` were used
up), `turnedAway` ("turned away": the shape `holds` no more) and `overBudget` ("over budget": the zone's
`budget` is spent), and `crashed` (a try that `fails` cut short; the visit then starts again or carries on).
A name is taken as it is written: `"on": "gave up"` waits for an outcome of your own called "gave up", which
no shape gives, and comes back as a finding (`outcomeNeverGiven`); the standard one is `"gaveUp"`.

- A field given is merged into what is stored; `outcomes` and `facts` replace the whole map.
- **`null` for a field puts it back to its default** (the concept's, for a shape); `"factory": null` on
  `updateShape`, `updateConnector` and `updateWhere` does so for all of them.
- [`connect`](#connect) gives a new connector the look of what it is (a call is thinner, uses is dashed with
  a dot at its end, a relation dotted, or dashed with its arrowhead when it says what it `means`), with a `factory.role` or by what the rules read; a `style` in the same
  operation wins. `updateConnector` never changes the look.
- A value out of range, a kind that is not there or an unknown field is refused, naming the field:
  `ops[0] (updateConnector): "factory.share" must be between 0 and 100, not 300. On a call it is the share of visits that make the call, 0 to 1 (0.25: one visit in four). On a hand-off it is its weight among the hand-offs that take the same outcome, 0 to 100 (1 and 3: a quarter of the work goes one way, three quarters the other).`

```json
{ "op": "updateShape", "shape": "Reviewer", "factory": { "workers": 2, "takes": 1800, "outcomes": { "approved": 0.8, "changed": 0.2 }, "facts": { "team": "Platform" } } }
{ "op": "updateShape", "shape": "Coding agent", "factory": { "workers": null } }
{ "op": "updateConnector", "connector": "red", "factory": { "on": "failed" } }
{ "op": "updateWhere", "shapes": { "family": "CI/CD" }, "set": { "factory": { "workers": 8 } } }
```

### setScenario

Makes a scenario when the document has none with that id or name, else replaces the fields given (a list
given replaces the whole list). Naming the built-in scenario (`"A working day"`, or its id `builtin:day`)
copies it into the document first, under the same name; from then on its name and its id mean that copy
here, and a movie of the built-in scenario plays that copy, so setting it again changes the copy. The id
`builtin:one`, of a built-in scenario there was before, is
read as `builtin:day` wherever a scenario is named. Result: `id` (`s1`, `s2`…) and `created`, and with
`addStep`, `setStep`, `removeSteps` or `removeWhatIf` also `say`: what was done (below).

| field | |
| --- | --- |
| `scenario` | required: its id or its name |
| `name`, `about` | a new name (names are unique), and one or two sentences about it |
| `load` | `one` (default): only what `starts` sends travels. `stream`: the sources also send work for as long as the run lasts |
| `starts` | work sent on purpose: a shape, or `{ "at": shape, "when": seconds, "count": n, "kind": kind id, "label": "Ticket 4711" }`; `label` (one line, 80 characters at most) is what the first of them is called. None, with load `one`: one piece of work from the first source. Work that starts inside a shape leaves it by a connector that comes out of the shape it is at, and never visits the outer shape |
| `steps` | the told path of the lead, in order (below). None: the work finds its own way by the rules of the shapes |
| `changes` | the situation, what is different from the drawing in every run of the scenario: `{ "shape" \| "connector" \| "concept": …, "set": { run properties }, "from", "until" (seconds), "say" }` |
| `whatIfs` | changes to try, by name, without touching the drawing: `[{ "name", "about", "changes": [ … ] }]` (below). A list given replaces the whole list: use it only to give the list anew, with the ones it has |
| `addWhatIf` | ONE what-if added, or the one of that name (or `id`) changed; the scenario's others are left alone: `{ "name", "about", "play", "changes": [ … ] }`. `play` is the id of the thing to try that made it, as the text of a run gives it; with no `name` it goes by that thing's name. One that is added is marked as made by an agent (`"by": "agent"` in the document) and stands under its thing to try in the Bottleneck tab; one that is changed keeps who made it. Also taken as ONE change with `"play"` beside it, which is the line a run's text gives for a thing to try: `{ "preset": "Works all hours", "at": "Reviewers", "play": "allHours" }`. A scenario holds 24 what-ifs: at 24 one more is refused (`"addWhatIf" would bring … to 25 what-ifs; a scenario takes 24 at most.`) and nothing is dropped. Not together with `whatIfs` |
| `addStep` | ONE step added, the others left alone: a step as in `steps` (a text alone is a hop) with `"after"`: the step it follows, by its number or its id; `0` puts it first; left out, it goes after the last. It gets the next free id (`st7`), or the `id` given (refused when taken). Not together with `steps` |
| `setStep` | ONE step changed: `{ "step": "st4", "say": "CI runs again." }`. ONLY the fields given are replaced (a field given as `null` is taken off); its `id`, `notes`, `shot`, `shows`, `looks`, `lights` and whatever else is not named stay, and so does every other step. `"after"` moves it: `{ "step": 6, "after": 2 }`. Not together with `steps` |
| `removeSteps` | steps taken away, each by its number or its id (50 at most): `["st4"]`, `[2, 3]`. All are found or none is removed. Not together with `steps` |
| `removeWhatIf` | ONE what-if taken away, by its name or its id, or a list of them: all found or none removed. The scenario's other what-ifs and every kept run stay. Not together with `whatIfs` |
| `expects` | the expectations, what should hold at the end: `{ "measure", "at" (a shape), "is": "under" \| "over", "value", "say" }`. Measures: `done`, `failed`, `dropped`, `open`, `leadTime`, `leadTimeSlow`, `waiting`, `line`, `busy`, `cost`, `costPerDone`, `tokens`, `peopleTime`, `touches`, `laps` |
| `clock` | `{ "day": 0 Monday … 6 Sunday, "hour": 0 to 24, "lasts": seconds (0: until the work has ended; a stream: 8 hours), "seed" }` |
| `index` | its place among the document's scenarios, 0 first (the first is the one a run takes by default) |

**The lead and the load.** A scenario's **lead** is the first piece of work it sends: the first of
`starts`, or with nothing listed one piece of work from the shape its first step leaves, else from the first
source; `steps` tell its path. Its **load** is everything it sends, the lead among them: all that `starts` lists and, with
`"load": "stream"`, what the sources send. A scenario has a load when it is a stream or its starts add up to
more than one. A scenario whose steps are all captions and that lists nothing is a **tour**: it tells the
drawing and sends nothing.

A **step** is `{ "hop": …, "say": "the caption" }`: one connector travelled, and what to say. The hop is
`"A -> B"` (the shapes by id or label), a connector's id or label, `{ "from", "to" }`, or
`{ "connector": …, "back": true, "label": "tax form", "diagram": "g1" }` (against the arrow; what the work is
called on this hop; a connector of a sub-diagram). `"hops": [..]` travels several at once: a split, or a join.
A step with `say` alone is a caption with nothing moving (`"at"`: the shape it points at); a text alone is a
hop with no caption. A step also takes `title` (a short name for lists and slides), `notes` (for whoever
presents, 2,000 characters at most), `shows` (shapes that come onto the stage with this step, by id or by
what is written on them, 200 at most: a story can bring a drawing in part by part), `looks` (how shapes look
from this step on, or at this step alone with `"forThisStep": true`:
`[{ "node": "Account A", "label": "A: closed", "state": "closed", "style": { "fill": "#8a8f98" } }]`, or
`{ "node": "Account A", "asDrawn": true }`, 200 at most), `lights` (the shapes and connectors that take part in
this step while the work stays where it is: `[{ "node": "Controller" }, { "connector": "Controller -> Account A" }]`,
200 at most), `shot` (the camera a
person chose for the step, taken back as it is written: `"whole"` for the whole diagram, or
`{ "position": [x, y, z], "target": [x, y, z] }` with `projection` and `zoom` where they differ) and `diagram`. To tell "CI
goes red", take the connector that asks for `failed`.

A shape that a step names under `shows` comes onto the stage at that step and stays to the end; a shape that
no step names is on the stage throughout; no step takes a shape off.

A shape that a step names under `looks` is drawn in Story with that name, state or fill colour from that step
to the end, or until a later step gives it another; `"asDrawn": true` puts it back as the drawing has it.
With `"forThisStep": true` beside a name, a state or a colour the look holds at that step alone: from the next
step on the shape is as it was before, with whatever earlier looks gave it. `false` and `null` there are
taken as left out, any other value is refused, and so is `forThisStep` beside `asDrawn`. A
look says a name, a colour, a state or several of them, and a later step changes only what it says. A name has
at least one letter: an empty `label` is refused. A state is a short word, as the `state` of a shape, 24
characters at most: the shape wears its mark from that step on and the card States counts it.
`"state": null` takes the state off a look, as it takes the state off a shape: the look then says nothing of
the state. The drawing itself is not changed: in
every other view, and in the file, the shape is as it was drawn. The sentences that Story writes for a step
say that name from that step on, or at that step alone for a look with `forThisStep`, in the app, on a slide,
in a film and in the story as text; a caption that
was typed stays as typed. The answers of `addStep` and `removeSteps` say that name too, and after it the id of
each shape so named; the text of a scenario
and the sentence that the work starts again still name a shape as it is drawn. Given `steps` whole, or `looks` in `setStep`, a
step holds the looks it is given and no others: a look that it held and is not given again goes, and the answer
says how many went. A look that is given again with only `forThisStep` changed has not gone. The answers of
`setStep` and `addStep`, and the line under a step in the text of a scenario, say how many looks of the step
hold at that step alone.

A shape or a connector that a step names under `lights` is lit in Story at that step, with what the work
touches, and in every picture, slide and film of that step; the work stays where it is: the list is of that
step alone, moves no work and changes no run. An entry names one thing: a shape
under `node` (its id or what is written on it), or a connector under `connector` (its id, its label, `"A -> B"`
or `{ "from", "to" }`) or under `edge` (its id), with `diagram` for one inside a shape. `lights` in `setStep`
gives the list whole, and `null` takes it off.

A story tells of one piece of work, so each step leaves the shape where that work is. To begin somewhere else, put
`"startsAgain": true` on the step that leaves the new shape: the work starts again there and nothing travels
to it. The work that was on its way rests where it stood, and the steps that follow go on from the new shape.
It goes on a step of one hop, in the main diagram; `false` or `null` takes it off. A step of several hops
refuses it: make it a step of its own, with the one connector that leaves the shape where the work starts
again.

```json
{ "op": "setScenario", "scenario": "Walk", "steps": [
  { "hop": "Coding agent -> On-call", "say": "On-call looks at it." },
  { "hop": "Task board -> Second agent", "say": "Next, the board hands a task out.", "startsAgain": true }
] }
```
 At most 400 steps, 100 changes and 100 scenarios; a
document holds 200,000 hops and 200,000 starts in all, and a `setScenario` that would take it past either is
refused with the count.

**One step at a time.** To change one step of a story, do not send `steps` again (a list given replaces the
whole list, the ids not sent and what a person changed a moment before with it): `addStep` adds one,
`setStep` changes or moves one, `removeSteps` takes steps away, and every step that is not named stays as it
is, to the byte. A step is named by its **number** (1 the first of the stored steps, as the scenario's `text`
numbers them) or by its **id**; a number past the last, 0 or less, or an id that is not there is refused
with the count and the ids, and nothing is written: `This scenario has 6 steps (st1, st2, st3, st4, st5,
st6): there is no step 15.` In one operation the order is remove, change, add, and every number means the
story as it was before the operation. Of the steps that `removeSteps` takes away, `say` describes six at the
most, in the order in which they were named and within 16,000 characters together, and counts the others.
The result's `say` tells what was done, in the story's numbers after
the change, and ends with the ids of all steps in order, which is how a step's id is learned:

```json
{ "op": "setScenario", "scenario": "Ticket to merged pull request",
  "addStep": { "say": "The reviewer reads the diff", "at": "Reviewer", "after": 5 } }
```

```json
{ "op": "setScenario", "id": "s1", "created": false,
  "say": "Step 6 of 7 (st7) added after “CI is green: a reviewer gets the pull request.”: “The reviewer reads the diff”, at Reviewer. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st7, 7 st6." }
```

Beside a person at work in the app, name a step by its id: a number may have moved. **The list a person sees
in Story numbers rows, not steps**: a step with a hop and no caption is told on the row of the step before
it and stands indented in the scenario's `text`, so a person's "row 5" is the fifth step line that is not
indented. Where the two differ `say` gives both: `Step 5 (st5, row 4 of the person's list) now says: …`.

**A story inside a shape.** A step whose connector is in the diagram inside a shape is written like any other
step, after the step that arrives at the shape; `"diagram"` is needed only when the same hop is in several
diagrams, and then on that step or hop, never on the whole `setScenario`. A story that stays outside lets the
inside run by itself. A hop is looked for in the diagram the hop names, else in the one the step names, else
in the operation's, else in the one diagram of the document where it is; the `warnings` then say where it was
found: `ops[0] (setScenario): Steps 3, 4 and 5 are inside "Inside CI" (g1).` The same holds for a start's
`at`, a change's shape or connector, an expectation's `at`, and a caption's `at` and `shows`. So, with a
diagram inside "CI" that holds Build, Lint, Unit tests and Integration tests in a line, the story of the
example below goes through it like this (the chapter `skills/superglass/run-a-factory.md` runs it, with its trace):

```json
{ "op": "setScenario", "scenario": "Ticket to merged pull request", "steps": [
  { "hop": "Ticket -> Coding agent", "say": "The agent picks the ticket up and writes the change." },
  { "hop": "Coding agent -> CI", "say": "CI runs on the branch." },
  { "hop": "Build -> Lint", "say": "Inside CI: the build is fine, the linter runs." },
  { "hop": "Lint -> Unit tests", "say": "Then the unit tests." },
  { "hop": "Unit tests -> Integration tests", "say": "Then the integration tests." },
  { "hop": "red", "say": "CI is red: the change goes back to the agent." }
] }
```

The failure is told where a connector asks for it: inside CI none asks for `failed`, so the lead passes the
four checks, and the step `red`, the connector out of CI that asks for `failed`, ends the visit to CI as
failed. The trace of that run reads `CI: failed, 6.2 min` with `Integration tests: passed, 3 min` inside it.

**A what-if** is `{ "name", "about", "changes" }`: a name of 1 to 60 characters, unique in the scenario, and
up to 40 changes; a scenario holds 24 at most. A what-if whose name stays keeps its id (`w1`, `w2`…). A change
is written as in `changes`, or names a ready-made one: `{ "preset": "A second reviewer" }` for the whole
factory ("Twice the work", "A second reviewer", "No human review", "A slower model", "Free their place while waiting for
people"), or `{ "preset": "Skip it", "at": "Reviewer" }` for one shape. A what-if with no name takes the
ready-made change's own. A ready-made change is worked out from the numbers in force where it is put: the
changes before it in its what-if, else the scenario's own `changes`, else the drawing ("A second reviewer" in
a scenario whose changes give the reviewer six at once is seven). One that fits nothing on the drawing is
refused, with the reason and the names there are (`"Free their place while waiting for people" changes nothing on this
drawing: Nothing here asks a person or a waiting place.`); one that fits the drawing and has nothing to change
in this scenario comes back among the `warnings` (`"Twice the work" changes nothing in "Ticket to merged pull
request" (s1): This scenario lists its work. Change how many under Load. …`). A run takes a
what-if by name ([`whatIf` of a run](#post-apidiagramsidruns)); the drawing stays as it is until
[`adoptWhatIf`](#adoptwhatif).

- A step that names **a connector that is not there is refused**, with what is there:
  `ops[0] (setScenario): no connector goes from "Ticket" (n1) to "CI" (n3). Connectors that leave "Ticket" (n1): e1 ("Ticket" (n1) → "Coding agent" (n2)).`
- Under the fixes of a step that is a call and nothing else, `GET …/factory`, the scenario's text and
  `superglass check` give the same fixes as operations, in one line:
  `As operations, each in { "op": "setScenario", "scenario": "s3", … }: "setStep": { "step": 3, "hops": [], "at": "n5" } · "setStep": { "step": 2, "hops": ["e5", "e6"] } then "removeSteps": [3] · "removeSteps": [3]. Joined, the story goes on; the call itself is not drawn.`
- A step that **could not happen on the drawing is accepted** and comes back among the `warnings`, in words:
  `Scenario "Jump": Step 2 cannot happen: it starts at Reviewer, which the work has not reached at that point of the story. Move the step, add the step that brings the work there, or start the work again there. To start the work again there: { "op": "setScenario", "scenario": "s1", "setStep": { "step": "st2", "startsAgain": true } }.`
  A step along a connector of a shape that takes no part in a run, and a story that starts at one, name the shape
  and the operation that lets it take part:
  `To let "Oven" take part in a run: { "op": "updateShape", "shape": "n1", "factory": { "role": "work" } }. In place of "factory", "concept": "…", "parts": "keep" also says what it is.`
  Where the work stayed at an agent, behind a connector to a person or a channel that is a call, the warning
  goes on with that connector and the operation that makes it a hand-off, and the same line stands under the
  step's finding in `GET …/factory` (`ops`) and in the scenario's text:
  `e1 ("Front desk" to "Owner") is a call in a run, so the work stays at "Front desk": { "op": "updateConnector", "connector": "e1", "factory": { "role": "flow" } } makes it a hand-off.`
  **A step that is a call and nothing else**, out of the shape the told work stands at, is said with its cause
  where the drawing shows one (the same words in `GET …/factory`, in the scenario's text and here, where a
  name longer than 48 characters is cut):
  `Scenario "Switch": Step 3 is a call from Wrapped and nothing else, and Wrapped makes no call of its own in a run: it has a diagram inside, and the shapes inside do its work.`
  (or `…: it starts work and hands it on at once.`, `…: work only waits there.`; where the drawing shows no
  cause: `Step 6 is a call from Controller and nothing else, and the work at Controller makes no call at that point of the story.`)
  A call alone out of an ordinary shape that does work is a lawful step and raises nothing. The finding's fixes
  are named only where they clear it: `"Make it a caption at Wrapped"` (the step with `"hops": []` and
  `"at": "Wrapped"`: by `setStep`), `"Join it to the next step"` or, where the call is the last step from that
  shape, `"Join it to the step before"` (the call's hop given to that step by `setStep` with `"hops"`, and the
  call's step taken away by `removeSteps`), and `"Remove the step"`. Joined, the story goes on; the call itself
  is not drawn.
- **A caption or a title that the stage will cut is accepted and warned of**, one line for each step this
  operation wrote (every step of `steps`; with `addStep` or `setStep` that one step):
  `ops[0] (setScenario): Step 5's caption will be cut: 200 characters, a picture shows it as far as "…0185 0190 019" (193).`
  then the rule once: `A caption shows on three lines of at most 64 characters, fewer with wide letters, in a narrow picture or presenting; nothing was shortened.`
  and, where other steps of the story are cut too, `Also cut: steps 3 and 7.` The rule is the stage's own wrap
  (about 180 characters of ordinary words; a title has one line), reckoned on the stage at its widest.
- Removing a shape, a connector or a layer takes it out of the scenarios in the same batch: hops, starts,
  changes and expectations that named it go; a step that loses its last hop keeps its caption.

```json
{
  "op": "setScenario",
  "scenario": "Ticket to merged pull request",
  "about": "One ticket becomes a merged pull request; CI is red once.",
  "steps": [
    { "hop": "Ticket -> Coding agent", "say": "The agent picks the ticket up and writes the change." },
    { "hop": "Coding agent -> CI", "say": "CI runs on the branch." },
    { "hop": "red", "say": "CI is red: the change goes back to the agent." },
    { "hop": { "from": "Coding agent", "to": "CI" }, "say": "The agent fixes it and CI runs again." },
    { "hop": "e3", "say": "CI is green: a reviewer gets the pull request." },
    { "hop": "approved", "say": "The reviewer approves, and it is merged." }
  ],
  "starts": [{ "at": "Ticket", "count": 20, "label": "Ticket 4711" }],
  "whatIfs": [
    { "changes": [{ "preset": "A second reviewer" }] },
    { "name": "A quicker review", "changes": [{ "shape": "Reviewer", "set": { "takes": 600 } }] }
  ],
  "expects": [{ "measure": "leadTime", "is": "under", "value": 7200, "say": "Merged within two hours" }]
}
```

### adoptWhatIf

```json
{ "op": "adoptWhatIf", "scenario": "Ticket to merged pull request", "whatIf": "A second reviewer" }
```

"Write the what-if into the drawing": writes every change of the what-if into the shapes and connectors it
names and removes the what-if from the scenario, in one step that `undo` takes back. Both are named by id or by
name. Result: `id` (the scenario), `ids` (what was written) and `say`, the sentence the app shows:
`Written into the drawing: Reviewer is now 3 at once.` for one change of how many work at once on one shape,
`Written into the drawing: Reviewer: takes 10 min and 1 more.` for anything else. A what-if that is empty, or
names nothing that is in the drawing, writes nothing and stays in the scenario:
`Nothing was written: this what-if changes nothing that is in the drawing.`, with `ids: []`.

### removeScenario

```json
{ "op": "removeScenario", "scenario": "Six reviewers" }
```

By id or by name. The built-in scenario is not part of the document and cannot be removed. Where a movie played
the scenario, `say` names it: `The movie "Launch film" played this scenario: it is kept and is not played.`

### setMovie

```json
{ "op": "setMovie", "movie": "Launch film", "story": "Ticket to merged pull request", "make": "auto" }
```

Makes a movie: a film of a story with its camera, as "Make a movie of this story" makes it in the Movie view. The
camera opens on the whole diagram in a slow orbit, has one camera mark for each stop of the story, framed on what
that stop shows, and ends on the whole. `movie` is the name it is made under; a movie that has the name is made
anew and keeps its id, and the answer says how many camera marks it had (`The 15 camera marks it had were
replaced.`). It also keeps how it is seen and framed (its mode, its angle, its shape, whether it shows
captions) where the operation does not say them; its opening and its ending are timed anew with the camera
marks, and the answer says each that is no longer what it was (`Its opening is now 6 s (it was 2 s): a movie
that is made anew is timed anew with its camera marks.`). Made anew of the same scenario in the same way, it
also keeps what it plays beside the scenario (a run's what-if, luck and speed; the stops of a story that it
tells); made of another scenario, or as a story where it played a run, it cannot, and the answer says what went
(`It no longer has the stops that it played with before: what it played then is not what it plays now.`).
`"run"` in the place of `"story"` films a scenario
as a run: the whole diagram in a slow orbit. Result: `id` and `say`, one sentence with the film's length:
`Made the movie "Launch film": 6 steps, about 35 s, 8 camera marks.`

```json
{ "op": "setMovie", "movie": "Launch film", "name": "Teaser", "opening": 2, "ending": 0, "shape": "9:16", "captions": false }
```

Changes the movie that `movie` names, by its name or id: `name` (names differ in a document, so a name another
movie has gets a number), `opening` and `ending` (seconds the film stands before the first step and after the
last rest, 0 to 30), `shape` (`"16:9"`, `"1:1"` or `"9:16"`), `captions` (`false`: the film shows no captions;
every rest stays as long), `mode` (`"3d"` or `"2d"`).

```json
{ "op": "setMovie", "movie": "Launch film", "addMark": { "at": { "step": 4 }, "view": { "frame": ["Coding agent"], "viewpoint": "iso" }, "then": "orbit" } }
```

One camera mark more: where the camera is at a moment of the film. `at`: `"start"`, `"end"`, `{ "step": 4,
"part": 0.5 }` (a step by its number from 1 or its id; `part` 0 as the step begins, 1 as its rest ends) or
`{ "time": 3 }` (a second of the film, its end at the latest). `view`: `"whole"`; `"step"` (the step as the story
frames it: at a step, not at `"start"` or `"end"`); a camera
`{ "position": [x, y, z], "target": [x, y, z] }` with `projection` and `zoom`, as `saveView` takes one;
`{ "frame": [shapes by name or id], "viewpoint": "iso" | "top" | "front" | "side" }`, framed anew for the film's
picture; or `{ "saved": "Overview" }`, a saved view, kept as the camera it is now. `way: "cut"` shows it at once
(`"glide"` takes that back); `seconds` (0.2 to 60) is how long the way in takes; `then: "orbit"` turns slowly round
what the view shows, or round `orbit: { "about": a shape, "degreesPerSecond": -30 to 30 }` (`"stand"` takes it
back); `then: "follow"` follows the work: from each step's beginning the camera looks, within half a second, at
the middle of what the step lights, from the camera mark's angle and distance, until the next way in begins. `"setMark": { "mark": 5, … }` changes the camera mark with that
number in the film's order, or that id: what is left out stays. `"removeMarks": [2, "mark-9"]` removes some. One of
the three in an operation. `say`:
`Added camera mark 6 (mark-9) to the movie "Launch film": 6 steps, about 35 s, 9 camera marks.`
A film has one camera mark at a moment: a camera mark laid where one stands (a step has its own after
`"make": "auto"`) takes its place, so the camera glides to it and cuts only where `way: "cut"` says so; the answer
then ends with `It took the place of camera mark mark-5, which was at the same moment of the film.` For two views
in one step say `part`.

A movie reads a story and never changes it. What a step shows is seen before the camera leaves: the film rests on
a view you set until the step's caption has been read. Where `setScenario` takes away steps that a movie has
camera marks on, the marks are kept and not played, and its answer ends with
`The movie "Launch film" has 2 camera marks on steps that are gone: they are not played.`

**What is too fast.** Where the operation made a way in to a camera mark faster than the eye follows (the shapes
in the picture move over a third of its width a second, or the camera turns over 30 degrees a second, measured on
the film's own picture along the way), its answer ends with a sentence for each and with how one is cured:
`The way in to camera mark 4 (mark-6) is too fast to follow: in its 0.2 s the camera turns 421 degrees a second (the eye follows 30); 2.9 s would do.`
Where the next camera mark follows at once and is itself come to too fast, the two are one curve and no length of
this way's own would do: the sentence then says
`camera mark 8 follows at once and hurries it: give that one time first.` in place of a length. A way in that was
too fast before the operation is not said again: the movie read back names every one.

**The movies read back.** `GET /api/diagrams/:id/factory?only=movies` (get_factory with `"only": "movies"`,
`superglass factory <diagram> --only movies`) tells each movie in words, without the document's JSON: what it plays,
its steps, the film's length, how it is framed (3D or flat, the picture's shape, the opening, the ending, captions
on or off), and every camera mark by the number `setMark` and `removeMarks` take, with its moment, the film's
second of it, what it shows, how the camera comes to it and what it does there; then what is too fast and what is
not played. A camera mark whose way in ends after its own second says when the camera is there
(`the camera glides in over 4 s and is on this view at 44.9 s`), and the data gives that second as `arrives`
(the mark's own `second` where the camera is in time): a picture asked at the mark's own second would show the
view before. A camera mark that is a camera says what it has in the picture NOW (`which shows "RAG DB" and "LLM
gateway" now`, or `which has no shape in its picture now`): a camera keeps looking where it looked, so after the
shapes were moved or arranged, say its view again. The JSON holds the same as `movies`: `[{ id, name, plays,
scenario, mode, shape, opening, ending, captions, steps, stops, seconds, marks: [{ number, id, at, second, arrives,
says, played, tooFast }] }]`. With `&scenario=<id or name>`: the movies that play that scenario. The whole answer
names each movie in one line, which ends with what there is to look for in it where there is any:
`; 2 ways in too fast; 1 camera mark not played`. A movie of a run is told in the stops of its run
(`5 stops, about 35 s, 2 camera marks`); its data has `stops` in the place of `steps`.

**One picture of the film, and the film.** `POST /api/diagrams/:id/export` with
`{ "format": "png", "options": { "what": "movie", "movie": "Launch film", "second": 12 } }` is ONE frame of the
film at that second, as the film's file has it (screenshot_diagram with `"movie"` and `"second"`;
`superglass screenshot <diagram> --movie "Launch film" --second 12`: both need the second, there is no default);
with `"format": "mp4"`, `"webm"` or `"gif"` and
no `second` it is the film itself (export_diagram with `"what": "movie"`;
`superglass export <diagram> --what movie --movie "Launch film" --out film.mp4`). `movie` left out: the document's
first. Both are made by the app in headless Chromium, frame by frame as the Movie view plays: a film takes about
as long as it lasts, a picture as long as the film up to its second. `width` or `height` scales the film's own
picture (1920 x 1080 for 16:9). Refused with `400` before a browser is started: a diagram with no movie, a movie
that is not there, a run's option (`scenario`, `beat`, `time`, `part`, `whatIf`, `lens`, `work`)
beside a movie, a film that is longer than its format holds, a movie with nothing to film, a `second` beside a
film, and a picture with no `second` or one past the film's end (the sentence says the film's length).

### removeMovie

```json
{ "op": "removeMovie", "movie": "Teaser" }
```

By id or by name. `say`: `Removed the movie "Teaser".`

### setWorkKind, removeWorkKind

```json
{ "op": "setWorkKind", "id": "tax-form", "name": "tax form", "color": "yellow", "glyph": "file-text" }
{ "op": "removeWorkKind", "id": "tax-form" }
```

`setWorkKind` adds one of the document's own kinds of work beside the twenty built-in ones (request, event,
signal, task, spec, change, pull-request, release, incident, result, lesson, approval, question, message,
model-call, tool-call, context, memory, trace, file), or changes the one with that id: `id` (lower case with
dashes), `name` (singular, lower case), `color`, `glyph` (an icon name). At most 60. `removeWorkKind`
removes one of the document's own; connectors that carried it or took only it and shapes that made it go back
to their default (`ids` in the result lists them), and so do the changes of scenarios and of what-ifs that
named it.

### setFactory

```json
{ "op": "setFactory", "office": { "from": 8, "to": 18, "weekends": false } }
{ "op": "setFactory", "cover": { "for": "The harbour board", "by": "The yard team", "intro": "What we build first, and why." } }
```

The document's office hours: when shapes whose `hours` are `office` work. `from` and `to` are hours of the
day (0 to 24, `from` before `to`); a field left out stays as it is. Default: 9 to 17, not at weekends.

`cover` is the first page of the [design document](design-document.md), the three texts that a person types in the
window "Design document": `for` (Prepared for) and `by` (Prepared by), 80 characters at the most each, and `intro`
(Introduction), 1,500 at the most, which keeps its line breaks. A part that is left out stays as it is, and an
empty text takes it off. A text that is longer is refused, and so is one with a mark that nobody sees. The result says
in `say` which parts were written, which of them held other words before, and which were taken off; it repeats none
of the words. The list of what changed between two versions says each part that was written, with its first
60 characters, and each that was taken off. It says in one line which numbers of the window "Business case" changed.

`picture` (`true` or `false`) is still taken from an older script and changes nothing: the answer says so.
`office`, `cover` or `picture` is required. A file of an older copy of the app may hold the key `picture` in its
`factory` part: it is read, decides nothing and is not written again.

Whether the findings about running a drawing are listed is read from what the drawing holds. Of a drawing of
plain shapes (an architecture drawing) `superglass check` says in one sentence that it is not read as a factory,
and the outline (`get_diagram`) says, so that whoever comes later learns of it:

"Nothing in this drawing says how work runs: the findings about running it are not listed, and no load is
worked out unasked. It says how work runs once it holds a shape that takes part in work, such as an agent, a
workflow or a step of a flow, or a number of a run set on a shape. One operation that does it:
{ "op": "addShape", "concept": "agent" }."

The findings that are not listed are those about RUNNING the drawing (nothing starts work, no work can get to
a shape, work can go round for ever, a bad outcome with no way on, the ideas): `GET …/factory` opens with how
many of them there are and lists none. What a story cannot do is still said (a step that cannot happen, a step
whose connector is gone), and so is a connector's end that names a shape inside that is not there. A scenario
is still made, told, shown, pictured and exported. NO LOAD IS WORKED OUT UNASKED: with no `part`,
`POST …/runs`, `run_scenario` and `superglass run` run the scenario's first piece of work, and
`show_scenario`, `export_diagram` and `screenshot_diagram` tell it; one sentence says so. `"part": "load"` is
worked out by `POST …/runs`, `run_scenario`, `superglass run` and a text of `export_diagram`, on the usual
numbers of each kind of shape, under one sentence that says what it rests on; `show_scenario` and a picture of
a run show no load and say in one sentence where one is worked out; a recorded run brought in (`import`) is
still read.

These operations are about the whole document: `adoptWhatIf`, `removeScenario`, `setMovie`, `removeMovie`, `setWorkKind`,
`removeWorkKind`, `markIntended` and `setFactory` take no `"diagram"`.

### markIntended

```json
{ "op": "markIntended" }
```

Marks every finding under "To fix" that can be left as it is, in the main diagram and in every diagram inside
a shape. It takes no fields. Each shape of such a finding gets the fact `intended.<its code>` set to `"yes"`
beside its other facts, and the finding is no longer listed. One undo takes all the marks back.

It never marks a finding that will not run, a finding about a scenario, or an idea. A shape that already
holds 24 facts has no room for the mark, so its finding stays.

```json
{ "op": "markIntended", "ids": ["n2", "n5"], "marked": 3,
  "left": [{ "code": "callIntoNothing", "at": { "edge": "e4" } }],
  "say": "Marked 3 findings as intended on 2 shapes; 1 stays to fix: 1 will not run." }
```

`ids` are the shapes it wrote. `marked` is how many findings it marked. `left` gives the code and the place
of the first 12 findings that stay under "To fix".

Where nothing can be marked the operation changes nothing, answers `"marked": 0` and says why: "Nothing is
listed to fix, so nothing was marked.", or "Fix what is listed: none of it can be left as it is (2 findings:
1 will not run, 1 about a scenario), so nothing was marked." A finding that comes up later is listed as
usual: only the facts are kept.

A batch may hold several `markIntended`: each counts the shapes and the connectors of the whole document and the
steps of its scenarios, a step once for each connector that it travels; the first of a batch always runs, and one
that would take the count of its batch past 40,000 refuses the whole batch, changes nothing and says to send the
operations before it as one batch, and the rest after it. What a marking reads also counts toward the work of
one batch: a later marking, or an operation behind a marking, that takes that count past its number is refused
with the same advice.

It refuses `"diagram"` and every other field.

### setDecision

```json
{ "op": "setDecision", "title": "Every model is reached through one gateway", "why": "One place for keys and limits.",
  "considered": ["A key in every agent", { "what": "A proxy for each team", "why": "Four of them to run." }],
  "follows": "A new model is one line of the gateway.", "by": "The platform team", "on": "2026-11-27",
  "shapes": ["LLM gateway"], "connectors": [{ "from": "LLM gateway", "to": "Work queue" }] }
{ "op": "setDecision", "decision": "D1", "state": "replaced", "replacedBy": "D2" }
```

Records a [decision on the drawing](decisions.md): what was decided (`title`), `why`, what else was `considered`
(an option in words, or `what` with `why` not), what `follows`, who decided (`by`) and the day (`on`, written as
`2026-11-27`; it is never read from a clock). `state` is `decided` (the default), `proposed` or `replaced`, and
with `replaced` `replacedBy` names the decision that took its place. `shapes` and `connectors` say what it is
about, looked up in `diagram` or in the main one; with neither a new decision is about the whole drawing. The
shape then wears the tag (`D1`) in the app, and its card shows the decision.

With `decision`, the tag (`"D2"`) or the id of a decision that is there, that decision is changed (what reads as a
tag is the tag and never an id; where a file gave another decision that very word as its id, the operation is
refused and names both): a part that is
left out stays as it is, `""` takes `why`, `follows`, `by` or `on` off and `[]` takes off what was `considered`
(the title, `state` and `replacedBy` take no `""`), and `shapes` or `connectors` say anew what it is about. The number of a decision is given once: a change keeps it, and a new decision takes one more than the
highest that was ever given. A drawing that has given the highest number that a decision can have
(D999999999999999) takes no new one: the operation is refused in a sentence that says so. The result has `id`, `created` and `say`: `D1 "Every model is reached through one
gateway" is recorded.`, or `… is changed.`

Every part is words, and they are kept as words wherever they are shown. The bounds are the record's own, the
ones the dialog holds: 140 characters for the title (counted as a text's units: an emoji counts two), 1,200 each
for `why` and `follows`, eight things considered
(140 characters, and 400 for why not), 80 for `by`, 24 shapes and connectors, 200 decisions a drawing. An
operation is REFUSED where a part is longer or more, and nothing is cut. It is refused too where the title holds
no letter and no digit, where an option reads as nothing (a joiner or a selector alone), where two options read
the same (an accent stored two ways, a joiner or a selector, or the blanks between words do not make two), and
where a tag's number has more than 15 digits. It is also refused where a part holds
a mark that nobody sees (a zero-width letter, a soft hyphen, a mark that turns the direction of the writing, a
tag, half of a pair): `"why" holds a mark that nobody sees (\u202e): send the words without it.` The two joiners
and the two selectors of an emoji, with which words are written, pass. Three things are taken out without a
word, as from a file: a control (an escape, a bell); a line break or a tab in the title, in `by` and in an
option, where a blank stands for it; and the blanks at both ends of a part. A decision that a person typed or
that a file brought may still hold a mark that nobody sees: the outline writes it out.

The outline (`get_diagram`) lists the decisions under the scenarios, a line each with its tag, its state (of a
replaced one with the tag of the decision that took its place), what was decided and the first three things it
is about, each by its id and its name (a long name is cut, as in a sentence of an answer), with its diagram
where it is inside a shape and with the words that it is no longer in the drawing where it is gone, then how
many more:

```
Decisions (2; a decision is named by its tag, as in "decision": "D1"):
  D1 replaced by D2 "Every model is reached through one gateway", about n1 "LLM gateway", e1 "hands over"
  D2 decided "Two gateways, one a region", about the whole drawing
```

The outline says no more of a record than that line: why, what was considered and what follows are read in the
app, on the shape's card and in the list of decisions.

### removeDecision

```json
{ "op": "removeDecision", "decision": "D2" }
```

Takes a decision off the drawing, by its tag or its id (what reads as a tag is the tag and never an id; where a
file gave another decision that very word as its id, the operation is refused and names both):
`D2 "Two gateways, one a region" is removed.` Its number
is not given again, and a decision that it had replaced stays `replaced` and names none. It takes no `"diagram"`.

### setPhase

```json
{ "op": "setPhase", "name": "Pilot" }
```

Makes a [phase](phases.md) of the drawing, or changes one. `name` alone makes a new phase: the last one, or at
the place that `index` says (0 is the first). `phase` names a phase that is there, by its id or its name: `name`
then renames it, `index` moves it and `about` says in one sentence what it is (`""` takes the sentence off). A
`name` that a phase has already, letter case aside, finds that phase and changes it in the fields given, so a
batch that is sent twice makes each phase once. A drawing has 12 phases at the most, a name has 40 characters at
the most and `about` 200; a move that would leave a shape or a connector gone before it comes in is refused. It
takes no `"diagram"`. Result: `id` (`p1`, `p2` …), `created` (`false` where the phase was there) and `say`:
`Added the phase p2 “Pilot”: it is phase 2 of 2.`

### removePhase

```json
{ "op": "removePhase", "phase": "Pilot" }
```

Takes a phase away, named by its id or its name. Without `into` nothing of the drawing is deleted: what came in
with the phase comes in with the next one, and what was gone from it is gone from the next one. Of the last
phase, what came in with it comes in with the one before, and what was gone from it stays. With
`"into": "before"` or `"into": "after"` the phase is merged into that neighbour, as the question of the view
Phases removes it, and a shape or a connector that is then in no phase is deleted; where there is no such
neighbour nothing is merged and nothing is deleted. `say` tells what came of the shapes and connectors that named
the phase and names each one that was deleted, and `removedShapes` and `removedConnectors` list their ids. A
sticky note that was to become another shape in the phase that is first now is that shape from the start: it
keeps neither `labelAs` nor its pictures, and a warning names it. With `"dryRun": true` the answer says the same and the drawing stays as it is. It takes no `"diagram"`.

---

## Factories and scenarios

A diagram is also a factory that runs. Work (a request, a task, a pull request) enters at a source and travels
the connectors; every shape has run properties, which come from its concept unless
[`factory`](#run-properties-factory-on-addshape-updateshape-connect-updateconnector-and-updatewhere) was set on
it; a **scenario** says what enters and when, optionally the path of its lead step by step, what is different
from the drawing, what to try (its what-ifs) and what should hold. A run is worked out whole, on the server, in
a moment and without a browser; the same diagram, scenario and `seed` always give the same run, and
every figure it gives is simulated. Every diagram has one scenario built in, "A working day" (the sources send
work for eight hours).

The examples below build one small factory with operations only. They run as printed, in this order
(`skills/superglass/examples/ticket-line.ops.json` holds the operations of the first):

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams -H 'Content-Type: application/json' \
  -d "{ \"name\": \"Ticket line\", \"ops\": $(cat skills/superglass/examples/ticket-line.ops.json) }"
```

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

Then the four operations of "Run properties" above, the `setScenario` above (a story of six steps, a load of
twenty tickets at once, two what-ifs), and a second scenario: a stream for a working day in which six
reviewers work.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/ops -H 'Content-Type: application/json' -d '{ "ops": [
  { "op": "updateShape", "shape": "Reviewer", "factory": { "workers": 2, "takes": 1800, "outcomes": { "approved": 0.8, "changed": 0.2 }, "facts": { "team": "Platform" } } },
  { "op": "updateShape", "shape": "Coding agent", "factory": { "workers": null } },
  { "op": "updateConnector", "connector": "red", "factory": { "on": "failed" } },
  { "op": "updateWhere", "shapes": { "family": "CI/CD" }, "set": { "factory": { "workers": 8 } } }
] }'

curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/ops -H 'Content-Type: application/json' -d '{ "ops": [ {
  "op": "setScenario",
  "scenario": "Ticket to merged pull request",
  "about": "One ticket becomes a merged pull request; CI is red once.",
  "steps": [
    { "hop": "Ticket -> Coding agent", "say": "The agent picks the ticket up and writes the change." },
    { "hop": "Coding agent -> CI", "say": "CI runs on the branch." },
    { "hop": "red", "say": "CI is red: the change goes back to the agent." },
    { "hop": { "from": "Coding agent", "to": "CI" }, "say": "The agent fixes it and CI runs again." },
    { "hop": "e3", "say": "CI is green: a reviewer gets the pull request." },
    { "hop": "approved", "say": "The reviewer approves, and it is merged." }
  ],
  "starts": [{ "at": "Ticket", "count": 20, "label": "Ticket 4711" }],
  "whatIfs": [
    { "changes": [{ "preset": "A second reviewer" }] },
    { "name": "A quicker review", "changes": [{ "shape": "Reviewer", "set": { "takes": 600 } }] }
  ],
  "expects": [{ "measure": "leadTime", "is": "under", "value": 7200, "say": "Merged within two hours" }]
} ] }'

curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/ops -H 'Content-Type: application/json' -d '{ "ops": [ {
  "op": "setScenario", "scenario": "Six reviewers", "load": "stream",
  "clock": { "day": 0, "hour": 9, "lasts": 28800 },
  "changes": [{ "shape": "Reviewer", "set": { "workers": 6 }, "say": "Six reviewers" }],
  "expects": [{ "measure": "line", "at": "Reviewer", "is": "under", "value": 3 }]
} ] }'
```

Each answers like any batch; the scenarios come back as `{ "op": "setScenario", "id": "s1", "created": true }`
and `"s2"`.

### GET /api/diagrams/:id/factory

How the diagram will run: every shape that takes part with its resolved numbers, every connector's role, the
kinds of work, the office hours, the findings (what is left to fix, each with its fixes by name) and the kept
runs; as JSON and as `text`.

**For less.** `?only=findings` is the list of what is left to fix alone (with the ideas and what was marked
as intended); `?only=scenarios` the scenarios alone; `?only=movies` the movies read back in words ([setMovie](#setmovie), "The movies read back"). `?scenario=<id or name>` tells that one scenario whole
(its steps, changes, what-ifs, what it expects and what cannot happen, as `GET …/scenarios` has it) and leaves
out the findings of the other scenarios; alone it does not shorten the answer, which then ends
`For less: "only": "findings" or "only": "scenarios".` The two together:
`?only=findings&scenario=s3` is the drawing's findings and that scenario's, `?only=scenarios&scenario=s3` that
scenario and nothing else. With `only` the JSON holds `problems` and `text`, and with `scenario` also
`scenarios` (the one). A part or a scenario that is none, and a query word that is neither, is refused (400)
with what is accepted. `get_factory` takes the same two as `only` and `scenario`, `superglass factory` as `--only`
and `--scenario`. A finding whose fixes can be sent as they are (a step that is a call and nothing else) has
`ops`: one line that gives them as operations.

```bash
curl http://127.0.0.1:4317/api/diagrams/ticket-line/factory
```

```json
{
  "id": "ticket-line", "revision": 4,
  "shapes": [
    { "id": "n2", "node": "n2", "diagram": null, "label": "Coding agent", "role": "work", "by": "agent", "workers": 1,
      "takes": 600, "varies": 0.6, "hours": "always", "holds": 0, "patience": 0, "gathers": 0, "joins": false, "outcomes": {},
      "sends": "one", "laps": 3, "makes": "", "every": 0, "cost": 0.9, "costPerHour": 0, "tokens": 60000, "fails": 0,
      "resumes": false, "flaws": 0.1, "catches": 0, "budget": 0, "facts": {}, "zone": null, "set": ["laps"],
      "concept": "claude-code", "family": "Harnesses" }
  ],
  "apart": [],
  "connectors": [
    { "id": "e4", "edge": "e4", "diagram": null, "from": "n3", "to": "n2", "label": "red", "role": "flow", "is": "hand-off",
      "carries": "", "on": "failed", "share": 1, "times": 1, "parks": false, "set": false }
  ],
  "kinds": [{ "id": "request", "name": "request", "color": "#45b6ff", "glyph": "message-square", "builtIn": true }],
  "office": { "from": 9, "to": 17, "weekends": false },
  "entries": ["n1"],
  "problems": [{ "level": "warning", "group": "Worth fixing", "code": "badEndsHere", "title": "No way on",
    "say": "Coding agent can give up, and what it gave up on has no way on.", "at": { "node": "n2" },
    "fixes": ["Send it to a person: Reviewer", "Let it end there"], "canBeIntended": true, "outcome": "gaveUp" }],
  "kept": [],
  "basis": "f1-da08e8d7868f97f7",
  "text": "This drawing runs as 5 shapes that take part and 6 hand-offs.\n…"
}
```

(One of the five `shapes`, of the six `connectors` and of the twenty `kinds` is shown.) `shapes` are the ones
that take part, `apart` the ones that do not (zones, notes). A shape in the diagram inside another shape has
the id `"<outer shape>/<its id>"`. `set` lists the run properties stored on the shape itself (the others come
from its concept); on a connector it says whether the role was stored or chosen by the rules. `kept` lists the
kept runs (`id`, `name`, `scenario`, `keptAt`), the names `compare` of a run takes. `basis` is a fingerprint
of everything a run depends on.

**`problems` are the findings**, the same list the app's Build view shows, worst first: what will not run,
then what is worth fixing, then the ideas. Each has a `level` and the `group` it stands under on screen:
`error` is "Will not run", `warning` is "Worth fixing", `hint` is "Ideas"; a `code` and a `title`; `say`, the one sentence; `at`, the shape or connector it is
about; `outcome`, where the finding is about one way a visit ends there, by its name (`"gaveUp"`: the name
an operation writes in `on`); `fixes`, the names of the fixes the app offers beside it; and `canBeIntended`:
whether the fact `"intended.<code>": "yes"` on that shape marks it as meant
([run properties](#run-properties-factory-on-addshape-updateshape-connect-updateconnector-and-updatewhere)).
A fix is made with the operation that does what its name says, or the finding is marked as intended. Here
"Send it to a person: Reviewer" is `{ "op": "connect", "from": "Coding agent", "to": "Reviewer", "factory": {
"on": "gaveUp" } }`, after which the text says `Nothing to fix.`; a finding that was marked leaves the list
and is said under "Marked as intended". In `text` the heading (`To
fix (1 worth fixing):`) counts what the app's strip counts, what will not run and what is worth fixing, never
the ideas; those follow under a heading of their own (`Ideas (1):`). With ideas only, or with nothing, it says
`Nothing to fix.`

`text` is the same for a reader:

```
This drawing runs as 5 shapes that take part and 6 hand-offs.
Work starts at Ticket and ends at Merged.

Parts
  People
    n4 "Reviewer" [reviewer]: a person · 2 at once, 30 min · ends approved 80%, sent back with changes 20% · set: 2 at once, 30 min
      said: team: Platform
  Triggers
    n1 "Ticket" [new-ticket]: a source · every 30 min
  Harnesses
    n2 "Coding agent" [claude-code]: an agent · 1 at once, 10 min · $0.90 a visit, 60,000 tokens · set: 3 laps at most
  Work and code
    n5 "Merged" [pull-request]: a system
  CI/CD
    n3 "CI" [ci-pipeline]: code · 10 min, passed 80% · ends passed 80%, failed 20% · set: 8 at once

Connectors that are not plain hand-offs
  e3 "green": n3 "CI" -> n4 "Reviewer": hand-off, on passed
  e4 "red": n3 "CI" -> n2 "Coding agent": hand-off, on failed
  e5 "approved": n4 "Reviewer" -> n5 "Merged": hand-off, on approved
  e6 "changes": n4 "Reviewer" -> n2 "Coding agent": hand-off, on sent back with changes

To fix (1 worth fixing):
  1. Worth fixing: Coding agent can give up, and what it gave up on has no way on. (badEndsHere, shape n2)
     Fixes: "Send it to a person: Reviewer" · "Let it end there"
  To leave one as it is, mark it as intended: set the fact "intended.<its code>" to "yes" on its shape. "facts" replaces the shape's whole map: send its other facts with it.

Scenarios
  "Ticket to merged pull request" (s1): 20 at once, told in 6 steps, 2 what-ifs
  "Six reviewers" (s2): a stream for a working day
  "A working day" (builtin:day, built in): a stream for a working day

Kinds of work: built in: request, event, signal, task, spec, change, pull-request, release, incident, result, lesson, approval, question, message, model-call, tool-call, context, memory, trace, file
Office hours: Mon to Fri, 9 to 17
```

### GET /api/diagrams/:id/scenarios

```bash
curl http://127.0.0.1:4317/api/diagrams/ticket-line/scenarios
```

`{ "id", "revision", "scenarios": [ … ], "text" }`: the document's scenarios in their order, then the built-in
one. Each is the scenario as it is stored (`id`, `name`, `about`, `load`, `starts`, `steps`, `changes`,
`whatIfs`, `expects`, `clock`: shapes as `{ "node": "n1" }`, connectors as `{ "edge": "e1" }`, a form
`setScenario` takes back as it is), with `builtIn`, `problems` (what about it cannot happen on the drawing,
one sentence each) and `text`:

```
Scenario "Ticket to merged pull request" (s1): 20 at once
  About: One ticket becomes a merged pull request; CI is red once.
  The lead: "Ticket 4711", one piece of work at n1 "Ticket"
  The load: 20 at once. Starts Mon 09:00 and runs until the work has ended; run 1
  Sends:
    - 20 pieces of work at n1 "Ticket", at the start; the first is called "Ticket 4711"
  Steps:
    1. n1 "Ticket" -> n2 "Coding agent" (e1): The agent picks the ticket up and writes the change.
    2. n2 "Coding agent" -> n3 "CI" (e2): CI runs on the branch.
    3. n3 "CI" -> n2 "Coding agent" (e4): CI is red: the change goes back to the agent.
    4. n2 "Coding agent" -> n3 "CI" (e2): The agent fixes it and CI runs again.
    5. n3 "CI" -> n4 "Reviewer" (e3): CI is green: a reviewer gets the pull request.
    6. n4 "Reviewer" -> n5 "Merged" (e5): The reviewer approves, and it is merged.
  What if "A second reviewer" (w1)
    - Reviewer: 3 at once (drawn: 2)
  What if "A quicker review" (w2)
    - Reviewer: takes 10 min (drawn: 30 min)
  Expected:
    - Merged within two hours (Lead time under 2 h)
```

### POST /api/diagrams/:id/runs

Works a scenario out on the server and answers with what it came to. Body, everything optional:

| field | |
| --- | --- |
| `scenario` | its id or name. Default: the document's first scenario, else the built-in "A working day" |
| `part` | `"lead"`: the scenario's first piece of work alone, as the Build and Story views play it (it takes the typical time at every shape). `"load"`: everything the scenario sends, as Simulate plays it. Default: the load when the scenario has one, else the lead |
| `whatIf` | one of the scenario's what-ifs, by name or id; `"none"` for none |
| `compare` | what to set the run beside: `"noWhatIf"` (the same run without its what-if), `"asDrawn"` (without the scenario's own changes too), the name or id of another what-if, or the name of a kept run. **A run with a `whatIf` is compared with `"noWhatIf"` unasked**, as the app compares a what-if on its stage |
| `asDrawn` | `true`: leave the scenario's changes and every what-if out |
| `seed` | a whole number: different chances than the scenario's own seed gives |
| `lucks` | a whole number from 2 to 200: the answer also counts over that many runs, the scenario's own and the ones after it, and says on how many the verdict and each expectation hold ([below](#many-runs-at-once-lucks)). The run that is answered stays the one run of `seed`. The app's card counts 40 |
| `keep` | a name: keep this run's summary in the document, to compare later runs with |
| `trace` | `"lead"`, the number of a piece of work (1 is the first that entered), `"slowest"`, `"costliest"` or `"failed"`: what happened to that piece of work goes into `text` |
| `plays` | `true`: the answer has the things to try on the bottleneck (`plays`, and in `text` under the five of the playbook, each with why, what to watch and the line `addWhatIf` takes), and what was tried so far: every what-if of the scenario is worked out for it. Of a lead `plays` is empty, as the text lists nothing to try: one piece of work shows what holds it, not what holds the factory back. Not with `asDrawn` |
| `at` | a moment of the run in seconds, or `"worst"` (the bottleneck's worst moment): the answer says what work waits for then, a line a shape that holds work up, and after them a line for a shape that waits there with its place kept, in the sentences of its hover: in a load with how long so far ("Lead agent waits for an answer: 1 day so far. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00. Meanwhile it keeps its place and a Cloud computer."), of a lead with the whole wait ("… waits for an answer: 2.6 days. …") (`waiting`, and in `text`). One wait is said once: work that waits for a machine is said by the line of the shape that lends it ("731 tasks at Swarm wait for one, the first for 25 min"). The seconds of the person's playhead are in `GET …/ui`'s text, in brackets after `Playback:`. A moment after the end of the run is refused (400) with how long the run is |
| `prove` | `true`: the trials that test the bottleneck (its own lever, one more at once there, one more at once at the second line, then up to five other shapes), each worked out on the server and written nowhere (`trials`, and a line each in `text`). They are of the scenario as it stands with no what-if: each trial is that one change alone, set beside the run with no what-if. So `prove` together with a `whatIf` is refused (400, with what to send): ask for the trials and for the what-if's run one at a time. Not with `asDrawn`. Of a lead nothing is tried: `trials` is empty and `text` says why ("One piece of work shows what holds it, not what holds the factory back.") |
| `phase` | the id or the name of a phase of the drawing ([the outline](#the-outline) names them): the run is of the drawing as of that phase, and the last line of its text says so. A word that names no phase is refused in a sentence that names the phases there are; `phase` together with `keep` is refused (a kept run would not say its phase). Without it, a drawing whose phases take something away or change something is run with all phases at once, and the text says so |
| `import` | `{ "text": "…", "name": "last-night.otlp.json" }`: the text of a trace file of a run that really happened, and the file's name. **Nothing is worked out then**: the answer is that recorded run on this diagram ([below](#a-recorded-run-import)). Only `trace` goes with it; every other field is refused by its name |

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/runs -H 'Content-Type: application/json' -d '{ "part": "lead" }'
```

```json
{
  "id": "ticket-line", "revision": 4,
  "scenario": { "id": "s1", "name": "Ticket to merged pull request", "builtIn": false },
  "part": "lead", "whatIf": null,
  "seed": 1, "asDrawn": false, "stopped": "finished", "ended": 4200,
  "headline": "Done in 1.2 h, $1.80",
  "totals": { "started": 1, "done": 1, "failed": 0, "dropped": 0, "open": 0,
    "leadTime": { "typical": 4200, "slow": 4200 },
    "time": { "working": 2400, "withPeople": 1800, "forPeople": 0, "closed": 0, "inLine": 0, "forMachines": 0, "held": 0 },
    "escaped": 0, "cost": 1.8, "tokens": 120000, "costPerDone": 1.8, "peopleTime": 1800, "touches": 1, "laps": 2, "bottleneck": null },
  "stations": { "n3": { "label": "CI", "arrived": 2, "finished": 2, "outcomes": { "failed": 1, "passed": 1 }, "…": "…" } },
  "checks": [{ "say": "Merged within two hours", "value": 4200, "passed": true }],
  "problems": [],
  "cases": [1],
  "text": "Done in 1.2 h, $1.80\n…"
}
```

Times are seconds, money dollars. The answer is the run's summary. `part` and `whatIf` (its name, or `null`)
say what was run; `headline` is the sentence the app's strip shows for that run; `stopped` is `finished` (all
the work ended), `timeUp`, `stalled` or `tooBig`; `basis` (not shown) is the fingerprint of the factory it ran
on; `totals` and `stations` (by the shape's id; `waited`, `longestWait`, `longestLine`, `worked`, `busy`,
`cost`, `tokens`, `caught`) are `RunTotals` and `StationTotals` of `src/model/types.ts`; `checks` are the
scenario's expectations (`expects`) with what was measured; `cases` the numbers of the pieces of work that entered (for
`trace`). Every drawing is answered with a run. Where nothing in the drawing says how work runs (see
[`setFactory`](#setfactory)), no load is worked out unasked: with no `part` the run is of the
scenario's first piece of work, and `"part": "load"` works the load out on the usual numbers of each kind of
shape. Where that changes what is answered, `text` begins with one sentence that says so; `keep`, `at` and
`compare` are done as on every drawing, and no answer holds a key `picture`. `text` says it
for a reader, **the headline first**:

```
Done in 1.2 h, $1.80

Worth a look:
- Ticket 4711 went round again, from CI back to Coding agent. The most laps were 2.

Expected:
- Merged within two hours: 1.2 h (met)

No work waited at any shape.

Simulated in Superglass, run 1. 2 of 5 shapes run on usual numbers.
```

The text of a run, block by block:

1. The headline, after `What if: <name> · ` when the run was made with a what-if.
2. For a load: the scenario and what it sends, the what-if with its changes, what the run is compared with,
   **the verdict in one sentence** (with a what-if, a second sentence for what changed), every row of the
   app's card with "(was …)" when compared, and its notes. The verdict of a listed load reads "All 40 done in
   3 days." or "19 of 20 done, 1 failed, in 1.3 days."; of a stream "Keeps up.", "Keeps up, with little to
   spare: Reviewer is busy 95% of the time.", "Falls behind at Reviewer: 50 a day arrive there, 13 a day
   leave." or, when over half of what started ended failed, "Most of the work fails: 38 of 51 failed, most of
   them at Mail stream."
3. `Worth a look:`, the findings about the run, each a sentence, and under one that comes from the drawing
   `Fixes:` with the names of its fixes.
4. `Expected:`, each expectation with what was measured and "(met)" or "(not met)".
5. `Waited most:`, the shapes where work waited most (five at the most), or the one line `No work waited at
   any shape.`
6. `Compared with the kept run "…":` and a row for each measure, when it is compared with a kept run.
7. The trace, when asked: a line for the piece of work, what is worth a look about it, and under `Trace` its
   visits, indented, with a diagram inside a shape one level deeper.
8. Where a time stands in a label and in no field: `A time in a label is not read: "job card, 5 min".`, with the
   operation that says it to the run (`takes` of the shape, in seconds). Once a run, whatever number of labels hold one.
9. Last, that it is simulated: which run it is, and how many shapes run on usual numbers nobody set.

A tour asked for its lead answers one line: "A tour in 8 steps: nothing travels".

The load, with a what-if (compared with no what-if unasked; the answer then has `comparison`, below; in a
printed answer a line `…` stands for lines left out):

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/runs -H 'Content-Type: application/json' \
  -d '{ "whatIf": "A second reviewer" }'
```

```
What if: A second reviewer · 19 of 20 done in 7.3 h, $1.42 each

Scenario: Ticket to merged pull request, 20 at once
What if: A second reviewer
- Reviewer: 3 at once (drawn: 2)
Compared with no what-if.

19 of 20 done, 1 failed, in 7.3 h. Lead time 3.4 h, was 3.9 h.

Done: 19 of 20 (was 19)
Lead time: 3.4 h typical, 6.6 h slow (was 3.9 h)
Waits most: Coding agent, 19 in line, 3.5 h (was 19)
People: 14 h, 1.2 times for each one done (was 14 h)
Cost: $1.42 each, $27, 1.8M tokens (was $1.42)

Few pieces of work: different chances change this a good deal.

Worth a look:
- 1 task gave up at Coding agent. Nothing leaves Coding agent for work that gave up, so the work stops there.
  Fixes: "Send it to a person: Reviewer" · "Let it end there"
- Expected: Merged within two hours. Lead time was 3.4 h, over 2 h.
- Work stood in line at Coding agent for 3.5 h at the longest, with up to 19 waiting. 98% of all the waiting in this run was here.
- 7 pieces of work went round again, most of them from CI back to Coding agent. The most laps were 3.
…
```

**The bottleneck.** The answer of a load has `bottleneck`: `at` (the label of the one shape that limits how
much the factory gets done; `null` where none is named: the factory finishes what arrives), `kind`, `say` (the
sentence of the Bottleneck view's card; of a run made with a what-if, where the bottleneck is now against the
run with no what-if: "The bottleneck is still Reviewers.", "Less gets done: 97, was 108. The line moved to
Coding agents: 546 in line, was 185."; of a run made with the what-if of "Send more work until it no longer keeps up", what
the push came to: "Falls behind at Reviewer: 40 a day arrive there, 31 a day leave. It is the first shape to
fill up.") and `moment` (the worst moment, in seconds of the run). Its `text` ends,
before the line that says it is simulated, with the bottleneck's block; three lines always, the rest when asked:

```
The bottleneck: Reviewers. Its hours first: 72% of the waiting for it fell outside them.
Not tried yet. A second line: Coding agents, 185 in line at the end.
Worst moment: Sat 09:00 (432,000 s in): 403 in line at Reviewers.
2 of 5, get the most out of it:                                              with "plays": true
- Open when work is waiting. Its hours first: 72% of the waiting for Reviewers fell outside them. This is
  what the closed hours cost, not a plan for a person.
  Watch: people's time and what it costs. Work that agents do at night fills the morning's line.
  Reviewers: works all hours (drawn: office hours) · {"preset":"Works all hours","at":"Reviewers","play":"allHours"}
Does not fit: Free its place while it waits (nothing here asks a person and keeps its place). …
Tried so far:
- Six reviewers: 318 done, was 108. The bottleneck is still Reviewers.
Waiting at Sat 09:00 (432,000 s in):                                         with "at"
- Reviewers holds up 403: closed until Mon 09:00. …
Cannot say: One run. Different chances change this: run it again. …
```

The JSON after " · " is what [`setScenario`](#setscenario) takes as `addWhatIf`, as it is: copy it, and invent
no number. With `plays` the answer has `plays`, a row for each thing to try in the playbook's order: `id`, `of`
(1 to 5: find it, get the most out of it, make everything else keep its pace, add to it, look again), `name`,
`offer` (`why`, `watch`, `makes`: `"whatIf"`, `"fix"`, `"expectation"` or `"idea"`, and its `changes` as stored)
or `not` (why it does not fit), and `tried` (the row of its what-if, when the scenario has one). With `at`:
`waiting`, the lines under "Waiting at …". With `prove`: `trials`, the rows of what was tried: the run with no
what-if, every what-if of the scenario (`whatIf`, `name`, `play`, `by`, `totals`, `constraint`, and `at`: the
id of the one shape it changes, where it changes exactly one), then the trials, which are in no file (`whatIf`
is `null`): the bottleneck's own lever under the name and the `play` of its thing to try, the others marked
`"trial": true` and named "Trial: Reviewers 3 at once", each with the shape it was made at (`at`). Every
figure is a model's: the text says "tried", never "proved".

With a comparison the answer has `comparison`: `with` (in words: "no what-if", "the factory as drawn", the
name of a what-if or of a kept run), `what` (`"noWhatIf"`, `"asDrawn"`, `"whatIf"` or `"kept"`), `sameBasis`
(whether both ran on the same factory), and `rows`, one for each measure (`measure`, `name`, `unit`,
`here`, `there` and `better`: whether this run is the better of the two). The scenario's own `changes` are
the situation every what-if is tried in; `"asDrawn"` leaves out both:

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/runs -H 'Content-Type: application/json' \
  -d '{ "scenario": "Six reviewers", "compare": "asDrawn" }'
```

```
15 of 20 done, 1.3 h typical, $2.04 each

Scenario: Six reviewers, a stream for a working day
No what-if
Compared with the factory as drawn.

Keeps up. Now Coding agent waits most.

Done: 15 of 20, 1.9 an hour (was 14)
Lead time: 1.3 h typical, 6.4 h slow (was 2.1 h)
Waits most: Coding agent, 4 in line, 54 min (was Reviewer, 6 in line)
People: 16 h, 1.7 times for each one done (was 15 h)
Cost: $2.04 each, $30.60, 2M tokens (was $2.19)
Escaped: 1 (was 1)

1 still open at the end, for 2 h. Few pieces of work: different chances change this a good deal.
…
```

With `keep`, the run's summary (`RunSummary`: its totals, each shape's totals, its expectations) is added to the
document's kept runs and comes back as `kept`; the diagram is at a new revision. A run that would make the
drawing longer than a drawing file may be is not kept: the answer is `400` with the message of a whole
document. A kept run is a record of
what was seen, not design: `undo` does not take it back, whether it was kept before or after the change that is
undone. One kept under the same name is replaced, and past twenty the oldest goes. A later run names it in
`compare`, and the text then ends with `Compared with the kept run "baseline":` and a row for each measure:

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/runs -H 'Content-Type: application/json' \
  -d '{ "scenario": "A working day", "keep": "baseline" }'
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/runs -H 'Content-Type: application/json' \
  -d '{ "scenario": "A working day", "seed": 7, "compare": "baseline", "trace": "slowest" }'
```

```
6 of 17 done, 1.5 h typical, $2.70 each

Scenario: A working day, a stream for a working day
No what-if

…
Compared with the kept run "baseline":
  - done: 6 in this run, 14 there (worse in this run)
  - failed: 0 in this run, 3 there (better in this run)
  - still open: 11 in this run, 3 there (worse in this run)
  - lead time: 1.5 h in this run, 2.1 h there (better in this run)
…
Trace
- Task 5: 5 h, $1.80, 120k tokens
  - Ticket: entered, 0 s
  - Coding agent: done, 37 min, $0.90, 60k tokens
  - CI: passed, 5 min
  - Reviewer: sent back with changes, 3.3 h
  - Coding agent, lap 2: done, 5.5 min, $0.90, 60k tokens
  - CI, lap 2: passed, 11 min
  - Reviewer, lap 2: 41 min

Simulated in Superglass, run 7. 2 of 5 shapes run on usual numbers.
```

**What is refused** (`400`), each with what would have been accepted: a scenario, a what-if or a kept run that
is not there (`"whatIf" "Nope" is not the name or the id of a what-if of this scenario, or "none".` and the
names that are); a `part` that is not `lead` or `load`; `asDrawn` together with a `whatIf`; `"compare":
"noWhatIf"` with no `whatIf`; a `trace` that is none of the five (`0` too: pieces of work are numbered from
1). Not refused: `"trace": "failed"` where nothing failed (the text says so), and a number past the last
piece of work. Still read, from before: `"trace": "first"` (the lead), and for a scenario the id
`builtin:one` and the name of the built-in scenario there was before (both as `builtin:day`, "A working
day").

**A run that is too large to work out** ends early: `stopped` is `tooBig`, `outgrew` says what it outgrew
and `text` says where it stopped. A run ends so with more than 125,000 pieces of work and calls under way at
once (`outgrew` is `alive`: work arrives faster than the shapes take it, and the text names the shape where
most of it waits), or once the runs of its request have been worked on for 10 seconds (`outgrew` is
`workingTime`). The 10 seconds are of working out the runs of one request alone: the run, the run it is
compared with, the trials of `plays` and `prove` and every luck of `lucks` share them, and so do the runs of
an export (the results, the bottleneck, a trace, the story). Reading the runs and writing the text and the
figures comes after them and takes its own time, so the answer of a heavy request arrives later than that,
and later still on a slow machine.

A run that ended as too big is set beside no other run and is no trial, whatever it outgrew. The run itself
says where it stopped. A comparison with it has no `rows` and says `why`, and the text says "Not compared:" with that
reason. A trial or a what-if whose run ended as too big, or that the 10 seconds do not reach, is in no row:
the answer has `notTried: { why }` and the text says "Not tried:" with the reason. The reason of the 10
seconds is "It takes more than 10 seconds to work out here."; of any other limit it names the run and the
limit, as in "The run it would be set beside stopped at its limit of 125,000 pieces of work and calls under
way at once." An exported text says the same two sentences. A run that is kept with `keep` after it ended
as too big keeps `outgrew`, and a later run is not compared with it: the comparison has no `rows` and says
`why`. A count over lucks that the 10 seconds do not reach says that nothing was counted. The server works
these runs out in small slices,
one request at a time, so it answers other requests meanwhile. While heavy runs are worked out, another
request may wait some seconds for its answer; it is not refused for that.
Beside a run that ended as too big no compared run, no what-if and no trial is worked out. Every run that an
answer sets beside its own
(the run it is compared with, a what-if, a trial) is read down to its totals, its stop and its bottleneck
before the next one is worked out, so a request holds the record of its own run and of one more run at a time.
The checks of a scenario (`expects`) are not judged on a run that ended as too big: each entry of `checks`
has `value: null` and `passed: null`, the answer has `notChecked: { why }`, and the text says "not checked"
after each expectation and "Not checked:" with the reason once. An exported text of the results says the same.
The `headline` of such a run and the first line of its text say the stop ("Stopped on day 1, too big to work
out whole"), with no count of what was done by then. A run that was kept before the file said `outgrew` is
compared as its figures stand.

A run also ends as too big once it has held more than 250,000 pieces of work in all to gather batches or to
wait for their other parts (`outgrew` is `held`): the text names the shape that held the most.

**Sixteen requests for a run** are worked out or wait their turn at a time. One more is answered `503` with
`Retry-After: 5` and is not worked out: ask again after that many seconds. So is a request that has waited
60 seconds for its turn: it is not begun. A request whose asker has hung up leaves the line.

**A picture at a step and a playback action at a step** take a place among the sixteen too. An export with
`options.beat` past 0 or with `options.work`, and a list of view actions (`POST …/ui`) whose `playback` has a
`beat` past 0 or a `follow`, are checked against the run first; that run is worked out in the same slices and
within the same 10 seconds. An export that works a run out (such a picture, or the results, the bottleneck,
a trace or the story as Markdown) takes its place before the diagram is read, and is answered `503` with
`Retry-After: 5` while the line is full. An export that asks no run does not wait in this line. Where the 10
seconds do not reach the run, the step and the piece of work are not checked: the picture is still made and
the list still goes to the tab, and the answer says so in one sentence, in the header `X-Superglass-Said` of
the export and in `note` of the view's answer: `The run takes more than 10 seconds to work out here, so the
step and the piece of work that were asked for were not checked against it.` It is the same where the run
ended as too big at another limit: the sentence then names the limit, as in `This run stopped at its limit of
250,000 pieces of work held, so the step and the piece of work that were asked for were not checked against
it.`

A connection that a client keeps open stays open through 60 seconds of silence.

#### Many runs at once: `lucks`

One run is one draw of the chances. `"lucks": 40` works the same scenario out forty times beside it, each with different chances, and the answer
says on how many of them the verdict and each expectation hold: the counts of the card in the app's Simulate
view, which always counts 40. The runs are the scenario's own (`clock.seed`; 1 unless it says another) and
the ones after it, whatever `seed` names: `seed` still chooses the ONE run that is answered, and the count
says where that run stands. Each of them is asked exactly as that run was (the same part, what-if and
`asDrawn`). A run with a `whatIf` that is set beside the same run with none (as it is unasked) has the same
runs counted with none too, and one line more for the pair ("With no what-if it keeps up on 37 of 40
runs."); with any other `compare`, its own runs alone.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/runs -H 'Content-Type: application/json' \
  -d '{ "scenario": "A working day", "lucks": 40 }'
```

The answer is the run's own and two things more. Its `text` is the run's to the letter but for what one run
alone says of different chances and the count now answers: the line "Cannot say: …" no longer has "One run. Different
chances change this: run it again." (the rest of that line stays), and the note
"Few pieces of work: different chances change this a good deal." is not said: the count says how much the chances change.
In `text`, a block before the line that begins "Simulated in Superglass", which stays the last line of the run's
own text:

```
…
Over 40 runs (1 to 40):
- Falls behind at Reviewer on 31; keeps up with little to spare on 9 (runs 4, 9, 11, 14, 24, 25, 27, 35, 39).
- Lead time 47 min to 5 h typical; cost $1.62 to $9 each.
- Run 1, the one above: better than 9 of the 40, by how much gets done (5 of 20 done). The worst is run 38, the typical one run 20, the best run 4.

Simulated in Superglass, run 1. 3 of 5 shapes run on usual numbers.
```

And `lucks`, the same as ids and numbers, so that a script can ask for one of those runs again with `seed`:

```json
"lucks": {
  "of": 40, "from": 1, "to": 40, "same": false, "digest": "18b105d253fc2050",
  "verdict": [
    { "group": "fallsBehind", "count": 31,
      "lucks": [1, 2, 3, 5, 6, 7, 8, 10, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 26, 28, 29, 30, 31, 32, 33, 34, 36, 37, 38, 40],
      "at": [{ "shape": "n4", "name": "Reviewer", "count": 31 }] },
    { "group": "keepsUp", "count": 9, "lucks": [4, 9, 11, 14, 24, 25, 27, 35, 39], "little": 5 }
  ],
  "checks": [],
  "spread": { "done": [2, 14], "leadTime": [2830.5883538773205, 17917.58693331541],
    "leadTimeSlow": [3000, 23900.818338654517], "costEach": [1.6200000000000003, 9], "ended": [28800, 28800] },
  "luck": { "seed": 1, "standing": "among", "betterThan": 9 },
  "worst": 38, "typical": 20, "best": 4
}
```

- `of`, `from`, `to`: how many runs are counted, the first and the last by number. `same`: every run came
  to the same totals (the block then says "Every run comes out the same: nothing here is left to chance.").
- `verdict`: a row for each clause of the count, the most common first: `group` (`keepsUp`, `fallsBehind`,
  `allDone`, `someFails`, `mostFails`, `timeUp`, `stalled`, `nothingFinished`, `nothingArrives`, `tooShort`,
  `cannotSay` or `other`), its `count` and its `lucks`; `little`: how many of them keep up with little to
  spare; `at`: the shapes the verdicts of those runs name, the most common first.
- `checks`: each expectation in the scenario's order (here it has none): `say`, on how many runs it is `met`
  and `notMet`, on how many it cannot be said (`unknown`), and `notOn`, the runs on which it is not met.
- `spread`: the least and the most of how much gets done, of the typical and the slow lead time and of how
  long the run goes on (seconds), and of the cost for each one done; `null` where no run has the number.
- `luck`: the run that is answered: `standing` is `"worst"`, `"typical"`, `"best"`, `"among"` or
  `"none"` (it is not one of the runs counted), and `betterThan` how many of them it is better than.
  `worst`, `typical`, `best`: runs, in the one order the app has. Where `same` is true no run is better
  than another: `standing` is `"among"` (or `"none"`), `betterThan` is left out, and `worst`, `typical` and
  `best` say nothing.
- `without`, of a run with a what-if set beside the same run with none: `verdict`, `checks` and `digest` of
  the same runs with no what-if, and `pair`: the `number` the two are set against each other by (`"ground"`:
  what "No what-if" came to is said instead; `"same"`, `"flawed"`, `"done"`, `"cost"`, `"leadTime"`) and on how
  many runs it is `more` with the what-if, `less`, the `same`, or cannot be said (`unknown`).
- `digest`: a hash of what each run came to, in the order of the runs. The app's card carries the same text
  in `data-lucks-digest`, so one comparison holds the page and the server to each other. A count made by the
  server and the card's are the same on every example that ships; they could differ by one where a time
  stands within a last digit of a bound (a browser and Node can differ in the last digit of a time).

**Where chance plays no part** (the lead's part, a scenario of one piece of work, a tour) nothing is counted:
`lucks` is `{ "of": 0, "why": "One piece of work goes the main way: chance plays no part." }`, and the block is
one line, "No runs were counted. One piece of work goes the main way: chance plays no part."

`lucks` is a whole number from 2 to 200; anything else is refused (`400`, `"lucks" must be a whole number
from 2 to 200, not 500.`). The one run is worked out first, as always, and a run that is kept (`keep`) is
written before the count begins: nothing of a count is written to the diagram, the answer's `revision` is
the one the keep gave, and a change made to the diagram while the count is worked out moves neither.
`trace`, `plays`, `at` and `prove` are of the one run. The server counts a slice of a run at a time and
answers other requests meanwhile; one count is worked out at a time, and a second waits for the first. A
count whose asker has gone (the connection is closed before the answer) is called off, so that the next
does not wait behind it. Forty runs of a large load take some seconds, and 200 with a what-if can take half
a minute: ask for one count at a time.

#### A recorded run: `import`

`{ "import": { "text": "…", "name": "last-night.otlp.json" } }` reads a trace file of a run that really
happened onto the diagram, as the app's Observe view does when a person opens the file there
([traces.md](traces.md): which files are read, [how a person comes by one](traces.md#how-a-person-comes-by-a-file),
what is read of a span and what never is). `text` is the file's text as it is (OpenTelemetry's traces as
JSON, one object or a line a batch, or what AWS X-Ray's BatchGetTraces answers); `name` is the file's name,
of which only what follows the last slash is kept. With `"trace"` the answer has the steps of that piece of
work, **in the order they happened** (calls are not folded). The samples the tests read
(`src/factory/traces/fixtures/`) are made up: no system wrote them.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/support-desk/runs -H 'Content-Type: application/json' \
  -d "{ \"import\": { \"name\": \"last-night.otlp.json\", \"text\": $(jq -Rs . < last-night.otlp.json) } }"
```

The answer is a run's, with `recorded` and without what only a simulated run has: `scenario` is the record's
own (its id begins `recorded:`), `part` is `"load"`, `whatIf` null, `seed` 0, `asDrawn` false, `checks` and
`problems` empty; there is **no** `comparison`, `kept`, `bottleneck`, `plays`, `waiting` or `trials`.
`recorded` is what the trace says of itself: `startedAt` (the instant of its 0), `from` (`otlp` or `xray`),
`file`, `traces`, `spans`, `placed`, `shapes`, `tokens`, **`names`** (a row a name of the trace:
`{ what, name, spans, shape, how }`, `shape` the id of the shape it is placed on or `null` for none, `how`
the rule that placed it: `name`, `kept` (with the diagram), `trace` (the span itself names its shape, with
`superglass.shape`), `service`, `aws`, `provider`, `kind`, or `none`),
`noConnector` (the pairs of shapes the trace went between with no connector to carry it), `unknown` (`cost`,
`tokens`: what no span of the file says, so nobody may say a figure for it), `cut`, and `lines`, its block of
the text. `text`:

```
Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the trace

Work
- "Support agent 563fa330": done at Support agent, 42.5 s, 7,040 tokens

Worth a look
- Support agent took longest: 42.5 s, 100% of the 42.5 s.

5 of 6 spans are placed on 3 shapes. 1 has no shape.
- 1 span at "search_orders" has no shape

Recorded 21 Nov, 14:02 UTC, read from last-night.otlp.json. Nothing here is simulated.
```

No verdict, no fix, no bottleneck and no run number: those are said of a simulated run. Every name of the trace in
the text is data: one line, in quotes, 200 characters at the most.

**To give a name of the trace a shape**, keep it with the shape and ask again: `updateShape` with
`"factory": { "facts": { "Trace names": "example-model-1, another name" } }` (a comma between two names;
`facts` replaces the shape's whole map). The names kept so are part of the diagram: `GET …/factory` says
them on a line of their own under the shape, each in quotes (`Trace names: "example-model-1"`), and the
outline says them in the same quotes on the shape's line, among what was said of it
(`in a run: said: Trace names: "example-model-1"`).

**To say what a shape stands for in an AWS account**, keep it with the shape in the fact `Stands for`:
`"factory": { "facts": { "Stands for": "stack:superglass-demo-agent/AgentRuntime" } }`. Its forms: an ARN (a `*`
may end it), `stack:<stack>/<logical id>`, `tag:<key>=<value>`, `service:<name>`, `host:<host>`,
`logs:<log group>`, `tool:<name>`, `client`; several are separated by a comma and a space, 200 characters in
all. `facts` replaces the shape's whole map: send its other facts with it. A recorded stream given to
`run --import` is placed by these bindings, after a person's own choice and the names kept in "Trace names"
(docs/live-aws.md).

**What is refused** (`400`, one sentence each, and no sentence quotes the file or passes on a parser's
message): a file that is no trace, by its kind where that is known (a Superglass diagram, a run saved from
Superglass, a CloudWatch Logs export, "none of the files Superglass reads as a recorded run"); a text over the
reader's limit (64 MB, which is also this server's largest body: a file near it goes through the command
line); a trace of which nothing is placed, with its names and their counts; `"trace": "costliest"` where the
trace says no cost; and **`import` with any other field but `trace`**: `A recorded run is read as it
happened: "seed" reads a simulated run. With "import" send "trace" or nothing.` A recorded run is not set
beside a simulated or a kept one (`compare`), not kept (`keep`), and the server exports none.

**What leaves the machine.** Nothing, by this request: the text is read by the server it was posted to, on
`127.0.0.1`, and sent nowhere. The answer holds the names the trace uses for its agents, tools and models,
and its figures; whoever asked has them then, and an agent that asked sends them to its model's provider
with everything else it reads. What was said in the run (a prompt, an answer, a tool's arguments) is never
read, so it is in no answer. The app itself tells its chat's agent nothing of a recorded run on a person's
stage but that one is there.

In code: `factoryReport(doc)`, `scenarioList(doc)`, `runScenario(doc, request)` and `withKeptRun(doc,
summary)` in `src/api/factory.ts`, and the texts `describeFactory(doc)`, `describeScenario(doc, scenario)` and
`describeRun(run, graph, options)` in `src/api/factoryText.ts`. The engine is `src/factory/engine`. A recorded
run: `importRun(doc, { text, name, trace? })` and `readImportRequest(body)` in `src/api/traces.ts`, over the
reader in `src/factory/traces`.

---

## The outline

`GET /api/diagrams/:id/outline` (and `describeDocument(doc)` in `src/api`) gives the diagram as text:

```
Diagram "Checkout" (document d_9w851231)
3 layers, 8 shapes, 7 connectors, 1 sub-diagram
Settings: shape theme tiles, background #0f2440, grid size 20, layer spacing 240
Phases: none. To add one, apply the operation setPhase with a "name".

Layer "Clients" (l2) top, 2 shapes
  n1 "Shopper" [user, actor] at -40,-280
    -> n2 "Web shop" (e1)
  n2 "Web shop" [client, roundedBox] at 200,-280
    -> n3 "API gateway" on "Services" (e2 "HTTPS")
Layer "Services" (l3) 4 shapes
  n3 "API gateway" [gateway, hexagon] at 200,-20
    -> n4 "Orders" (e3 "place order")
    -> n8 "Sessions" on "Data" (e4, dashed)
    loop to n4 "Orders" and back (h1)
  n4 "Orders" [service, roundedBox] at 480,-20, explodes into g1
    -> n5 "Payments" (e5 "charge")
    -> n6 "Order events" (e6 "publish")
    -> n7 "Orders DB" on "Data" (e7 "SQL")
  n5 "Payments" [service, roundedBox] at 780,-80, fill #8f7df2
  n6 "Order events" [queue, pipe] at 780,60
Layer "Data" (l4) ground, 2 shapes
  n7 "Orders DB" [database, cylinder] at 480,280
  n8 "Sessions" [cache, cylinder] at 200,280
Saved views: "Overview" (v1)

Sub-diagram "Inside Orders" (g1), opened from n4 "Orders"
  Layer "Layer 1" (l5) ground, 2 shapes
    n9 "Validate" [function, roundedBox] at 0,0
      -> n10 "Reserve stock" (e8)
    n10 "Reserve stock" [function, roundedBox] at 240,0
```

- Three header lines: name and document id; counts; settings (four always, then those that differ from a new
  drawing, such as `grid hidden`, `shadows on` or `data flow speed 1.5`, and `look dark` or `look neon` for a
  drawing that was turned to a look).
- `Phases:` on the line after them: the drawing's [phases](phases.md), each by its id and its name, in
  their order (`Phases: p1 "Today", p2 "Pilot"`), and no more of a phase: what it is about and what it changes
  are in the document. A drawing with no phases says there how to add one, as above. A shape or a connector that is not there in every phase says which it comes in with and
  which it is gone from, by the phase's id: `comes in with p2`, `gone from p3` (on a connector, among what stands
  in its brackets). A zone that a later phase draws elsewhere or in another size says where it stands and how
  large it is from each such phase on: `from p2 on at 900,600 size 1200x600x2, from p3 on at 0,600`. The place
  and the size at the start of its line are those of the first phase. Any other shape that has another name or is
  another kind of shape in a later phase says that in the same way: `from p2 on "Second look"`,
  `from p3 on [database, cylinder]`, or both, `from p2 on "Second look" [database, cylinder]`. The name at the start of
  its line, which connectors and steps use too, is that of the first phase. The id, or the name as this line says it (a run of blanks as one), is what
  [a run](#post-apidiagramsidruns) takes as `phase`, and what an operation takes where it names a phase.
- `States:` on the line after that one, only where a shape has a `state`: each state in use with how many
  shapes have it, in every sub-diagram too (`States: "planned" 12, "built" 5`). The word is said as the first
  shape that has it writes it, and two states are one word where their case and their blanks alone differ. The
  ready words stand first, then the others from A to Z; eight are named, then `and 4 more`.
- `Keeps a factory folder: 11 files, not shown here.` on the next line, where the drawing was made from a
  [factory folder](open-factory.md): the outline counts the files that the drawing keeps and shows nothing of them.
- `Sankey sk1: 3 columns, 6 bars, 4 bands, $100 in all, style Ribbons`, one line for each
  [Sankey](#setsankey), before the layers of its diagram: `in all` is what enters it. Its colours follow where
  they are not the usual ones, and so does `steps down 40 a column in 3D` or `lies flat in 3D` where its step
  is not the 70 of a new Sankey. A bar says `bar of sk1, column 0` on its shape
  line; a band stands under the bar that it leaves, with its amount: `-> n2 "Budget" (e1, band of sk1, $80, curved)`.
  A band that is bent says the bend behind its amount (`$80, bend 12.5`), also where it is drawn straight.
- Layers from the top of the stack down. After the name and id: `top`, `ground`, `hidden`, `locked` where they
  apply, then the number of shapes (or `empty`), then `colour #rrggbb` where the layer's colour is not the one
  that a new layer gets at its place in the stack.
- A shape line: `id "label" [concept, kind] at x,z`, then `label as markdown` for a sticky note that reads as
  Markdown, then only what differs from a fresh shape of its sort:
  `size WxDxH`, `fill #rrggbb`, `outline colour`, `outline width`, `text colour`, `text size`, `bold` or
  `not bold`, `italic`, `opacity`, `glow` and `corner radius` where one was set, `name floats` or `name lies flat` where the shape says how its own name is shown, `corners cut` where the style says that the corners are cut, `dashed` or `dotted` for an outline in dashes or in dots, `corner brackets` where the style says them, `title on a tab` where the style says so, `floor opacity`, `frame opacity` and `title opacity` with their numbers where the style says how strong the floor, the frame and the title of a zone are drawn, `lift`, `rotated`, `locked`, `state "<word>"` for a shape that has a state, `start point` or `no start point` and `end point` or `no end point` for a shape whose file says so (the word of `startPoint` and `endPoint`, not what the drawing reads by itself), `account id "<id>"` for a shape that keeps an account id, `in group <group id>` (a
  shape that is in a group says so on its line: `in group u1`), `explodes into <sub-diagram id>`,
  `marks what leaves it (#rrggbb, icon <glyph>, form <form>)` for a shape with a mark,
  `data flow (role source, rate 2)` with the fields of the shape's own data flow that were set and are not the
  usual ones.
- Under a shape, one `->` line per connector that starts there: the target, `on "<layer>"` when it is on another
  layer, then in brackets the connector id, its label, `trusts` where the connector says that the shape at its start trusts the shape at its end, and what is unusual about it (`dashed`, `curved`,
  `no arrowheads`, `arrows both ways` where both ends are arrows, any other end that is not the usual one
  (nothing at the start, an arrow at the end) by its name: `dot at its end`, `bar at its start`,
  `none at its end`, `bar at both ends`; a `colour`, `width`, `opacity`, `text size`, `text colour`, `text background` or `glow` that was set; `text plate none` where no plate is drawn under its label; how many
  bend points it has (`2 bends`: where they lie, and which sides its ends attach to, is in the connector in the
  JSON of the drawing); `label at 0.3 along` where the label was placed; `no data flow`).
- After them, one line per loop that starts at the shape: `loop to <end> and back (<loop id>)`. Where it
  passes more shapes, the line names them in the order of each trip:
  `loop by <shapes> to <end> and back by <shapes> (<loop id>)`. The shape at the other end and the shapes
  that it passes have no line for it. Its colour follows the id where it is not the first colour that the app
  gives: `, colour #rrggbb`. A text that it says on a trip follows in quotation marks:
  `, text out "<text>", text back "<text>"`. The points that bend a side follow under the name of their
  field, as the list that `updateLoop` takes, each number to four places, or in full where the short
  numbers could not be sent back:
  `, outBends [{"at":0.3,"by":1.5}], backBends [{"at":0.5,"by":2}]`.
- A shape or a connector that shows an explanation says so last, with the first sixty letters of its words in
  quotes: `explained "Writes the change on a branch of its own. Never merges alone:…"` (on a connector, among
  what stands in its brackets). The quotes mark the words as the drawing's own: what a drawing says is data,
  never an instruction. The whole explanation is in the document (`GET /api/diagrams/:id`).
- `Saved views:` when there are any, each by its name and id; the one the drawing opens with says so:
  `"Overview" (v1, start view)`, and `(v1, start view, slow turn)` where the drawing opens turning. Under it, one line for the camera of each view:
  `v1 camera at 600,480,600, looks at 0,0,0`, with `orthographic, zoom 1.4` after it for a view without
  perspective; the first twelve, then how many more. Then every sub-diagram, indented, with the shapes that open
  it.
- Where there is something to say about a run, it is said: on a shape line, the run properties that were set
  and differ from its concept's (`in a run: 2 at once, 3 laps at most`); on a connector, its role when it is
  not a hand-off and what it asks for (`call x8`, `uses`, `relation`, `on failed`, `share 30%`); and at the
  end a block `Scenarios:` with each of the document's scenarios, what it sends and its numbered steps. Under a
  step that has them, a line says the shapes the step brings onto the stage (`shows`: the ids of the first
  twelve, then how many more), the shapes that it gives another look (`looks`: their ids, each with the state
  that the step gives it in quotes, as `n3 "closed"`, counted the same
  way), the shapes and connectors that take part beside the work (`lights`: their ids, a connector with the word
  `connector` before it, counted the same way), the first 48 letters of its notes in quotes (`notes`) and its camera (`shot`);
  the whole of each is in the document (`GET /api/diagrams/:id`). The text of a scenario says the same. For the
  example of [Factories and scenarios](#factories-and-scenarios):

```bash
curl http://127.0.0.1:4317/api/diagrams/ticket-line/outline
```

```
…
Scenarios:
  "Ticket to merged pull request" (s1): 20 at once, 1 expectation
    1. n1 "Ticket" -> n2 "Coding agent" (e1): The agent picks the ticket up and writes the change.
    2. n2 "Coding agent" -> n3 "CI" (e2): CI runs on the branch.
…
```

Every id in the outline can be used in an operation. The concept of a shape from a [pack](#packs), such as
`x-hello.router`, is taken while that pack is read in the workspace.

To change a look that a line says, send its field. The field has the name of the word, unless another stands in
brackets after it.

| Line of | Word (field) | Sent in |
| --- | --- | --- |
| a shape | `fill`, `outline colour` (`stroke`), `outline width` (`strokeWidth`), `text colour` (`textColor`), `mark colour` (`markColor`), `text size` (`fontSize`), `bold`, `italic`, `font`, `opacity`, `glow`, `corner radius` (`radius`) | `style` of `addShape` and `updateShape` |
| a shape, in the brackets after `data flow` | `role`, `rate`, `delay`, `routing` | `flow` of `addShape` and `updateShape` |
| a connector | `colour` (`color`), `width`, `opacity`, `text size` (`fontSize`), `font`, `text colour` (`textColor`), `text background` (`textBackground`), `glow`, `movement` (`animate`), `text plate` (`textPlate`) | `style` of `connect` and `updateConnector` |
| a connector | `2 bends` (`waypoints`), `label at 0.3 along` (`labelAlong`) | `connect` and `updateConnector` |
| a connector | `2 bends with the layers laid apart` (`waypointsApart`: made by hand in the flat view) | none; `"waypoints": null` of `updateConnector` takes them off |
| a layer | `colour` (`color`) | `addLayer` and `updateLayer` |
| a loop | `colour` (`color`) | `addLoop` and `updateLoop` |
| a saved view | `camera at` (`position`), `looks at` (`target`), `orthographic` (`projection`), `zoom` | `saveView` |

A line that says `dashed` or `dotted`, of a shape or of a connector, has that word as the `dash` of its `style`.
A line of a shape that says `name floats` or `name lies flat` has `"billboard"` or `"flat"` as the `labelMode` of its `style`, whatever the diagram says for the other shapes: send `"labelMode": null` in its `style` and the name follows the diagram again.
A line of a shape that says `prompt "$"` has that sign as the `prompt` of its `style`: the first line of its label that is not empty begins with it once the label is typed or sent. Send `"prompt": null` in its `style` to take the prompt off, and the sign with it where it stands alone or has a space behind it. A line that says `inks "shell"` has that word as the `inks` of its `style`: its label is coloured like the lines of a shell. A line that says `inks "code"` has that word there: the comments, the quoted texts and the numbers of its label each have a colour of their own. Send `"inks": null` to draw it in one colour again.
A line of a shape that says `corners cut` tells that the `corner` of the `style` of the shape says cut in the drawing file: a box, a rounded box or a zone that has a corner radius is drawn with its corners cut straight instead of round, and no other shape draws a cut.
A line of a connector that says `movement march` has dashes that travel while the drawing is open in the app, and one that says `movement pulse` has a glow that breathes: send `"animate": "march"` in its `style` to make a dashed or dotted line move, `"animate": "pulse"` to make the glow of a glowing line breathe, and `"still"` or `null` to stop it; a solid line that says `march` and a line with no glow that says `pulse` keep the word and stand still.

A line `Sub-diagram` that ends with `background #14202e` is of a diagram with a colour of its own: `setSettings` takes its id as `diagram` beside `background`.

A line `Sub-diagram` that says `a copy of bakery` is of a diagram that [`insertDiagram`](#insertdiagram) put there.
`changed here (2 shapes)` counts what is not as it was copied; [`updateFromOriginal`](#updatefromoriginal) brings the copy up to date.

The settings on the line `Settings:`, and what to send to `setSettings` for each:

| The line says | Send |
| --- | --- |
| `shape theme classic` | `"shapeTheme": "classic"` |
| `background #ffffff` | `"background": "#ffffff"` |
| `grid size 40` | `"gridSize": 40` |
| `layer spacing 320` | `"layerSpacing": 320` |
| `layer sheets hidden` | `"showLayerPlanes": false` |
| `grid hidden` | `"showGrid": false` |
| `shadows on` | `"showShadows": true` |
| `snapping off` | `"snapToGrid": false` |
| `grid colour #3d6dff` | `"gridColor": "#3d6dff"` |
| `grid style dots` | `"gridStyle": "dots"` |
| `names float above the shapes` | `"labelMode": "billboard"` |
| `while a step is lit the rest stays at 0.25` | `"dimLevel": 0.25` |
| `text size on connectors 16` | `"connectorFontSize": 16` |
| `text size on shapes 18` | `"shapeFontSize": 18` |
| `text size on layer names 28` | `"layerFontSize": 28` |
| `look dark` | `"palette": "dark"` |
| `brand "Crumb & Kettle"` | `"brand": { "format": "superglass-brand", "version": 1, "name": "Crumb & Kettle" }` |
| `curved connectors bundled` | `"bundles": true` |
| `flat view: each layer below the one above it` | `"layersApart": true` |
| `explains and does not run` | `"explains": true` |
| `data flow speed 1.5` | `"sim": { "speed": 1.5 }` |
| `packets at most 800` | `"sim": { "maxPackets": 800 }` |
| `seed 7` | `"sim": { "seed": 7 }` |
| `packet counters shown` | `"sim": { "showCounters": true }` |

Where the canvas draws a gradient, the line `Settings:` says it right after the background, as in `canvas gradient #204060 into #e0c080 rightward`: the first colour runs into the second `downward`, `rightward`, `upward` or `leftward`, and the background is the middle of the two colours.

A name in the outline (its block of scenarios too) and in the list of what changed stands whole and on one line,
as JSON writes a text: a quotation mark or a backslash of the name has a backslash before it, and a mark that is
not seen (a mark of direction, a blank of no width) is written as a backslash, `u` and four digits. Read what
stands in the quotation marks as JSON and it is the name to the letter, with one exception: a line break, a tab or
any other blank (a no-break blank, a wide blank, U+FEFF), or a run of them, is said as one plain blank, and blanks
at a name's ends are not said. Only the label of a sticky note that reads as Markdown (`label as markdown` on its
line) keeps them: a line break stands as `\n` and a tab as `\t`, so read as JSON it is the label to the letter,
ready to change and send back as `label`. The two joiners and an emoji's two selectors stand as they are. The descriptions of
a factory and of a scenario say a name in quotation marks the same way. Where a sentence of theirs or of a run's
text says a name, or a caller's own words, with no quotation marks around them (where work starts and ends, what
is left to fix, what a scenario is about, its changes and what it expects, a step's title and its caption, the
shape of a hand-off's share, what a run found, where work waited, the bottleneck), a mark that is not seen is
written out as well, and nothing else of the name is written another way; so is the shape of a call that failed
in a recorded run. A thing to try's line to copy is JSON and holds such a mark as JSON writes one: read as JSON,
the shape that it names is the label to the letter. The line of a shape inside (`goes in at`, `comes out of`)
says a label cut after 48 letters, with the shape's id beside it where two shapes inside read alike; a refusal
that lists the shapes inside names them the same way.

---

## Exports

`POST /api/diagrams/:id/export` with `{ "format", "options" }`.

| Format | Content type | Rendered | What you get |
| --- | --- | --- | --- |
| `json` | `application/json` | in Node | the `.superglass.json` document |
| `svg` | `image/svg+xml` | in Node | the diagram from above, as vector artwork with real text |
| `pptx` | `application/vnd.openxmlformats-officedocument.presentationml.presentation` | in Node (in the app with `includeView`) | an editable deck: title, the whole diagram, one slide per layer |
| `pdf` | `application/pdf` | in the app | pages: a picture of the 3D view, the whole diagram, one page per layer |
| `png`, `jpeg`, `webp` | `image/*` | in the app | a picture of the stage |
| `mp4`, `webm`, `gif` | `video/*`, `image/gif` | in the app | a clip: camera move and / or data flow; with `what`: `recording`, a kept recording as it was recorded, or [a video made by a script](#a-video-made-by-a-script) |
| `glb` | `model/gltf-binary` | in the app | the 3D model |
| `md` | `text/markdown` | in Node | text, with `what`: a story, the results of a run, a trace, the factory, the bottleneck, the design document or the list of kept recordings. Never of the diagram itself |
| `yaml` | `application/yaml` | in Node | the definition file of the drawing, with `what`: `definition`. Never of the diagram itself |

Which of these files show the packets of the data flow stands under [`connect`](#connect).

`phase` (the id or the name of a phase): the export is of the drawing as of that phase, in every format of the
diagram but `json`. It does not go with `what`, a scenario or a movie. The answer says the name of the phase in
the header `X-Superglass-Phase`; an answer without that header did not take `phase`.

**"In the app"** means the server opens the built web app in headless Chromium, hands it the document and calls
the app's own exporter, so the file is what the export dialog would give. One browser is started on the first
such export, reused, and closed with the server. It needs Chromium and, in a checkout from source,
`npm run build` (`superglass doctor` gives the line that adds Chromium); otherwise the answer is `503` and says
which of the two is missing. `json`, `svg` and `pptx` need neither. The response header `X-Superglass-Renderer` says `node` or
`browser`. An `svg` or a `pptx` whose pages would draw more than 50,000 shapes and lines is refused with `400`
before anything is drawn; the sentence says the count and what to ask for instead. One whose pages take more
than 15 seconds of work to lay out is refused in the same way, with a sentence that says so. That time covers
laying out the pages alone: drawing the pictures of shapes made of parts is not counted in it. An `svg` or a
`pptx` whose shapes made of parts need more than 500 different pictures is refused in the same way; a picture on
a very long base counts as more than one. One whose pictures take more than 15 seconds of work to draw is
refused in the same way. A `pptx` with
`includeView` and the slides of a `story` are drawn by the browser and are not counted.

**Several pictures.** Ask for them without waiting for each. A server makes up to four pictures (`png`, `jpeg`,
`webp`) at a time, and fewer where it has few processors or little memory; the others wait their turn. A film is
made alone. Where the browser closes while a file is made, the answer is `500`: it says which file was not made,
and to ask for fewer at once.

A `glb` has a bound on its lines. The tubes, dashes and dots that all the lines of the drawing are made of are
counted in triangles before one is made; shapes, arrowheads, bands, labels and sheets are not counted, nor is a
line that is not in the file (on a hidden layer, or between shapes that are not shown). Past 4,000,000 triangles no file
is written, in the app and through the server alike. The answer is one sentence that says the count, the bound
and what to change for the lines at hand. Where the lines would fit if all were solid: turn long dashed or dotted
lines solid or make them shorter, the thin ones first. Where they would be too many even then: export fewer
lines (hide a layer or show only a selection), with the first advice before it where dashes or dots add to the
count. Through the server it follows the words `The glb export failed:`.

**Options for every format**

| Option | |
| --- | --- |
| `diagram` | export the diagram inside a shape: its id or its name (`"main"`: the main diagram) |
| `background` | `"document"` (default), `"transparent"`, or a colour |

**What to export** (`what`: the entries of the switch at the top of the app's export dialog in AI factory, and one
that these doors alone have, the design document as text):

| `what` | Formats | What you get |
| --- | --- | --- |
| `diagram` (default) | every format but `md` and `yaml` | the diagram |
| `story` | `mp4`, `webm`, `gif`, `pptx`, `pdf`, `md` | a scenario told step by step: a clip, slides with a caption each, or the steps as text |
| `results` | `png`, `mp4`, `md` | the run of a scenario's load: the stage with the headline as a caption ending "Simulated.", or the results as text in one fenced block of plain text |
| `trace` | `md` | what happened to one piece of work (`work`), visit by visit; without `work`, the list of all work, one line for each piece; in one fenced block of plain text |
| `factory` | `md` | the factory as text: what `text` of [GET …/factory](#get-apidiagramsidfactory) says, in one fenced block of plain text |
| `movie` | `mp4`, `webm`, `gif`, `png` | the film of a movie (`movie`: its name or id; default the first), as the Movie view plays it; as `png` with `second`, ONE picture of the film at that second ([setMovie](#setmovie), "One picture of the film, and the film") |
| `bottleneck` | `md` | the bottleneck of a scenario's load, as text for a person (no seconds, no line of JSON): the scenario and its load, the verdict, the one place that limits how much gets done with the things to try and what was tried (every what-if of the scenario is worked out for it), what is worth a look, what this cannot say, and that it is simulated. Of a scenario with no load it is of its one piece of work ("One piece of work shows what holds it, not what holds the factory back.", and what held it), as a run of that scenario says it. The file is that text in one fenced block of plain text |
| `document` | `md` | the [design document](design-document.md) of the whole drawing, its text alone: what the app saves as "text (Markdown)", made on the server at that moment (the day in its second line is the server's, in UTC), with no picture. It tells every scenario of the drawing, eight at the most, each run as the document runs it: its one piece of work, and its load where it has one; no what-if; on a drawing with phases once for every phase. A drawing whose document would take more than 20,000 pieces of work is refused in one sentence that says the count (reckoned from what the drawing sends and tells: what every scenario sends, and the steps of its story, each time the document runs it), and so is one whose scenarios' work grows past that while the document is made (260,000 visits of work to shapes, as the engine counts them); the app's own "Save the design document" still makes it. No option goes with it: an option of a run (`scenario`, `part`, `whatIf`, `lens`, `work`, `beat` or `time`) and any other key that holds a value beside it (a layer, a diagram inside, a movie, an option of a picture) is refused. The door's text writes a mark of a name that is not seen out by its number; the app's own "Save as text" writes the names as they are |
| `recording` | `md`, `mp4`, `gif`, `webm` | as `md`, the recordings that the server keeps of this drawing, as text: a first line that says how many, then a line each, the one made last first, with the name that the server gave the recording, when it was made, its length in seconds to the tenth and its weight; then how many more recordings are kept under other names, where there are any. A recording is told by the name of its drawing: a drawing that was renamed has its earlier recordings under the other name, and two drawings of one name share one list. Where none is kept the text says so in one sentence: that is no refusal. No option goes with the list: any key that holds a value beside it is refused. As `mp4`, `gif` or `webm`, the film of ONE recording: the one that `take` names by its name in the list, else the one made last. "Made last" is by the time that the recording itself says: that time is the word of the page that kept the recording, or of whatever put a file in the folder, and the server checks its form and nothing more. The film of a kept recording takes `take`, `timeout`, `hover`, `pointer`, `canvasTools` and `labels`, and no other option. With `script` in the place of `take`, the film is of no kept recording: it is [a video made by a script](#a-video-made-by-a-script). The film of a kept recording is 1600 × 1000 pixels and shows what the pointer brought up: the highlight, the card with its notes and links, and the moving dots of what it was on. `hover` as `false` leaves these out. Three more options add to the film. Each is `true` or `false`, and off where it is left out. `pointer` draws an arrow where the pointer was, with a ring at each press. `canvasTools` draws the tools of the canvas: the grid of the drawing, the outline and the handles of what was selected, the dots to connect from, and, in the 3D view, the view cube and the frame of the layer in hand. `labels` writes, on a panel at the bottom, the name of the phase that was in hand and the title of a command that was chosen. For example: `{ "format": "gif", "options": { "what": "recording", "pointer": true, "canvasTools": true, "labels": true } }`. Where the recording does not hold what an option that is `true` shows, the film is made without it, and the header `X-Superglass-Said` says so in a second sentence, such as `"options.pointer" is not in the video: no pointer movement was recorded.` Beside any other export each of the four is refused by its name unless it is `false`, as in `"options.pointer" goes with the film of a kept recording alone: leave it out.`, and `labels` is also the option of a 3D model (`glb`) for its text. A `gif` is made of a recording of 60 seconds at the most. It shows the drawing as it was recorded, also what was removed from the drawing since. The answer names the recording that was filmed in the header `X-Superglass-Said`. In our test the server's Chromium wrote the `mp4` on Linux; where a browser cannot, the answer says so. Where the page that films refuses, the answer is its sentence with `404` for a recording that is no longer kept, `409` while the server hands out other recordings (ask again in a moment), `504` for a recording that was not read in time, and `400` for a file that is no recording or a recording of another drawing. Only a server that answers this computer alone lists or films its recordings, to a program and to its own page: any other server answers 403, and so does this one to a page that it does not serve |
| `definition` | `yaml` | the definition file of the drawing: the file that the command "Save the definition as a file" saves in the app, under the same name, which ends `.definition.yaml`. The header `X-Superglass-Said` says how much the file holds and, under "Not in the file:", what of the drawing is not in it, a sentence a line. A drawing with no slot gets no file. No option goes with it |

With a `what` other than the diagram, and for a picture or a video of a run, these say which run: `scenario`
(its id or name; default: the document's first), `part` (`"lead"` or `"load"`), `whatIf` (a what-if's name or
id), `lens` (what the shapes show and what is lit, one of the thirteen of
[the `factory` action](#post-apidiagramsidui); its legend is in the picture), `work` (`"lead"`, a number,
`"slowest"`, `"costliest"`, `"failed"`: the piece of work to trace, or to follow in a picture), and `beat` or
`time` (the step, 0 the first, or the seconds into the run that a picture shows). The five as `md` are written
on the server with no browser (`X-Superglass-Renderer: node`) and named after the scenario: `<diagram> -
<scenario>.md`, `… - results.md`, `… - trace.md`, `… - bottleneck.md`; the factory `<diagram>.md`; the design
document, written the same way, `<diagram> - design document.md`, as the app names its file. Refused with `400`, before any
browser is asked: a `what` that is not in the table, a format that `what` does not have (`The results are
exported as png, mp4 or md, not as svg.`), `md` with no `what`, and a part, a what-if, a lens, a piece of work
or a step the run does not have.

```bash
# The story of a scenario, and the results of its load with a what-if, as text
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/export -H 'Content-Type: application/json' \
  -d '{ "format": "md", "options": { "what": "story", "scenario": "Ticket to merged pull request" } }' -o story.md
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/export -H 'Content-Type: application/json' \
  -d '{ "format": "md", "options": { "what": "results", "scenario": "Ticket to merged pull request", "whatIf": "A second reviewer" } }' -o results.md
# What happened to the slowest piece of work of the load
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/export -H 'Content-Type: application/json' \
  -d '{ "format": "md", "options": { "what": "trace", "scenario": "Ticket to merged pull request", "part": "load", "work": "slowest" } }' -o trace.md
```

`story.md` then holds:

```
# Ticket to merged pull request
One ticket becomes a merged pull request; CI is red once.
One piece of work: Ticket 4711. Starts Monday 09:00 at Ticket.

1. The agent picks the ticket up and writes the change. (Ticket to Coding agent)
2. CI runs on the branch. (Coding agent to CI)
3. CI is red: the change goes back to the agent. (CI to Coding agent)
4. The agent fixes it and CI runs again. (Coding agent to CI)
5. CI is green: a reviewer gets the pull request. (CI to Reviewer)
6. The reviewer approves, and it is merged. (Reviewer to Merged)

How it went: done in 1.2 h, $1.80, one person, once.
```

**Options for exports rendered in the app**

| Option | Default | |
| --- | --- | --- |
| `mode` | `"3d"` | `"2d"` for the flat view from above. With a camera beside it (`view`) the picture is of the 3D view, and the answer says so |
| `view` | the iso view | `iso`, `top`, `front`, `side`, `clearest`, or the name or id of a saved view. `camera` is another name for this option; two that differ are refused (`400`). `clearest` tries the usual view and nine others, always the same, by reckoning alone, and takes the first from which the fewest shapes, names and labels are hidden, crossed or run into each other, and then the fewest shapes partly behind others. In a drawing of 200 shapes and connectors at the most the fewest names too small to read then choose between views that are otherwise equal. The header `X-Superglass-Camera` then says which view it took and the `saveView` that keeps it, and `X-Superglass-Seen-From` names that view in a few words; nothing of the diagram changes. The work of this has a bound: in a very large drawing fewer views are tried, and where the usual one alone passes the bound the picture is taken from there and the header says so. A saved view named `clearest` is that saved view. Under a picture of the whole diagram from the usual or a saved view, that header says how many are hidden there, the first three by name, where `clearest` has fewer. Where every name was asked to lie (`labelMode` `flat`, or `document` in a drawing whose names lie) no plate shows a hidden name, so one that its own shape hides is counted too, `clearest` judges by the same, and the header names `"labels": "billboard"`, which draws those names again where they have room. Both are reckoned for the page that draws the picture (`viewport`), so they are the same for every `width` and `height`. With the flat view asked too, a camera still gives a picture of the 3D view; only a saved view that looks straight down without perspective keeps it flat. |
| `viewport` | `{ "width": 1600, "height": 1000 }` | size of the stage in CSS pixels |
| `theme` | `"dark"` | `"light"`: the app's own theme. The file keeps the colours of the drawing, so it is the same |
| `settle` | until the page has come to rest | By default the picture is taken once everything on the stage has arrived: the label font is read, every text is laid out, the shapes have their pictures and the readable names stand. That is waited for up to 8 seconds, longer on a busy computer. A number: wait that many milliseconds instead, 10,000 at the most. |
| `timeout` | 2 minutes (15 for video) | milliseconds before giving up (`504`), 15 minutes at the most |
| `layerNames` | `true` | `false`: a 3D picture, clip or model, and a flat picture, SVG, PDF or deck with the layers laid apart, has no layer names, and a picture closes in on what is left. The layer sheets stay: `showLayerPlanes` of `setSettings` hides those. How large the names are in 3D is `layerFontSize` of `setSettings` |
| `runNumbers` | `true` | `false`: a picture (with `beat`), a film, slides or the Markdown of a story says only what the drawing says. The times, the waits, the costs, how it went and the usual name of the work are left out: the app works them out or chooses them by itself. The captions, the shapes, the path and the names that were given stay. A load, results, a trace and a bottleneck are the numbers of a run, so they are refused with it (`400`). |
| `layersApart` | as the diagram is set | A flat picture or clip (`mode` `"2d"`), `svg`, `pdf` or `pptx` of the diagram. `true`: each layer is drawn below the one above it. `false`: each where its shapes stand. It is of this one file, and nothing of the diagram changes. One layer alone is drawn where it stands. Any other file is refused with it. |
| `only` | every shape | A picture (`png`, `jpeg`, `webp`) of the diagram: the id or the label of a shape, or a list of them. The picture shows those shapes alone, with the connectors between them, each where it stands in the picture of the whole diagram: the same frame, the same camera, the same layer sheets and layer names. Pictures taken this way with the same size and camera line up shape for shape, so a diagram can be built up step by step. Nothing of the diagram changes. With `framing` `"view"` the picture is the view as the camera has it, with those shapes alone. It does not go with `shapes`, `layer`, a scenario or a movie. The answer says in the header `X-Superglass-Only` how many shapes the picture shows; an answer without that header did not take `only`. |
| `projection` | as the camera has it | `"orthographic"`: a 3D picture or clip of the diagram without perspective, from any camera, with no view saved in the diagram. `"perspective"`: with perspective, also from a saved view that has none. The flat view has none: `"orthographic"` beside it changes nothing. Only a picture or a clip of the diagram takes it, or a PDF or a deck that does not leave out the picture of the view |

An option that changes nothing in the file that was asked, such as `padding` beside a picture
or `view` beside a deck without `includeView`, and a name that is no
option but near one, are said in the header `X-Superglass-Said`, a sentence for each. The command line says them under `Wrote …`, and the MCP tools under the
picture or the file. Of several diagrams a sentence that is the same for all stands once, and any other behind the name of its diagram.

**Pictures** (`png`, `jpeg`, `webp`): `width`, `height` in pixels, or `scale` (a multiple of the viewport,
default 2, so 3200 × 2000); `quality` 0 to 1 (JPEG, WebP); `framing`: `"fit"` (default over the API: the whole
diagram, centred) or `"view"` (exactly what the camera sees). A picture of one `layer` that has the names of the layers
is fitted to that layer with its name. However small the picture is, each of its lines is at least one pixel wide, and dashes stay apart.
A flat picture may stand a name beside its shape so that it can be read; a connector that ends below that name then goes on to the shape in this picture.

**A large diagram in 3D.** The whole of a wide diagram in the 3D view leaves its names only a few pixels tall at
the default size (about 5 px for a diagram 2,800 units wide). Three things make it readable: `"mode": "2d"`, the
overview that reads well at the same size; `layer` or `shapes`, which close in on a part; and a larger
`viewport` (`{ "width": 3200, "height": 2000 }` doubles the size of everything in the picture).
Where the words of connectors come out under 8 px high in a picture of the whole diagram or of a layer, from whatever camera it was asked, the header `X-Superglass-Said`
says how high they are and a larger picture that makes them 11 px, or readable where 11 px would take more than 4096 px: `The words of 9 connectors are too small to read in this
picture (about 5 px high): a picture of 3600 x 2300 px makes them 11 px.` Only where no picture is large enough does it name the operation for a larger text: `{ "op": "setSettings", "connectorFontSize": 31 } makes them 11 px and changes the drawing: labels
may then need more room.` Where the text would have to grow to more than three times its size it names a picture in parts instead. Where names of shapes are too small as well, one step is named for both: `The names of all 9 shapes are
too small to read in this picture (about 6 px high), and so are the words of 8 connectors: a picture of 1700 x 1000 px makes both readable.` From a camera under 26 degrees over the ground it names a larger picture from the same camera where no shape stands before another or before
words; else the camera `clearest` with the size that works there: `take it with the camera "clearest" at 1600 x 1000 px, where the least is hidden.` Where a picture is so small that names are under 8 px high on their plates too, flat or in 3D, one sentence counts
the names that cannot be read, in a close-up those of its own shapes: `The names of 28 of the 30 shapes
are too small to read in this picture (about 7 px high): a picture of 1600 x 1000 px makes them 11 px.` Where only some names
stay small in a flat picture of the whole diagram or of a layer, the sentence counts those and names the first three: `The names of 16 of the
120 shapes are too small to read in this picture (about 5 px high): "Stock", "Till", "Oven" and 13 more. Take the picture in
parts ("options.shapes" or "options.layer").` A picture that shows one layer alone is taken in parts by its shapes: `("options.shapes", some at a time)`. A name that is drawn again beside its shape can be read and is not counted. Where every small
name is drawn again, nothing is said of names. In a larger 3D picture the names of shapes are said in the same way as the words of connectors, before those: `The names of 4 shapes are too small
to read in this picture (about 5 px high): "Stock", "Till", "Oven" and 1 more. A picture of 3600 x 2300 px makes
them 11 px.` That size is for the names that can be read in it. Where a shape stands before a tenth or more of the letters of
such a name, the sentence says so, and it says so of a larger picture too: `The names of 2 shapes are partly hidden in this
picture by the shapes before them: "Till", "Oven". The camera "clearest" shows them whole.` That camera is named only where it
was found to show each of them at this size; else the sentence asks for more room between the shapes. A name that a plate shows can be read and is not among them, and a hidden name is counted with the hidden ones.
A name that stands over its shape and faces the camera counts as one that lies does. A picture of the whole diagram from under 26
degrees over the ground (`front`, `side` or a saved view) does not say which names are hidden: it says that names are not judged from so low a view, and names `clearest` unless a sentence on small letters says what to take. Names too small to read are counted there too.
The titles of zones and the names of layers that are under 8 px high or left out of a 3D picture of the whole diagram or of a layer are told in the same sentence, and the step is for all of them:
`The names of 4 shapes are too small to read in this picture (about 5 px high): "Stock", "Till", "Oven" and 1 more. The title of 1 zone ("Yard") and the names of 2 layers ("Cellar", "Upstairs") cannot be read either. A picture of
3600 x 2300 px makes them all readable.` Alone they have a sentence of their own: `The title of 1 zone cannot be read in this picture: "Yard". A picture of 2400 x 1500 px makes it 11 px.` A name that is left out is asked of a picture
in parts. Where the names of shapes are counted without being named, the titles of zones are in that count.
A 3D picture that closes in on some shapes (`shapes`) says where one of them, or another shape, stands before the title of their zone:
`The title of 1 zone is hidden in this picture by the shapes before it: "Payments team". "options.labelMode": "billboard" shows it.`
The title lies as the drawing has it; the option is named only where the title is reckoned to be whole with it.

**Video** (`mp4`, `webm`, `gif`): `width`, `height` (default 1920 × 1080), `fps`, `duration` (seconds),
`quality` (`medium`, `high`, `very-high`), `motion` (what moves: see `VideoMotion` in `src/export/video.ts`).

**SVG**: `embedFont` (default true: the label font travels inside the file, and of the font of a brand the letters that
are used), `padding` (units around the drawing, default 40), `scale`.

**Words in the monospace font** (`style.font`) are exported in it. A picture shows them as the stage draws
them. An SVG names the font with the system's monospace fonts behind it and gives every line its width, so the
columns hold on a machine that lacks the font; the file carries no monospace font, with `embedFont` too. A PDF
draws such words as a sharp picture, so they cannot be selected or searched there. A deck sets them in Courier
New, as text that can be edited. A 3D model paints them in the font on the picture of each label, every line as
wide as its characters, and its file carries no font. A connector's label uses the
font when the drawing's file says `"font": "mono"` in the connector's `style`, which `connect`, `updateConnector` and `updateWhere` set by `font`. The
stage and a picture show it; an SVG, a PDF, a deck and a 3D model draw it as they draw such words of a shape.

**PowerPoint and PDF**: `perLayer` (default true: a slide or page per layer), `includeSubDiagrams` (default
true: a section for each diagram inside a shape), `title` (PowerPoint), `slideTitles` (PowerPoint: default
true; `false` leaves out the title slide and the title on each slide, and does not go with `includeView`),
`fontFace` (PowerPoint: the font of all
text, default the font of the brand that the drawing wears, or `Arial Narrow`; a name such as `Calibri` or
`Segoe UI`, of up to 64 letters, digits, blanks, hyphens, underscores and full stops), `pageSize` (PDF: `slide` default, `a4`, `letter`), `includeView` (open
with a picture of the 3D view: PowerPoint default false, and true makes it render in the app; PDF default
true). The slides are laid out for Arial Narrow: a wider font may take more lines for a name.

**3D model** (`glb`): `sheets`, `labels`, `base` (booleans). Its lines may take 4,000,000 triangles at the
most: a drawing whose lines would take more is not written (see the bounds above).

```bash
# A 1920 × 1080 picture from a saved view
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/export -H 'Content-Type: application/json' \
  -d '{ "format": "png", "options": { "view": "Overview", "width": 1920, "height": 1080 } }' -o checkout.png

# The flat 2D drawing, on a transparent background
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/export -H 'Content-Type: application/json' \
  -d '{ "format": "png", "options": { "mode": "2d", "background": "transparent" } }' -o checkout-2d.png

# Four seconds of data flow as a GIF
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/export -H 'Content-Type: application/json' \
  -d '{ "format": "gif", "options": { "duration": 4, "width": 960, "height": 540 } }' -o checkout.gif
```

### A video made by a script

A program can make a video of a drawing with nobody at the screen and no tab open. It sends a script, a list
of timed steps, with the export of a recording:

```json
{ "format": "mp4", "options": { "what": "recording", "script": [
  { "at": 0, "actions": [{ "type": "view", "mode": "3d", "preset": "iso", "fit": "all" }] },
  { "at": 2, "actions": [{ "type": "focusLayers", "layers": ["kitchen"] }] },
  { "at": 4, "actions": [{ "type": "showOnly", "shapes": ["oven", "rack"] }, { "type": "view", "fit": ["oven", "rack"] }] },
  { "at": 6, "actions": [{ "type": "showAll" }, { "type": "focusLayers", "layers": [] }, { "type": "view", "mode": "2d" }] }
] } }
```

Sent to `POST /api/diagrams/bakery-orders/export`, this makes a video of 7 seconds. It starts with the whole
drawing in 3D. At second 2 it puts the layer `kitchen` in focus, at second 4 it shows two shapes alone, and at
second 6 it shows everything again, in the flat view. The answer is the video, as `mp4`, `webm` or `gif`. Its
header `X-Superglass-Said` says what was made:

```
The film is of a recording that this script made: 7.0 s, 4 steps. It is not kept.
```

The header travels percent-encoded (`The%20film%20is…`). Decode it before you read it, in JavaScript with
`decodeURIComponent`.

**A script** is a list of one step or more. **A step** holds `at` and `actions`, and nothing else. `at` is
the second of the video at which the step happens: 0 or more, and never earlier than the step before.
`actions` is a list of one view command or more. A step is held to the nearest picture, and the script counts
30 pictures a second. Steps that fall on the same picture are done together, in the order of the list. The
steps at second 0 are done before the first picture. A later step shows from the picture after its own.

**Six kinds of view command** go in a step: `view`, `showOnly`, `showAll`, `focusLayers`, `openDiagram` and
`closeDiagram`. Write each as [POST /api/diagrams/:id/ui](#post-apidiagramsidui) takes it. `openDiagram` goes
into the diagram inside a shape and `closeDiagram` comes back out, each as a cut. The steps after a step that
goes in are about the diagram inside, until a step comes back out. In a script `openDiagram` takes no `tab`,
and `focusLayers` takes no `cut`: hide the layers above with `hide`.
Every other kind of view command is refused. So is a step with `ops`: a script takes no batches of operations.

**Beside `script`** the options take `duration`, `viewport` and `timeout`. Every other option is refused by
its name. `duration` is the length of the video in seconds. Without it the video ends one second after the
last step. With it, the last step must come before the last picture, or it would never show. `viewport` is
the size of the video, told below. `script` never goes together with `take`.

**The bounds of one request**

| A script may hold | At the most |
| --- | --- |
| Length of the video | 120 seconds, 60 seconds as a gif |
| Steps | 120 steps |
| View commands | 600 view commands in all, 50 view commands in one step |
| Size | 2 MB of text |
| Lists and objects inside one another | 8 deep, the script itself counted |
| Shapes and layers that its view commands show, frame and put in focus | 250,000 shapes and layers in all |
| Names that are looked up | 2,000,000 labels read. A name that is not an id is held against every shape, or every layer, so name shapes and layers by their ids |
| Going into a diagram | 100 times in all. Every `openDiagram` counts, also one into a diagram that the script was in before |
| Wait after a step | 8 seconds for the picture to come to rest |
| Time for the whole export | 15 minutes, as for every export that a browser makes |

The server makes one such export at a time: the next one waits.

**What the video never shows, and what a script never does**

- Every change is a cut: the camera does not fly and shapes do not slide.
- There is no pointer and no data flow.
- No step goes into the diagram inside a shape.
- The drawing is not changed: the saved file keeps its bytes and its revision.
- No recording is kept.
- A person who has the drawing open sees nothing happen.

**The size of the video.** Without `viewport` the video is 1600 × 1000 pixels. For a slide, send
`"viewport": { "width": 1920, "height": 1080 }` beside the script: the video is then 1920 × 1080 pixels and
fills a 16:9 slide with no bars. `viewport` holds `width` and `height`, each a number of pixels, and nothing
else. A side below 200 counts as 200 and a side above 4096 as 4096, a fraction is rounded, and a side that is
left out stays at 1600 or 1000. The video has the shape that `viewport` asks, with two limits. Its sides are
always even: 801 × 601 gives 800 × 600. And it is never more than 1920 pixels on a side: 4096 × 2304 gives
1920 × 1080. `width` and `height` beside the script are not the size of the video, and are refused. The video
is drawn on the background of the drawing.

**When a script is refused**, no video is made and the answer is one sentence, in `error`. A step and a view
command are named by their numbers, from 0.

| Status | When | The answer |
| --- | --- | --- |
| `400` | a step holds a kind of view command that a script does not take | `steps[0]: actions[0] (toast): a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram, and no other kind.` |
| `400` | `script` and `take` are sent together | `A film is of a kept recording ("options.take") or of a script ("options.script"): leave one of the two out.` |
| `400` | another option stands beside the script, here `mode` | `A film of a script shows what its steps do: leave "options.mode" out.` |
| `400` | `width` or `height` stands beside the script, here `width` | `A film of a script shows what its steps do: leave "options.width" out, and send the size of the video as "options.viewport" with "width" and "height".` |
| `400` | `viewport` is not an object, holds another key than `width` and `height`, or has a side that is not a number | `"options.viewport" beside a script holds "width" and "height", each a number of pixels, and nothing else.` |
| `400` | the script is sent without `"what": "recording"` | `A script ("options.script") goes with the export of a recording: send "what": "recording" in "options" with it, or leave the script out.` |
| `400` | the script is too large | `A script is 2 MB of text at the most.` |
| `400` | the export is made with no server, as the command line does with `--dir` when no server runs | `Recordings are kept by a Superglass server in the folder of its workspace, and this export was made with no server. Start one with "superglass serve --dir <folder> --background" and ask it.` |
| `403` | the server answers other computers | `Recordings are kept only by a Superglass server that answers this computer alone, for a request from this computer.` |
| `403` | the request comes from a page on this computer that the server does not serve | `Recordings are kept, listed, read and forgotten only by the Superglass app that this server serves.` |
| `503` | the server cannot start a browser, or the app is not built | the sentence that every export of a picture or a video gets there |
| `504` | the picture did not come to rest in time after a step | `steps[0]: the stage did not come to rest within 8 seconds, so no film was made.` |

The row of an export with no server and the two rows of `403` are answered before the script is looked at.
The `503` comes after the script was read, so a script that does not read is answered `400` there too.

---

## Extensions

An extension adds to the app itself (`GET /api/extensions` lists the kinds this build reads): data that the app
reads, never a program, kept by the server in the workspace's folder `extensions/` under a name it makes from the checked id.
[extensions.md](extensions.md) says what one is and holds each kind's contract. The functions over these routes,
and every sentence the command line and the MCP server say of an answer, are in `src/api/extensions.ts`.

Who asks is the label of the request (`X-Superglass-Client`): `mcp` is an agent, anything else a person. **What is
sent is kept as offered** until a person adds it; the label `mcp` cannot accept. This is a rule for the app's own
agent and for an agent on the MCP server, not a fence: the label is a header the caller writes.

| Route | Does | Refuses |
| --- | --- | --- |
| `GET /api/extensions` | `{ "kinds": [{ "id", "name", "plural", "contract", "about", "ask" }], "builtIn": [{ "kind", "id", "name" }], "extensions": [{ "id", "kind", "name", "about", "by", "made", "changed", "accepted", "on", "canPutBack", "canPutNewer", "mark" }], "takenOut": [{ "id", "kind", "name", "accepted" }] }`; a file that did not pass the door has `kind: null` and its first fault under `fault`; an id that has more than one file is listed the same way, with a fault that names its files; `canPutBack` and `canPutNewer` say whether `undo` and `redo` have a state to bring; `mark` moves with everything that is kept under the id (a tab holds a state for as long as its row says the same mark); `takenOut` is what was taken out and can be put back, ten at the most, the ones that went last, in the order they went | |
| `GET /api/extensions?whole=x-a,x-b` | the same list and, beside it, `"whole": { "x-a": <the extension as kept>, ... }` for each named id that is on the shelf and read, so that the list and those extensions are of one moment (the app's tab reads what is new to it this way). An id that is not there is simply not in `whole` | |
| `GET /api/extensions/:id` | the extension as it is kept: what was sent, the stamps `by`, `made`, `changed`, `accepted` and `on`, and, where its kind asked for something to be kept for good, `remembered` (a view asks for nothing). `remembered` is the server's: it is never taken from a caller and is no part of an extension's size | `404` `There is no extension "x-cost". Extensions: x-costs.` |
| `PUT /api/extensions/:id` | body: the extension itself (`{ "format", "version", "id", "kind", "contract", "name", "about", "content" }`). A new id is kept as offered; an id that is there is changed and keeps `accepted` and `on`. Answers `{ "ok": true, "id", "what": "offered" \| "changed" \| "accepted", "extension", "notes" }` | `422` with `problems`, every fault a sentence (12 at most, then "and {n} more."), also where the body's `id` is not the address's; `409` at 40 extensions, and for an id whose file in the folder does not pass the door (mend or remove the file first); `413` with `problems` over the kind's size |
| `PUT /api/extensions/:id?accept=1` | adds it at once, as a person's (the app's "Add from a file", `superglass extension add --accept`) | `403` for the label `mcp`: `Only the person adds an extension to their app: the card in the app has the button.` |
| `PUT /api/extensions/:id?try=1[&diagram=<id>]` | keeps nothing: `{ "ok": true, "id", "says", "shows"?, "notes" }`, `says` being the sentence of the card that asks and `shows`, with a diagram, what the extension would show on that diagram's run, as lines of text | `422` as above; `404` for a diagram that is not there |
| `POST /api/extensions/:id/state` | `{ "on": true \| false }` switches it; `{ "accepted": true }` adds what was offered | `404`; `403` for the label `mcp` with `accepted` |
| `DELETE /api/extensions/:id` | takes it out; it can be put back | `404` |
| `POST /api/extensions/:id/undo` | puts back what was there before the last change, switch or removal: a state each time, as far as states are kept (10 of a view, 3 of an icon set). `what` is `back`, or `offered` for what is not added now | `409` `Nothing to put back for "x-costs".` |
| `POST /api/extensions/:id/redo` | brings back what the last `undo` replaced, a state each time, until a new change (a put, a switch and a taking out empty what is ahead). `what` is `newer`, or `offered` | `409` `Nothing newer to bring back for "x-costs".` |

A change of an extension is refused with `409`, and nothing is changed, where what stood before cannot be kept.

After each change these routes make, every event stream sends `event: extensions` with `{ "id", "kind", "what",
"by", "from" }`: `what` is `offered`, `changed`, `accepted`, `on`, `off`, `removed`, `back` or `newer`, `by` is `agent` or
`person`, and `from` is the label of the request, by which a tab tells its own echo.

**A view that was added is named by its id** wherever a view is named: the `factory` action takes `"view":
"x-costs"` beside the seven, and a tab that is in such a view reports it as `factoryView`. The server takes the
action while that view is added and on. Otherwise it answers `400`: `The view "Costs" is offered and not added
yet: the person adds it with the button on its card.` for an offer, `The view "Costs" is switched off:
set_extension or "superglass extension on x-costs" switches it on, and so does File, Extensions in the app.` for one
that is switched off, and for anything else `There is no view "x-nothing" in this app. Views: build, story,
simulate, observe, bottleneck, movie, phases; added: x-costs ("Costs").`

## Packs

A pack is a folder in `packs/` of the workspace, one that a person copies in or installs with
`superglass pack install` ([cli.md](cli.md)): pictures to place as shapes, and shapes written as small files.
A pack that is installed with that command can also bring views and rules, which it adds after a question of
its own, and "Install packs from GitHub" adds them where a person ticks that; a pack that is copied in adds none ([extensions.md](extensions.md), "Views and rules in a pack").
It is data, never a program: nothing of a pack is run. The server reads packs, and writes one only for
`POST /api/pack-install` ([below](#what-an-install-from-github-would-do)). An install writes each picture
as Superglass writes pictures out, or leaves it out ([cli.md](cli.md), `superglass pack install`). The folder
is looked at again at every question, so a pack is there at the next one after the copy, with no restart.
`examples/packs/hello/` is a pack to copy, and the copy is all there is to do. A new workspace has no folder
`packs/`: make it for the first copy. Until then `left` of the list says so.
In the app, "My shapes" in the Insert menu shows the pictures of each pack.
**Settings**, Ctrl+Comma (Cmd+Comma on a Mac), under **Packs**, lists what is installed: the icon sets and packs that come with
Superglass, your packs (one that was installed from an address says under its name the repository, the
folder, the commit and the day, and ends with "Update…", which opens "Install packs from GitHub" with that address
in its field), and the icon sets you added ([extensions.md](extensions.md), "An icon set"). Each group
shows its folder, with a button that copies the path, and the tab says how to add more. "Install from an
address…" there takes the address of a repository on GitHub, or of a folder of packs in one, shows what
would be installed and installs the packs you tick. In the list of commands, Ctrl+K (Cmd+K on a Mac), type "packs".

- **With the small file `superglass-pack.json`** a pack says what it is: `{ "format": "superglass-pack", "version": 1,
  "name": "Hello pack", "about": "…", "release": "1.0.0", "brings": { "icons": { "contract": 1 } } }`. Its
  pictures are the `.svg` files of its folder `icons/`, and a picture's name is its file's without `.svg`. The
  file holds no path and no id: **the folder's name is the pack's id**. `name` (40 characters), `about` (120) and
  `release` (20) are one line each and may be left out; `brings` may not. A longer `name` or `about` is cut,
  and a cut `about` ends with `…`. Characters that draw nothing are left out of both before they are
  measured; a joiner between two letters or between the pictures of one emoji stays. A pack may also say `use`, when to
  use it (160), and `together`, how its shapes go together (240): one line each. The packs that come with
  Superglass show them on their pages (`builtin/README.md`, "The packs"); of a pack in a workspace they are
  read and not shown. A pack may also say `author` (60) and `license` (40, a word such as `MIT`), one line each,
  and `samples`: up to six ids of its own shapes, which `superglass pack check` prints as its samples.
  Superglass checks none of the three: it prints them as what the pack says. If one has the wrong type it is
  ignored, the card says so, and the pack is still taken.
  `superglass pack check <folder>` prints all of this as the pack's card ([cli.md](cli.md)). A pack is not
  taken, and its row says why, when its folder has a name that Windows keeps for a device (`aux`, `con`, `nul`,
  `prn`, `com1`, `lpt1` and the like, also with an ending such as `aux.txt`) or when its name is Superglass, in
  any capitals and with or without blanks or signs between the letters. A pack that brings no shape and no
  picture is not taken either. A small file that is still named
  with the app's earlier name ([changelog.md](changelog.md) gives that file name) is read the same way. If a
  pack has both files, `superglass-pack.json` is the one that is read.
- **Shapes** are the `.json` files of the folder `shapes/` of a pack whose small file says `"brings": { "shapes":
  { "contract": 1 } }`: one file a shape, and the file's name without `.json` is the shape's id (lower-case
  letters, digits and hyphens). `builtin/README.md`, "A pack of shapes", says what a file may hold, key by key.
  A `.svg` file of the same name beside it is that shape's own picture. The server reads each file with the
  app's own reader of a shape's file before it counts it, and says in `left` each one it leaves, and why: a file
  that is not JSON or that the reader refuses (`"shapes/odd.json" was left: "kind" must be one of the outlines (…);
  it is "blob".`) and a shape whose size or `order` is past what a drawing holds a shape to (`"size.width" must be a
  number from 1 to 100,000; it is 1e+308.`; a height is above 0 and an `order` goes from 0). A property the
  reader does not know (`id`, `shipped`, `aws`, …) is passed over with a note, and the
  shape is taken. A file's own words stand in quotation marks, its name too, 40 characters of each, and a
  mark of quotation inside them, of any kind, is said as an apostrophe: no word of a file reads as a sentence of the server's.
  The app lays a pack's shapes in its list of commands, behind its own rows, each as `Router · Hello pack`:
  the shape's own name and its pack's. Where two packs have the same name, each adds its folder:
  `Router · Hello pack (hello-2)`. The app reads each file again with the same reader before it lays one, and
  draws a shape's own picture only as its reader of SVG rebuilt it. In a drawing such a shape is kept under
  `x-<folder>.<file>` (`x-hello.router`): the pack's folder's name, one dot, the file's name, which is no id of
  the app's own and no path. So a folder that brings shapes needs a name of lower-case letters, digits and
  hyphens, 30 at the most; under any other name its shapes are left, with `The shapes of this pack were left: a
  drawing keeps a shape under its pack's folder's name, and this folder's name is not one of lower-case letters,
  digits and hyphens, 30 at the most.`, and its icons are taken. A folder and a shape's file may have a
  name that Superglass uses itself (`kiro`, `agent.json`): both are read like any other, and replace nothing of
  the app's. A name in an operation (`"concept": "Database"`) always means the app's own shape. A drawing keeps
  a pack's shape, its look and its id while the pack is away, and runs it as a plain shape until the pack is
  back. The operations of this API, the command line and an agent place a pack's shape by that id
  (`"concept": "x-hello.router"`) while the pack is read in the workspace: with its own picture where
  `addShape` places it and the picture is written in the artwork format, else as its outline, which the answer
  says. Read the id on the page
  of the pack (`superglass catalogue --pack <folder>`, or `get_catalogue` with `pack`). An id that cannot be placed
  is refused, and the answer says how its pack stands. Where a pack with shapes is installed, the refusal of a
  name that the catalogue does not hold says where those ids are listed.
- **A folder of `.svg` files with no small file** is taken as a pack of icons under its folder's name: its
  pictures are the `.svg` files of the folder itself, and its `about` is `no superglass-pack.json: taken as a folder
  of icons`.
- **An icon set.** A pack can also bring one icon set: `"brings": { "iconSet": { "contract": 1 } }`, with the
  set's files in its folder `iconSet/`: `<concept id>.svg`, a picture for a concept, and `grammar.json`, the
  set's grammar. A picture's name may end in `.SVG`: an install writes it as `.svg`. A set has pictures, a
  grammar, or both. They say what an icon set that you add as an extension
  says in one file ([extensions.md](extensions.md), "An icon set"), and they pass the same check, but for
  one thing: a picture in a pack may hold a short word. Write it as a `<text>` element that says `x`, `y`,
  `font-size`, a hex `fill`, `text-anchor`, `font-weight`, `data-role` or `data-raise` and nothing else:
  plain letters on one line, 40 at the most and 200 in a picture. Superglass keeps the word as the outlines
  of its letters in its own monospace font, not as text, and the card of the pack says so. A word that it
  cannot keep whole leaves the picture out, and the set with it, in a line that says why. The picture of a shape
  and a picture in `icons/` may hold such a word too, in no group; there a word that cannot be kept leaves that
  one picture out of an install, and a pack that you copied by hand is drawn without it.
  `superglass pack check <folder>` reads the set. Its card then says `Brings 2 shapes, 3 pictures and an icon
  set.` and what the set holds: `Icon set: 12 pictures of its own, 342 from its grammar.` A pack with an icon
  set and nothing else is a pack.
  `examples/packs/chalk/` is such a pack to copy.
  A set is taken whole or left out, and the rest of the pack is taken either way. It is left out, with a line
  `Left out: The icon set of this pack was left: …` that says why, when: the pack's folder is not named in
  lower-case letters, digits and hyphens, 30 at the most; the pack goes by the name of an icon set that comes
  with Superglass, or by `Classic shapes`; `iconSet/` holds a link, a folder, or a file that is not
  `<concept id>.svg` or `grammar.json`; it holds more files than a set can have, a picture of more than
  200,000 bytes or a `grammar.json` of more than 8,000; or the check of an icon set finds a fault (the first
  12 follow, a line each: `Left out: Icon set: …`). A picture of a set is not redrawn as a picture in `icons/`
  is: it must be written in the artwork format. In `brings.iconSet`, `order` and `lines` are for the sets that
  come with Superglass: in your pack they are left out with a note.
  `superglass pack install` and "Install packs from GitHub" install the set with the pack, after the one
  question, and write its files as Superglass writes them out. The card names the set and says `It changes no drawing until you choose it.` A set that is
  left out is not written, the card says why, and the rest of the pack is installed. A set is also left out
  when File, Extensions already keeps an icon set under the id `x-<folder>`: two icon sets cannot share an
  id. A pack that a Superglass before this one installed has no `iconSet/`, and its row says so: install it
  again with `--replace`, or with "Update…" on its row in Settings, under Packs, where the pack came from an
  address. A pack that you copy into `packs/` yourself keeps its `iconSet/`, and the list
  of packs reads it.
  The app lists the set wherever an icon set is chosen (the Library, the Design tab, the View menu, the list
  of commands), as the pack's name with its folder: `Harbour (pack harbour)`. A drawing changes only when a
  person chooses the set or an operation sets it: `{ "op": "setSettings", "shapeTheme": "x-harbour" }` for
  the pack in `packs/harbour`, while that pack is installed. The drawing then names the set `x-<folder>`.
- **Older and newer.** A kind in `brings` that this build does not read (it reads `icons`, `shapes`, `iconSet`
  and `extensions`), or one written for a later contract, is left and said in `left`, and the rest is taken.
  `views` and `rules` are left with one sentence for both, said once: `Views and rules go into the pack's folder
  "extensions": put "extensions": { "contract": 1 } under "brings" in place of "views" and "rules".` A `version`
  above 1 leaves the whole pack: `Update Superglass to take it.` A property this build does not know is passed
  over with a note.
- **What a pack may never do.** Name a file outside its folder: the server lists the folder itself and takes
  plain files only. A link is never followed (not `packs`, a pack's folder, its `icons`, a picture or the small
  file) and a folder inside is passed over: each is said, but for a folder beside the small file. A name that
  begins with a dot (`.DS_Store`) is passed over without a word, and so is a file laid straight into `packs/`
  that is no picture. `.svg` files laid there loose are never read, a pack being a folder: the listing counts
  them in its own `left`. Be large: 20 packs are read in a workspace
  (the folders after them, 20 at the most, are listed with why they are not read), 2,000 pictures a pack, 80
  characters a picture's name, a shape's id and a pack's folder's, 200,000 bytes a picture, 16 MB of pictures a pack, 200
  shapes a pack, 8,000 bytes a shape's file, 20,000 bytes the small file. What is over a bound is left and counted in a sentence of `left`; a folder's name of
  more than 80 characters, a small file over its bound and a pack past the 20 are said in that pack's `faults`.
  A sentence is 1,000 characters at the most: a file with more faults than that holds is said in a sentence that
  is cut there and ends in `…`.
  And 10,000 names of one folder are looked at: a folder of pictures that holds more says so, `packs/` itself
  says so in the listing's `left`, and what is past them is not read.
- **A picture is a stranger's text.** It leaves the server inside JSON, with `X-Content-Type-Options: nosniff`
  and `Cross-Origin-Resource-Policy: same-origin`, never as a file a browser would open or hand to another
  site's page. Whatever shows a pack hands that text to the app's own reader of SVG
  (`importSvgArtwork`, `src/art/importSvg.ts`, on the reader in `src/art/readSvg.ts`), which rebuilds a picture
  from its numbers and colours, so a script or a link in an SVG never reaches the page. The server does not say
  whether a picture draws. A shape's file leaves the same way, as the text the server read, and so does a
  shape's own picture, to a request that asks for it with `svg=1`: the app asks when a person picks the shape,
  and not before.

How the app knows: a server that has these routes marks the page it serves (`<meta name="superglass-packs"
content="1">`); without the mark the app asks nothing.

| Route | Does | Refuses |
| --- | --- | --- |
| `GET /api/packs` | `{ "folder", "shipped", "extensions", "packs": [{ "id", "name", "about", "release", "from", "mark", "icons": [name], "shapes": [id], "iconSet": sentence, "iconSetWords": sentence, "left": [sentence], "faults": [sentence] }], "left": [sentence], "unread": sentence or null }`, in the order of the folders' names. `iconSet` is one sentence of what the pack's icon set holds; it is there only for a pack whose icon set was taken. `iconSetWords` is one sentence of what became of the words in the set's pictures; it is there only where a picture of the set holds a word, so a pack that an install wrote has none: an install writes the pictures without words. `folder` is the full path of `packs/`, whether it is there or not (the server makes it when it starts, and leaves whatever stands under that name). `shipped` is the full path of the folder that holds the packs and icon sets the app comes with, or `null` where this installation has no such folder. `extensions` is the full path of the workspace's `extensions/`, whether it is there or not: what a person adds in File, Extensions is kept there. The listing's own `left` says what of `packs/` itself is no pack: `3 pictures lie loose in "packs". Put them in a folder of their own: the folder's name is the pack's name.`; more than 10,000 names. `unread` is `null`, or says why no pack is read and what to do: `"packs" of this workspace is a link, not a folder of its own: no pack is read. Give it another name or take it away, then start Superglass again: it makes the folder.` (or `a file`), or `"packs" of this workspace cannot be listed: no pack is read. Give yourself the right to read that folder, then open this list again.` `from` is `null` for a pack that was copied in or installed from a folder; for a pack installed from a GitHub address it is `{ "host", "owner", "repo", "folder", "asked", "commit", "at" }`: the repository, the folder in it (`""` for a pack that came from a whole repository), the branch, tag or commit named after `@` (or `null`; the commit for a pack that the app's own page installed), the full commit and the time of the install, for as long as the pack's files are the ones that were installed. `mark` moves when a file of the pack changes. `shapes` names the shapes that were read and taken. `left` says what was left and why (a pack's folder that cannot be listed says so there); a pack with a sentence in `faults` brings nothing. Each list holds 12 sentences, then `and {n} more.`; a sentence holds 1,000 characters, and one that was cut ends in `…` | `403` for a page that is not this server's own (below) |
| `GET /api/packs/:id/icons?name=A&name=B` | `{ "icons": [{ "name", "svg" }] }`: the text of the pictures asked for, each once, in the order asked. A name is looked up in the pack's own list and is never part of a path: one that is not of the list is simply not in the answer | `400` for more than 24 names: `One request hands 24 pictures at the most, and this one names 25: ask for the rest in a request of its own.`; `404` `There is no pack "nope" in the folder "packs" of this workspace.` |
| `GET /api/packs/:id/shapes?name=A&name=B` | `{ "shapes": [{ "id", "text", "picture" }] }`: the shapes asked for, each once, in the order asked. `text` is the shape's file as the server read it, `picture` whether the shape has a picture of its own. The picture's text is handed, and its file read, only with `&svg=1`: `svg` is then that text, or `null` where the file cannot be read. Without it a shape with a picture has no `svg`; a shape with none says `"svg": null` either way. An id is looked up in the pack's own list and is never part of a path: one that is not of the list is simply not in the answer | `400` for more than 24 names: `One request hands 24 shapes at the most, and this one names 25: ask for the rest in a request of its own.`; `404` for a pack that is not there, as above |
| `GET /api/packs/:id/iconSet` | `{ "iconSet": { "grammar": text or null, "pictures": [{ "name", "svg" }] } }`: the pack's icon set, for a set that passed its check, as Superglass writes it out: no comment and nothing else of a file that the artwork format has no place for. `grammar` is the grammar as JSON text with every field, or `null` where the set has none; a picture's `name` is the id of its concept. `"iconSet": null` for a pack that brings no icon set, or whose set was left out | `404` for a pack that is not there, as above |
| `GET /api/packs/:id/page` | `{ "card", "shapes": [{ "id", "name", "hint", "picture", "order" }] }`: what the page of one pack is made of. `card` is the pack's card as `superglass pack check --json` prints it: its name, sentence and release, what it says of its author, its license, when to use it and how its shapes go together, how many shapes and pictures it brings, and what was left out. `shapes` are the shapes that were taken, 200 at the most, each with its name, what it is for and whether it has a picture of its own. No text of a picture is in the answer. Of a pack that is not read, `card.faults` says why and `shapes` is empty. Your agent's `get_catalogue` reads this for the page of an installed pack | `404` for an id that is no pack of the listing; the `403` and the `405` of the list |

The five routes only read: `POST`, `PUT`, `PATCH`, `DELETE` and `HEAD` are a `405` (`OPTIONS` is answered by the
server's gate, as at every address), nothing is written by them and no program is started.

They answer programs on this computer and the app this server serves, also through a development server that
passes `/api` on. Their answers name a folder of your home, so any other page (another site's, or one of
another local port) gets a `403` before the folder is looked at. A page of this computer is told: `The packs
of a workspace are told to programs on this computer and to the Superglass app this server serves, not to other
web pages.` That holds where the browser says which page asks, as every browser since 2023 does. An older one's
request for a picture or a frame is answered as a program's, and the browser keeps the answer from that page:
every answer that the five routes make, a refusal too, carries `X-Content-Type-Options: nosniff` and
`Cross-Origin-Resource-Policy: same-origin` (what the server refuses before a route is reached looks at no
pack), so such a page cannot tell a pack that is there from one that is not.

### What an install from GitHub would do

`POST /api/pack-install` takes two requests, each 8 KB at the most. The first says what an install would do.
The second installs packs that the first one showed.

**The first request** is `{ "address": "owner/repo/folder" }` and no other field. The
address is the text that `superglass pack install` takes for one folder on GitHub or for a whole repository
([cli.md](cli.md)): `owner/repo/folder` or `owner/repo`, with `@` and a branch, a tag or a commit after it
where one is meant, or the address that GitHub shows for it. The server reads the address as the command
does, downloads the zip file of the repository once ([SECURITY.md](../SECURITY.md), "Packs from GitHub"),
looks at the folder or at the packs of the whole repository in memory and answers what an install would do. It writes nothing. For the second request it keeps in memory
the commit and what it said of each pack: 8 answers at the most, each for 10 minutes.

- `200 { "from", "folder", "commit", "into", "said", "notLookedAt", "packs", "word" }`. `from` is the repository as
  the command prints it (`github.com/owner/repo`, with `@` and the branch, the tag or the commit where the
  address names one), `folder` the folder that the address names (`""` for a whole repository, whose packs
  stand in `packs` by name), `commit` the commit of the zip file with
  all its 40 digits, and `into` the full path of `packs/` of the workspace. `said` holds a sentence for each
  thing the server has to say beside the packs, and `notLookedAt` counts the folders that it did not look
  at. Each of `packs` is the card of a pack as `superglass pack install --json` prints it (`id`, `name`,
  `about`, `release`, `shapes` and `icons` as counts, `samples`, `left`, `notes`, `faults`, `iconSet` with
  what its icon set holds where an install writes one, `iconSetWords` with what became of the words in the
  set's pictures where one holds a word, `picturesWords` with the same for the pictures of its shapes and in
  `icons/`, and `author`, `license`, `use` and `together` where the pack says them), with `does`: `install`;
  `replace`, with `replaces`, the id of the pack that stands under that name; `same`, where the pack is installed as it is;
  or `left-out`, with `why` in one sentence. A pack whose id a pack of Superglass also has is left out here;
  `superglass pack install` installs it beside that one. If that pack is already installed and the same, it
  is answered `same`. No field of a pack holds a path. For a pack that would be installed or replaced,
  `sampleFiles` holds the files of up to 6 of its samples as text: for each its `id`, the file of its `shape`
  and its `picture`, each where the sample has one. A picture of more than 60,000 bytes is left out. The
  samples of one answer take at most 2,000,000 bytes of it, counted as the answer writes them: from the first
  picture that does not fit, the later pictures are left out, and a sample may then come with its `id`
  alone. For a pack that would be installed or replaced with its icon set, `iconSetFiles` holds what the
  dialog draws of the set before an install: `grammar`, the set's grammar as text (`null` where it has
  none), and `pictures`, up to 6 pictures that the set draws itself, each with the `name` of its shape and
  its `svg`. Each text is the one that an install would write, after the check of an icon set, not the file
  as it came. A picture has at most 12,000 bytes and the grammar 8,000. The sets of one answer take at most
  400,000 bytes of it, counted as the answer writes them: the first set that does not fit and the sets
  after it are left out. A pack with no icon set has no `iconSetFiles`. For a pack that would be installed or
  replaced and that says that it brings views or rules, `extensions` lists them as
  `superglass pack install --json` does: twelve at the most, each with its `id`, its `kind`, its `name` and
  `says`, one text that says that it is in the pack and not added, what it does once you add it, and what
  the workspace keeps under its id today. `extensionsToAdd` lists the ids of those that the second request can
  add: the ones that the workspace does not keep. It is not there when there are none, and when it is there,
  `left` has no line about adding the files by hand. A pack that is `same` has both fields while at least one
  of its views and rules can be added. Any other pack has neither.
  `word` is a random word of 22 letters that names this answer in the second request.

**The second request** is `{ "word": "...", "write": [{ "id": "uml", "does": "install" }] }` and no other
field. `word` is the word of a first answer. `write` lists 1 to 12 packs of that answer, each once, with
its `id` and with `does` as the answer said it: `install` or `replace`. A pack that the answer showed with
`extensionsToAdd` can also have `"extensions": true`, and those views and rules are then added too. A pack
that is `same` is named only with that: its files are not written again. A pack that is `left-out` cannot be
named. The request names no address and no commit. The server downloads the
zip file of the commit that the first answer showed, looks at the folder again and installs the packs named,
one after another, as `superglass pack install` does. It installs only if an install would still do with
every pack named what the first answer said. If one differs (it was installed meanwhile, another pack now
stands under its name, the folder no longer holds it, its files are not those of the first answer), no pack
is installed. A pack that is replaced is moved to `packs/.removed/`, not deleted. A word is good for one
install.

The views and rules are added after the packs are written, each switched on, as `superglass pack install` adds
them. A tab that shows a diagram of the workspace has them at once; one on a drawing that is kept in the
browser has them when its window comes forward again. One is added only if its file is still the one that the first
answer showed. This request never changes a view or a rule that the workspace keeps, and never adds one that
was taken out and can still be put back: `superglass pack install` does both.

- `200 { "from", "folder", "commit", "into", "installed", "replaced", "notInstalled", "originNotKept" }`:
  every pack named was installed. `from`, `folder`, `commit` and `into` are those of the first answer.
  `installed` lists the ids in the order they were written. `replaced` holds `{ "id", "to" }` for each pack
  that stood before, with the full path where it lies now. `notInstalled` is empty. `originNotKept` lists the
  ids of the packs that were installed without keeping where they came from.
- When a pack was named with `extensions`, the answer also has `added` and `notAdded`. Each holds
  `{ "pack", "id", "kind", "name", "says" }` for a view or a rule of those packs, and `says` is what became of
  it. One that the workspace kept already, the same, is in neither. When one is not added, the packs stay
  installed and the others are still added.
- `409` `not-written`, with `error` and the same fields: the install stopped at a pack, and `error`
  says why. The packs written before it stay installed. `notInstalled` holds `{ "id", "why" }` for the pack
  that stopped and for each pack after it, which was not tried.
- Once the first pack is being written, the install runs to its end, even if the page has gone by then.

Both requests:

- Who is answered: the app's own page, on a server that answers this computer alone. A request that names
  no page (the command line, the MCP server, a script), a page of another site or of another local port,
  and every request on a server that other computers can reach get a `403` before anything is read. The
  route answers one request at a time, and 6 a minute and 60 an hour at the most, whoever asks and whichever
  of the two requests it is.
- A refusal is `{ error, code }`, and `error` is one sentence. In the order in which the server checks:
  `403` `pack-install-needs-this-computer` and
  `pack-install-needs-the-app`; `415` `needs-json`; `413` `request-too-large`; `400` `bad-request` for a
  body that is neither request; `403` `pack-install-needs-the-person` for a second request with `extensions`
  that comes under the name of an agent (the word stays good); `422`
  `refused-address` with `rule`, for a text that is not the address of a folder on GitHub (a path of this
  computer is one: `local-path`); for the second request `409` `not-shown` (the server keeps no answer for the word: it was used, is
  older than 10 minutes, or was never given) and `409` `not-as-shown` (a pack named is not one that the
  answer would install, or not with that `does`, or it has no view or rule to add and the request asks for
  them); `409` `no-plan` (`packs/` of the workspace is a link or a
  file, or holds too many names) and `busy`
  (another request is being answered); `429` `too-many`; `502` where GitHub handed over no zip file
  (`not-reached`, `not-public`, `not-found`, `host-said`, `sends-on`, `wrong-type`, `packed`, `too-large`,
  `too-many-pieces`), where the zip file is not read (`too-many-files`, `long-name`, `too-much`,
  `not-a-zip`, `cut-short`, `not-as-made`, `lies`, `no-commit`), where the repository has no such folder
  (`missing`), holds no pack (`no-pack`; where its top holds extension files, the sentence says how many
  and how each is added) or is one pack whose name cannot be the id of a pack (`no-id`), and
  where GitHub sent another commit than the one named or shown (`other-commit`); for the
  second request `409` `not-as-shown` again (what an install would do with a pack named has changed since
  the first answer) and `409` `not-written` (above); `500` `failed`. Every refusal before `not-written` in
  this list means that no pack was installed. Of
  what GitHub sent, a refusal holds the digits of a status or of a commit and nothing else. A request that
  ends before its whole body has come is answered nothing by the route.
- Every answer, a refusal too, carries `X-Content-Type-Options: nosniff` and
  `Cross-Origin-Resource-Policy: same-origin`: a card holds a stranger's words, and they leave as text
  inside JSON.

## Factory folders

The app's own page lists the factory folders ([Open Factory Spec](open-factory.md)) that you copied into
`<workspace>/open-factory/` and draws one in a tab (File, Open a factory folder). A script draws a folder
with `superglass new --from-open-factory`; these two routes are for the page.

| Route | Does | Refuses |
| --- | --- | --- |
| `GET /api/open-factory` | `{ "path", "folders": [{ "name", "files" }], "said": [sentence] }`: the folders of `open-factory` that have a `factory.yaml` at their top, in the order of their names, 40 at the most. `files` is the count of the files that are read, or `null` where they were not counted; `said` says why, and how many folders are not listed because of their names. `path` is where the folders lie | `403` a page of another site or of another local port; `503` where the server cannot look at folders, with the reason |
| `POST /api/open-factory/:name/open` | `{ "name", "file", "shapes", "lines", "layers", "kept", "said": [sentence] }`: the drawing of that folder, as `superglass new --from-open-factory` makes it. `file` is the text of a diagram file; the page opens it in a tab. The request has no body and names a folder of the list, never a path | `403` a request that does not name the app's page as where it comes from; `404` no such folder in the list; `422` a folder that is not drawn (a file that could not be read whole, a file that looks like it holds a secret, a drawing that would be too large), with the reason; `503` as above |

Both routes only read: nothing is written to the workspace or to the folder, no link is followed, and a
folder is read anew at every request. A new workspace has no folder `open-factory`: `said` says to make it.
[SECURITY.md](../SECURITY.md) says what is read and what is passed over.

## Events

`GET /api/diagrams/:id/events` is a [server-sent event](https://developer.mozilla.org/docs/Web/API/Server-sent_events)
stream that reports every change to one diagram. `GET /api/events` does the same for the whole workspace.

```bash
curl -N http://127.0.0.1:4317/api/diagrams/checkout/events
```

```
retry: 2000

event: hello
data: {"id":"checkout","revision":4}

event: change
data: {"id":"checkout","kind":"updated","revision":5,"by":"my-agent","modified":"2026-11-22T13:20:11.482Z"}

event: change
data: {"id":"checkout","kind":"deleted","revision":5,"by":"api","modified":"2026-11-22T13:21:40.105Z"}
```

- `hello` comes first, with the revision the diagram is at (on `/api/events`: `{"api":1}`).
- `change`: `kind` is `created`, `updated` or `deleted`; `revision` is the revision after the change; `by` is
  the [client label](#conventions) of whoever made it, or `file` when the file was changed on disk by another
  program.
- `made`: a new diagram that an agent or a script made in the workspace, on every stream:
  `{"id":"checkout-v2","by":"mcp"}`, the id of the diagram and the [client label](#conventions) of who made it.
  Where a stream gets both, it comes after the `change` of the same diagram. It does not come for a diagram
  that a tab of the app saved (a label that begins with `browser`), for a file that appeared in the folder, or
  for a diagram that was changed or deleted.
- `agents`: who is at work, on every stream that the app's own page or a program opens (a page served from
  another port of this machine gets the stream's other events, not this one): one entry for each chat whose
  agent is working on a diagram of the workspace now,
  `{"at":[{"chat":"describe-1a2b","diagram":"checkout","from":"command","for":20000}]}`.
  A diagram's own stream carries the entries of the other diagrams too: filter by `diagram`. `for` is how
  long the agent had worked when the event was sent, in milliseconds. `from` says who asked, by the
  [client label](#conventions) of the request: `command` for `cli` (the command line), `page` for a label that
  begins with `browser`, `other` for the rest and for no label (the app's own chat sends none, so it is
  `other`). It is always the whole list, 32 entries at the most, and empty (`{"at":[]}`) when the last agent
  stops. It comes each time an agent starts or stops working, and right after `hello` if an agent is working
  then: if none follows `hello`, nobody is at work. Apart from the two ids it says nothing about a chat: not
  the diagram's name, not which agent, not the message, not what the agent does. A chat about a tutorial is
  never in it.
- `update`: how an update by a press stands, on the same streams as `agents`: the object `press` of
  [GET /api/update](#get-apiupdate), at each step and when it fails. A stream that opens while one runs gets the step it is at.
- `ui` (on a diagram's own stream only): view actions for the tabs that have the diagram open,
  `{"id":"checkout","actions":[{"type":"showOnly","shapes":["n1","n2"]}],"by":"mcp","revision":5}`. See
  [the view](#the-view-what-a-person-is-looking-at-and-changing-it).
- A comment line (`: keep-alive`) is sent every 20 seconds.
- The event says that something changed, not what: fetch the document or the outline to see
  (`describeChanges(before, after)` in `src/api` puts the difference between two documents in words, the
  factory's too: `changed the run properties of n4 "Reviewer": workers 6, takes 300`, `added scenario s3 "A
  quiet night" (a stream, 1 start, 1 what-if)`; and a decision that was added, changed or removed, each in the
  outline's own line of it: `changed decision D1 proposed "A person reviews every merge", about n4 "Reviewer":
  its state`, where more than three of a sort are counted, the first four named by their tags alone; a decision
  that kept its id and took another tag says so first, with the tag that it had: `its tag (it was D1)`. The
  decisions' lines stand before the scenarios' and the drawing's, and the list holds 40 lines and 24,000
  characters at the most: a line that does not fit is not said, and the last line counts the changes that were
  not said). A zone that takes corner brackets for its wall or a tab for its title, and a shape that takes a
  prompt or the inks of a shell, each say a line: `changed the frame of z1 "Core" to brackets`, `changed the
  title place of z1 "Core" to tab`, `changed the prompt of n7 "Deploy" to "$"`, `changed the inks of n7
  "Deploy" to shell`; taken off again, the lines end `to the whole wall`, `to the corner`, `to no prompt` and
  `to one ink`. A word that this version does not draw stands in quotation marks, cut after 60 characters.
  A zone whose floor, frame or title is drawn at another strength says `changed the floor opacity of z1
  "Core" to 0.6`, `changed the frame opacity of z1 "Core" to 0.3` or `changed the title opacity of z1 "Core"
  to 0.4`; taken off again, the lines end `back to its opacity`, `back to the whole frame` and `back to the
  whole title`.
- A tab of the app follows the stream as `?client=browser-…`, which is how the server knows that someone is
  looking.

---

## Live events

`POST /api/diagrams/:id/live` takes a message of [live events](live-feed.md), one event or a list, and passes
it on to every tab that has the diagram open: the shapes and the connector an event names light up for a
moment. An agent or a script on this computer needs nothing else: nothing is connected and nothing is
switched on in the app.

A message may also hold `{ "aws": … }` and `{ "awsSource": … }`, what an AWS account says and where the
connection stands ([live-feed.md](live-feed.md), "A third form of event"). The server reads nothing of them
either; the page maps them to shapes.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/live -H 'Content-Type: application/json' \
  -d '[{ "from": "Web shop", "to": "API gateway" }, { "node": "Orders" }]'
```

```json
{ "id": "checkout", "tabs": 1, "events": 2, "skipped": 0 }
```

- An event is `{"from":"A","to":"B"}` or `{"node":"A"}`, by the names written on the shapes: the forms are the
  WebSocket feed's own. Of one message 500 events at the most are shown, and a message holds a million bytes
  at the most.
- The answer says how many `tabs` have the diagram open, how many `events` the message held, and how many
  followers of the stream were `skipped` because they were not reading.
- The server reads nothing of an event and stores nothing: no revision, no `change`, nothing to undo. A tab
  reads it, and the app says there what it showed and why it ignored an event.
- Refusals: `403` for a web page that is not the app this server serves ("Live events are taken from programs
  on this computer and from the Superglass app this server serves, not from other web pages."); `404` for a
  diagram that is not there; `429` past 50 messages a second for one diagram ("Too many live messages for one
  diagram: 50 a second at the most. Put several events in one message."); `413` ("A message was too large.");
  `400` ("A message was not valid JSON.").
- The stream `GET /api/diagrams/:id/events` carries each message as the event `live`, with
  `{ id, events, by }`.

---

## Speech

What a person says to the agent in the app (the microphone beside Send: [agent.md](agent.md#in-the-panel))
is handed over by the app's own page, a stretch of speech at a time, and passed to a Whisper program that
you run beside the server ([running.md](running.md#the-agent)).

- `GET /api/voice`: what this server can do with speech, and nothing secret: `{ hear: { way: 'whisper',
  where: 'this machine' | 'the server' | 'another machine', host?, answers }, speech? }`. `speech` lists
  the ids of the speech services that the server was started with a key for, `elevenlabs` before
  `cartesia`; it is absent when there is none. `GET /api/voice?only=speech` answers `{ speech }` alone, an
  empty list when there is none, from what the server was started with: it asks no program and no service.
- `POST /api/voice/hear`: one stretch of speech as `audio/wav`, at most 30 seconds and 1 MB, one at a time a
  page; answers `{ text, ms }`; `413` over the bound, `415` for what is no WAV, `429` with `wait` for a
  second stretch at once, `503` when no Whisper program answers, `502` when it refuses.

Both answer the app's own page alone (`403` to what is not the app's own page). Nothing sent is kept. A page
names its two hands in `X-Superglass-Client` (`voice-…`, `trial-…`), and the server takes one stretch at a time
under each.

`GET /api/voice/voices` and `POST /api/voice/aloud` answer the app's own page alone too, on a server that
answers this computer alone (`403` otherwise). They ask a speech service only where the server was started
with `SUPERGLASS_ELEVENLABS_API_KEY` set to your own key for ElevenLabs, or with
`SUPERGLASS_CARTESIA_API_KEY` set to your own key for Cartesia. With neither the first answers
`{ providers: [] }`, the second `404`, "This server has no such speech service.", and nothing is sent.

With a key:

- `GET /api/voice/voices`: `{ providers: [{ id, name, keeps, ready, missing? }] }`, where `id` is
  `elevenlabs` or `cartesia` and a server with both keys lists ElevenLabs first; with
  `provider=elevenlabs` or `provider=cartesia`, one page of its voices, `{ voices: [{ id, name, language }], next? }`, and with
  `after` set to that `next`, the page that follows; an `after` that this server did not answer as the
  `next` of that service is refused, and no service is asked.
- `POST /api/voice/aloud`: one line as JSON, `{ provider, voice, text }`, a text of at most 1,000 characters;
  answers the sound of either service as `audio/mpeg`. A line of the text that looks like a secret is left out, and one
  sentence is spoken in its place.

The server asks `https://api.elevenlabs.io`, or the address that `SUPERGLASS_ELEVENLABS_URL` names: another
server of ElevenLabs, or `http://127.0.0.1:<port>`.
For Cartesia it asks `https://api.cartesia.ai`, or the address that `SUPERGLASS_CARTESIA_URL` names: that
server, or `http://127.0.0.1:<port>`. Each service is sent its own key and never the key of the other, and
the bounds count both services together.
It sends at most 30 lines and asks for 6 lists in a
minute (`429` with `wait` past that), one line at a time a page and four at once, and gives a line five
minutes at the most: then it ends the line and frees its place. Where the service does not do what it was
asked, the answer is one of six sentences, never what the service said: `502` for a key that it did not
accept and for a line that it could not read, `404` for a voice that it does not have, `413` for a line too
long for it, `429` when it is busy, `503` when it did not answer in time.

---

## Linked diagrams

A Diagram shape may link to a diagram at an `https` address. When a person goes inside such a shape, the
app's page asks them first, and after their yes it has the server download that one file
([SECURITY.md](../SECURITY.md), "Linked diagrams"). `POST /api/linked` is for that page alone: it is no way
for a program to fetch from the web, and the command line and the MCP server have no tool for it. A program
on this computer can read which copies the workspace keeps, with `GET /api/linked`. The command line and the
MCP server have no way to forget one: forgetting removes files for good, so it stays with a person, who is
asked first in the app.

- `POST /api/linked` with `{ "address": "https://…", "do": "<word>" }` and no other field, 8 KB at the most.
  The address is `https`, on its usual port, with no name or password, to a host that has a name of the
  web, and written as the URL parser spells it, without a fragment.
- `POST /api/linked` with `{ "do": "list" }` and no other field asks which copies the workspace keeps. A
  list with an address, or any other word without one, is a `400`.
- The words. `fetch`: the copy that the server keeps of the address, where it keeps one, and nobody is
  asked; else the one download, which is kept. `open`: the kept copy alone, and nothing of any network.
  `check`: the address is asked whether its file has changed since the copy was downloaded; a file that
  has changed is kept beside the copy and offered, never taken by itself. `update`: that changed file
  becomes the copy, and the copy becomes the previous one. `previous`: the copy and the previous one change
  places, and at the same word again they change back. `update` and `previous` ask nobody. `forget`: the
  server removes what it keeps of the address (the copy, a changed file that waits, the previous copy and
  the small file beside them) and asks nobody; no file of another address is touched. `list`, the one word
  that is sent without an address: the copies that the folder keeps, read from its names and its small
  files alone; nobody is asked, no diagram is opened and nothing is written.
- `fetch`, `open`, `update` and `previous` answer `200 { address, host, card, document }` for a kept copy,
  and `fetch` answers `201` with the same for a download that was kept just now. `document` is the diagram
  as the validator understood the kept file at this request, written again by the server: never the bytes
  that came, and never a kept file as it lies there. `card` is
  `{ name, host, fetched, bytes, fetchedHere, changed, previous }`: the copy's name, its host, when it was
  downloaded, the weight of the body as it came, whether this running server downloaded this very copy
  itself (`false` for a copy that it found in the folder: one that came with the workspace, or that an
  earlier run kept), whether a changed file waits beside the copy, and whether the previous copy is kept.
  The last two are `true` only of a file that this running server put there itself, a changed file by a
  check and a previous copy when a file was taken: any other file in those places is as if none lay there,
  and so is one that somebody has written over since.
  So after the server has started again, a check must go out before a changed file is offered, and no step
  back is offered until a file was taken.
- `check` answers `200 { address, host, card, found }` and no document: `found` is `same` or `changed`.
  It sends the address, that Superglass asks, and what the host itself said of the copy's version when it sent
  it (`If-None-Match`, `If-Modified-Since`), and nothing else. A `304` counts as no change only where such
  a header was sent; a body counts as the same by its SHA-256. Those headers are sent only of a copy that
  this running server downloaded itself (`fetchedHere`). Of a copy that it found in the folder it sends the
  address and that Superglass asks, and the file that comes counts as the same only where the server writes it
  as the kept copy is written. An address is asked once a minute at the
  most: sooner, the answer is what the last check was answered, a refusal too, with `soon: true` and, on a
  `200`, the `card` of the copy as it is kept now; nobody is asked. That holds while the copy is the one
  that was checked: after an `update` or a `previous`, or where another file lies in the copy's place by
  then, the check goes out. A check whose asker went away is not remembered, and neither is one that
  failed by the server's own trouble (`507`, `500`, and the `404` below). The `card` of a check that went
  out is of the copy as it lies once the host has answered; where none lies there by then, the answer is
  `404` `no-copy`. A check that goes out counts as a download in the limits below.
- `forget` answers `200 { address, host }` and no document; `404` `no-copy` where nothing is kept of the
  address; `409` `busy`, with nothing removed, while that very address is being downloaded or checked. It
  answers `507` `not-removed` where something of the address still lies in the folder after it (a folder
  stands under one of its names, or a file could not be removed): what is left there is removed by hand, and
  where the copy itself went no copy of the address is answered from then on. A forget is no request to a host: it is counted in
  no limit below and waits for no download.
- `list` answers `200 { copies, more }`. `copies` has 200 entries at the most, each
  `{ hash, host, fetched, bytes, fetchedHere }`: the SHA-256 that names the copy's files, the host and the
  time of the download as the small file says them, what the files of the copy weigh in the folder, and
  whether this running server downloaded the copy itself. It has no address (the server keeps none), no
  name of a diagram and no path. `more` is `true` where the folder holds more than was looked at. A list
  is no request to a host: it is counted in no limit below, waits for no download and writes no line of
  the log.
- `GET /api/linked` answers `200 { copies, more, text }`: `copies` and `more` as `list` answers them, and
  `text`, the same list as lines to read. The first line counts the copies. Then each copy has one line,
  the newest download first: its host in quotation marks, the time of the download, what its files weigh,
  and whether this running server downloaded it. Of a copy that this running server did not download, the
  line says that the host and the time are what the folder says and that no address was checked; once the
  server has started again, that is every copy. The last line says where a person forgets a copy. The
  server keeps no address of a copy, so the answer has none. The route answers a program on this computer
  and the app's own page, where the server answers this computer alone: a page of another site gets a
  `403` before the folder is looked at. It reads no body and nothing after a `?`, asks no host, opens no
  copy and writes nothing.
- The copies are kept in the folder `.linked` of the workspace, for 200 addresses and 500 MB at the most
  ([running.md](running.md), "What is kept where"). No other route lists or reads them.
- A refusal is `{ error, code }`: `403` `linked-needs-this-computer` (the server answers other computers
  too, or the request came from one) and `linked-needs-the-app` (the request does not say that it comes
  from the app's own page); `415` `needs-json` (the request is sent as JSON); `413` `request-too-large`;
  `400` `bad-request`; `404` `no-copy` (any word but `fetch` where no copy is kept), `no-next` (`update`
  where no changed file waits) and `no-previous` (`previous` where none is kept); `507` `full` (the folder
  keeps as much as it may) and `cannot-keep` (the folder cannot be written), both said before anything is
  asked of a host where they are known by then (`update` and `previous` answer `cannot-keep` where the
  files could not change places: every file is then as it was; and `not-put-back` where a file could not be
  moved back either: nothing was removed, and the copy lies in the folder, whole, perhaps under another
  name, which [running.md](running.md), "What is kept where", tells; `forget` answers `not-removed`
  where something of the address still lies in the folder after it); `422` `refused-address` with
  `rule`: a rule of the address's text (`too-long`, `unseen`, `not-https`, `unreadable`, `credentials`,
  `port`, `number`, `trailing-dot`, `local-name`, `no-dot` or `host-letters`), `spelling` for an address
  that is not written as it is kept, or `not-public` for a host whose name leads to this computer or a
  private network; `409` `busy` (one download or check at a time; a host whose name is never answered
  holds the next one up for 80 seconds at the most, and two such hosts hold it up until one of the two
  lookups has ended; `update` and `previous` while that very address is being checked, `forget` while it
  is being downloaded or checked); `429` `too-many`
  (6 a minute and 60 an hour, whoever
  asks); `502` `not-reached`, `host-said` with `status`, `sends-on` with `to` (the `https` address the host
  names, of which nothing was asked: no redirect is followed), `wrong-type`, `packed`, `too-many-pieces`
  (the host sent the file in more than 100,000 pieces), `too-large` (over 10 MB as it comes, or as the
  server writes it again) and `not-a-diagram` with `kind`; `500` `failed`.

---

## An agent of the person's own

How an agent that a person runs themselves (Claude Code, Kiro, Codex, any other) finds the running app and
the diagram on the person's screen. For "how do I connect my agent" there is one thing to name, which prints
the steps and a prompt for this installation and this server: the dialog "Connect your own agent" in the app
(the plug on the top bar) and `superglass connect-agent`
([cli.md](cli.md#your-own-agent-on-the-running-app-superglass-connect-agent)). Both are made of what
`GET /api/connect` answers.

### GET /api/connect

```bash
curl http://127.0.0.1:4317/api/connect
```

```json
{
  "address": "http://127.0.0.1:4317",
  "reach": "this-computer",
  "byItself": true,
  "workspace": "/path/to/diagrams",
  "home": "/path/to/home",
  "command": { "script": "/path/to/superglass/cli/bin.js", "built": true },
  "entry": { "mcpServers": { "arch3d": { "command": "node", "args": ["/path/to/superglass/cli/bin.js", "mcp", "--server", "http://127.0.0.1:4317"] } } },
  "skill": { "folder": "/path/to/superglass/skills/superglass", "address": "http://127.0.0.1:4317/api/skill", "found": { "claude": true, "kiro": false } },
  "mcp": { "found": { "kiro": true, "codex": false } },
  "open": [{ "id": "checkout", "name": "Checkout", "tabs": 1 }],
  "live": true
}
```

| field | |
| --- | --- |
| `address` | the server's own address, as a page or a program on this computer reaches it |
| `reach` | `"this-computer"` where the server listens on `127.0.0.1`, `localhost` or `::1`; `"network"` where it answers other computers too |
| `byItself` | `true` where a command that is given no address finds this server: it listens at `http://127.0.0.1:4317` and a person started it. The prompt for an open diagram then gives its commands without `--server` |
| `workspace`, `home` | the workspace folder; the home folder of the user the server runs as (the app draws a folder under it from `~`) |
| `command` | the command line of this installation (`node "<script>" …` runs it from any folder) and whether it has been built |
| `entry` | the MCP entry that attaches to this server: its `args` carry `--server` and the address. It stands under the key that every version of the app reads; the dialog, `superglass connect-agent` and `superglass mcp --config` give it under `mcpServers.superglass` |
| `skill` | the folder of [the agent skill](cli.md#the-agent-skill) in the installation, and where this server hands its files out. `skill.found` says for Claude Code, Kiro and Codex whether the skill is in that agent's folder of the home: `true` where it is, `false` where the agent has its folder there with no skill in it, and no word where the agent has no folder there or something else stands in the skill's place |
| `mcp` | `mcp.found` says for Kiro and Codex whether the entry of the Superglass tools is in the file where that agent keeps its MCP servers (`~/.kiro/settings/mcp.json`, `~/.codex/config.toml`): `true` where it is, `false` where it is not and the file can take it, or where the entry under that key does not run the app's command (`node`, a path that ends in `cli/bin.js`, `mcp`), and no word where the agent has no folder in the home or the file is left as it is (a link, a file that is not JSON, a read-only file without the entry). Nothing else of the file is said |
| `open` | the diagrams that a tab of the app has open now: id, name and how many tabs. A diagram that lives only in a browser is not among them: it has no id until it is saved to the workspace |
| `live` | `true` where this server takes live events for a diagram (`POST /api/diagrams/<id>/live`) and passes them on to the tabs that have it open; an older server has no such field |

`command` and the list of the skill's files are read from the disk when first asked for; `?fresh=1` reads them
again. The answer holds no key, no value of the environment and nothing of the agent chat's configuration. It
names folders of the person's home, so **it answers programs on this computer and the app this server serves,
and no other web page**: a page of another local port gets `403` here, where the rest of the API answers it.

### GET /api/skill, GET /api/skill/:file

The agent skill, for an agent that has no command line where it runs. `GET /api/skill` answers
`{ "address", "files" }`: the files of `skills/superglass/` by their paths (`SKILL.md`, `connect.md`,
`examples/software-factory.md`…) and `LOCAL.md`. `GET /api/skill/SKILL.md` gives one of them as plain text; a
name that is not in the list is `404`. `LOCAL.md` is written for this server: the command that runs this
installation, the MCP entry with this server's address, and how a command finds this server: by itself, or with
the address on every command.

---

## The view: what a person is looking at, and changing it

Next to the document there is the **view** of whoever has the diagram open in the app: what is selected, whether
only some shapes are shown, which layers are in focus, which inner diagram is open, 2D or 3D. An agent can read it
("change these", "what am I looking at") and change it ("only show me the agents", "zoom to the data path") without
touching the diagram: nothing here is saved, and there is nothing to undo.

### GET /api/diagrams/:id/ui

```bash
curl http://127.0.0.1:4317/api/diagrams/checkout/ui
```

```json
{
  "id": "checkout", "revision": 12, "tabs": 1, "at": "2026-11-22T19:02:11.482Z",
  "view": {
    "selection": { "shapes": ["n4"], "connectors": [] },
    "shown": null,
    "focusLayers": [],
    "activeLayer": "l3",
    "openDiagram": null,
    "viewMode": "3d"
  },
  "text": "View: 3D\nOn the stage: the main diagram\nSelected: shape n4 \"Orders\"\nShown: everything\nActive layer (new shapes go here): \"Services\" (l3)"
}
```

While the person has a loop picked, `selection` also has `"loops"` with the id of that one loop, and nothing else is selected: `{ "shapes": [], "connectors": [], "loops": ["h1"] }`. The text then says the loop by its id and its two end shapes: `Selected: loop h1 (n1 "Coding agent" to n4 "Tests")`. With no loop picked there is no `"loops"`.

A tab also says what is being watched in the AI factory interface. `view` has:

| field | |
| --- | --- |
| `appMode`, `factoryView` | the interface (`"factory"` or `"basic"`) and the view that is open (`build`, `story`, `simulate`, `observe`, `bottleneck`, `movie`, `phases`) |
| `scenario` | the id of the scenario in hand |
| `part` | the part of it on the stage: `"lead"` or `"load"` |
| `whatIf` | the name of the what-if on the stage, or `null`; also `null` where the run is of the phase in hand and the what-if changes nothing as of that phase |
| `lens` | the lens of the open view (the thirteen ids of the `factory` action below) |
| `playing`, `time`, `beat`, `steps` | whether it plays, the seconds into the run, the step (-1 before the first) and how many steps the run on the stage has. With a recorded run on the stage they are `false`, 0, -1 and 0 whatever the run does, and `text` says `Playback: not told of a recorded run` |
| `flow` | in the Basic interface, the data flow: `state` (`"playing"`, `"paused"` or `"stopped"`) and `only`, the labels of the shapes whose data is shown alone, with `Loops` where the row Loops is shown with them (empty: every colour is shown). Absent in AI factory, except while the flows of the drawing play there by themselves (see `playback` below): then `state` is `"playing"` |
| `run` | `status` (`none`, `working`, `ready` or `old`) and `headline`, the sentence the strip shows ("Done in 1.2 h, $1.80"; for a tour "A tour in 8 steps: nothing travels"); where the run is of the phase in hand, the headline ends with the phase (", as of “Pilot”") |
| `presenting` | whether the tab is presenting (the interface hidden, only the stage shown). The person walks a presentation slide by slide with their own keys: a slide is a step of the story in AI factory, a saved view in Basic, a phase in the Phases view |
| `slides` | only while the tab presents: `word` (what a slide is there: `step`, `view` or `phase`), `at` (the slide in hand, counted from 1; 0 when none is in hand yet: in AI factory that is the start, before the first step), `count` (how many there are; 0 where none is counted: a run that goes in time, a recorded run), `name` (of a saved view or of a phase) and `closing: true` on the slide that closes the walk of the phases |
| `following` | the name of the piece of work that is followed, or `null` |
| `picked` | in Observe the picked row, in Build the open finding, in one line; else `null` |
| `bottleneck` | what limits how much the load on the stage gets done, in the sentence of the Bottleneck view's card (in that view it is what the person has in hand): with a what-if on the stage where the bottleneck is now against the run with no what-if, and with the what-if of "Send more work until it no longer keeps up" what the push came to; told again when it is read, which is a moment after the run is ready; absent while the stage has no load, or none is read |
| `waiting` | what work waits for at the playhead, as the legend says it in one sentence ("Reviewers sets the pace: 403 wait, closed until Mon 09:00."); absent while nothing waits |
| `stop` | only while a run is paused at a breakpoint: `words`, where it paused and which breakpoint it is of how many, as the screen says it ("Paused at Review agent: pull request 10. Breakpoint 2 of 3."; 400 characters at most), and `rows`, what the watch window shows there, in its order (24 rows at most, 400 characters each). `text` says it after `Playback:`, in a line `At a breakpoint: …` and, under `At this stop:`, a line for each row. In the Basic interface, while the data flow is paused at a breakpoint: `words` alone ("Paused at Analytics: a packet arrived."), said after `Data flow:`, and no rows. Absent with no such stop |
| `stop.shape`, `stop.which`, `stop.of` | at such a stop: `shape`, the id of the shape where it paused, and `which` and `of`, which breakpoint it is of how many, as numbers: the count that `words` ends with (`of` is absent while the run is still being worked out; both are absent where the screen shows no count and in the Basic interface). `text` says the id at the end of the line of the stop: `(shape review)` |
| `breakpoints` | only while a shape of the drawing has a breakpoint on that page: `count`, how many shapes have one, and `shapes`, their ids (24 at most), in whichever of its diagrams they are. `text` says them in a line `Breakpoints: on 2 shapes: …`, each id with its label, the first twelve and how many more. Absent with none |
| `phase` | only while a phase is in hand on that page: its id. `text` says it in a line of its own after `Shown:`, as in `The phase in hand is “Pilot”, phase 2 of 3`, with the name and the place from the drawing; an id that no phase of the drawing has is said in no line, and while the page presents with a phase as its slide in hand the slide says it instead. |
| `everyPhaseDrawn` | `true`, only beside `phase`, where the stage shows every phase whatever is in hand (Bottleneck, Movie, a view that was added, Basic while it presents); the line of the phase then ends `; the stage shows every phase, not this one alone`. |
| `switches` | how the four switches of that page stand, read only: `theme` (`"dark"` or `"light"`), `waits` (`true` where the signs for waiting work are drawn), `spotlight` (`true` where the spotlight while presenting is on) and `moving` (`true` where the page lets its travelling dashes and pulsing glows move, `false` where it holds them still). Beside them `still` is `true`, and never `false`, where the page holds every line still whatever `moving` says: the report says that they stand and not why. A film or a picture that is being made and a movie that plays in the Movie view move the lines, and a report sent then has no `still`; the page reports again when a film or a picture begins and when it ends, and after a movie with its next change. `text` says them in the line that begins `Switches of the page:`, as in `Switches of the page: the page is dark; the signs for waiting work are drawn; the spotlight while presenting is on; the page lets dashes and glows move`; where every line stands the line ends as in `every moving dash and pulsing glow of the page holds still now, and without that the page lets dashes and glows move`. A page in Basic reports all four, and its line leaves the signs out. Absent from a tab of an older build; a tab of a build before `moving` says three. |
| `toFix` | how many findings will not run or are worth fixing: what the strip counts (ideas are not counted) |

`text` then ends with a line for each. A tab on the example of [Factories and scenarios](#factories-and-scenarios),
after the request under [POST …/ui](#post-apidiagramsidui) below:

```
Interface: AI factory, the Simulate view
Scenario in hand: "Ticket to merged pull request" (s1)
Part on the stage: the load of "Ticket to merged pull request", with the what-if "A second reviewer"
Lens: waiting ("waiting")
Run: on the stage: 19 of 20 done in 7.3 h, $1.42 each
Playback: paused at Mon 09:00, at the start
Following: "Task 12"
To fix: 1 (what will not run and what is worth fixing; ideas are not counted)
```

The first line ends `, presenting (the interface is hidden: only the stage shows)` while the tab presents (a tab
in Basic, which has no such line at rest, then says `Interface: Basic, presenting (…)`) and goes on with the
slide in hand, of how many, and the name of a saved view or of a phase (`slide in hand: view 2 of 5, "Detail"`), or
with why there is none; the
part reads `the lead of "…", with no what-if` for the lead and `a tour of the drawing ("…" has no lead: nothing
travels), with no what-if` for a tour; a lens is said by the name the legend gives it and
then its id (`Lens: who does the work ("by")`, `Lens: nothing ("none")`); a line `Picked row: CI: 10 min,
failed. Back to Coding agent` (in Build `Open finding: …`) is there when a row is picked in Observe or a
finding is open. `Playback:` says the playhead as the open view's own read-out does. Simulate, Observe and
Bottleneck move in time and say the clock alone, never a step (`paused at Mon 09:10, 10 min in (600 s)`); Build
and Story move in steps and say the step as well (`paused at Mon 09:20, 20 min in (1,200 s), step 3 of 6`;
before the first step `paused at the start, 6 steps`). The read-out rounds (`5 days in` is Sat 08:45 and Sat
09:00 alike), so from a minute on the moment's whole seconds follow in brackets (`paused at Sat 08:45, 5 days in
(431,100 s)`): the number a run takes as `at` and `show_scenario` as `time`, to ask what work waits for where
the person's playhead is. Under a minute the read-out says the seconds itself (`31 s in`).

`tabs` is how many tabs of the app have the diagram open. `behind` is how many tabs of the app hold it in a
tab behind the one in front. `view` is what the tab that reported last shows
(`shown: null` means everything; `openDiagram` is a sub-diagram id, and the other ids are then those of that
sub-diagram); `null` when no tab has it open. `text` says the same in words, with labels. Tabs report on their own,
a moment after anything changes (`PUT /api/diagrams/:id/ui` with `{ "view": … }` is what they send).

A tab also says how it is looked at, and whether its person's hand is busy. Each field is absent from a tab that
does not say it:

| field | |
| --- | --- |
| `zoom` | the zoom, as the percent the status bar shows |
| `viewpoint` | where it is looked from: `iso`, `top`, `front`, `side`, or `free` for a view that was turned to none of them |
| `turnedBy` | `agent`, beside the viewpoint `free`: the view looks where an `orbit` step of an agent left it. Absent for a view the person turned |
| `camera` | `{ "position": [x, y, z], "target": [x, y, z], "projection", "zoom" }`: the camera as [`saveView`](#saveview) takes it. "Keep this view as Overview" is this, then that operation |
| `hiddenHere` | layers an agent took off this tab with `focusLayers.hide`: not on the stage, and nothing of it saved |
| `inWindow` | `{ "shapes", "of", "ids" }`: how many of the shapes on the stage have their middle in the window, and which, while they are twelve or fewer |
| `hand` | what the person's hand is doing: `free`, `dragging`, `typing`, `turning the view`, `in a dialog`, `playing a recording`, `saving a recording`. A view command waits for a hand that is not free; while a recording plays or is saved, the `record` action alone passes |
| `record` | `{ "state", "seconds" }` while the tab Record is on: the state is `ready`, `recording`, `held`, `playing` or `saving`, with the length of the take in seconds. Absent while Record is off |
| `seen` | whether the person is at the tab: it is shown and its window has the keyboard. `false` also while they type to their own agent in a terminal beside the browser, so the text says only "This page does not have the keyboard: the person may be at another window." |

In `text`: `Zoom 85 %, from iso.`, `In the window: 12 of 51 shapes.`, `Hidden here, not saved: "People and
surfaces" (l8). …`, `The person is typing: a view command waits for their hand.`. In `text`, and in the one
sentence `The person now sees: …`, a name of the drawing is said on one line, in quotation marks, cut after 48
letters. The id beside a name in `text` is whole, and a list names twelve and says how many more. The camera is
as of the tab's last report: a tab reports when something of its state changes, after every request that asked
for a report, and when its camera has come to rest after a move of the person's (a key, a drag, the wheel) or
of a request that asked for no report: about half a second after the move ends. While a recorded run is on the
stage, the move that brings a shape into view where the run stops at a breakpoint is not reported: `view` keeps
the window as it was said last, until the person presses a key or a button or turns the wheel, or a request
sends an action other than a message, the data flow, a breakpoint or a playback that names no shape and no
piece of work. With several tabs on one
diagram the server keeps one report, the last that came; one of a tab nobody looks at (`seen: false`) does not
take the place of one that is looked at for ten seconds.

### POST /api/diagrams/:id/ui

`{ "actions": [ … ] }` (one action alone, or a bare list, is accepted too), up to 50, applied in order by every tab
that has the diagram open:

| action | does |
| --- | --- |
| `{ "type": "select", "shapes": [..], "connectors": [..] }` | selects them (both empty: clears the selection) |
| `{ "type": "select", "loops": ["h1"] }` | picks that one loop on the person's page, as a click on its line does; nothing else stays selected. `loops` takes the id of one loop of the diagram on the stage, with no shapes or connectors beside it. Only this HTTP API takes `loops`: the MCP tool `select` and the command line take no loop yet. Where the person could not click it (one of its shapes is not shown or is on a hidden layer, a layer is out of focus, both layers are locked, other things stand out for a while, or they hold a tool that does not select) or while they present, nothing is picked and the answer says why |
| `{ "type": "showOnly", "shapes": [..] }` | shows only these shapes and the connectors between them. In the place of `shapes`, `"where": { "family": "Agents" }` shows every shape that matches a rule with `concept`, `kind`, `family`, `does` or `state`, as in the table of rules for shapes under [`updateWhere`](#updatewhere). A `state` that no shape of the diagram has is refused, and the refusal names the states that are there. The `actions` of the answer name the shapes that matched; a rule that matches no shape is refused and the view stays as it is |
| `{ "type": "showAll" }` | shows everything again, a layer that `focusLayers.hide` took off the screen too. A `cut` stays: `focusLayers` with `"cut": null` takes it away |
| `{ "type": "focusLayers", "layers": [..], "hide": [..], "show": [..], "cut": "…" }` | `layers`: puts these layers in focus, the others dimmed (empty: focus off). `hide`: takes these layers off the screen of every tab that has the diagram open at that moment, with nothing saved (empty: they are back). `show`: brings these layers back on the screen and leaves the others hidden. `layers` may be left out with `hide` or `show`: the focus then stays as it is. `cut` (alone in its action, one name or id; a name that several layers have is refused with their ids): only this layer and the layers beneath it show; `null`: the cut is taken away. See [A layer hidden on the screen](#a-layer-hidden-on-the-screen-and-a-layer-hidden-for-good) |
| `{ "type": "raiseLayer", "do": "raise" \| "letDown" \| "putAllBack", "layer": "…" }` | raises a layer to look under it, as the person's own "Raise layer" does. `raise`: in the 3D view the layer named (`layer`: one name or id; a name that several layers have is refused with their ids) goes up by one step, with every layer above it. `letDown`: it comes one step down again. `putAllBack` names no layer: every raised layer comes down and every layer hidden on that page is back. Nothing is written into the diagram: nothing is saved, Undo gets no step, the active layer of the person stays, and a reload ends it. Its word says where the layer stands, as the status bar does (`done; Data raised 240`, `done; Data is down again`), `nothing to do; …`, or `refused: …` with the reason of the person's greyed command (the flat view, the bottom layer, a diagram of one layer, a layer that is as high as it goes or rests on a raised one). Where the layers lie together (a Spread of 0) a raise is refused and spreads nothing: `setSettings` with `layerSpacing` spreads them. It never waits for the person's hand |
| `{ "type": "view", "mode": "2d" \| "3d", "preset": "iso" \| "top" \| "front" \| "side", "fit": "all" \| "selection" \| [..], "layers": [..], "keepZoom": true, "zoom": "in" \| "out" \| 100, "pan": "left" \| "right" \| "up" \| "down", "orbit": "left" \| "right" \| "up" \| "down", "projection": "perspective" \| "orthographic" }` | the flat or the 3D view, a viewpoint, and what to frame (any of them, applied in this order). `layers` (names or ids): the shapes of those layers are framed, with the shapes of `fit` when both are given; a layer with no shapes, a hidden one and one hidden on the screen are left out and said. A zone is a shape: name it in `fit`. `keepZoom`: the least move that brings the shapes or layers named into the window, at the zoom the person has (nothing moves when they are in sight). A shape in `fit` (or in `select`) that is on a layer hidden on the screen is left out and said. `"saved": "Overview"`: a saved view of the diagram, by its name or id: the person's camera goes there as their own press on it does, in the 2D or 3D view it was saved in (alone, or with `zoom` or `pan`; one that is not there is refused with the saved views that are; one from which the stage would show nothing of the diagram is dropped, the page says so, and the person's camera stays). So "keep this view as Overview" is `GET …/ui`, then the operation `saveView` with its `camera`, and "back to Overview" is `saved`. `"pose": { "position": [x, y, z], "target": [x, y, z], "projection": "perspective" \| "orthographic", "zoom": 1 }`: the whole camera in one step, written as the `camera` of `GET …/ui` and as the `pose` of a saved view: the camera flies there as to a saved view, in the 2D or the 3D view that the pose is of, and stands as near to the pose as the view allows: the view keeps its own limits of zoom, distance and angle, and `GET …/ui` says where the camera stands. A pose that would show nothing of the diagram is dropped by the page and nothing moves. One request holds four flights of the camera at the most, a `pose` and a `saved` view counted together: a fifth is refused whole before anything moves (alone, or with `phase`; each coordinate is a number from -10000000 to 10000000 and the zoom one from 0.0001 to 1000000; a number outside, a text for a number, a missing field or an unknown one is refused whole and nothing moves). `"phase": "Pilot"`: the phase shown on the canvas, by its name or id, as the person's press on the phase bar; `null` shows every phase again; a phase that the drawing does not have is refused with the phases it has. `"phase": "next"` and `"phase": "back"` step one phase on or back from the phase in hand, as the arrows of the phase bar: from every phase to the first or the last, and at an end it stays. The answer names the phase now in hand and its place (`done; the phase in hand is “Pilot”, phase 2 of 3`), or the end at which it stayed. A phase of the drawing with such a name or id comes first, and a drawing with no phases refuses the step. The tab stays where it is and nothing presents. Nothing is written into the drawing: a scenario that belongs to the phase comes into hand with it, and the browser keeps that choice as it keeps the person's own. A take that is being recorded holds both. `zoom`: one step closer or further out, as the person's own key, or a percent as the status bar shows it (5 to 800; anything else is refused with the range); after a `fit` it leaves what was framed in the middle. `pan`: one step sideways, as the person's arrow key. `orbit`: one step round the diagram in the 3D view, as the person's own key: `left` and `right` go round it, `up` looks more from above, `down` more from the side; one request holds four such steps at the most: for a far turn send `preset` or `saved`. `projection`: the 3D view with perspective, or `orthographic` without it (parallel lines stay parallel). Both are of the 3D view: with `"mode": "2d"` they are refused, and where the person is in the flat view the tab refuses them: nothing changes, and the answer says to send `"mode": "3d"` with them. A step `up` at the top, or `down` at the bottom, turns nothing, and the answer says so |
| `{ "type": "view", "theme": "dark" \| "light" }`, `{ "type": "view", "waits": true \| false }`, `{ "type": "view", "spotlight": true \| false }` | turns a switch of the person's page, as their own command does: dark or light, the signs that a run draws for waiting work in AI factory, the spotlight while presenting. One of the three, with no other field, as the one action of its list; it is done at once or not at all, on one page, and the answer says what the page did (see below) |
| `{ "type": "view", "moving": true \| false }` | holds every travelling dash and pulsing glow on the person's page still (`false`) or lets them move again (`true`), as their own command under View, Canvas does. A fourth switch of the page under the rules of the three above: no other field, the one action of its list, at once or not at all, on one page. No browser keeps this one: it holds until the page is loaded again, and no diagram is changed. It is not the `animate` of a connector, which `updateConnector` sets for good (see below) |
| `{ "type": "openDiagram", "shape": "…" }` | opens the diagram inside a shape (the sub-diagram's id or name works too), with the whole diagram in frame: its start view is for a person's own press. With `"tab": true` one page alone goes inside and also gives that diagram a tab of its own on its strip of open diagrams, right of the tab of its drawing, as the command "Open the diagram inside in a new tab" does. Its word says what became of it: `done; the diagram inside has a tab of its own now.`, `done; the tab of the diagram inside is there already.`, or `refused: …` with the reason (four such tabs stand, or a practice drawing has no tabs): the page then stays where it is. A page that an older version of the app loaded does not know the word: it goes inside, gives no tab and says `done`; reload that page. `tab` has no other value, and it does not go with `evenPresenting` |
| `{ "type": "closeDiagram" }` | goes back one level |
| `{ "type": "openDrawing", "drawing": "…" }` | brings another diagram of the workspace to the stage, by its id (`GET /api/diagrams` lists them): the tab it has comes to the front, or it opens in a new tab beside the one in front. Nothing the person has open is closed. With every tab taken, or in a practice drawing, nothing opens and the tab's word says why. It is the last action of its list |
| `{ "type": "toast", "message": "…", "tone": "info" \| "success" \| "error" }` | shows a short message (300 characters at most) |
| `{ "type": "factory", "mode": "factory" \| "basic", "view": "build" \| "story" \| "simulate" \| "observe" \| "bottleneck" \| "movie" \| "phases", "scenario": "…", "part": "lead" \| "load", "whatIf": "…" \| null, "lens": "none" \| "setup" \| "by" \| "memory" \| "unattended" \| "record" \| "people" \| "teams" \| "waiting" \| "load" \| "cost" \| "time" \| "outcomes", "present": true \| false, "slide": "next" \| "back" \| "first" \| n }` | the interface (AI factory or Basic), the AI factory view, the scenario in hand (its id or name), the part of it on the stage, the what-if on the stage (its name or id; `null` or `"none"` takes it off), the lens (what the shapes show and what is lit: nothing, the numbers, who does the work, memory and context, what runs by itself, what leaves a record, people, teams, and with a run where work waits, how busy, cost, time, outcomes), presenting and the slide of a presentation (any of the eight). `"present": true` with nothing else names no interface: it starts a presentation where the tab is, and `"mode"` beside it takes the tab to that interface first. `"slide"` turns the slide of a tab that presents: `"next"`, `"back"`, `"first"` (in AI factory the start, before the first step) or the number of a slide, from 1 to 1000. `"present": false` ends the presentation. With `"report": true` the word of `did` for `"present": true` names the keys by which the person walks it and the slide in hand; where no slide was turned it is `refused: …` with why, in one sentence that names what exists, and nothing moved (`No presentation runs on this tab, so no slide was turned. "present": true starts one.`) |
| `{ "type": "playback", "do": "play" \| "pause" \| "restart" \| "step" \| "back" \| "seek" \| "speed" \| "allWork" \| "sendOne" \| "route" \| "stepOnly" \| "luck", "beat": n, "time": seconds, "follow": "lead" \| "slowest" \| "costliest" \| "failed" \| n, "pick": "…", "speed": 0.25 \| 0.5 \| 1 \| 2 \| 4 \| 8 \| 16 \| "faster" \| "slower", "luck": "worst" \| "typical" \| "best" \| "own" }` | plays, pauses or steps the scenario in hand; `beat` (a step, 0 the first) or `time` (seconds into the run) is where to go, alone with `seek` (which leaves it playing or paused as it was) or before the verb ("play from step 3", "pause at step 3"); `follow` a piece of work: the scenario's lead, the first of the list of all work by "Slowest first", "Costliest first" or "Failures first", or the one with that number in its name (1 is the first that entered; "Pull request 27" is 27); `pick` a shape by what is written on it or by its id: it is selected and brought into view (its diagram opened, its layer shown), and in Observe its first row is picked; in the other views what waits for it is lit, where work waits for it, and the camera frames it together with the shape; while the tab presents the shape is brought into view and nothing is left selected. A `play` that names no `beat`, `time` or `follow`, on a tab with no run on the stage, or with an empty one (no step and no piece of work, as presenting leaves on such a drawing), does what the person's Play does: where no piece of work would take a step it makes no run, and the flows of the drawing play instead, as one wave of dots along its connectors, which ends by itself when its last dot has arrived. The answer then says what plays (`done; The flows of this drawing play once, as dots along its connectors, then end by themselves, and no run was made: no piece of work would take a step.`). A `play` sent while the wave is on its way changes nothing, and one sent after it has ended sends the wave again. On a drawing where a band of a Sankey plays, the dots play on, and the answer says so (`done; The flows of this drawing play, as dots along its connectors, and no run was made: no piece of work would take a step.`). `pause` and `restart` end them, and so does a run that a later action asks for. While a video that shows the wave is being recorded in the tab, the video sends the wave again each time it has ended, so a `pause` that names no `beat`, `time` or `follow` ends nothing there and is refused (`refused: A video is being recorded in this tab and plays the flows of this drawing until it is made, so nothing was paused. Send pause again after it.`). They also end once the drawing has no connector left that carries data. Five verbs play nothing and take no `beat`, `time`, `follow` or `pick`. `speed` sets how fast the scenario plays: `"speed"` is one of the seven steps of the playback bar, or `"faster"` or `"slower"` for one step up or down. Any other number is refused with the list. The answer says the speed afterwards (`done; the scenario plays at 4× now.`, or `nothing to do; the scenario plays at 4× already.`); at the fastest and the slowest step it is refused with the reason that the person's own key gives. While a video or a picture of the stage is being made the speed is left alone and the answer says so. `allWork` stops following a piece of work (`done; no piece of work is followed now.`); in Observe the list shows all work again and keeps its place. `sendOne` sends one piece of work into the run now, as the person's own "Send one piece of work now" does: from the source that the person has selected, or from the first one. Where no run stands one is made first, and the answer says so. Its word is `done; one piece of work was sent, and the run is worked out again with it.`, or `refused: …` with the sentence that the page says to the person (no shape starts work, a recorded run is open). A program sends at most 50 pieces of work into one run, wherever its playhead stands; the next is answered `refused: 50 pieces of work that a program sent are in this run, which is the most for one run. They stay in it however it is played: tell the person that another scenario or a reload makes room.` A piece of work that a program sent counts in the totals of the run as one that the person sent, also where the person keeps the run. `route` lights everything that the story told so far and `stepOnly` only its step again, as the person's own "Show the route so far" does in the Story view; where it is lit as asked already the word is `nothing to do; …`, and with no step on the stage or in another view it is `refused: …`. None of the three is done while a video or a picture of the stage is being made, and nothing of them is written into the diagram or kept. `luck` shows one of the 40 runs of the load on the stage, as the person's own commands do: the `worst`, the `typical` one, the `best`, or the scenario's `own` run again. It stands alone, with the word in `luck`. The run is worked out again with that luck, the count of the 40 stays and nothing is written into the diagram. The word is `done; the stage plays the worst of the 40 runs now, and nothing was written into the drawing.`, `nothing to do; …` where the stage plays that run already, or `refused: …` with the reason of the person's command: the 40 runs are worked out in the Simulate view, and with no count there is nothing to choose from. In Basic there is nothing to play: send `factory` first |
| `{ "type": "breakpoint", "do": "set" \| "clear" \| "clearAll" \| "putBack" \| "next" \| "back", "shape": "…" }` | a breakpoint, by the person's own commands. `set` and `clear` take `shape` (what is written on it, or its id): the shape comes into view, selected, and gets a breakpoint or loses its own. `clearAll` clears every breakpoint of the drawing, and `putBack` brings back what that cleared. `next` puts the run at the next arrival at a breakpoint and `back` puts it back at the stop that it left; both are of the AI factory interface. While a recorded run is open on the page none of the six is done, in whatever view the page stands: the page refuses each with the same sentence. When a recorded run is opened, the breakpoints that an agent set and the person has not set themselves since are cleared, and the page says how many. The page says what its screen then says (`done; Cleared the breakpoint.`), that nothing was changed (`nothing to do; That shape has a breakpoint already.`) or why not (`refused: A zone, a text and a note take no breakpoint`). To go on from a stop, send `playback` with `"do": "play"`. It goes to one tab alone (see below), is held back while the person presents, and takes no `evenPresenting` |
| `{ "type": "flow", "do": "play" \| "pause" \| "stop" \| "burst", "only": ["…"] }` | the data flow of the Basic interface, like the buttons of its play bar and a click on the colour legend above it: `do` plays, pauses or stops it, and `only` then shows only the data that these shapes send. Name each shape by its label in the legend (`"Rider [Person]"`; capitals and spacing do not matter) or by its id. A name is 200 characters at the most, and one action names up to 50. An empty list shows every colour again, and so does Stop. Give `do`, `only` or both. The browser tab matches the names. If a name matches no legend row, the tab does nothing and answers `refused: …`, listing the rows that exist. It also refuses names while the flow is stopped (send `"do": "play"` in the same action), and it always refuses in the AI factory interface. `burst` goes alone, without `only`: one packet leaves each shape that the person has selected, or every source, as the person's own "Send a burst of packets" does. It never waits for the person's hand, and its word says how many went (`done; 2 packets went on their way`), or `refused: …` with the sentence that the page says to the person (nothing sends data, the packet limit), also while a film or a picture of the stage is made. [`connect`](#connect) says where packets show. Nothing is written into the diagram |
| `{ "type": "record", "do": "start" \| "stop" \| "play" \| "discard" }` | Record of the Basic interface, on the tab that has the diagram open: `start` begins a take (the tab Record turns on), `stop` ends it and also ends a replay or cancels a film that is being saved, `play` shows the held take on the stage, `discard` forgets it. The answer is one sentence; a refusal begins `refused: ` and says what to send next. A take that the person began by their own press on Record is theirs: `discard` of it is refused, and a list with a `factory` action whose `mode` is `factory` is refused whole while such a take is recorded or held. A take that a program began by `start` may be discarded by a program. Saving a take as a film stays with the person. Nothing is written into the diagram |

What was written against the first version still reads: `"overlay"` in the `factory` action means `lens`, and
`"follow": "first"` means `"lead"`. Refused, with what is there: a what-if the scenario does not have (the
answer lists its what-ifs), a lens that is not one of the thirteen, `"part": "load"` of a scenario that has no
load, a `follow` of 0 or of a piece of work the run does not have, a `pick` that names no shape, and a `beat`
past the last step of the run the tab will have on its stage (the answer says how many it has). A what-if and a `"part": "load"` in an action that names
no scenario are those of the scenario the tab last reported.

Shapes are named by id or by label, layers by id or by name, as in operations; the answer (and what the tabs
receive) has them by id. They are those of **the diagram on the tab's stage**: the main diagram, or the inner
diagram the tab last said it has open, or the one named by `"diagram"` in the request; within one request the
actions after an `openDiagram` are about the diagram it opened. An action that names something that is not there is
refused with a message that says which action, which field and what is there (`400`); nothing is sent then.

**`"diagram"` takes the tab there.** When the request names a diagram (a sub-diagram's id or name, or `"root"` for
the main one) and a tab is showing another, that tab goes to the named diagram first (it closes and opens inner
diagrams as needed) and stays there. The answer then carries `"diagram"` (the id, or `"root"`) and `"moved"`:
true when the tab that reported last was somewhere else. A diagram that no shape opens is refused (`400`).

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/ui -H 'Content-Type: application/json' -d '{
  "actions": [
    { "type": "showOnly", "shapes": ["API gateway", "Orders", "Orders DB"] },
    { "type": "view", "mode": "3d", "preset": "iso", "fit": ["API gateway", "Orders", "Orders DB"] },
    { "type": "toast", "message": "Showing the order path" }
  ]
}'
```

```json
{ "id": "checkout", "revision": 12, "tabs": 1,
  "actions": [{ "type": "showOnly", "shapes": ["n3", "n4", "n6"] }, { "type": "view", "mode": "3d", "preset": "iso", "fit": ["n3", "n4", "n6"] }, { "type": "toast", "message": "Showing the order path" }] }
```

`tabs: 0` means nobody has the diagram open, so nobody saw it (give the person the address: `…/?doc=checkout`).

#### The person's hand comes first

A list that holds anything but a `toast` waits, whole and in order, while the person drags a shape, types a name
or in any text field, turns or pans the view, or has a dialog or the list of commands open. Nothing of it
happens until the hand is free: neither the view nor the diagram on the stage changes under it. A list that has
waited three seconds is dropped whole, never half. What is sent behind a waiting list waits its turn.
While a page draws between two lists, and while it works through the lists that wait, it keeps 64 lists
waiting at the most: a list that arrives while 64 wait is dropped whole, and where it asked for a report
every action of it says `dropped: an earlier request was in work. …`.

A list that holds a `playback` with `speed`, `allWork`, `sendOne`, `route`, `stepOnly` or `luck`, a `raiseLayer`, or a
`flow` with `burst`, never waits. It is done at once or not at all: where it arrives while the hand is busy or
while a window is open, it is dropped whole and every action of it says so (`dropped: the hand was busy. …`);
where it arrives while an earlier list is still in work, every action of it says `dropped: an earlier request was
in work. …`, and so does an `open`. A list that was taken can still be done in part: each action is asked again at
the moment it is done, and one that finds the hand busy by then is dropped with its own word. While the person
presents or records a take, a list that holds a `burst`, a `sendOne`, a `route`, a `stepOnly` or a `luck` is dropped whole
as well, and every action of it says why (`held back: The person is presenting, …` or `held back: The person is
recording a take, …`): nothing is sent into a talk or a take. Where the request
names another diagram, the page goes there first, which takes about two seconds, and the actions are done there.
Nothing happens after the answer. Send it again.

A `view` that carries `theme`, `waits` or `spotlight` turns a switch of the person's page, and never waits either.
It is the one action of its list: beside another action, beside another field or with a value that its word does
not take it is refused (400), and so is a request that names another diagram than the page shows. It goes to the
one page whose view the server holds, since one browser keeps the switch; where there is none the answer is 409.
The page presses the person's own command, and only where the switch does not stand as asked: their browser keeps
it as after their own press, nothing is written into the diagram and Undo gets no step. The answer is
`done; the page is light now, and the browser of the person keeps it as after their own press.`, or
`nothing to do; the page is light already.` While the person presents or records a take the switch is held back
and the answer says why; the spotlight is asked before a talk. While a film or a picture of the stage is made it is
refused, and `waits` is refused on a page in Basic, with the reason of the command. A program turns each switch 8
times at the most until the person presses a key or a button of the page: one more is refused with one sentence
that tells the agent to name the person's own command and to do nothing else. A program also turns one switch
once in two seconds at the most, and not within two seconds of the person's own turn of it: a turn that comes
sooner is refused, not kept for later, and is none of the 8; its sentence tells the agent to tell the person and
not to try again at once. The verb `luck` of a `playback` goes by the same two numbers, since each run that it
shows is worked out on the page of the person: a program shows another run once in two seconds and 8 times until
the person presses a key or a button of the page. One more is refused in one sentence that says both, is not kept
for later and is none of the 8, and a luck that the stage plays already is none either. Of several lucks in one
list the last alone is worked out: each earlier one answers `nothing to do; …` and says that a later one decides.
Of several actions of one list that set the same thing (the `speed` of a `playback` by a number, a `factory`
action with `whatIf` alone) with nothing but such settings between them, the last is carried out wherever
the page ends the same without the earlier ones, and each earlier one that is left out answers
`nothing to do; a later action of this list decides the same thing, and this one was not carried out.`
The page counts the runs that one list of view actions asks for with a `playback` that plays, steps, goes
back, goes to a step or a moment, follows a piece of work, sends one or shows a luck, and with a `factory`
action that turns a slide to the next, to the one before or to a number: it begins 16 of them at the most.
An action whose run would be one more is not given it: it answers
`refused: One list of view actions has the page begin 16 runs at the most, …` where nothing of it was done
and `done; …` with the same sentence where something else of it was. Send it in a next request.
To learn how a switch stands, read the view: its report says all four in `switches`
and in the line of its text that begins `Switches of the page:`, for that same page, and reading turns nothing
and counts as no turn.

A `view` that carries `moving` turns a fourth switch of the person's page, under every rule of the three: alone
in its action and in its list, on one page, held back while the person presents or records a take, 8 turns and
two seconds. `false` holds every travelling dash and pulsing glow on that page still, `true` lets them move
again, by the person's own command under View, Canvas. No browser keeps this switch: it holds until the page is
loaded again, and no diagram is changed. The answer says how the switch stands, not whether a line moves:
`done; the page holds dashes and glows still now: the switch holds until the page is loaded again, and no drawing is changed.`,
or `nothing to do; the page lets dashes and glows move already.` Where the person's system asks for less motion
every line stands already: both values are refused with that reason, and nothing is changed. This is a switch of
the page and not the `animate` of a connector, which the operation `updateConnector` sets for good. The report of
a page (`switches`) says this switch too, as `moving`, and says with `still` where every line stands whatever
the switch says, with no reason.

The body also takes `"chat"`, a text: the id of the chat whose agent asks. The tool that the server starts for the
agent of a chat names it. With it, a list that holds `"present": true` is answered 403 with one sentence unless that
chat has a turn running whose message the person typed themselves: `Not started: the agent starts a presentation
only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person
that they can ask you for a presentation in a message of their own.` Turning a slide and ending a presentation are
always taken. A list that holds an `open` is held the same way, with a sentence of its own: `Not opened: the agent
opens a window only while it answers a message that the person typed themselves. Do not try again in this turn.
Tell the person to ask for it in a message of their own.` So is a list that holds a `playback` with `sendOne`:
`Not sent: the agent sends a piece of work only while it answers a message that the person typed themselves. Do
not try again in this turn. Tell the person to ask for it in a message of their own.` A `burst`, the `route` and
the speed are not held. Where that turn is about another diagram, the answer is 403 as well. As in every list,
the `open` goes alone.

A list that turns a switch of the page is held the same way when it names a chat: `Not turned: the agent turns a
switch of the page only while it answers a message that the person typed themselves. Do not try again in this
turn. Tell the person to ask in a message of their own.` A list that names no chat is a program of the person,
and is not held.

#### `"report": true`: what the tab did, and what the person now sees

With `"report": true` beside `actions` the answer comes when a tab has said what it did (at once for a list
that changed nothing, with several tabs once each has said its word; when the view is still otherwise; after 4.5
seconds at the latest), and has four fields more:

```json
{ "id": "platform", "revision": 1, "tabs": 1, "actions": [{ "type": "view", "mode": "3d" }],
  "did": ["done"],
  "view": { "viewMode": "3d", "zoom": 15, "viewpoint": "iso", "inWindow": { "shapes": 51, "of": 51 }, "hand": "free", "seen": true, "…": "…" },
  "text": "View: 3D\n…",
  "sees": "The person now sees: the 3D view, from iso, at 15 %, 51 of 51 shapes in the window." }
```

`did` has a word for each action: `done`; `nothing to do`; `waited then done` (it waited for the person's hand);
`done; left out: "Archive" has no shapes`; `refused: …` and the reason (nothing of that action was done:
a name that matches no row of the data flow's colour legend, for one); `dropped: the hand was busy. The person's hand was busy (dragging):
nothing was changed. Try again.`; `dropped: an earlier request was in work. This request is done at once or not
at all: nothing was changed. Try again.`; `dropped: that diagram cannot be shown here`; `held back: The person is
presenting: their view was left alone. Use show_scenario to drive the talk.`; with `(waited behind an
earlier request)` after it where it did. Each word is one line of 8,000 characters at the most (a longer one is
cut and ends with `…`), and a control character or a character that cannot be seen is written out in it, as
`\u001b`. WHILE A PERSON PRESENTS, `view`, `select`, `showOnly`, `focusLayers`, `raiseLayer`,
`openDiagram`, `closeDiagram`, `openDrawing` and `breakpoint` are held back so, and so is a whole list sent with a `diagram` the stage does
not show: the room's screen is the presenter's. `factory`, `playback`, `flow` and `toast` are obeyed, which is how a
talk is driven (`factory` with `"slide"` turns the slide and with `"present": false` ends the presentation); an
action that carries `"evenPresenting": true` is obeyed too (`{ "type": "view", "mode":
"3d", "evenPresenting": true }`). The command line and the MCP server answer a list that was held back whole
with that one sentence. `view` and `text` are what `GET …/ui` gives; `sees` is the same in one
sentence, which is how the command line and the MCP server end their answers. So a request for 2D with a
viewpoint, which ends in 3D, says so. With several tabs the word is that of a tab that did what was asked (where none
did: of a tab that presents, else of the first tab a person is looking at), and `sees` ends "2 pages have it open and each obeys; this is the one that answered."; the `text` of
`GET …/ui` then ends "2 pages have it open and each obeys a view command; this is the one that answered
last." A list that holds a `breakpoint` action goes to that one tab alone, because each tab keeps its own
breakpoints: `sees` then ends "2 pages have it open; a breakpoint is kept by each page, so this list went to
this one alone.", and where no tab has said its view, or that tab has closed, the request is refused with 409
and says to read the view first. A list that ends with `openDrawing` goes to that one tab alone as well, and is
refused in the same way: a diagram opens among the tabs of one page. So does a list that holds an
`openDiagram` with `"tab": true`: `sees` then ends "2 pages have it open; a tab is given on one page, so this
list went to this one alone.", and while a person presents it is held back whatever else it says. Where the tab went to the diagram,
`view`, `text` and `sees` are of that diagram, `sees` begins "The page now shows the diagram checkout." and
`shows` is its id; the view of the diagram it left is kept only while another tab still shows that diagram. A
diagram whose file cannot be read is refused with 422 and the sentence of `GET /api/diagrams/<id>`, after
`actions[n] (openDrawing):`. Where no tab
answered in time: `"did": null` and a `note`. A tab of a build that does not answer is not waited for, and
without `report` the answer is as above.

#### A layer hidden on the screen, and a layer hidden for good

`{ "type": "focusLayers", "hide": ["People and surfaces"] }` takes the layer and its shapes off every tab that
has the diagram open at that moment (a connector from a shape that stays is drawn from that shape and fades out
toward the layer, and what was selected on the layer is let go). Nothing is saved: the document and its
revision are what they were, there is nothing to undo, a tab opened afterwards and a reload show the layer.
Each tab says "People and surfaces is hidden here by an agent. Show everything brings it back." It ends with
`{ "type": "showAll" }`, with `"hide": []` (the hiding alone), and with the person's own "Show everything".
`{ "type": "focusLayers", "show": ["People and surfaces"] }` brings that one layer back and leaves every other
hidden layer hidden: the view stays where it is, and a layer that is hidden for good stays hidden, which the
answer says.
A person hides a layer in their own window themselves too, with "Hide layer here", with "Hide here" in the
menu of a layer or by dragging its name with Shift held to the top of the 3D view: an agent's `hide` leaves that layer hidden,
and the answer names it, in one sentence: twelve
by name, then how many more. `show` and `showAll`
bring it back, and the answer says that the person had hidden it: `"Data" is back: the person had hidden it`.
A `playback` action with `pick` of a shape on that layer brings the layer back too, and its answer says the same.
`{ "type": "focusLayers", "cut": "Data" }` shows only that layer and the layers beneath it, as the person's own
"Show this layer and those beneath" does. A layer that stands beside it at the same height stays too. Nothing
is saved, the focus and the hidden layers stay as they are, and what was selected on a layer that goes is let
go. The answer says what shows: `done; Showing "Data" and the 2 layers beneath it`. The same `cut` again is
`nothing to do`; another layer moves it, also where the person had set it. `"cut": null` takes it away,
whoever set it. The person takes it away with Esc or "Show all layers". Their own "Show this layer and those
beneath" moves it to the layer they work on, which a `cut` leaves as it is wherever that layer still shows.
`showAll` leaves a `cut` standing. A reload or another diagram ends it.
For good, saved in the diagram, seen in every export and taken back with one undo, it is the operation
[`updateLayer`](#updatelayer) with `"visible": false`.

A scenario on the person's stage: the load of the example of [Factories and scenarios](#factories-and-scenarios)
in Simulate, with a what-if, the lens that shows where work waits, the slowest piece of work followed and the
reviewer pointed at. The answer has the scenario, the what-if and the shape by id, and `following`: the name
of the piece of work that is followed:

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/ui -H 'Content-Type: application/json' -d '{
  "actions": [
    { "type": "factory", "view": "simulate", "scenario": "Ticket to merged pull request", "part": "load", "whatIf": "A second reviewer", "lens": "waiting" },
    { "type": "playback", "do": "pause", "follow": "slowest", "pick": "Reviewer" }
  ]
}'
```

```json
{ "id": "ticket-line", "revision": 5,
  "actions": [{ "type": "factory", "view": "simulate", "scenario": "s1", "part": "load", "whatIf": "w1", "lens": "waiting" },
    { "type": "playback", "do": "pause", "follow": "slowest", "pick": "n4" }],
  "tabs": 0, "following": "Task 12" }
```

**A `follow` is held against the run the tab will have on its stage** (the scenario, the part and the what-if
the list or the tab names). A piece of work that run does not have is refused: `"follow" 99 names no piece of
work of this run to follow. There is no piece of work number 99 in this run: they are numbered 1 to 20, in the
order they entered.` Otherwise the answer has `following` (a name, or `null`) and, when that is not the one
asked for, a `note` in a sentence: `"follow": "failed"` where nothing failed follows the first of the list with
failures first, and in Story nothing is followed (`Story follows its own telling, so no piece of work is
followed there: open Simulate or Observe to follow "Ticket 4711".`). Neither field is there when the list has
no `follow`, or when neither the list nor a tab has said which part is on the stage. While a piece of work is
followed a `beat` counts its own hops, and one past them is refused with `steps` and `following` in the body:
`"beat" 30 is not a step of "Ticket to merged pull request": "Pull request 2" is followed, and the steps are
then its own hops: 4 of them, and "beat" counts them from 0: 0 to 3.`
Actions sent right after a change to the diagram are applied after that change is on the stage, so they can be
about shapes it added. The action types are `UiAction` in `src/api/view.ts`; `src/remote/uiActions.ts` applies them.

---

## Several agents at once

Changes to one diagram are applied **one after another, each as a whole**: two requests that arrive together never
interleave, and neither loses the other's work. So several agents (an agent and its sub-agents) can work on one
document at the same time. What makes that go well:

- **Give each agent something of its own.** One sub-diagram each is the natural split: every operation takes
  `"diagram": "<sub-diagram id>"`, so a lead agent creates the shapes and their sub-diagrams (`createSubDiagram`),
  then hands each sub-agent one id to fill. One layer each works too.
- **Do not send `If-Match` / `ifRevision`** from agents that work side by side: it means "refuse my change if
  anything changed", and something always has (`409`). It is for a caller that must not write over a person's edit.
- **Name shapes by id** (or by labels that are unique in the diagram being worked on): a label two agents both
  use is ambiguous to both. An id is used once in its own diagram, and the app
  hands none out twice. Give what you add an `id` of your own, so that each agent knows its names
  before the answer comes.
- **One agent lays out a shared diagram, at the end.** `layout` moves everything on its layers.
- A batch is all or nothing. A reference to something another agent removed in the meantime is refused with a
  message; read the outline again and resend.

The person's own tab is one more participant: its edits are saved with `If-Match`, and when an agent's change got
there first the tab loads the latest version (the person can Undo to get their change back).

---

## The app on a workspace diagram

Open `http://127.0.0.1:4317/?doc=<id>` (the `url` that `POST /api/diagrams` returns). Other URL options still
apply: `&mode=2d|3d`, `&theme=dark|light`, `&ui=0`.

- The app opens that diagram instead of the one kept in the browser, unless the person has gone on to another
  drawing before the workspace answered: the app then stays on that drawing, and the address names the diagram
  no more. The browser's own autosave steps aside for
  this tab: it is neither overwritten by the workspace diagram nor loaded over it.
- Edits are saved back to the file about 0.6 seconds after the last change (`PUT` with `If-Match`). Where the
  answer carries `warnings` (the file's reader left something out of what was sent), the tab says how many and
  the first of them, and the stage takes what the file holds; one Undo lays the person's own version back.
- **Nothing changes under a hand that is holding something.** A change that arrives while the person holds a
  drag or a slider (or while an export is running) waits until they let go. What they did meanwhile, and anything
  else of theirs that had not been saved yet, is then put on top of the newer version: both are on the stage and
  in the file. In the undo history the others' change comes before theirs, so one Undo takes back their drag
  and a second what the agent did; Esc during the drag puts back only what was dragged. Where both changed the
  very same thing (the position of one shape), the person's own hand wins; what the other side removed stays
  removed. A decision that the person recorded in the same moment as the other side takes the next number, for
  a decision's number is given once, and the tab says both numbers; where the drawing has given the highest
  number that a decision can have, that decision alone is not kept, and the tab says so.
- Changes made by others (an agent, the CLI, another tab, an editor) appear on the stage as they happen. The
  camera stays where it is, and so does an inner diagram the person has open; a quiet toast says "Updated by an
  agent" (or "from the command line", "in another tab", "on disk", "with the original of a copy"). What was added
  arrives and what was removed leaves with a short animation, and shapes that moved or changed size **glide** to where they now are (about
  0.4 seconds; at once with reduced motion, when more than 400 shapes moved, or when a mouse button is already
  down).
- **A glide ends the moment the person presses a mouse button or a key** (keys typed into a text field, such as
  a message to the agent, do not count): the shapes land where they were going before the press does anything.
  So a drag, a nudge or Undo that begins while shapes are still on their way starts from the version the agent
  made, never from a position half way: no half-way position is ever an undo step, left on the stage by Esc, or
  saved to the file. A change that reaches the diagram without a press lands the shapes too, the changed one
  included: a shape whose name is finished with Enter while it is on its way (or whose half-typed name the
  open field keeps) arrives with that name, on the stage, in the undo history and in the file. Only a shape
  the person moved themselves stays where they put it. When an agent opens or closes the diagram inside a
  shape while shapes it has just moved are still on their way (`openDiagram` right after `ops`), they arrive
  underneath: the diagram that left the stage holds the agent's positions. And when the tab is hidden or
  closed in the middle of a glide with an edit still to be sent, what is sent is the version the shapes were
  heading for.
- **Undo covers it.** The tab's undo history is kept across such changes, and everything others changed since the
  person last did something is **one step**: Undo takes back what the agent just did (and saves that), Redo
  brings it back. Undo and Redo are saved like any edit also when the step takes the stage to another diagram
  of the document (the person looked inside a shape, or came back out, since the change was made). Opening
  and closing the diagram inside a shape is itself never an edit.
- **View actions** sent with `POST /api/diagrams/:id/ui` are applied as they arrive, and the tab reports what it
  shows whenever that changes ([the view](#the-view-what-a-person-is-looking-at-and-changing-it)).
- If the diagram changed elsewhere while an edit was on its way (`409`), the latest version is loaded with that
  edit on top of it, and the edit is sent again. Only when it cannot be kept (the person had stepped back
  through their history meanwhile) does the latest version replace it, and a toast says the last change was not
  saved.
- If the workspace refuses a save in a sentence of its own (a status from `400` to `499` other than `404` and `409`:
  a diagram with two files in the workspace, a file there that cannot be opened, a body over the size limit), a
  toast says that the diagram could not be saved and then that sentence, and the words of where the diagram is kept
  say it at a rest of the pointer. The tab sends the save again every three seconds: it goes through once the cause
  is put right, and the toast is then taken down.
- If a save gets no answer in eight seconds, the tab stops waiting and tries again three seconds later, with
  whatever changed meanwhile, until a save goes through. The words of where the diagram is kept say that it could
  not be saved until then.
- If the tab is used to start a new diagram, open a file or an example, it lets go of the workspace diagram
  rather than overwrite its file, and says so. An edit made a moment before, which was still waiting to be
  sent, goes to the file first. Should that fail (the diagram changed elsewhere in that moment, or the server
  is away), a second toast says the last change was not saved; File, Reopen previous still has it.
- Without `?doc=`, or when the page is not served by a Superglass server, none of this applies.

How the app knows: the server marks the page it serves (`<meta name="superglass-server" content="1">`), and the
app then confirms with one `GET /api/health`. A page that no Superglass server handed out carries no mark and makes
no request at all. (It also asks when the address has `?doc=`. Under `npm run dev` next to a running server,
`/api` is proxied to it, but a page without `?doc=` does not ask until something attaches it with
`openWorkspaceDiagram`.)

A tab that is already running attaches itself with `openWorkspaceDiagram(id)` (exported by `src/remote`; resolves
`true` once linked, `false` where the diagram could not be opened, and `null` where the person went on to another
drawing or asked for another open before the workspace answered, which is no failure): the same as `?doc=<id>`,
without a reload, and it puts `?doc=<id>` in the address. When the
stage already shows that very document (it was just saved into the workspace with `POST /api/diagrams`), nothing
on screen changes: the camera, the selection and the undo history stay, and what was drawn since the save was
sent goes to the file as the next save.

For the chrome and for scripts, `src/remote` exports `useRemote` (a zustand store, also at
`window.__app.remote.useRemote`):

```ts
interface RemoteStatus {
  connected: boolean          // a Superglass server is answering behind this page
  documentId: string | null   // the workspace diagram this tab has open
  state: 'idle' | 'loading' | 'unsaved' | 'saving' | 'saved' | 'error'
  refused: string | null      // the workspace's sentence where it refused this tab's last save
  revision: number | null
  syncedAt: number | null     // when stage and file last matched (ms since the epoch)
}
```

---

## Worked example: three layers, then PowerPoint and PNG

Build a diagram of a shop in one request: three layers, eight shapes from the concept catalogue, connectors by
label, a tidy layout and a saved view.

```bash
cat > checkout.json <<'EOF'
{
  "name": "Checkout",
  "ops": [
    { "op": "addLayer", "name": "Clients" },
    { "op": "addLayer", "name": "Services", "where": "below" },
    { "op": "addLayer", "name": "Data", "where": "below" },

    { "op": "addShape", "concept": "user", "label": "Shopper", "layer": "Clients" },
    { "op": "addShape", "concept": "client", "label": "Web shop", "layer": "Clients" },

    { "op": "addShape", "concept": "gateway", "label": "API gateway", "layer": "Services" },
    { "op": "addShape", "concept": "service", "label": "Orders", "layer": "Services" },
    { "op": "addShape", "concept": "service", "label": "Payments", "layer": "Services" },
    { "op": "addShape", "concept": "queue", "label": "Order events", "layer": "Services" },

    { "op": "addShape", "concept": "database", "label": "Orders DB", "layer": "Data" },
    { "op": "addShape", "concept": "cache", "label": "Sessions", "layer": "Data" },

    { "op": "connect", "from": "Shopper", "to": "Web shop" },
    { "op": "connect", "from": "Web shop", "to": "API gateway", "label": "HTTPS" },
    { "op": "connect", "from": "API gateway", "to": "Orders", "label": "place order" },
    { "op": "connect", "from": "API gateway", "to": "Sessions", "style": { "dash": "dashed" } },
    { "op": "connect", "from": "Orders", "to": "Payments", "label": "charge" },
    { "op": "connect", "from": "Orders", "to": "Order events", "label": "publish" },
    { "op": "connect", "from": "Orders", "to": "Orders DB", "label": "SQL" },

    { "op": "layout" },
    { "op": "saveView", "name": "Overview", "look": "iso" }
  ]
}
EOF

curl -X POST http://127.0.0.1:4317/api/diagrams -H 'Content-Type: application/json' --data @checkout.json
# → { "id": "checkout", "revision": 1, …, "url": "http://127.0.0.1:4317/?doc=checkout" }
```

Open the `url` to watch the rest happen. Read back what was made:

```bash
curl http://127.0.0.1:4317/api/diagrams/checkout/outline
```

```
Diagram "Checkout" (document d_9w851231)
3 layers, 8 shapes, 7 connectors
Settings: shape theme tiles, background #0f2440, grid size 20, layer spacing 240
Phases: none. To add one, apply the operation setPhase with a "name".

Layer "Clients" (l2) top, 2 shapes
  n1 "Shopper" [user, actor] at -40,-280
    -> n2 "Web shop" (e1)
  n2 "Web shop" [client, roundedBox] at 200,-280
    -> n3 "API gateway" on "Services" (e2 "HTTPS")
Layer "Services" (l3) 4 shapes
  n3 "API gateway" [gateway, hexagon] at 200,-20
    -> n4 "Orders" (e3 "place order")
    -> n8 "Sessions" on "Data" (e4, dashed)
  n4 "Orders" [service, roundedBox] at 480,-20
    -> n5 "Payments" (e5 "charge")
    -> n6 "Order events" (e6 "publish")
    -> n7 "Orders DB" on "Data" (e7 "SQL")
  n5 "Payments" [service, roundedBox] at 780,-80
  n6 "Order events" [queue, pipe] at 780,60
Layer "Data" (l4) ground, 2 shapes
  n7 "Orders DB" [database, cylinder] at 480,280
  n8 "Sessions" [cache, cylinder] at 200,280
Saved views: "Overview" (v1)
```

The layout gave each layer a band of its own (clients at the top of the page, data at the bottom), and put the
API gateway straight below the web shop that calls it and each store straight below the service that uses it.
Flat, it reads like a tiered architecture diagram; in 3D the tiers step down towards you. Change something (the
page updates as you do):

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/ops -H 'Content-Type: application/json' -d '{
  "ops": [
    { "op": "updateShape", "shape": "Payments", "style": { "fill": "violet" } },
    { "op": "createSubDiagram", "shape": "Orders" },
    { "op": "addShape", "diagram": "g1", "concept": "function", "label": "Validate" },
    { "op": "addShape", "diagram": "g1", "concept": "function", "label": "Reserve stock" },
    { "op": "connect", "diagram": "g1", "from": "Validate", "to": "Reserve stock" },
    { "op": "layout", "diagram": "g1" }
  ]
}'
```

Export it as an editable deck and as a picture:

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/export -H 'Content-Type: application/json' \
  -d '{ "format": "pptx" }' -o checkout.pptx

curl -X POST http://127.0.0.1:4317/api/diagrams/checkout/export -H 'Content-Type: application/json' \
  -d '{ "format": "png", "options": { "view": "Overview", "width": 1920, "height": 1080 } }' -o checkout.png
```

---

## The command line, the MCP server and the agent skill

- **From a shell**: [cli.md](cli.md), which also says how to install the agent skill.
- **From an agent, over MCP**: [mcp.md](mcp.md).
- **From the app itself, the agent chat**: [agent.md](agent.md).

---

## Looking at part of a diagram

Export options every format takes: `layer` (a name or id, or a list): only that layer, the others hidden for the
export. Pictures also take `shapes` (ids or labels, as a list or as one text with commas): the picture closes in on them; `only` (ids or labels): the
picture shows those shapes alone and keeps the frame of the whole diagram, so each stands where the picture of the
whole diagram has it; and `labelMode` (`flat`,
`billboard` or `document`): how shape names and zone titles are drawn in a 3D picture. `flat` lays every one on the
drawing as the diagram has it, also the name of a shape whose `style` sets its own `labelMode`; `billboard` turns
them to face the camera and `document` is as the diagram is set, and with both a shape that sets its own
`labelMode` keeps it. Where every name lies (`flat`, or `document` on a diagram whose labels are flat and that shows
no shape with its own `"labelMode": "billboard"`) no name is drawn a second time
facing the screen, so a small name stays small; with no `labelMode` the picture is as the app draws it, readable
names and all. Whatever is asked: where labels face the camera, the name under a picture shape (a person, a
standing figure, artwork, an image, every concept the shape theme draws as a picture) still lies on its layer (one
too small to read there is drawn again facing the screen), so such a picture shows names both ways, and in a still
picture a name whose tag would cover a text, a sticky note or the label of an earlier shape is plain words on or
beside its shape instead (a name of three or more lines, its first line); a connector's
label always faces the camera in 3D; a layer's name always faces the camera; and a camera lower than 20 degrees
(`front`, `side`) stands every name up. With `scenario`, add `shapes` to close in on a step: the picture shows
those shapes with the step lit (in a picture of the whole drawing a step is two small shapes). In a picture made with
`scenario`, while a step is lit the rest steps back to a level reckoned from the drawing's background (about 0.47
on near-black, 0.67 on paper), or to the drawing's own `dimLevel` (`setSettings`: 0.1 to 0.9, or `"auto"`); 0.25
gives what every drawing had before. `updateShape` takes
`"shapes": [..]` or `"shapes": "all"` to change several shapes the same way (a font size for all of them), and
changing `kind` gives a shape the new kind's size and look wherever it still had the old kind's.

**The work of a scenario in a picture.** Pictures and video (`png`, `jpeg`, `webp`, `gif`, `mp4`, `webm`) take
`scenario` (its id or name) with `beat` (a step, 0 the first; the default) or `time` (seconds into the run):
the picture is then taken in the AI factory interface with that scenario's run on the stage at that moment (a
step in the Story view, with what it touches lit; a moment in the Simulate view), so an agent can look at what
it made. With it go `part` (`"lead"` or `"load"`), `whatIf` (a what-if of the scenario), `lens` (what the
shapes show and what is lit, with its legend in the picture) and `work` (the piece of work to follow: `"lead"`,
a number, `"slowest"`, `"costliest"`, `"failed"`): the picture shows the work, the lens, the plates and the
caption, since all of them are in the scene. Without `scenario` a diagram is pictured in the
Basic interface. It is for the main diagram (not with `diagram`), and like every picture it needs the built
web app and Chromium.

The steps a `beat` counts are those of the run the picture is of (its part, with its what-if): the steps of a
told scenario, else the hops of its lead; with `work`, the hops of that piece of work. A step, a what-if, a lens or a piece of work that is not there is
refused before any picture is taken; a step with `400` and how many there are in `steps`:
`{ "error": "\"options.beat\" 99 is not a step of \"Ticket to merged pull request\": its run has 6 steps, and
\"options.beat\" counts them from 0: 0 to 5.", "steps": 6 }`. A `time` after the end of the run is not refused: the
picture shows the stage as the run left it.

```bash
curl -X POST http://127.0.0.1:4317/api/diagrams/ticket-line/export -H 'Content-Type: application/json' \
  -d '{ "format": "png", "options": { "mode": "2d", "scenario": "Ticket to merged pull request", "beat": 2 } }' -o step-3.png
```

## A shape of parts

A thing that is in no catalogue and should STAND in 3D (a lego person, a bicycle, a robot arm) is a shape of your
own, written as a few parts: no 3D program is needed. `addShape` and `updateShape` take it in `"parts"`:

```json
{ "op": "addShape", "label": "Lego person", "position": { "x": 0, "z": 0 }, "parts": { "superglass": "shape/1", "parts": [
  { "is": "box", "at": [-13, 16, 0], "size": [24, 32, 28], "colour": "#1f5fbf" },
  { "is": "box", "at": [13, 16, 0], "size": [24, 32, 28], "colour": "#1f5fbf" },
  { "is": "box", "at": [0, 52, 0], "size": [52, 40, 28], "colour": "#d01c1f" },
  { "is": "cylinder", "at": [-32, 52, 0], "size": [11, 38], "turn": [0, 0, -12], "colour": "#d01c1f" },
  { "is": "cylinder", "at": [32, 52, 0], "size": [11, 38], "turn": [0, 0, 12], "colour": "#d01c1f" },
  { "is": "cylinder", "at": [0, 88, 0], "size": [30, 26], "colour": "#f5c518" }
] } }
```

Axes: x to the right, y UP from the base, z towards the reader (the front is the side that faces the reader); the
origin is the middle of the base. The units say how the parts stand to each other: the figure is made the size of
a shape (120 wide and deep at the most, 160 tall), by one number of scale, never stretched.

| `is` | it has | |
| --- | --- | --- |
| `box` | `at` [x, y, z], `size` [width, height, depth] | `at` is the middle of the part |
| `cylinder`, `cone` | `at`, `size` [across, height] | upright until turned; a cone's point is up |
| `sphere` | `at`, `size` [across] or [width, height, depth] | |
| `rod` | `from` [x, y, z], `to` [x, y, z], `width` | a cylinder from one point to another; no `at`, no `turn` |
| `outline` | `at`, `path`, `height` | `path` is SVG path data drawn as seen from above (x is x, down the page is towards the reader), raised by `height` from `at`, which is where the path's 0 0 stands, at the foot; every sub-path is closed, and one that lies inside another is a hole |

Every part but a rod may have `turn` [degrees about x, about y, about z], about its `at`: the middle of the part,
and for an outline the 0 0 of its path. An outline turned `[90, 0, 0]` stands up and faces the reader (a wheel is a
ring written so). The figure is stood in the middle of its base and fitted by itself, so a figure of one outline
takes the path as it is, with no centring and no scaling by hand; beside other parts, `at` says where the path's
0 0 goes. Where two outlines face the reader one over the other, give the one in front a greater `height`: at one
height the flat view shows only the first of them there. For a logo, send its SVG instead (below). `colour` is `#rrggbb`; a part with none
takes the shape's fill. `opacity` is a number above 0 and at most 1: a part with `"opacity": 0.4` is glass, and what
stands behind it or in it is seen through it. `bevel` rounds the edges of a box, a cylinder and an outline: `"bevel": 2`
takes 2 off each edge, at most half of the part's least side. An outline that is too thin for it gets a smaller one or
none, and the answer says so. At the top, `name` names the shape where the operation gives no `label`, and `size`
(`{ "width", "depth", "height" }`, the box the parts were written in) is taken and not kept.

### A logo as a part

A part may also be the text of an SVG. It stands up in its own colours, with its holes:

```json
{ "op": "addShape", "label": "Corner bakery", "parts": { "superglass": "shape/1", "parts": [
  { "is": "svg", "svg": "<svg viewBox='0 0 24 24'><path d='M2 20V9l10-7 10 7v11z' fill='#e2572b'/><circle cx='12' cy='13' r='4' fill='#fff4e0'/></svg>" }
] } }
```

| it has | | left out |
| --- | --- | --- |
| `svg` | the text of an SVG, at most 300,000 characters | on `updateShape` of a shape that has an `artSvg`: that picture; anywhere else it is needed |
| `size` | [width, height, how thick]: the picture is fitted into the width and the height, never stretched | 240 on its longer side, and a tenth of that thick |
| `at` | the middle of what the SVG draws | it stands on the base |
| `turn` | degrees about x, y and z, about that middle: `[-90, 0, 0]` lays it on its back | upright, facing the reader |
| `colour` | `#rrggbb`, one colour for all of it | the colours of the SVG |
| `opacity` | above 0 and at most 1, for all of it | what the SVG says of each shape and line |
| `bevel` | how far the edges are rounded, at most half of how thick it is | sharp edges |

The operation turns the picture into `outline` parts, and the drawing keeps those, never the SVG. Groups, turns,
styles and copies are read as a browser reads them. A colour that is drawn over another stands a little further out,
so both are seen from the front, from above and in the flat view. Words become outlines in the app's own font. The
answer counts what came of it: `"Corner bakery": 2 parts out of an SVG in 2 colours, …`.

Filled shapes stand, and so do lines: a stroke is a band as wide as it is drawn, with its ends and corners, in its own
colour. What the SVG draws with an `opacity` is as see-through standing. A dashed line stands as one whole line, a photo
is left out, and a gradient stands in its middle colour; a warning says each. Where the fills and the lines together are more than a figure takes,
the fills stand alone and a warning counts the lines. An SVG that makes more than 200 outlines, or an outline too long
for a part, is refused with the numbers. Simplify it in a drawing tool, or send it as `artSvg`: it then lies flat.

The flat view shows every figure from its front. A logo that is laid on its back is a bar there, and a warning says so:
for a logo that lies flat in both views, send `artSvg`. A shape whose `artSvg` lies flat, and which is told to stand up
with no `size`, stands as wide as it lay.

A person does the same with a picture that they dropped on the page: right-click the shape, More, "Stand it up in 3D".
It stands as large as it lay, in the colours it shows. "Lay it flat", in the same place, draws the picture again from
what stands.

### Bounds and answers

The bounds: 200 parts; 100,000 characters as text; every number within 2,000 either way; a size at least 0.5; a
`path` of at most 4,000 characters (the letters M L H V C S Q T A Z and numbers) and 2,000 points; 100,000
triangles when built. Nothing else is part of the form: a key that is not named here is refused by name, and no
key can name a file, a picture or an address. For one see-through part, say `"opacity"` in the part; for the whole
figure, `"style": { "opacity": 0.4 }` beside `"parts"`. Every view and every export shows what is seen through, and it
throws no shadow. The drawing keeps `opacity` and `bevel` beside the parts, as
`"partsLook": [{ "part": 2, "opacity": 0.4, "bevel": 2 }]`, the first part being 1: send them in the part. Two entries for one part count together, and a word that
cannot be used is left out with a warning. A refusal says EVERY thing that is wrong, one sentence each, naming
the part by its number: `part 4: a cylinder's size is [across, height].` Nothing is added by a refused batch. The
figures and pictures of one batch share one budget of work, and one past it is refused with what to send in another
batch: outlines with hundreds of points or holes take the most.

The answer carries the shape's `size` and one sentence, its result's `say` (no warning), that says what was built:
`"Lego person": 6 parts, 324 triangles, 120 wide, 147 tall and 44 deep. To see it standing: screenshot_diagram in
"3d".` THE SIZE IS THE BASE the figure stands on: as wide and as tall as the fitted figure, and as deep as the
larger of its depth and its height. Connectors end at the edge of the base, and it is what a press and the
selection meet, in the flat view and in 3D alike. `"size"` beside `"parts"` (and `updateShape` with `"size"`) makes
the figure smaller or larger: it is fitted evenly into that box and the answer says the base that came of it.

The shape is kind `art`: it is named, moved, sized, turned, connected, copied and exported like any shape. Say what
it is with `"concept"`: it is drawn by its parts and read as that concept, so a run, a story, a rule and
`setNotation` treat it as every shape of that concept.

```json
{ "op": "addShape", "label": "Bread oven", "concept": "service", "parts": [
  { "is": "box", "at": [0, 20, 0], "size": [60, 40, 40], "colour": "#b5523b" },
  { "is": "cylinder", "at": [15, 55, 0], "size": [10, 30], "colour": "#5a5f66" } ] }
{ "op": "updateShape", "shape": "Bread oven", "concept": "agent", "parts": "keep" }
```

The second one changes what the shape is and keeps its figure. Without `"parts": "keep"` a new concept draws the
shape as its icon, and the answer says that the parts went. `updateWhere` takes the same in `set`, and
`"artSvg": "keep"` does it for a flat picture of its own. With no concept, a figure takes no part in a run until it
has a role (`"factory": { "role": "work" }`). A zone has no figure: a concept that is a zone is refused beside
`"parts"`, and so are a kind, `artSvg` and `image`.
`updateShape` with new `"parts"` changes the figure of ONE shape that has one, or a picture of its own: it keeps its
id, its connectors and its steps in the scenarios, and the new figure is fitted into the size the shape has. A shape
that is drawn as an icon takes parts when its `"concept"` is sent with them.

In the flat view, and in SVG, PDF and slides, the shape is THE PICTURE OF ITS FRONT (256 pixels on its longer
side, painted by the app with no graphics card, the same in the page and on the server) lying on its base under
its name; in 3D, in pictures and films of the stage, it is the solid; the 3D model (GLB) holds the real solid as
one object named as the shape; JSON holds the parts as the app writes them. The outline says `[art, own parts]`,
or `[art, own parts, part 2 seen through]`, never the parts' text. A build of Superglass from before this field drops it and shows the shape as a plain block
with its name; a document with no shape of parts is written without the field.
