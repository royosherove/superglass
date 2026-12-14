# Notation

The outline says who or what, the colour which side of the factory, a white sign which one.

A notation in the manner of BPMN, C4 and network symbols, for all 195 concepts that have a picture. It has three channels: the **outline** (the container) says who does the work or what the thing is, the **colour** says which side of the factory, the **white sign** says which one. A reader learns the 16 outlines and the 8 colours once (sections 1 and 2 are that legend) and then reads any diagram.

Everything in this folder but `README.md` is written by `scripts/themes/notation.mjs`, the pictures in `iconSet/` too, from the tables in that script and from what it measures when it runs (the sentences are in `scripts/themes/notation-grammar.mjs`). Nothing here is drawn or counted by hand. To change a picture, change a table and run the script; `node scripts/themes/notation.mjs --check` says whether this folder is what the script makes. Every rule below that says "the run stops" is a check in the script: when it fails, nothing is written. A name in `CAPITALS` is the table of the script that holds the rows.

## 1. The outline: who does the work, or what the thing is (`CONTAINERS`)

Who does the work:

| Container | For example | Outline | Says | Size | Stands | In the pack |
| --- | --- | --- | --- | --- | --- | --- |
| **agent** | <img src="iconSet/agent.svg" width="43" alt="agent" title="AI agent"> | a hexagon, point up | an agent | 96 x 110 | 24 | 11 |
| **process** | <img src="iconSet/agent-loop.svg" width="61" alt="agent-loop" title="Agent loop"> | a bar with pointed ends, along the flow | work an agent does | 136 x 90 | 16 | 13 |
| **person** | <img src="iconSet/person.svg" width="43" alt="person" title="Person"> | head and shoulders | a person | 96 x 116 | 24 | 9 |
| **task** | <img src="iconSet/code-step.svg" width="54" alt="code-step" title="Step in code"> | the rounded box | a step of a flow, or a capability an agent calls on (an extension); plain code does it unless its colour says who | 120 x 80 | 16 | 13 |
| **stage** | <img src="iconSet/build.svg" width="56" alt="build" title="Build"> | the chevron | a stage of a pipeline, a check among them (lint, security scan) | 124 x 72 | 16 | 10 |

What the thing is:

| Container | For example | Outline | Says | Size | Stands | In the pack |
| --- | --- | --- | --- | --- | --- | --- |
| **system** | <img src="iconSet/mcp-server.svg" width="50" alt="mcp-server" title="Tool or MCP server"> | a square box with two rails | a product or a service that runs elsewhere under its own name | 110 x 90 | 24 | 24 |
| **window** | <img src="iconSet/kiro-ide.svg" width="65" alt="kiro-ide" title="Kiro IDE"> | a window under its title rule | an app with a screen (a harness is the app a model works in) | 144 x 100 | 24 | 20 |
| **chip** | <img src="iconSet/llm-inference.svg" width="45" alt="llm-inference" title="LLM inference"> | the chip, its four corners cut | a model | 100 x 100 | 24 | 7 |
| **store** | <img src="iconSet/database.svg" width="43" alt="database" title="Database"> | the drum, with its lid | holds state | 96 x 100 | 32 | 11 |
| **queue** | <img src="iconSet/merge-queue.svg" width="68" alt="merge-queue" title="Merge queue"> | the drum on its side | holds what is waiting its turn | 150 x 72 | 24 | 5 |
| **gate** | <img src="iconSet/decision-model.svg" width="52" alt="decision-model" title="Decision model"> | the diamond | decides or limits, as a gate of its own in the flow (a decision, a suite of tests) | 115 x 115 | 16 | 19 |
| **trigger** | <img src="iconSet/trigger.svg" width="41" alt="trigger" title="Trigger"> | the circle of an event | starts a run; its colour says which side the event comes from | 90 x 90 | 8 | 17 |
| **sheet** | <img src="iconSet/production-issue.svg" width="56" alt="production-issue" title="Production issue"> | a sheet, its corner turned | written down and handed on | 124 x 78 lying, 90 x 104 upright | 8 | 15 |
| **channel** | <img src="iconSet/conversation.svg" width="45" alt="conversation" title="Conversation"> | the balloon | where people talk to the factory | 100 x 100 | 24 | 10 |
| **shield** | <img src="iconSet/access-policy.svg" width="45" alt="access-policy" title="Access policy"> | the shield | guards | 100 x 112 | 24 | 5 |
| **plinth** | <img src="iconSet/dev-environment.svg" width="72" alt="dev-environment" title="Dev environment"> | a plinth, wider at its foot | a place where things run | 160 x 90 | 16 | 6 |

Three things the outlines do not say, so that nobody reads them in:

- **The rounded box is a unit that runs when it is called.** In a workflow that is a step, and plain code does it unless its colour says a person does. In the Extensions family it is a capability an agent calls on (Skill, Plugin, Kiro Power, Hook, Rules and steering, Command, Custom agent): the same box in the knowledge blue.
- **A stage is a step of a pipeline, a diamond is a gate of its own.** Lint and Security scan pass or stop a change as a test does, and they are chevrons because a pipeline runs them among its stages; a suite of tests and a decision are diamonds because a diagram draws them as a gate the flow goes through.
- **Size is not rank.** A container has its one size (section 7 has the few steps); rank is said by height.

Zones (the 19 regions of the catalogue) have no file: the app keeps a zone a region.

## 2. The colour: which side of the factory (`SIDES`)

| Colour | For example | Side | Says | Families | Concepts |
| --- | --- | --- | --- | --- | --- |
| green `#0d8645` | <img src="iconSet/ephemeral-agent.svg" width="43" alt="ephemeral-agent" title="Ephemeral agent"> | agents | an agent does it | Agents, Agent processes | 27 |
| rose `#bb4f84` | <img src="iconSet/developer.svg" width="43" alt="developer" title="Developer"> | people | a person does it | People, Channels | 28 |
| amber `#ad6306` | <img src="iconSet/trigger.svg" width="41" alt="trigger" title="Trigger"> | control | starts a run or steers it | Triggers, Workflows, Decisions | 16 |
| teal `#02818c` | <img src="iconSet/production-issue.svg" width="56" alt="production-issue" title="Production issue"> | delivery | the change on its way to users | Work and code, CI/CD, Tests, Environments | 55 |
| violet `#8760ca` | <img src="iconSet/kiro-ide.svg" width="65" alt="kiro-ide" title="Kiro IDE"> | models | a model, and the harness it works in | Harnesses, Models | 23 |
| blue `#2675d1` | <img src="iconSet/short-term-memory.svg" width="43" alt="short-term-memory" title="Short-term memory"> | knowledge | what an agent knows and can use | Context, Extensions, Tools | 22 |
| red `#cc4740` | <img src="iconSet/access-policy.svg" width="45" alt="access-policy" title="Access policy"> | safety | limits what may happen | Access and safety | 8 |
| slate `#6a7687` | <img src="iconSet/step.svg" width="54" alt="step" title="Step"> | plain | no side: the general-purpose shapes | Flow, Architecture | 16 |

A side has a hue and a chroma; its lightness is found, not chosen: the lightest colour of the hue on which white stands 4.6 : 1. So the 8 have one luminance: white reads 4.60 to 4.65 : 1 on each, each stands 3.35 to 3.39 : 1 on the navy and 4.22 to 4.26 : 1 on paper, and in a grey print all of them are one grey (116 to 117 of 255). The run stops under 4.5 (white on a colour) or 3 (a colour on a stage). The amber is a dark orange, nearly brown: with a white sign on it and the navy behind it there is no lighter one. That is the price of white signs.

**Colour is a second reading, never the only one.** It mostly repeats what the outline says (a hexagon is green, a bust is rose) and adds something only for a step, a gate and a trigger, where it says who does it, who decides, or **which side the event comes from** (a circle is amber when the factory's own machinery fires it, rose when a person does, teal when it comes from the delivery line, green from an agent, blue from the files an agent reads). It cannot be the only thing that tells two concepts apart: teal and slate, violet and blue, amber and red are one colour to a red-green colour-blind reader (about one man in twelve), and all of them are one grey in print. For that reader the outline, the sign and the name carry everything. So the run stops on two concepts that are **one picture but for the colour**, whether the sign is the same or two signs that are one drawing at 40% (section 5). Allowed (`TWINS`): llm-inference and model, the hosted model of the Models family and the general-purpose one of Architecture.

A picture has two colours: its side's and white. There is no shade, no tint, no outline.

One picture is not made by these rules: Claude Platform is the picture of Claude Code with its face in the colour of its own shape.

## 3. Which outline a concept gets

Asked of every concept, in this order; the first answer stands. The facts are the catalogue's own (`src/model/defaults.ts`): the family a concept is filed in and the basic shape it has there.

**1. Has it a row of its own?** `ROWS` names the container of 15 concepts, each with its reason (section 4).

**2. Does its family draw this basic shape for another sort of thing?** (`FAMILIES[…].byKind`: 24 concepts.)

| Family | Basic shape | Container | Why | Concepts |
| --- | --- | --- | --- | --- |
| Agents | cloud | agent | a cloud is "an agent or an external system" in the catalogue: in this family, an agent | ephemeral-agent, always-on-agent, orchestrator, chief-of-staff, swarm, reviewer-agent, triage-agent, ci-fixer-agent, verifier-agent, watchdog |
| Agent processes | box | sheet | its record of a run: written down, not an act | agent-session |
| Channels | box | window | its screens: an app people open | review-app, app, agent-console |
| Models | hexagon | system | its gateway: a system in front of the models, not a model | llm-gateway |
| Extensions | box, hexagon | system | its servers: they run elsewhere | mcp-server, tool-gateway |
| Work and code | box | system | where the work is kept, not a piece of work | source-control, github, gitlab, azure-devops, repo, task-board |
| CI/CD | box | system | the product that watches the line, not a stage of it | monitoring |

**3. Does its basic shape say what it is?** (`KIND_SAYS`: 41 concepts.) A cylinder is a store. A pipe is a queue. A diamond is a gate. A person or actor is a person. A note or parallelogram is a sheet. A cloud is a system. (The catalogue's cloud is "an agent or an external system": question 2 has made it an agent in the Agents family already.)

**4. Otherwise the family's container** (`FAMILIES`, all 19):

| Family | Container | Side |
| --- | --- | --- |
| Agents | agent | agents |
| Agent processes | process | agents |
| People | person | people |
| Channels | channel | people |
| Triggers | trigger | control |
| Workflows | task | control |
| Decisions | gate | control |
| Harnesses | window | models |
| Models | chip | models |
| Context | sheet | knowledge |
| Extensions | task | knowledge |
| Tools | system | knowledge |
| Work and code | sheet | delivery |
| CI/CD | stage | delivery |
| Tests | gate | delivery |
| Environments | plinth | delivery |
| Access and safety | shield | safety |
| Flow | task | plain |
| Architecture | system | plain |

## 4. The rows the tables do not decide (`ROWS`)

A step, a gate and a trigger take the colour of **who does, decides or fires it**, and a trigger named after a thing of another family is on that family's side. A few concepts are another sort of thing than their family and their basic shape say. 28 rows, each with its reason; an empty cell is what the tables of section 3 (the outline) and section 2 (the colour) say.

| Concept | Outline | Colour | Why |
| --- | --- | --- | --- |
| agent-step | process | agents | an agent does this step |
| agent | agent | agents | an agent doing the work |
| human-step |  | people | a person does this step |
| approval-gate |  | people | a person decides here |
| decision-model |  | agents | a model decides here |
| chat-message |  | people | a person writes it (Channels) |
| incoming-email |  | people | a person writes it (Channels: email) |
| manual-run |  | people | a person starts it |
| agent-handoff |  | agents | an agent hands it over (Agent processes: handoff) |
| new-ticket |  | delivery | comes from the work tracker (Work and code: task) |
| pr-event |  | delivery | comes from a pull request (Work and code) |
| code-push |  | delivery | comes from source control (Work and code) |
| failed-build |  | delivery | comes from the pipeline (CI/CD: build) |
| alarm |  | delivery | comes from monitoring (CI/CD) |
| file-change |  | knowledge | comes from the files an agent reads (Context) |
| cicd-system, github-actions, gitlab-ci, jenkins, azure-pipelines, codepipeline | system |  | the product that runs the pipelines, not a stage of one |
| system-step | system |  | a system of record does this step |
| automation | stage |  | an automated stage of a pipeline |
| client | window |  | an app with a screen |
| function | task |  | plain code, run on demand |
| storage | store |  | it holds state |
| model | chip |  | a model |
| audit-log | sheet |  | a record that is read, not a safeguard |

(The evaluator stays on the control side, as its family is: the catalogue says "tests, evals or a model acting as judge", so it is not always a model.)

## 5. One pen: the sign and the rules

- The sign is a lucide icon (ISC License, © Lucide Contributors), its 24-unit grid drawn **46 units across in every container**, never scaled to fit. `split` and `merge` are turned a quarter clockwise, so that they read along the flow (`TURNED`).
- **One stroke: 4.5 units**, white, round caps and joins. The container's own marks are rules drawn with the same pen: the two rails of a system, the title rule of a window, the lid of a drum, the far end of a queue, the turned corner of a sheet. They read as the sign does, 4.6 : 1, which a darker shade of the colour did not. The lid is shallow, and the queue's far end is the whole ellipse of the drum's end, just inside the face: both belong to the container, where an arc alone stood beside the sign like a bracket.
- **One room.** A sign keeps **11 units** clear of its container's outline and rules and 3 units of face around it; the run stops under either. The nearest today: holdout-scenarios 11.3, aws-context 12.0, join 12.6, unit-tests 12.7. The least room by container: gate 11.3, system 12.0, person 14.3, stage 14.6, store 15.0, window 16.0, trigger 16.1, sheet 16.4, queue 16.5, task 18.6, agent 19.3, shield 19.4, process 21.3, channel 21.6, plinth 23.6, chip 28.5.
- **One weight.** The length of a sign's line stays between 0.5 and 1.6 times the median of the pack (138 units: 69 to 220); outside it the run stops. 5 signs are kept outside, each with its reason (`AS_IT_IS`): `question-mark` (45 units; decision): the conventional sign for a question, and nothing fuller says it. `arrow-right` (65 units; step): the plain step: an arrow and no more. `forward` (66 units; handoff, agent-handoff): the conventional sign for passing something on. `check-check` (68 units; whatsapp): two ticks, delivered and read: just under the band, and nothing fuller says it. `globe` (243 units; web-chat, kiro-web): the conventional sign for the web; its lines are far apart and stay open at 40%.
- **A sign never draws its own container** (`OWN`, below): no hexagon on a hexagon, person or part of a body on a bust, balloon on a balloon, screen or window on a window, chip on a chip, drum on a drum, sheet on a sheet, shield on a shield. The run stops; the concept takes another sign, or none where it is the plain member of its class. 4 are plain: **person, conversation, agent, database**.
- **Never drawn at all** (`NEVER_DRAWN`): `bot*` (a robot's head is a face), `ear` (a part of a body, drawn as such), `hand*` (a part of a body, drawn as such (hand, handshake)), `fishing-hook` (a pun on a word, and a squiggle at 40%), `telescope` (an object drawn for charm, and a blob at 40%), `sparkle*` (a sparkle), `wand*` (a sparkle), `smile*` (a face), `rocket` (an object drawn for charm). Section 8 says what the list is for.

| Container | Signs that draw its outline (a trailing * is "any name that begins so") |
| --- | --- |
| agent | `hexagon` |
| person | `user*`, `circle-user*`, `square-user*`, `contact*`, `eye*`, `scan-eye`, `ear*`, `hand*` |
| channel | `message*`, `bot-message*`, `speech` |
| window | `monitor*`, `app-window*`, `panel*`, `picture-in-picture*`, `laptop*`, `computer`, `tablet*` |
| chip | `cpu`, `microchip` |
| store | `database*`, `cylinder` |
| queue | `cylinder` |
| sheet | `file`, `file-*`, `files`, `sticky-note` |
| shield | `shield*` |
| gate | `diamond*` |
| trigger | `circle`, `circle-dot*`, `circle-small` |
| task | `square`, `rectangle-horizontal` |

**The same sign is the same thing, in two roles** (`SAME_SIGN`). Every sign that stands for more than one concept, anywhere in the pack, is named there with what the same thing is and for exactly which concepts; any other repeat stops the run. There are 28:

| Sign | Is | Stands for |
| --- | --- | --- |
| `hexagon` | an agent, with no more said | agent-step (process: a step it does); custom-agent (task: one defined in files) |
| `brain-circuit` | a model | llm-inference (chip: hosted); model (chip: the general-purpose shape); decision-model (gate: one that decides); llm-gateway (system: the door to them) |
| `wrench` | a tool in use | ci-fixer-agent (agent: the agent that repairs); tool-call (process: the call that uses one); tool-gateway (system: the door to them) |
| `server` | a server | computer (plinth: a machine to work on); service (system: a unit that serves requests) |
| `eye` | review | reviewer-agent (agent: the agent that reviews); code-review (sheet: the review, as a piece of work) |
| `list-checks` | a list ticked off item by item | triage-agent (agent: the agent that works through the intake); ci-pipeline (stage: the checks every change runs) |
| `forward` | handing work on | handoff (process: the agent's act); agent-handoff (trigger: the event it is for the next agent) |
| `code-xml` | code, written | developer (person: the person who writes it); opencode (window: the terminal agent whose own code is open) |
| `braces` | plain code | code-step (task: the step it does); claude-code (window: the coding agent named for it) |
| `stamp` | approval | approval-gate (gate: the gate); human-in-the-loop (person: the person who gives it) |
| `settings` | machinery | factory-engineer (person: the person who tunes it); automation (stage: a stage that runs without a person) |
| `mail` | email | email (channel: the channel); incoming-email (trigger: a letter arriving) |
| `clipboard-check` | a checklist signed off | review-app (window: the screen it is signed on); acceptance-tests (gate: the customer's criteria) |
| `zap` | an event starts it | trigger (trigger: any trigger); github-actions (system: the product that runs on repository events) |
| `git-pull-request-arrow` | a pull request | pull-request (sheet: the piece of work); pr-event (trigger: the event); github (system: the host that works by them) |
| `globe` | the web | web-chat (channel: the chat on a website); kiro-web (window: a session in a browser) |
| `cloud` | the cloud | cloud-session (window: a session on hosted machines); aws-context (system: live facts about the cloud estate) |
| `square-terminal` | a shell | terminal-agent (window: any agent at one); dev-environment (plinth: the environment where changes are tried in one) |
| `timer` | lives for one piece of work, then gone | ephemeral-agent (agent: the agent); preview-environment (plinth: the environment) |
| `activity` | the pulse of what is running | monitoring (system: the product that takes it); agent-console (window: the screen that shows it) |
| `hammer` | the build | build (stage: the stage); jenkins (system: the server that does it, as a product) |
| `cloud-cog` | a managed cloud service | bedrock (chip: for models); codepipeline (system: for pipelines) |
| `search` | kept to be searched | rag-db (store: the passages); audit-log (sheet: the record of who did what) |
| `archive` | the package | package (stage: the stage that bundles it); artifact-registry (store: where the bundles are kept) |
| `arrow-right-left` | a request and its response | api-call (trigger: the event); contract-tests (gate: the tests that both sides keep to what they agreed) |
| `radar` | keeps watch | watchdog (agent: the agent that sweeps for stalled work); monitor (trigger: the trigger that fires on one condition) |
| `triangle-exclamation-point` | an incident | alarm (trigger: the alarm that announces it); production-issue (sheet: the piece of work it becomes) |
| `key-round` | a secret: a key, a password | secret (sheet: the secrets themselves, kept as files); credential-vault (store: the store that holds them) |

**A gateway carries the sign of what it is the door to**: tools (`wrench`), models (`brain-circuit`); the general-purpose one, of Architecture, `router`. All three are systems: a square box with two rails.

**A harness's sign says its kind, its name says which product** (`HARNESS_KINDS`). The 16 harnesses are one violet window each, whatever the product. A harness with no kind, or with a sign that is not of its kind's family, stops the run.

| Kind | Its sign says | Harnesses (sign) |
| --- | --- | --- |
| command line | something typed: a prompt, a key, code | kiro-cli (`text-cursor-input`), claude-code (`braces`), codex-cli (`file-terminal`), deepseek-harness (`corner-down-left`), gemini-cli (`keyboard`), opencode (`code-xml`), terminal-agent (`square-terminal`) |
| editor | something of an editor: the pen, the caret, the tree of files, an add-on | kiro-ide (`pen-line`), cursor (`text-cursor`), vscode-copilot (`puzzle`), windsurf (`folder-tree`), ide (`list-tree`) |
| desktop assistant | the balloon: the app you talk to | claude-desktop (`messages-square`), chatgpt-desktop (`message-circle`) |
| hosted | where it runs: the web, the cloud | kiro-web (`globe`), cloud-session (`cloud`) |

- **Told apart at 40%.** Every sign is drawn as the app draws it at 40% (18 px across, pen 1.8 px), softened by 0.6 px and compared with every other sign in the same container (1: the same drawing). In one container and one colour the run stops at **0.82** and prints from 0.70 (54 pairs today; the closest: chat-message and incoming-email 0.81, source-control and repo 0.80, discord and web-chat 0.80, chatgpt-desktop and terminal-agent 0.80, verifier-agent and watchdog 0.80). In one container and two colours it stops at **0.85**: one picture but for the colour. (The critic who proposed the check measured 0.80 as "one drawing" on a 52-unit sign; on this one, with the same pen, the same pairs read 0.03 to 0.04 higher, and the two stops stand as much higher.) `NOTATION_ALIKE=name,name node scripts/themes/notation.mjs` prints these figures for any lucide names, to choose a sign before the run stops on it.
- Printed and not a stop: two names that are one drawing at 40% (0.85 and over) in one colour and two outlines, which a reader may take for one sign in two roles; the outline tells each pair apart. 8 today. 2 are one thing in two roles and may stay (`KINDRED`): new-ticket and task-item (a ticket: the event of a new one, and the piece of work); file-change and file-context (the files an agent reads: a change to them, and the files themselves). 6 are not, and are the next to cure when the table is touched: verifier-agent and agent-step (`badge-check`, `hexagon`: 0.88), product-person and web-chat (`target`, `globe`: 0.91), domain-owner and app (`square-check-big`, `square-pen`: 0.88), code-review and holdout-scenarios (`eye`, `eye-off`: 0.86), azure-devops and acceptance-tests (`clipboard-list`, `clipboard-check`: 0.94), codepipeline and deploy (`cloud-cog`, `cloud-upload`: 0.94).
- Two concepts never come out as one picture (same container, side and sign): the run stops.
- Which sign: `scripts/themes/glyphs.json`, shared by every generated theme (159 signs for 191 concepts here). This theme takes 60 otherwise (`SIGNS`), each with its reason; a row that says what the table says stops the run:

| Concept | The shared table | Here | Why |
| --- | --- | --- | --- |
| person | `user` | no sign | the bust is the sign: "user" on it is a person on a person |
| database | `database` | no sign | the drum is the sign: "database" on it is a drum on a drum |
| agent | `bot` | no sign | the hexagon is the sign: "bot" is a robot head, and a hexagon on it is a hexagon on a hexagon |
| conversation | `messages-square` | no sign | the balloon is the sign: "messages-square" on it is a balloon on a balloon |
| agent-step | `bot` | `hexagon` | the robot head ("bot") is never drawn: the notation's own sign for an agent |
| custom-agent | `bot` | `hexagon` | the robot head ("bot") is never drawn: the notation's own sign for an agent |
| telegram | `bot-message-square` | `megaphone` | "bot-message-square" is a robot head in a balloon, on a balloon: its public channels broadcast |
| web-chat | `message-circle` | `globe` | "message-circle" on a balloon is a balloon on a balloon: the chat on a website |
| rag-db | `database-search` | `search` | "database-search" on a drum is a drum on a drum: the search alone |
| inference-endpoint | `cpu` | `pc-case` | "cpu" on a chip is a chip on a chip: the machine you run it on |
| file-context | `files` | `notebook-text` | "files" on a sheet is sheets on a sheet: rules and notes, kept |
| app | `app-window` | `square-pen` | "app-window" on a window is a window on a window: what it is for, editing |
| agent-console | `monitor` | `activity` | "monitor" on a window is a screen on a screen: what it shows, the pulse of what is running |
| claude-desktop | `monitor` | `messages-square` | "monitor" on a window is a screen on a screen: a desktop assistant is the app you talk to |
| chatgpt-desktop | `picture-in-picture-2` | `message-circle` | "picture-in-picture-2" on a window is a window on a window: a desktop assistant is the app you talk to |
| ide | `panels-top-left` | `list-tree` | "panels-top-left" on a window is a window on a window: the tree of files every editor has |
| client | `monitor-smartphone` | `mouse-pointer-click` | "monitor-smartphone" on a window is a screen on a screen: where people click |
| domain-owner | `user-check` | `square-check-big` | "user-check" on a bust is a person on a person: the check, in the box that gives it the weight of its neighbours (a ring is the product person's target at 40%) |
| factory-engineer | `user-cog` | `settings` | "user-cog" on a bust is a person on a person: the cog alone |
| reviewer | `eye` | `search-check` | no part of a body on a person ("eye"): looks closely, then passes it |
| access-policy | `shield-check` | `lock` | "shield-check" on a shield is a shield on a shield, and the check alone is a third of the weight of its neighbours: who may open what |
| audit-log | `file-search` | `search` | a sheet now, and "file-search" on a sheet is a sheet on a sheet: the search alone |
| human-in-the-loop | `hand` | `stamp` | a hand is never drawn: the approval gate's own stamp, in the approver's hands |
| ask-person | `hand` | `message-circle-question-mark` | a hand is never drawn: it asks, and waits for the answer |
| listener | `ear` | `satellite-dish` | an ear is never drawn: it is pointed at a stream and waits for a signal |
| contract-tests | `handshake` | `arrow-right-left` | a handshake is never drawn: the request and the response two services agreed on |
| hook | `fishing-hook` | `corner-down-right` | the fishing hook is a pun and a squiggle at 40%: the flow turns aside at a set point and goes on |
| monitor | `telescope` | `radar` | the telescope is an object and a blob at 40%: it keeps watch, as the watchdog does |
| on-call | `bell-ring` | `bell` | the bell without its rings: an accent is not drawn |
| production-issue | `siren` | `triangle-exclamation-point` | the siren with its rays is an accent: the incident is the alarm's own sign, as a piece of work |
| jenkins | `server` | `hammer` | "server" in a railed box is service but for the colour: the build server is the build, as a product |
| cache | `memory-stick` | `fast-forward` | "memory-stick" in a drum is short-term-memory but for the colour: the store that is there to be fast |
| storage | `hard-drive` | `folder-open` | "hard-drive" in a drum is long-term-memory but for the colour: files and objects, kept |
| tool-gateway | `router` | `wrench` | "router" in a railed box is gateway but for the colour: a gateway carries the sign of what it is the door to, tools |
| llm-gateway | `router` | `brain-circuit` | "router" in a railed box is gateway but for the colour: a gateway carries the sign of what it is the door to, models |
| function | `square-function` | `variable` | "square-function" is saved-command's "square-slash" at 40% but for the colour: f of x, without the frame |
| security-tests | `shield-exclamation-point` | `crosshair` | "shield-exclamation-point" is guardrail's "shield-ban" at 40% but for the colour: the defences are aimed at on purpose |
| github | `git-fork` | `git-pull-request-arrow` | "git-fork" is spawn-sub-agents, another thing: the host that works by pull requests carries the pull request |
| integration-tests | `puzzle` | `link` | "puzzle" is VS Code + Copilot, another thing: the pieces, linked |
| codepipeline | `route` | `cloud-cog` | "route" is OpenRouter, another thing: a managed cloud service, as Bedrock is |
| context-graph | `network` | `chart-network` | "network" is the orchestrator, another thing: nodes and their links, drawn as a graph |
| preview-environment | `scan-eye` | `timer` | "scan-eye" is reflection, another thing: it lives for one change, as the ephemeral agent for one task |
| production | `globe` | `users-round` | "globe" is the web (web chat, a session in a browser), another thing: where the users are |
| deepseek-harness | `chevrons-right` | `corner-down-left` | "chevrons-right" is a third of the weight of its neighbours: the key that enters what was typed |
| terminal-agent | `terminal` | `square-terminal` | "terminal" is a third of the weight of its neighbours: the same prompt, in its frame |
| dev-environment | `terminal` | `square-terminal` | "terminal" is a third of the weight of its neighbours: the same prompt, in its frame |
| code-push | `git-commit-horizontal` | `arrow-up-from-line` | "git-commit-horizontal" is a hairline with a dot: the push, upwards from the line |
| swarm | `boxes` | `component` | "boxes" is twice the weight of its neighbours and a blob at 40%: four of one kind, together |
| artifact-registry | `warehouse` | `archive` | "warehouse" is the heaviest sign of the stores and the tightest: where the packages are kept carries the package stage's own sign |
| traces | `chart-no-axes-gantt` | `chart-gantt` | "chart-no-axes-gantt" is three short strokes: the same spans on their axes |
| spec | `pencil-ruler` | `ruler` | "pencil-ruler" fills at small sizes: the ruler alone |
| external | `building-complex` | `landmark` | "building-complex" is over the heaviest a sign may be: an institution, another organisation's |
| budget | `scale` | `coins` | the scales say law or fairness: what may be spent |
| credential-vault | `landmark` | `key-round` | a bank building is a pun in two steps, and the vault door is a crossed box under this pen (the sign for "close"): the key the secret carries, in the drum that says a store |
| holdout-scenarios | `lock` | `eye-off` | a lock says a security gate: the scenarios are hidden from the agent that is graded |
| service-twin | `replace` | `copy` | "replace" is nothing at 40%: a copy that stands in for the real one |
| chief-of-staff | `signpost-big` | `navigation` | the signpost is a cross at 40%, and a compass is one more ring among the agents: the heading, which keeps the whole factory on course |
| windsurf | `folder-code` | `folder-tree` | "folder-code" is gemini-cli's keyboard at 40%: the tree of the codebase it works across |
| task-board | `square-kanban` | `kanban` | "square-kanban" is azure-devops and repo at 40%: the columns without the frame |
| repo | `book-bookmark` | `book-open` | "book-bookmark" is azure-devops at 40%: the volume, open |

## 6. Body, face and a shape recoloured

Each outline is drawn twice: the **body** is the whole outline (`data-role="body"`, so it takes the shape's colour), the **face** the same outline 5 units in, in the side's colour, with the rules and the sign on it (a balloon's face is its box, without the tail). In the theme's own colours the two are one surface. When a shape is recoloured, the user's colour is its rim (and its walls in 3D): the face keeps the side, so the white sign reads 4.6 : 1 whatever colour is chosen.

## 7. Standing in 3D, the name, the footprint

- Heights are a ladder of 8 that says how long a thing stays (`LADDER`). **8**: what passes (trigger, sheet). **16**: a step, a gate, the ground things run on (process, task, gate, stage, plinth). **24**: what works or runs (agent, person, system, window, chip, queue, channel, shield). **32**: what holds state (store). One rung up where the catalogue stands a concept at least half as tall again as its basic shape (always-on-agent, orchestrator, chief-of-staff, swarm, inference-endpoint, sagemaker-endpoint, source-control, github, gitlab, azure-devops, service, storage), one rung down where it stands it at half or less (agent-session, short-term-memory, checkpoint; agent-session is on the lowest rung already). 5 heights in all: 8, 16, 24, 32, 40. Rank is said by height, never by size.
- The face stands one step over the body (`data-raise="1"`), so every shape is a plate on a base; nothing else is raised. A person's head stands no higher than the shoulders. The name goes under the picture.
- **A container has one size.** One that fills its frame (process, task, system, window, chip, queue, sheet, stage, plinth) takes a step of 15% up or down only where its own size is more than 15% from the concept's picture in `tiles`, which the owner's diagrams are laid out for: never whatever number fits. One with proportions of its own (agent, person, store, gate, trigger, channel, shield) has one size whatever the tile, and is drawn smaller only where it would stand more than 15% over the tile; a diamond whose tile is too shallow for a square lies along the flow, as far as the tile allows. The sizes in the pack that are not the container's own:

| Container | Own size | Other sizes in the pack |
| --- | --- | --- |
| task | 120 x 80 | 91 x 80: function |
| system | 110 x 90 | 126 x 90: llm-gateway, tool-gateway. 96 x 90: aws-context |
| window | 144 x 100 | 109 x 100: review-app, app, agent-console, client |
| queue | 150 x 72 | 130 x 95: inbox. 130 x 83: event-stream |
| gate | 115 x 115 | 138 x 92: join |
| sheet | 124 x 78, 90 x 104 | 124 x 90: agent-session |
| stage | 124 x 72 | 189 x 72: ci-pipeline, cd-pipeline |

25 sizes in all. None is over the tile by more than 15%. 7 are under 85% of it one way, all of them containers with proportions of their own (orchestrator, chief-of-staff, swarm, human-in-the-loop, skill-registry, artifact-registry, checkpoint).

## 8. Never

- A face, a mascot, a robot head, a part of a body, a sparkle, a shadow, a gradient, an outline, a texture, a shade.
- **An object drawn for charm.** A sign is a symbol of the function, not a thing you could pick up: where the shared table has a pun on a word (the fishing hook), a prop that is a blob at 40% (the telescope) or an accent beside the sign (the rings of a bell, the rays of a siren), this set takes the plain sign. `NEVER_DRAWN` holds the list, so that it is not left to each review. Kept, as the conventional sign of their function in sets of this kind: `gavel`, `microscope`, `flask-conical`, `hammer`, `truck`, `stethoscope`, `graduation-cap`, `moon`, `plug-zap`, `stamp` (the plug's bolt is the word "power", not an accent).
- A product's logo or colours: a product has the container of what it is and a sign for what it does.
- A second sign, a corner badge, a sign scaled to fit, a colour outside the table, a container chosen for its looks, a row in `ROWS`, `SIGNS`, `SAME_SIGN`, `AS_IT_IS`, `TWINS` or `KINDRED` without its reason.

## 9. Adding a concept

A new concept in a known family needs a sign in `glyphs.json` and nothing here. It needs a row in `ROWS` only when its family and its basic shape say the wrong thing about who does it or what it is; a new family needs one line in `FAMILIES`; a new harness its kind in `HARNESS_KINDS`. The generator stops, and says what to do, when a family has no line, when two pictures are one or one but for the colour, when a sign draws its own container, repeats without being the same thing, is one drawing with a neighbour's at 40%, is far lighter or heavier than the rest, or comes too near its outline, and when a colour stops reading.

## 10. Beside the other generated sets

- **Signs.** The generated sets share the sign table (`scripts/themes/glyphs.json`) and each has its own grammar. Many of the reasons in `SIGNS` are this set's own laws (a sign never draws its container; a repeated sign is the same thing), so another set may rightly take another sign for the same concept. A cure that every set makes the same way belongs in the shared table; its row here then stops the run until it is taken out.
- **Outlines.** Someone who switches a diagram from one set to another should not see an outline change its meaning. Most of the outlines here are a trade's own symbol and mean what they mean anywhere: the bust, the balloon, the window, the drum, the diamond, the sheet, the chevron, the shield. The ones to compare whenever another set is touched are those a set could give another meaning: the square box with two rails (here a system: the flow chart's "predefined process", something defined elsewhere and called by its name), the circle (here an event that starts a run, as in BPMN), the rounded box (here a step or a capability that runs when called, BPMN's task), the hexagon (an agent), the bar with pointed ends (work an agent does) and the plinth (a place where things run).

## 11. Every concept

All 195, in the order of the catalogue: the picture, then the outline, the colour and the sign that make it, its size and how tall it stands.

| Picture | Concept | Name | Family | Outline | Colour | Sign | Size | Stands |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| <img src="iconSet/ephemeral-agent.svg" width="34" alt="ephemeral-agent" title="Ephemeral agent"> | ephemeral-agent | Ephemeral agent | Agents | agent | green (agents) | `timer` | 96 x 110 | 24 |
| <img src="iconSet/always-on-agent.svg" width="34" alt="always-on-agent" title="Always-on agent"> | always-on-agent | Always-on agent | Agents | agent | green (agents) | `infinity` | 96 x 110 | 32 |
| <img src="iconSet/orchestrator.svg" width="34" alt="orchestrator" title="Orchestrator"> | orchestrator | Orchestrator | Agents | agent | green (agents) | `network` | 96 x 110 | 32 |
| <img src="iconSet/chief-of-staff.svg" width="34" alt="chief-of-staff" title="Chief of staff"> | chief-of-staff | Chief of staff | Agents | agent | green (agents) | `navigation` | 96 x 110 | 32 |
| <img src="iconSet/swarm.svg" width="34" alt="swarm" title="Swarm"> | swarm | Swarm | Agents | agent | green (agents) | `component` | 96 x 110 | 32 |
| <img src="iconSet/reviewer-agent.svg" width="34" alt="reviewer-agent" title="Reviewer agent"> | reviewer-agent | Reviewer agent | Agents | agent | green (agents) | `eye` | 96 x 110 | 24 |
| <img src="iconSet/triage-agent.svg" width="34" alt="triage-agent" title="Triage agent"> | triage-agent | Triage agent | Agents | agent | green (agents) | `list-checks` | 96 x 110 | 24 |
| <img src="iconSet/ci-fixer-agent.svg" width="34" alt="ci-fixer-agent" title="CI fixer"> | ci-fixer-agent | CI fixer | Agents | agent | green (agents) | `wrench` | 96 x 110 | 24 |
| <img src="iconSet/verifier-agent.svg" width="34" alt="verifier-agent" title="Verifier agent"> | verifier-agent | Verifier agent | Agents | agent | green (agents) | `badge-check` | 96 x 110 | 24 |
| <img src="iconSet/watchdog.svg" width="34" alt="watchdog" title="Watchdog"> | watchdog | Watchdog | Agents | agent | green (agents) | `radar` | 96 x 110 | 24 |
| <img src="iconSet/agent-loop.svg" width="48" alt="agent-loop" title="Agent loop"> | agent-loop | Agent loop | Agent processes | process | green (agents) | `repeat` | 136 x 90 | 16 |
| <img src="iconSet/planning.svg" width="48" alt="planning" title="Planning"> | planning | Planning | Agent processes | process | green (agents) | `list-ordered` | 136 x 90 | 16 |
| <img src="iconSet/tool-call.svg" width="48" alt="tool-call" title="Tool call"> | tool-call | Tool call | Agent processes | process | green (agents) | `wrench` | 136 x 90 | 16 |
| <img src="iconSet/reflection.svg" width="48" alt="reflection" title="Reflection"> | reflection | Reflection | Agent processes | process | green (agents) | `scan-eye` | 136 x 90 | 16 |
| <img src="iconSet/self-learning-loop.svg" width="48" alt="self-learning-loop" title="Self-learning loop"> | self-learning-loop | Self-learning loop | Agent processes | process | green (agents) | `trending-up` | 136 x 90 | 16 |
| <img src="iconSet/dreaming.svg" width="48" alt="dreaming" title="Dreaming"> | dreaming | Dreaming | Agent processes | process | green (agents) | `moon` | 136 x 90 | 16 |
| <img src="iconSet/memory-consolidation.svg" width="48" alt="memory-consolidation" title="Memory consolidation"> | memory-consolidation | Memory consolidation | Agent processes | process | green (agents) | `hard-drive-download` | 136 x 90 | 16 |
| <img src="iconSet/context-compaction.svg" width="48" alt="context-compaction" title="Context compaction"> | context-compaction | Context compaction | Agent processes | process | green (agents) | `shrink` | 136 x 90 | 16 |
| <img src="iconSet/spawn-sub-agents.svg" width="48" alt="spawn-sub-agents" title="Spawn sub-agents"> | spawn-sub-agents | Spawn sub-agents | Agent processes | process | green (agents) | `git-fork` | 136 x 90 | 16 |
| <img src="iconSet/handoff.svg" width="48" alt="handoff" title="Handoff"> | handoff | Handoff | Agent processes | process | green (agents) | `forward` | 136 x 90 | 16 |
| <img src="iconSet/agent-session.svg" width="43" alt="agent-session" title="Session"> | agent-session | Session | Agent processes | sheet | green (agents) | `scroll-text` | 124 x 90 | 8 |
| <img src="iconSet/post-message.svg" width="48" alt="post-message" title="Post to conversation"> | post-message | Post to conversation | Agent processes | process | green (agents) | `send` | 136 x 90 | 16 |
| <img src="iconSet/ask-person.svg" width="48" alt="ask-person" title="Ask a person"> | ask-person | Ask a person | Agent processes | process | green (agents) | `message-circle-question-mark` | 136 x 90 | 16 |
| <img src="iconSet/developer.svg" width="34" alt="developer" title="Developer"> | developer | Developer | People | person | rose (people) | `code-xml` | 96 x 116 | 24 |
| <img src="iconSet/product-person.svg" width="34" alt="product-person" title="Product person"> | product-person | Product person | People | person | rose (people) | `target` | 96 x 116 | 24 |
| <img src="iconSet/person.svg" width="34" alt="person" title="Person"> | person | Person | People | person | rose (people) | none | 96 x 116 | 24 |
| <img src="iconSet/user.svg" width="34" alt="user" title="User"> | user | User | People | person | rose (people) | `mouse-pointer-2` | 96 x 116 | 24 |
| <img src="iconSet/reviewer.svg" width="34" alt="reviewer" title="Reviewer"> | reviewer | Reviewer | People | person | rose (people) | `search-check` | 96 x 116 | 24 |
| <img src="iconSet/on-call.svg" width="34" alt="on-call" title="On-call engineer"> | on-call | On-call engineer | People | person | rose (people) | `bell` | 96 x 116 | 24 |
| <img src="iconSet/human-in-the-loop.svg" width="34" alt="human-in-the-loop" title="Human in the loop"> | human-in-the-loop | Human in the loop | People | person | rose (people) | `stamp` | 96 x 116 | 24 |
| <img src="iconSet/domain-owner.svg" width="34" alt="domain-owner" title="Domain owner"> | domain-owner | Domain owner | People | person | rose (people) | `square-check-big` | 96 x 116 | 24 |
| <img src="iconSet/factory-engineer.svg" width="34" alt="factory-engineer" title="Factory engineer"> | factory-engineer | Factory engineer | People | person | rose (people) | `settings` | 96 x 116 | 24 |
| <img src="iconSet/slack.svg" width="35" alt="slack" title="Slack"> | slack | Slack | Channels | channel | rose (people) | `hash` | 100 x 100 | 24 |
| <img src="iconSet/teams.svg" width="35" alt="teams" title="Microsoft Teams"> | teams | Microsoft Teams | Channels | channel | rose (people) | `video` | 100 x 100 | 24 |
| <img src="iconSet/discord.svg" width="35" alt="discord" title="Discord"> | discord | Discord | Channels | channel | rose (people) | `headset` | 100 x 100 | 24 |
| <img src="iconSet/telegram.svg" width="35" alt="telegram" title="Telegram"> | telegram | Telegram | Channels | channel | rose (people) | `megaphone` | 100 x 100 | 24 |
| <img src="iconSet/whatsapp.svg" width="35" alt="whatsapp" title="WhatsApp"> | whatsapp | WhatsApp | Channels | channel | rose (people) | `check-check` | 100 x 100 | 24 |
| <img src="iconSet/email.svg" width="35" alt="email" title="Email"> | email | Email | Channels | channel | rose (people) | `mail` | 100 x 100 | 24 |
| <img src="iconSet/sms.svg" width="35" alt="sms" title="Text message"> | sms | Text message | Channels | channel | rose (people) | `smartphone` | 100 x 100 | 24 |
| <img src="iconSet/web-chat.svg" width="35" alt="web-chat" title="Web chat"> | web-chat | Web chat | Channels | channel | rose (people) | `globe` | 100 x 100 | 24 |
| <img src="iconSet/voice.svg" width="35" alt="voice" title="Voice"> | voice | Voice | Channels | channel | rose (people) | `mic` | 100 x 100 | 24 |
| <img src="iconSet/conversation.svg" width="35" alt="conversation" title="Conversation"> | conversation | Conversation | Channels | channel | rose (people) | none | 100 x 100 | 24 |
| <img src="iconSet/inbox.svg" width="46" alt="inbox" title="Inbox"> | inbox | Inbox | Channels | queue | rose (people) | `inbox` | 130 x 95 | 24 |
| <img src="iconSet/review-app.svg" width="38" alt="review-app" title="Review app"> | review-app | Review app | Channels | window | rose (people) | `clipboard-check` | 109 x 100 | 24 |
| <img src="iconSet/app.svg" width="38" alt="app" title="App"> | app | App | Channels | window | rose (people) | `square-pen` | 109 x 100 | 24 |
| <img src="iconSet/agent-console.svg" width="38" alt="agent-console" title="Agent console"> | agent-console | Agent console | Channels | window | rose (people) | `activity` | 109 x 100 | 24 |
| <img src="iconSet/trigger.svg" width="31" alt="trigger" title="Trigger"> | trigger | Trigger | Triggers | trigger | amber (control) | `zap` | 90 x 90 | 8 |
| <img src="iconSet/webhook.svg" width="31" alt="webhook" title="Webhook"> | webhook | Webhook | Triggers | trigger | amber (control) | `webhook` | 90 x 90 | 8 |
| <img src="iconSet/schedule.svg" width="31" alt="schedule" title="Schedule or routine"> | schedule | Schedule or routine | Triggers | trigger | amber (control) | `calendar-clock` | 90 x 90 | 8 |
| <img src="iconSet/chat-message.svg" width="31" alt="chat-message" title="Chat message"> | chat-message | Chat message | Triggers | trigger | rose (people) | `message-square-text` | 90 x 90 | 8 |
| <img src="iconSet/new-ticket.svg" width="31" alt="new-ticket" title="New ticket"> | new-ticket | New ticket | Triggers | trigger | teal (delivery) | `ticket-plus` | 90 x 90 | 8 |
| <img src="iconSet/pr-event.svg" width="31" alt="pr-event" title="Pull request event"> | pr-event | Pull request event | Triggers | trigger | teal (delivery) | `git-pull-request-arrow` | 90 x 90 | 8 |
| <img src="iconSet/code-push.svg" width="31" alt="code-push" title="Code push"> | code-push | Code push | Triggers | trigger | teal (delivery) | `arrow-up-from-line` | 90 x 90 | 8 |
| <img src="iconSet/failed-build.svg" width="31" alt="failed-build" title="Failed build"> | failed-build | Failed build | Triggers | trigger | teal (delivery) | `octagon-x` | 90 x 90 | 8 |
| <img src="iconSet/alarm.svg" width="31" alt="alarm" title="Alarm"> | alarm | Alarm | Triggers | trigger | teal (delivery) | `triangle-exclamation-point` | 90 x 90 | 8 |
| <img src="iconSet/incoming-email.svg" width="31" alt="incoming-email" title="Incoming email"> | incoming-email | Incoming email | Triggers | trigger | rose (people) | `mail` | 90 x 90 | 8 |
| <img src="iconSet/event-message.svg" width="31" alt="event-message" title="Event or queue message"> | event-message | Event or queue message | Triggers | trigger | amber (control) | `radio` | 90 x 90 | 8 |
| <img src="iconSet/file-change.svg" width="31" alt="file-change" title="File change"> | file-change | File change | Triggers | trigger | blue (knowledge) | `file-diff` | 90 x 90 | 8 |
| <img src="iconSet/api-call.svg" width="31" alt="api-call" title="API call"> | api-call | API call | Triggers | trigger | amber (control) | `arrow-right-left` | 90 x 90 | 8 |
| <img src="iconSet/manual-run.svg" width="31" alt="manual-run" title="Manual run"> | manual-run | Manual run | Triggers | trigger | rose (people) | `play` | 90 x 90 | 8 |
| <img src="iconSet/agent-handoff.svg" width="31" alt="agent-handoff" title="Handoff from an agent"> | agent-handoff | Handoff from an agent | Triggers | trigger | green (agents) | `forward` | 90 x 90 | 8 |
| <img src="iconSet/event-stream.svg" width="46" alt="event-stream" title="Event stream"> | event-stream | Event stream | Triggers | queue | amber (control) | `rss` | 130 x 83 | 24 |
| <img src="iconSet/listener.svg" width="31" alt="listener" title="Listener"> | listener | Listener | Triggers | trigger | amber (control) | `satellite-dish` | 90 x 90 | 8 |
| <img src="iconSet/monitor.svg" width="31" alt="monitor" title="Monitor"> | monitor | Monitor | Triggers | trigger | amber (control) | `radar` | 90 x 90 | 8 |
| <img src="iconSet/agent-step.svg" width="48" alt="agent-step" title="Agent step"> | agent-step | Agent step | Workflows | process | green (agents) | `hexagon` | 136 x 90 | 16 |
| <img src="iconSet/code-step.svg" width="42" alt="code-step" title="Step in code"> | code-step | Step in code | Workflows | task | amber (control) | `braces` | 120 x 80 | 16 |
| <img src="iconSet/wait.svg" width="42" alt="wait" title="Wait"> | wait | Wait | Workflows | task | amber (control) | `hourglass` | 120 x 80 | 16 |
| <img src="iconSet/batch.svg" width="42" alt="batch" title="Batch"> | batch | Batch | Workflows | task | amber (control) | `package` | 120 x 80 | 16 |
| <img src="iconSet/join.svg" width="48" alt="join" title="Join"> | join | Join | Workflows | gate | amber (control) | `merge` | 138 x 92 | 16 |
| <img src="iconSet/kiro-ide.svg" width="50" alt="kiro-ide" title="Kiro IDE"> | kiro-ide | Kiro IDE | Harnesses | window | violet (models) | `pen-line` | 144 x 100 | 24 |
| <img src="iconSet/kiro-cli.svg" width="50" alt="kiro-cli" title="Kiro CLI"> | kiro-cli | Kiro CLI | Harnesses | window | violet (models) | `text-cursor-input` | 144 x 100 | 24 |
| <img src="iconSet/kiro-web.svg" width="50" alt="kiro-web" title="Kiro web session"> | kiro-web | Kiro web session | Harnesses | window | violet (models) | `globe` | 144 x 100 | 24 |
| <img src="iconSet/claude-code.svg" width="50" alt="claude-code" title="Claude Code"> | claude-code | Claude Code | Harnesses | window | violet (models) | `braces` | 144 x 100 | 24 |
| <img src="iconSet/claude-desktop.svg" width="50" alt="claude-desktop" title="Claude Desktop"> | claude-desktop | Claude Desktop | Harnesses | window | violet (models) | `messages-square` | 144 x 100 | 24 |
| <img src="iconSet/chatgpt-desktop.svg" width="50" alt="chatgpt-desktop" title="ChatGPT Desktop"> | chatgpt-desktop | ChatGPT Desktop | Harnesses | window | violet (models) | `message-circle` | 144 x 100 | 24 |
| <img src="iconSet/codex-cli.svg" width="50" alt="codex-cli" title="Codex CLI"> | codex-cli | Codex CLI | Harnesses | window | violet (models) | `file-terminal` | 144 x 100 | 24 |
| <img src="iconSet/deepseek-harness.svg" width="50" alt="deepseek-harness" title="DeepSeek harness"> | deepseek-harness | DeepSeek harness | Harnesses | window | violet (models) | `corner-down-left` | 144 x 100 | 24 |
| <img src="iconSet/gemini-cli.svg" width="50" alt="gemini-cli" title="Gemini CLI"> | gemini-cli | Gemini CLI | Harnesses | window | violet (models) | `keyboard` | 144 x 100 | 24 |
| <img src="iconSet/cursor.svg" width="50" alt="cursor" title="Cursor"> | cursor | Cursor | Harnesses | window | violet (models) | `text-cursor` | 144 x 100 | 24 |
| <img src="iconSet/vscode-copilot.svg" width="50" alt="vscode-copilot" title="VS Code with Copilot"> | vscode-copilot | VS Code with Copilot | Harnesses | window | violet (models) | `puzzle` | 144 x 100 | 24 |
| <img src="iconSet/windsurf.svg" width="50" alt="windsurf" title="Windsurf"> | windsurf | Windsurf | Harnesses | window | violet (models) | `folder-tree` | 144 x 100 | 24 |
| <img src="iconSet/opencode.svg" width="50" alt="opencode" title="OpenCode"> | opencode | OpenCode | Harnesses | window | violet (models) | `code-xml` | 144 x 100 | 24 |
| <img src="iconSet/ide.svg" width="50" alt="ide" title="IDE"> | ide | IDE | Harnesses | window | violet (models) | `list-tree` | 144 x 100 | 24 |
| <img src="iconSet/terminal-agent.svg" width="50" alt="terminal-agent" title="Terminal agent"> | terminal-agent | Terminal agent | Harnesses | window | violet (models) | `square-terminal` | 144 x 100 | 24 |
| <img src="iconSet/cloud-session.svg" width="50" alt="cloud-session" title="Cloud agent session"> | cloud-session | Cloud agent session | Harnesses | window | violet (models) | `cloud` | 144 x 100 | 24 |
| <img src="iconSet/llm-inference.svg" width="35" alt="llm-inference" title="LLM inference"> | llm-inference | LLM inference | Models | chip | violet (models) | `brain-circuit` | 100 x 100 | 24 |
| <img src="iconSet/bedrock.svg" width="35" alt="bedrock" title="AWS Bedrock"> | bedrock | AWS Bedrock | Models | chip | violet (models) | `cloud-cog` | 100 x 100 | 24 |
| <img src="iconSet/openrouter.svg" width="35" alt="openrouter" title="OpenRouter"> | openrouter | OpenRouter | Models | chip | violet (models) | `route` | 100 x 100 | 24 |
| <img src="iconSet/llm-gateway.svg" width="44" alt="llm-gateway" title="LLM gateway"> | llm-gateway | LLM gateway | Models | system | violet (models) | `brain-circuit` | 126 x 90 | 24 |
| <img src="iconSet/inference-endpoint.svg" width="35" alt="inference-endpoint" title="Inference endpoint"> | inference-endpoint | Inference endpoint | Models | chip | violet (models) | `pc-case` | 100 x 100 | 32 |
| <img src="iconSet/sagemaker-endpoint.svg" width="35" alt="sagemaker-endpoint" title="SageMaker endpoint"> | sagemaker-endpoint | SageMaker endpoint | Models | chip | violet (models) | `server-cog` | 100 x 100 | 32 |
| <img src="iconSet/embedding-model.svg" width="35" alt="embedding-model" title="Embedding model"> | embedding-model | Embedding model | Models | chip | violet (models) | `axis-3d` | 100 x 100 | 24 |
| <img src="iconSet/decision-model.svg" width="40" alt="decision-model" title="Decision model"> | decision-model | Decision model | Decisions | gate | green (agents) | `brain-circuit` | 115 x 115 | 16 |
| <img src="iconSet/evaluator.svg" width="40" alt="evaluator" title="Evaluator"> | evaluator | Evaluator | Decisions | gate | amber (control) | `gavel` | 115 x 115 | 16 |
| <img src="iconSet/guardrail.svg" width="40" alt="guardrail" title="Guardrail"> | guardrail | Guardrail | Decisions | gate | amber (control) | `shield-ban` | 115 x 115 | 16 |
| <img src="iconSet/approval-gate.svg" width="40" alt="approval-gate" title="Approval gate"> | approval-gate | Approval gate | Decisions | gate | rose (people) | `stamp` | 115 x 115 | 16 |
| <img src="iconSet/filter.svg" width="40" alt="filter" title="Filter"> | filter | Filter | Decisions | gate | amber (control) | `funnel` | 115 x 115 | 16 |
| <img src="iconSet/risk-router.svg" width="40" alt="risk-router" title="Risk router"> | risk-router | Risk router | Decisions | gate | amber (control) | `split` | 115 x 115 | 16 |
| <img src="iconSet/short-term-memory.svg" width="34" alt="short-term-memory" title="Short-term memory"> | short-term-memory | Short-term memory | Context | store | blue (knowledge) | `memory-stick` | 96 x 100 | 24 |
| <img src="iconSet/long-term-memory.svg" width="34" alt="long-term-memory" title="Long-term memory"> | long-term-memory | Long-term memory | Context | store | blue (knowledge) | `hard-drive` | 96 x 100 | 32 |
| <img src="iconSet/rag-db.svg" width="34" alt="rag-db" title="RAG DB"> | rag-db | RAG DB | Context | store | blue (knowledge) | `search` | 96 x 100 | 32 |
| <img src="iconSet/aws-context.svg" width="34" alt="aws-context" title="AWS context"> | aws-context | AWS context | Context | system | blue (knowledge) | `cloud` | 96 x 90 | 24 |
| <img src="iconSet/file-context.svg" width="31" alt="file-context" title="File-based context"> | file-context | File-based context | Context | sheet | blue (knowledge) | `notebook-text` | 90 x 104 | 8 |
| <img src="iconSet/spec.svg" width="31" alt="spec" title="Spec"> | spec | Spec | Context | sheet | blue (knowledge) | `ruler` | 90 x 104 | 8 |
| <img src="iconSet/memory-index.svg" width="31" alt="memory-index" title="Memory index"> | memory-index | Memory index | Context | sheet | blue (knowledge) | `bookmark` | 90 x 104 | 8 |
| <img src="iconSet/context-graph.svg" width="34" alt="context-graph" title="Context graph"> | context-graph | Context graph | Context | store | blue (knowledge) | `chart-network` | 96 x 100 | 32 |
| <img src="iconSet/folder.svg" width="31" alt="folder" title="Folder"> | folder | Folder | Context | sheet | blue (knowledge) | `folder` | 90 x 104 | 8 |
| <img src="iconSet/skill.svg" width="42" alt="skill" title="Skill"> | skill | Skill | Extensions | task | blue (knowledge) | `graduation-cap` | 120 x 80 | 16 |
| <img src="iconSet/plugin.svg" width="42" alt="plugin" title="Plugin"> | plugin | Plugin | Extensions | task | blue (knowledge) | `blocks` | 120 x 80 | 16 |
| <img src="iconSet/kiro-power.svg" width="42" alt="kiro-power" title="Kiro Power"> | kiro-power | Kiro Power | Extensions | task | blue (knowledge) | `plug-zap` | 120 x 80 | 16 |
| <img src="iconSet/mcp-server.svg" width="39" alt="mcp-server" title="Tool or MCP server"> | mcp-server | Tool or MCP server | Extensions | system | blue (knowledge) | `plug` | 110 x 90 | 24 |
| <img src="iconSet/hook.svg" width="42" alt="hook" title="Hook"> | hook | Hook | Extensions | task | blue (knowledge) | `corner-down-right` | 120 x 80 | 16 |
| <img src="iconSet/steering.svg" width="42" alt="steering" title="Rules and steering"> | steering | Rules and steering | Extensions | task | blue (knowledge) | `section` | 120 x 80 | 16 |
| <img src="iconSet/saved-command.svg" width="42" alt="saved-command" title="Command"> | saved-command | Command | Extensions | task | blue (knowledge) | `square-slash` | 120 x 80 | 16 |
| <img src="iconSet/custom-agent.svg" width="42" alt="custom-agent" title="Custom agent"> | custom-agent | Custom agent | Extensions | task | blue (knowledge) | `hexagon` | 120 x 80 | 16 |
| <img src="iconSet/tool-gateway.svg" width="44" alt="tool-gateway" title="Tool gateway"> | tool-gateway | Tool gateway | Extensions | system | blue (knowledge) | `wrench` | 126 x 90 | 24 |
| <img src="iconSet/skill-registry.svg" width="34" alt="skill-registry" title="Skill registry"> | skill-registry | Skill registry | Extensions | store | blue (knowledge) | `library` | 96 x 100 | 32 |
| <img src="iconSet/production-issue.svg" width="43" alt="production-issue" title="Production issue"> | production-issue | Production issue | Work and code | sheet | teal (delivery) | `triangle-exclamation-point` | 124 x 78 | 8 |
| <img src="iconSet/customer-need.svg" width="43" alt="customer-need" title="Customer need"> | customer-need | Customer need | Work and code | sheet | teal (delivery) | `message-square-quote` | 124 x 78 | 8 |
| <img src="iconSet/task-item.svg" width="43" alt="task-item" title="Task item"> | task-item | Task item | Work and code | sheet | teal (delivery) | `ticket` | 124 x 78 | 8 |
| <img src="iconSet/pull-request.svg" width="43" alt="pull-request" title="Pull request"> | pull-request | Pull request | Work and code | sheet | teal (delivery) | `git-pull-request-arrow` | 124 x 78 | 8 |
| <img src="iconSet/code-review.svg" width="43" alt="code-review" title="Code review"> | code-review | Code review | Work and code | sheet | teal (delivery) | `eye` | 124 x 78 | 8 |
| <img src="iconSet/source-control.svg" width="39" alt="source-control" title="Source control"> | source-control | Source control | Work and code | system | teal (delivery) | `folder-git-2` | 110 x 90 | 32 |
| <img src="iconSet/github.svg" width="39" alt="github" title="GitHub"> | github | GitHub | Work and code | system | teal (delivery) | `git-pull-request-arrow` | 110 x 90 | 32 |
| <img src="iconSet/gitlab.svg" width="39" alt="gitlab" title="GitLab"> | gitlab | GitLab | Work and code | system | teal (delivery) | `git-branch` | 110 x 90 | 32 |
| <img src="iconSet/azure-devops.svg" width="39" alt="azure-devops" title="Azure DevOps"> | azure-devops | Azure DevOps | Work and code | system | teal (delivery) | `clipboard-list` | 110 x 90 | 32 |
| <img src="iconSet/repo.svg" width="39" alt="repo" title="Repository"> | repo | Repository | Work and code | system | teal (delivery) | `book-open` | 110 x 90 | 24 |
| <img src="iconSet/artifact.svg" width="31" alt="artifact" title="Artifact"> | artifact | Artifact | Work and code | sheet | teal (delivery) | `package-check` | 90 x 104 | 8 |
| <img src="iconSet/task-board.svg" width="39" alt="task-board" title="Task board"> | task-board | Task board | Work and code | system | teal (delivery) | `kanban` | 110 x 90 | 24 |
| <img src="iconSet/merge-queue.svg" width="53" alt="merge-queue" title="Merge queue"> | merge-queue | Merge queue | Work and code | queue | teal (delivery) | `git-merge` | 150 x 72 | 24 |
| <img src="iconSet/cicd-system.svg" width="39" alt="cicd-system" title="CI/CD system"> | cicd-system | CI/CD system | CI/CD | system | teal (delivery) | `refresh-cw` | 110 x 90 | 24 |
| <img src="iconSet/github-actions.svg" width="39" alt="github-actions" title="GitHub Actions"> | github-actions | GitHub Actions | CI/CD | system | teal (delivery) | `zap` | 110 x 90 | 24 |
| <img src="iconSet/gitlab-ci.svg" width="39" alt="gitlab-ci" title="GitLab CI"> | gitlab-ci | GitLab CI | CI/CD | system | teal (delivery) | `workflow` | 110 x 90 | 24 |
| <img src="iconSet/jenkins.svg" width="39" alt="jenkins" title="Jenkins"> | jenkins | Jenkins | CI/CD | system | teal (delivery) | `hammer` | 110 x 90 | 24 |
| <img src="iconSet/azure-pipelines.svg" width="39" alt="azure-pipelines" title="Azure Pipelines"> | azure-pipelines | Azure Pipelines | CI/CD | system | teal (delivery) | `milestone` | 110 x 90 | 24 |
| <img src="iconSet/codepipeline.svg" width="39" alt="codepipeline" title="AWS CodePipeline"> | codepipeline | AWS CodePipeline | CI/CD | system | teal (delivery) | `cloud-cog` | 110 x 90 | 24 |
| <img src="iconSet/ci-pipeline.svg" width="66" alt="ci-pipeline" title="CI pipeline"> | ci-pipeline | CI pipeline | CI/CD | stage | teal (delivery) | `list-checks` | 189 x 72 | 16 |
| <img src="iconSet/cd-pipeline.svg" width="66" alt="cd-pipeline" title="Deploy pipeline"> | cd-pipeline | Deploy pipeline | CI/CD | stage | teal (delivery) | `truck` | 189 x 72 | 16 |
| <img src="iconSet/build.svg" width="43" alt="build" title="Build"> | build | Build | CI/CD | stage | teal (delivery) | `hammer` | 124 x 72 | 16 |
| <img src="iconSet/lint.svg" width="43" alt="lint" title="Lint"> | lint | Lint | CI/CD | stage | teal (delivery) | `spell-check` | 124 x 72 | 16 |
| <img src="iconSet/security-scan.svg" width="43" alt="security-scan" title="Security scan"> | security-scan | Security scan | CI/CD | stage | teal (delivery) | `shield-check` | 124 x 72 | 16 |
| <img src="iconSet/package.svg" width="43" alt="package" title="Package"> | package | Package | CI/CD | stage | teal (delivery) | `archive` | 124 x 72 | 16 |
| <img src="iconSet/artifact-registry.svg" width="34" alt="artifact-registry" title="Artifact registry"> | artifact-registry | Artifact registry | CI/CD | store | teal (delivery) | `archive` | 96 x 100 | 32 |
| <img src="iconSet/deploy.svg" width="43" alt="deploy" title="Deploy"> | deploy | Deploy | CI/CD | stage | teal (delivery) | `cloud-upload` | 124 x 72 | 16 |
| <img src="iconSet/release.svg" width="43" alt="release" title="Release"> | release | Release | CI/CD | sheet | teal (delivery) | `tag` | 124 x 78 | 8 |
| <img src="iconSet/rollback.svg" width="43" alt="rollback" title="Rollback"> | rollback | Rollback | CI/CD | stage | teal (delivery) | `undo-2` | 124 x 72 | 16 |
| <img src="iconSet/feature-flag.svg" width="43" alt="feature-flag" title="Feature flag"> | feature-flag | Feature flag | CI/CD | stage | teal (delivery) | `toggle-right` | 124 x 72 | 16 |
| <img src="iconSet/monitoring.svg" width="39" alt="monitoring" title="Monitoring"> | monitoring | Monitoring | CI/CD | system | teal (delivery) | `activity` | 110 x 90 | 24 |
| <img src="iconSet/unit-tests.svg" width="40" alt="unit-tests" title="Unit tests"> | unit-tests | Unit tests | Tests | gate | teal (delivery) | `microscope` | 115 x 115 | 16 |
| <img src="iconSet/integration-tests.svg" width="40" alt="integration-tests" title="Integration tests"> | integration-tests | Integration tests | Tests | gate | teal (delivery) | `link` | 115 x 115 | 16 |
| <img src="iconSet/e2e-tests.svg" width="40" alt="e2e-tests" title="End-to-end tests"> | e2e-tests | End-to-end tests | Tests | gate | teal (delivery) | `waypoints` | 115 x 115 | 16 |
| <img src="iconSet/smoke-tests.svg" width="40" alt="smoke-tests" title="Smoke tests"> | smoke-tests | Smoke tests | Tests | gate | teal (delivery) | `stethoscope` | 115 x 115 | 16 |
| <img src="iconSet/regression-tests.svg" width="40" alt="regression-tests" title="Regression tests"> | regression-tests | Regression tests | Tests | gate | teal (delivery) | `rewind` | 115 x 115 | 16 |
| <img src="iconSet/contract-tests.svg" width="40" alt="contract-tests" title="Contract tests"> | contract-tests | Contract tests | Tests | gate | teal (delivery) | `arrow-right-left` | 115 x 115 | 16 |
| <img src="iconSet/performance-tests.svg" width="40" alt="performance-tests" title="Performance tests"> | performance-tests | Performance tests | Tests | gate | teal (delivery) | `gauge` | 115 x 115 | 16 |
| <img src="iconSet/security-tests.svg" width="40" alt="security-tests" title="Security tests"> | security-tests | Security tests | Tests | gate | teal (delivery) | `crosshair` | 115 x 115 | 16 |
| <img src="iconSet/acceptance-tests.svg" width="40" alt="acceptance-tests" title="Acceptance tests"> | acceptance-tests | Acceptance tests | Tests | gate | teal (delivery) | `clipboard-check` | 115 x 115 | 16 |
| <img src="iconSet/evals.svg" width="40" alt="evals" title="Evals"> | evals | Evals | Tests | gate | teal (delivery) | `chart-column` | 115 x 115 | 16 |
| <img src="iconSet/holdout-scenarios.svg" width="40" alt="holdout-scenarios" title="Holdout scenarios"> | holdout-scenarios | Holdout scenarios | Tests | gate | teal (delivery) | `eye-off` | 115 x 115 | 16 |
| <img src="iconSet/service-twin.svg" width="39" alt="service-twin" title="Service twin"> | service-twin | Service twin | Tests | system | teal (delivery) | `copy` | 110 x 90 | 24 |
| <img src="iconSet/dev-environment.svg" width="56" alt="dev-environment" title="Dev environment"> | dev-environment | Dev environment | Environments | plinth | teal (delivery) | `square-terminal` | 160 x 90 | 16 |
| <img src="iconSet/preview-environment.svg" width="56" alt="preview-environment" title="Preview environment"> | preview-environment | Preview environment | Environments | plinth | teal (delivery) | `timer` | 160 x 90 | 16 |
| <img src="iconSet/staging.svg" width="56" alt="staging" title="Staging"> | staging | Staging | Environments | plinth | teal (delivery) | `flask-conical` | 160 x 90 | 16 |
| <img src="iconSet/production.svg" width="56" alt="production" title="Production"> | production | Production | Environments | plinth | teal (delivery) | `users-round` | 160 x 90 | 16 |
| <img src="iconSet/computer.svg" width="56" alt="computer" title="Cloud computer"> | computer | Cloud computer | Environments | plinth | teal (delivery) | `server` | 160 x 90 | 16 |
| <img src="iconSet/checkpoint.svg" width="34" alt="checkpoint" title="Checkpoint"> | checkpoint | Checkpoint | Environments | store | teal (delivery) | `rotate-ccw-clock` | 96 x 100 | 24 |
| <img src="iconSet/local-computer.svg" width="56" alt="local-computer" title="Local computer"> | local-computer | Local computer | Environments | plinth | teal (delivery) | `laptop` | 160 x 90 | 16 |
| <img src="iconSet/access-policy.svg" width="35" alt="access-policy" title="Access policy"> | access-policy | Access policy | Access and safety | shield | red (safety) | `lock` | 100 x 112 | 24 |
| <img src="iconSet/identity.svg" width="35" alt="identity" title="Identity"> | identity | Identity | Access and safety | shield | red (safety) | `id-card-lanyard` | 100 x 112 | 24 |
| <img src="iconSet/secret.svg" width="31" alt="secret" title="Secrets"> | secret | Secrets | Access and safety | sheet | red (safety) | `key-round` | 90 x 104 | 8 |
| <img src="iconSet/credential-vault.svg" width="34" alt="credential-vault" title="Credential vault"> | credential-vault | Credential vault | Access and safety | store | red (safety) | `key-round` | 96 x 100 | 32 |
| <img src="iconSet/egress-gateway.svg" width="35" alt="egress-gateway" title="Egress gateway"> | egress-gateway | Egress gateway | Access and safety | shield | red (safety) | `external-link` | 100 x 112 | 24 |
| <img src="iconSet/audit-log.svg" width="31" alt="audit-log" title="Audit log"> | audit-log | Audit log | Access and safety | sheet | red (safety) | `search` | 90 x 104 | 8 |
| <img src="iconSet/budget.svg" width="35" alt="budget" title="Budget"> | budget | Budget | Access and safety | shield | red (safety) | `coins` | 100 x 112 | 24 |
| <img src="iconSet/kill-switch.svg" width="35" alt="kill-switch" title="Kill switch"> | kill-switch | Kill switch | Access and safety | shield | red (safety) | `power` | 100 x 112 | 24 |
| <img src="iconSet/work-queue.svg" width="53" alt="work-queue" title="Work queue"> | work-queue | Work queue | Tools | queue | blue (knowledge) | `list-todo` | 150 x 72 | 24 |
| <img src="iconSet/traces.svg" width="39" alt="traces" title="Traces and evals"> | traces | Traces and evals | Tools | system | blue (knowledge) | `chart-gantt` | 110 x 90 | 24 |
| <img src="iconSet/step.svg" width="42" alt="step" title="Step"> | step | Step | Flow | task | slate (plain) | `arrow-right` | 120 x 80 | 16 |
| <img src="iconSet/human-step.svg" width="42" alt="human-step" title="Human step"> | human-step | Human step | Flow | task | rose (people) | `user` | 120 x 80 | 16 |
| <img src="iconSet/system-step.svg" width="39" alt="system-step" title="System step"> | system-step | System step | Flow | system | slate (plain) | `database` | 110 x 90 | 24 |
| <img src="iconSet/automation.svg" width="43" alt="automation" title="Automation"> | automation | Automation | Flow | stage | slate (plain) | `settings` | 124 x 72 | 16 |
| <img src="iconSet/decision.svg" width="40" alt="decision" title="Decision"> | decision | Decision | Flow | gate | slate (plain) | `question-mark` | 115 x 115 | 16 |
| <img src="iconSet/agent.svg" width="34" alt="agent" title="AI agent"> | agent | AI agent | Flow | agent | green (agents) | none | 96 x 110 | 24 |
| <img src="iconSet/result.svg" width="43" alt="result" title="Result"> | result | Result | Flow | sheet | slate (plain) | `flag` | 124 x 78 | 8 |
| <img src="iconSet/client.svg" width="38" alt="client" title="Client app"> | client | Client app | Architecture | window | slate (plain) | `mouse-pointer-click` | 109 x 100 | 24 |
| <img src="iconSet/gateway.svg" width="39" alt="gateway" title="API gateway"> | gateway | API gateway | Architecture | system | slate (plain) | `router` | 110 x 90 | 24 |
| <img src="iconSet/service.svg" width="39" alt="service" title="Service"> | service | Service | Architecture | system | slate (plain) | `server` | 110 x 90 | 32 |
| <img src="iconSet/function.svg" width="32" alt="function" title="Function"> | function | Function | Architecture | task | slate (plain) | `variable` | 91 x 80 | 16 |
| <img src="iconSet/database.svg" width="34" alt="database" title="Database"> | database | Database | Architecture | store | slate (plain) | none | 96 x 100 | 32 |
| <img src="iconSet/table.svg" width="39" alt="table" title="Table"> | table | Table | Architecture | system | slate (plain) | `table-of-contents` | 110 x 90 | 24 |
| <img src="iconSet/cache.svg" width="34" alt="cache" title="Cache"> | cache | Cache | Architecture | store | slate (plain) | `fast-forward` | 96 x 100 | 32 |
| <img src="iconSet/queue.svg" width="53" alt="queue" title="Queue"> | queue | Queue | Architecture | queue | slate (plain) | `columns-3` | 150 x 72 | 24 |
| <img src="iconSet/storage.svg" width="34" alt="storage" title="Storage"> | storage | Storage | Architecture | store | slate (plain) | `folder-open` | 96 x 100 | 40 |
| <img src="iconSet/model.svg" width="35" alt="model" title="AI model"> | model | AI model | Architecture | chip | slate (plain) | `brain-circuit` | 100 x 100 | 24 |
| <img src="iconSet/external.svg" width="39" alt="external" title="External system"> | external | External system | Architecture | system | slate (plain) | `landmark` | 110 x 90 | 24 |
