#!/usr/bin/env node
// Generates the "Notation" shape theme, the pack builtin/notation/: iconSet/<concept id>.svg for every concept
// that has a picture in the `tiles` pack, superglass-pack.json, and GRAMMAR.md: the legend and the grammar in words.
//
//   node scripts/themes/notation.mjs            writes the pack, prints what it checked
//   node scripts/themes/notation.mjs --table    also prints one line for every concept
//   node scripts/themes/notation.mjs --check    writes nothing: exit code 1 when the pack on disk is not what
//                                               this file makes (or when a check below fails)
//   NOTATION_OUT=<folder> …                     writes there instead (to try a change without touching the pack);
//                                               with NOTATION_ANYWAY=1 also when a check fails
//   NOTATION_ALIKE=name,name,… …                writes nothing: the weight of each of these lucide signs and how
//                                               alike every two are at 40% (to choose a sign)
//
// It finds the repository from its own place, so it can be run from anywhere, and writes the same bytes each time.
//
// Nothing is drawn by hand. A picture is a CONTAINER (who does the work, or what the thing is) in the colour of
// its SIDE of the factory, with at most one white sign. The container and the side follow from the catalogue
// (src/model/defaults.ts: the concept's family and its basic shape) by the rules below; the sign comes from
// scripts/themes/glyphs.json, which every generated theme shares; the footprint starts from the concept's
// picture in `tiles`, which existing diagrams are laid out for. The glyphs are lucide's (ISC License,
// (c) Lucide Contributors). The pictures that these rules do not make are the rows of drawn-as.mjs: each is the
// picture that this file makes for another shape, with its face in the shape's own colour.
//
// The grammar in words is GRAMMAR.md in the pack, beside the pictures it explains: what each outline and each
// colour says (the legend a reader learns once), then every rule and every row with its reason. This file
// writes it too, from the tables below and from what it has just measured (its sentences are in
// notation-grammar.mjs), so no table and no number in it is kept by hand.
//
// The run stops, and writes nothing, when
//   - two concepts come out as one picture (same container, same side, same sign), or as one picture but for
//     the colour and the pair is not in TWINS (the same sign, or two signs that are one drawing at 40%),
//   - two signs in one container and one colour are one drawing at 40% (ALIKE_STOP),
//   - a sign draws its own container's outline (OWN), or is one this set never draws (NEVER_DRAWN),
//   - a sign stands for two concepts and SAME_SIGN does not say, for exactly those, what the same thing is,
//   - a harness has no kind in HARNESS_KINDS, or a sign that is not of its kind's family,
//   - a sign's line is under LIGHTEST or over HEAVIEST times the median and AS_IT_IS gives no reason,
//   - a sign has less than CLEARANCE units to its container's outline or rules, or less than ON_FACE units of
//     face around it,
//   - a colour stands under 3 : 1 on the navy or on paper, or white under 4.5 : 1 on a colour,
//   - a container stands at a height that is not a rung of LADDER,
//   - the theme's description is longer than the two lines the app shows of it (DESCRIPTION_MOST),
//   - a concept with a picture in `tiles` has no sign in glyphs.json.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { TECH } from '../../src/name.mjs'
import { loadArt } from '../lib/art.mjs'
import { copies, drawnAsWords, drawnByRules } from './drawn-as.mjs'
import { grammar } from './notation-grammar.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const PACK = process.env.NOTATION_OUT ? path.resolve(process.env.NOTATION_OUT) : path.join(ROOT, 'builtin/notation')
const FLAGS = new Set(process.argv.slice(2))

/** The pack's small file and the folder of its pictures, each by its name inside the pack. */
const MANIFEST_FILE = TECH.packFile.written
const PICTURES = 'iconSet'
const MANIFEST = {
  format: `${TECH.fileMark.written}-pack`,
  version: 1,
  name: 'Notation',
  about: 'The outline says who or what, the colour which side of the factory, a white sign which one.',
  release: '1.0.0',
  brings: { iconSet: { contract: 1, order: 2 } },
}
/**
 * The longest a description may be. Where the theme is chosen (the Library's "Shape theme" field) the app shows
 * two lines of it and cuts the rest with an ellipsis: 250 px wide beside the field, 292 px in its list. Measured
 * in the app, a sentence in its Barlow at 11 px runs 4.7 px a character, and two lines of 250 px hold 500 px less
 * what the break of the first line wastes (a word at most, about 45 px): 95 characters. The run stops over that;
 * the whole legend is GRAMMAR.md in the pack.
 */
const DESCRIPTION_MOST = 95
/** The grammar in words, in the pack's own folder: it shows the pictures of the folder beside it. */
const GRAMMAR = 'GRAMMAR.md'
/** The set's page beside it, which this file does not write: src/api/packPages.test.ts makes it from the pack's files. */
const PAGE = 'README.md'

/* ============================================================== the grammar */

/**
 * The eight sides of the factory: hue and chroma (OKLCH), the colour's name in the legend, and what it says
 * there. The lightness is not chosen: every side is the lightest colour of its hue on which white still stands
 * WHITE_ON_FILL : 1, so the eight have one luminance (they are one grey in a grey print, where the outlines and
 * the signs carry everything).
 */
const SIDES = {
  agents: { hue: 152, chroma: 0.14, colour: 'green', says: 'an agent does it' },
  people: { hue: 352, chroma: 0.15, colour: 'rose', says: 'a person does it' },
  control: { hue: 62, chroma: 0.13, colour: 'amber', says: 'starts a run or steers it' },
  delivery: { hue: 205, chroma: 0.11, colour: 'teal', says: 'the change on its way to users' },
  models: { hue: 298, chroma: 0.16, colour: 'violet', says: 'a model, and the harness it works in' },
  knowledge: { hue: 255, chroma: 0.16, colour: 'blue', says: 'what an agent knows and can use' },
  safety: { hue: 27, chroma: 0.17, colour: 'red', says: 'limits what may happen' },
  plain: { hue: 255, chroma: 0.03, colour: 'slate', says: 'no side: the general-purpose shapes' },
}
const WHITE = '#ffffff'
const WHITE_ON_FILL = 4.6
/** What a colour must stand at the least: white on it (text of this size), and it on either stage (a shape). */
const WHITE_LEAST = 4.5
const STAGE_LEAST = 3
/** The stages a picture stands on: the app's navy and its paper (BACKGROUNDS in src/model/defaults.ts). */
const STAGES = { navy: '#0f2440', paper: '#f3f5f9' }

/**
 * All nineteen families: the side a family is on, the container its concepts have, and (`byKind`) the container
 * of the members the catalogue draws with another basic shape because they are another sort of thing (`why`).
 */
const FAMILIES = {
  Agents: { side: 'agents', container: 'agent', byKind: { cloud: 'agent' }, why: 'a cloud is "an agent or an external system" in the catalogue: in this family, an agent' },
  'Agent processes': { side: 'agents', container: 'process', byKind: { box: 'sheet' }, why: 'its record of a run: written down, not an act' },
  People: { side: 'people', container: 'person' },
  Channels: { side: 'people', container: 'channel', byKind: { box: 'window' }, why: 'its screens: an app people open' },
  Triggers: { side: 'control', container: 'trigger' },
  Workflows: { side: 'control', container: 'task' },
  Decisions: { side: 'control', container: 'gate' },
  Harnesses: { side: 'models', container: 'window' },
  Models: { side: 'models', container: 'chip', byKind: { hexagon: 'system' }, why: 'its gateway: a system in front of the models, not a model' },
  Context: { side: 'knowledge', container: 'sheet' },
  Extensions: { side: 'knowledge', container: 'task', byKind: { box: 'system', hexagon: 'system' }, why: 'its servers: they run elsewhere' },
  Tools: { side: 'knowledge', container: 'system' },
  'Work and code': { side: 'delivery', container: 'sheet', byKind: { box: 'system' }, why: 'where the work is kept, not a piece of work' },
  'CI/CD': { side: 'delivery', container: 'stage', byKind: { box: 'system' }, why: 'the product that watches the line, not a stage of it' },
  Tests: { side: 'delivery', container: 'gate' }, // a test lets a change through or stops it
  Environments: { side: 'delivery', container: 'plinth' },
  'Access and safety': { side: 'safety', container: 'shield' },
  Flow: { side: 'plain', container: 'task' },
  Architecture: { side: 'plain', container: 'system' },
}

/** What the catalogue's basic shape already says a thing is, in whatever family it is filed. */
const KIND_SAYS = {
  cylinder: 'store', // holds state
  pipe: 'queue', // holds what is waiting its turn
  diamond: 'gate', // decides
  person: 'person',
  actor: 'person',
  note: 'sheet', // written down, handed on
  parallelogram: 'sheet', // an input or a result, handed on
  cloud: 'system', // "an agent or an external system": outside the Agents family, a system
}

/**
 * The rows the two tables above do not decide, each with its reason. `container` answers "who does it, or what
 * is it" where neither the family nor the basic shape says so; `side` is the doer's side (a step, a gate and a
 * trigger take the colour of who does, decides or fires it), or the side an event comes from.
 */
const ROWS = {
  // Who does it.
  'agent-step': { container: 'process', side: 'agents', why: 'an agent does this step' },
  agent: { container: 'agent', side: 'agents', why: 'an agent doing the work' },
  'human-step': { side: 'people', why: 'a person does this step' },
  'approval-gate': { side: 'people', why: 'a person decides here' },
  'decision-model': { side: 'agents', why: 'a model decides here' },
  // Who or what fires it: a trigger named after a thing of another family is on that family's side.
  'chat-message': { side: 'people', why: 'a person writes it (Channels)' },
  'incoming-email': { side: 'people', why: 'a person writes it (Channels: email)' },
  'manual-run': { side: 'people', why: 'a person starts it' },
  'agent-handoff': { side: 'agents', why: 'an agent hands it over (Agent processes: handoff)' },
  'new-ticket': { side: 'delivery', why: 'comes from the work tracker (Work and code: task)' },
  'pr-event': { side: 'delivery', why: 'comes from a pull request (Work and code)' },
  'code-push': { side: 'delivery', why: 'comes from source control (Work and code)' },
  'failed-build': { side: 'delivery', why: 'comes from the pipeline (CI/CD: build)' },
  alarm: { side: 'delivery', why: 'comes from monitoring (CI/CD)' },
  'file-change': { side: 'knowledge', why: 'comes from the files an agent reads (Context)' },
  // What it is, where the basic shape does not say.
  'cicd-system': { container: 'system', why: 'the product that runs the pipelines, not a stage of one' },
  'github-actions': { container: 'system', why: 'the product that runs the pipelines, not a stage of one' },
  'gitlab-ci': { container: 'system', why: 'the product that runs the pipelines, not a stage of one' },
  jenkins: { container: 'system', why: 'the product that runs the pipelines, not a stage of one' },
  'azure-pipelines': { container: 'system', why: 'the product that runs the pipelines, not a stage of one' },
  codepipeline: { container: 'system', why: 'the product that runs the pipelines, not a stage of one' },
  'system-step': { container: 'system', why: 'a system of record does this step' },
  automation: { container: 'stage', why: 'an automated stage of a pipeline' },
  client: { container: 'window', why: 'an app with a screen' },
  function: { container: 'task', why: 'plain code, run on demand' },
  storage: { container: 'store', why: 'it holds state' },
  model: { container: 'chip', why: 'a model' },
  'audit-log': { container: 'sheet', why: 'a record that is read, not a safeguard' },
}

/**
 * The signs that draw a container's own outline (a trailing * is "any name that begins so"). On that container
 * such a sign says nothing: the picture is a hexagon in a hexagon, a drum on a drum. The run stops; the concept
 * takes another sign in SIGNS, or none where it is the plain member of its class.
 */
const OWN = {
  agent: ['hexagon'],
  person: ['user*', 'circle-user*', 'square-user*', 'contact*', 'eye*', 'scan-eye', 'ear*', 'hand*'], // and no part of a body on a body
  channel: ['message*', 'bot-message*', 'speech'],
  window: ['monitor*', 'app-window*', 'panel*', 'picture-in-picture*', 'laptop*', 'computer', 'tablet*'],
  chip: ['cpu', 'microchip'],
  store: ['database*', 'cylinder'],
  queue: ['cylinder'],
  sheet: ['file', 'file-*', 'files', 'sticky-note'],
  shield: ['shield*'],
  gate: ['diamond*'],
  trigger: ['circle', 'circle-dot*', 'circle-small'],
  task: ['square', 'rectangle-horizontal'],
}

/** Signs this set never draws, wherever the shared table names them, each with its reason. */
const NEVER_DRAWN = {
  'bot*': "a robot's head is a face",
  ear: 'a part of a body, drawn as such',
  'hand*': 'a part of a body, drawn as such (hand, handshake)',
  'fishing-hook': 'a pun on a word, and a squiggle at 40%',
  telescope: 'an object drawn for charm, and a blob at 40%',
  'sparkle*': 'a sparkle',
  'wand*': 'a sparkle',
  'smile*': 'a face',
  rocket: 'an object drawn for charm',
}

/** A lucide sign drawn upwards that must read the way a diagram flows: turned a quarter clockwise (as Slate does). */
const TURNED = new Set(['split', 'merge'])

/**
 * Signs this theme takes otherwise than scripts/themes/glyphs.json says (null: no sign), each with its reason.
 * A container that already is the sign carries none: the plain member of its class.
 */
const SIGNS = {
  // The plain member of its class: the container is the sign.
  person: { sign: null, why: 'the bust is the sign: "user" on it is a person on a person' },
  database: { sign: null, why: 'the drum is the sign: "database" on it is a drum on a drum' },
  agent: { sign: null, why: 'the hexagon is the sign: "bot" is a robot head, and a hexagon on it is a hexagon on a hexagon' },
  conversation: { sign: null, why: 'the balloon is the sign: "messages-square" on it is a balloon on a balloon' },
  // The notation's own word for an agent, where the table has the robot head.
  'agent-step': { sign: 'hexagon', why: 'the robot head ("bot") is never drawn: the notation\'s own sign for an agent' },
  'custom-agent': { sign: 'hexagon', why: 'the robot head ("bot") is never drawn: the notation\'s own sign for an agent' },
  // A sign that draws its own container (OWN).
  telegram: { sign: 'megaphone', why: '"bot-message-square" is a robot head in a balloon, on a balloon: its public channels broadcast' },
  'web-chat': { sign: 'globe', why: '"message-circle" on a balloon is a balloon on a balloon: the chat on a website' },
  'rag-db': { sign: 'search', why: '"database-search" on a drum is a drum on a drum: the search alone' },
  'inference-endpoint': { sign: 'pc-case', why: '"cpu" on a chip is a chip on a chip: the machine you run it on' },
  'file-context': { sign: 'notebook-text', why: '"files" on a sheet is sheets on a sheet: rules and notes, kept' },
  app: { sign: 'square-pen', why: '"app-window" on a window is a window on a window: what it is for, editing' },
  'agent-console': { sign: 'activity', why: '"monitor" on a window is a screen on a screen: what it shows, the pulse of what is running' },
  'claude-desktop': { sign: 'messages-square', why: '"monitor" on a window is a screen on a screen: a desktop assistant is the app you talk to' },
  'chatgpt-desktop': { sign: 'message-circle', why: '"picture-in-picture-2" on a window is a window on a window: a desktop assistant is the app you talk to' },
  ide: { sign: 'list-tree', why: '"panels-top-left" on a window is a window on a window: the tree of files every editor has' },
  client: { sign: 'mouse-pointer-click', why: '"monitor-smartphone" on a window is a screen on a screen: where people click' },
  'domain-owner': { sign: 'square-check-big', why: '"user-check" on a bust is a person on a person: the check, in the box that gives it the weight of its neighbours (a ring is the product person\'s target at 40%)' },
  'factory-engineer': { sign: 'settings', why: '"user-cog" on a bust is a person on a person: the cog alone' },
  reviewer: { sign: 'search-check', why: 'no part of a body on a person ("eye"): looks closely, then passes it' },
  'access-policy': { sign: 'lock', why: '"shield-check" on a shield is a shield on a shield, and the check alone is a third of the weight of its neighbours: who may open what' },
  'audit-log': { sign: 'search', why: 'a sheet now, and "file-search" on a sheet is a sheet on a sheet: the search alone' },
  // A part of a body, a pun, an accent (NEVER_DRAWN, and "Never" in the pack's GRAMMAR.md).
  'human-in-the-loop': { sign: 'stamp', why: 'a hand is never drawn: the approval gate\'s own stamp, in the approver\'s hands' },
  'ask-person': { sign: 'message-circle-question-mark', why: 'a hand is never drawn: it asks, and waits for the answer' },
  listener: { sign: 'satellite-dish', why: 'an ear is never drawn: it is pointed at a stream and waits for a signal' },
  'contract-tests': { sign: 'arrow-right-left', why: 'a handshake is never drawn: the request and the response two services agreed on' },
  hook: { sign: 'corner-down-right', why: 'the fishing hook is a pun and a squiggle at 40%: the flow turns aside at a set point and goes on' },
  monitor: { sign: 'radar', why: 'the telescope is an object and a blob at 40%: it keeps watch, as the watchdog does' },
  'on-call': { sign: 'bell', why: 'the bell without its rings: an accent is not drawn' },
  'production-issue': { sign: 'triangle-exclamation-point', why: 'the siren with its rays is an accent: the incident is the alarm\'s own sign, as a piece of work' },
  // One picture but for the colour: each takes a sign of its own (TWINS holds the one true pair).
  jenkins: { sign: 'hammer', why: '"server" in a railed box is service but for the colour: the build server is the build, as a product' },
  cache: { sign: 'fast-forward', why: '"memory-stick" in a drum is short-term-memory but for the colour: the store that is there to be fast' },
  storage: { sign: 'folder-open', why: '"hard-drive" in a drum is long-term-memory but for the colour: files and objects, kept' },
  'tool-gateway': { sign: 'wrench', why: '"router" in a railed box is gateway but for the colour: a gateway carries the sign of what it is the door to, tools' },
  'llm-gateway': { sign: 'brain-circuit', why: '"router" in a railed box is gateway but for the colour: a gateway carries the sign of what it is the door to, models' },
  function: { sign: 'variable', why: '"square-function" is saved-command\'s "square-slash" at 40% but for the colour: f of x, without the frame' },
  'security-tests': { sign: 'crosshair', why: '"shield-exclamation-point" is guardrail\'s "shield-ban" at 40% but for the colour: the defences are aimed at on purpose' },
  // The same sign must be the same thing (SAME_SIGN): where it was not, one of the two takes another.
  github: { sign: 'git-pull-request-arrow', why: '"git-fork" is spawn-sub-agents, another thing: the host that works by pull requests carries the pull request' },
  'integration-tests': { sign: 'link', why: '"puzzle" is VS Code + Copilot, another thing: the pieces, linked' },
  codepipeline: { sign: 'cloud-cog', why: '"route" is OpenRouter, another thing: a managed cloud service, as Bedrock is' },
  'context-graph': { sign: 'chart-network', why: '"network" is the orchestrator, another thing: nodes and their links, drawn as a graph' },
  'preview-environment': { sign: 'timer', why: '"scan-eye" is reflection, another thing: it lives for one change, as the ephemeral agent for one task' },
  production: { sign: 'users-round', why: '"globe" is the web (web chat, a session in a browser), another thing: where the users are' },
  // A line far lighter or heavier than its neighbours' (LIGHTEST, HEAVIEST).
  'deepseek-harness': { sign: 'corner-down-left', why: '"chevrons-right" is a third of the weight of its neighbours: the key that enters what was typed' },
  'terminal-agent': { sign: 'square-terminal', why: '"terminal" is a third of the weight of its neighbours: the same prompt, in its frame' },
  'dev-environment': { sign: 'square-terminal', why: '"terminal" is a third of the weight of its neighbours: the same prompt, in its frame' },
  'code-push': { sign: 'arrow-up-from-line', why: '"git-commit-horizontal" is a hairline with a dot: the push, upwards from the line' },
  swarm: { sign: 'component', why: '"boxes" is twice the weight of its neighbours and a blob at 40%: four of one kind, together' },
  'artifact-registry': { sign: 'archive', why: '"warehouse" is the heaviest sign of the stores and the tightest: where the packages are kept carries the package stage\'s own sign' },
  traces: { sign: 'chart-gantt', why: '"chart-no-axes-gantt" is three short strokes: the same spans on their axes' },
  spec: { sign: 'ruler', why: '"pencil-ruler" fills at small sizes: the ruler alone' },
  external: { sign: 'landmark', why: '"building-complex" is over the heaviest a sign may be: an institution, another organisation\'s' },
  // A sign that says something else.
  budget: { sign: 'coins', why: 'the scales say law or fairness: what may be spent' },
  'credential-vault': { sign: 'key-round', why: 'a bank building is a pun in two steps, and the vault door is a crossed box under this pen (the sign for "close"): the key the secret carries, in the drum that says a store' },
  'holdout-scenarios': { sign: 'eye-off', why: 'a lock says a security gate: the scenarios are hidden from the agent that is graded' },
  'service-twin': { sign: 'copy', why: '"replace" is nothing at 40%: a copy that stands in for the real one' },
  'chief-of-staff': { sign: 'navigation', why: 'the signpost is a cross at 40%, and a compass is one more ring among the agents: the heading, which keeps the whole factory on course' },
  windsurf: { sign: 'folder-tree', why: '"folder-code" is gemini-cli\'s keyboard at 40%: the tree of the codebase it works across' },
  // One upright rounded rectangle with marks inside, three times in one colour.
  'task-board': { sign: 'kanban', why: '"square-kanban" is azure-devops and repo at 40%: the columns without the frame' },
  repo: { sign: 'book-open', why: '"book-bookmark" is azure-devops at 40%: the volume, open' },
}

/**
 * The same sign in two containers is the same thing in two roles. Every sign that stands for more than one
 * concept is named here with what the same thing is and the concepts it stands for; a sign used twice that is
 * not here, or that stands for a concept not named with it, stops the run.
 */
const SAME_SIGN = {
  hexagon: { is: 'an agent, with no more said', of: { 'agent-step': 'a step it does', 'custom-agent': 'one defined in files' } },
  'brain-circuit': { is: 'a model', of: { 'llm-inference': 'hosted', model: 'the general-purpose shape', 'decision-model': 'one that decides', 'llm-gateway': 'the door to them' } },
  wrench: { is: 'a tool in use', of: { 'ci-fixer-agent': 'the agent that repairs', 'tool-call': 'the call that uses one', 'tool-gateway': 'the door to them' } },
  server: { is: 'a server', of: { computer: 'a machine to work on', service: 'a unit that serves requests' } },
  eye: { is: 'review', of: { 'reviewer-agent': 'the agent that reviews', 'code-review': 'the review, as a piece of work' } },
  'list-checks': { is: 'a list ticked off item by item', of: { 'triage-agent': 'the agent that works through the intake', 'ci-pipeline': 'the checks every change runs' } },
  forward: { is: 'handing work on', of: { handoff: "the agent's act", 'agent-handoff': 'the event it is for the next agent' } },
  'code-xml': { is: 'code, written', of: { developer: 'the person who writes it', opencode: 'the terminal agent whose own code is open' } },
  braces: { is: 'plain code', of: { 'code-step': 'the step it does', 'claude-code': 'the coding agent named for it' } },
  stamp: { is: 'approval', of: { 'approval-gate': 'the gate', 'human-in-the-loop': 'the person who gives it' } },
  settings: { is: 'machinery', of: { 'factory-engineer': 'the person who tunes it', automation: 'a stage that runs without a person' } },
  mail: { is: 'email', of: { email: 'the channel', 'incoming-email': 'a letter arriving' } },
  'clipboard-check': { is: 'a checklist signed off', of: { 'review-app': 'the screen it is signed on', 'acceptance-tests': "the customer's criteria" } },
  zap: { is: 'an event starts it', of: { trigger: 'any trigger', 'github-actions': 'the product that runs on repository events' } },
  'git-pull-request-arrow': { is: 'a pull request', of: { 'pull-request': 'the piece of work', 'pr-event': 'the event', github: 'the host that works by them' } },
  globe: { is: 'the web', of: { 'web-chat': 'the chat on a website', 'kiro-web': 'a session in a browser' } },
  cloud: { is: 'the cloud', of: { 'cloud-session': 'a session on hosted machines', 'aws-context': 'live facts about the cloud estate' } },
  'square-terminal': { is: 'a shell', of: { 'terminal-agent': 'any agent at one', 'dev-environment': 'the environment where changes are tried in one' } },
  timer: { is: 'lives for one piece of work, then gone', of: { 'ephemeral-agent': 'the agent', 'preview-environment': 'the environment' } },
  activity: { is: 'the pulse of what is running', of: { monitoring: 'the product that takes it', 'agent-console': 'the screen that shows it' } },
  hammer: { is: 'the build', of: { build: 'the stage', jenkins: 'the server that does it, as a product' } },
  'cloud-cog': { is: 'a managed cloud service', of: { bedrock: 'for models', codepipeline: 'for pipelines' } },
  search: { is: 'kept to be searched', of: { 'rag-db': 'the passages', 'audit-log': 'the record of who did what' } },
  archive: { is: 'the package', of: { package: 'the stage that bundles it', 'artifact-registry': 'where the bundles are kept' } },
  'arrow-right-left': { is: 'a request and its response', of: { 'api-call': 'the event', 'contract-tests': 'the tests that both sides keep to what they agreed' } },
  radar: { is: 'keeps watch', of: { watchdog: 'the agent that sweeps for stalled work', monitor: 'the trigger that fires on one condition' } },
  'triangle-exclamation-point': { is: 'an incident', of: { alarm: 'the alarm that announces it', 'production-issue': 'the piece of work it becomes' } },
  'key-round': { is: 'a secret: a key, a password', of: { secret: 'the secrets themselves, kept as files', 'credential-vault': 'the store that holds them' } },
}

/**
 * Two concepts that may be one picture but for the colour: the same thing filed in two families. Every other
 * pair is told apart by its outline or its sign, since colour cannot carry it for every reader: teal and slate,
 * violet and blue, amber and red are one colour to a red-green colour-blind eye, and all eight one grey in print.
 */
const TWINS = [['llm-inference', 'model', 'the hosted model of the Models family and the general-purpose one of Architecture']]

/**
 * Two signs of two names that are one drawing at 40%, in one colour and two outlines, and rightly so: the two
 * concepts are one thing in two roles, as with a repeated sign. The report prints every such pair, since a
 * reader may take the two for one sign; a pair that is not here is the next to cure when the shared table is
 * touched. A row here that is not such a pair stops the run.
 */
const KINDRED = [
  ['new-ticket', 'task-item', 'a ticket: the event of a new one, and the piece of work'],
  ['file-change', 'file-context', 'the files an agent reads: a change to them, and the files themselves'],
]

/**
 * A harness is a violet window whatever the product, so its sign says the KIND of harness and its name tells
 * the products apart. Every concept of the Harnesses family has its kind here, and a sign of its kind's family.
 */
const HARNESS_KINDS = {
  'command line': { says: 'something typed: a prompt, a key, code', signs: ['terminal', 'square-terminal', 'square-chevron-right', 'chevrons-right', 'corner-down-left', 'file-terminal', 'text-cursor-input', 'keyboard', 'braces', 'code-xml'], of: ['kiro-cli', 'claude-code', 'codex-cli', 'deepseek-harness', 'gemini-cli', 'opencode', 'terminal-agent'] },
  editor: { says: 'something of an editor: the pen, the caret, the tree of files, an add-on', signs: ['pen-line', 'text-cursor', 'list-tree', 'folder-code', 'folder-tree', 'puzzle'], of: ['kiro-ide', 'cursor', 'vscode-copilot', 'windsurf', 'ide'] },
  'desktop assistant': { says: 'the balloon: the app you talk to', signs: ['message*'], of: ['claude-desktop', 'chatgpt-desktop'] },
  hosted: { says: 'where it runs: the web, the cloud', signs: ['globe', 'cloud'], of: ['kiro-web', 'cloud-session'] },
}

/** One pen: the lucide 24-unit grid drawn GLYPH units across in every container, and every line STROKE wide. */
const GLYPH = 46
const STROKE = 4.5
const HALF = STROKE / 2
/** The least room a sign has around its ink: to the container's outline and rules, and to the edge of its face. */
const CLEARANCE = 11
const ON_FACE = 3
/**
 * One weight: the length of a sign's line stays between LIGHTEST and HEAVIEST times the median of the pack.
 * AS_IT_IS names the signs kept outside the band, each with its reason; a name there that is inside the band
 * stops the run.
 */
const LIGHTEST = 0.5
const HEAVIEST = 1.6
const AS_IT_IS = {
  'question-mark': 'the conventional sign for a question, and nothing fuller says it',
  'arrow-right': 'the plain step: an arrow and no more',
  forward: 'the conventional sign for passing something on',
  globe: 'the conventional sign for the web; its lines are far apart and stay open at 40%',
  'check-check': 'two ticks, delivered and read: just under the band, and nothing fuller says it',
}
/**
 * How alike two signs are at 40%: each drawn as the app draws it there (SUB sub-pixels to the unit, which is four
 * to the screen pixel), softened by BLUR sub-pixels, and the two compared (1: the same drawing). In one container
 * and one colour the sign carries the whole difference: the run stops at ALIKE_STOP and prints from ALIKE_SHOWN.
 * In one container and two colours, from ALIKE_BUT_COLOUR the two are one picture but for the colour.
 * (The critic who proposed the check measured 0.80 as "one drawing" on the 52-unit sign; on this one, with the
 * same pen, the same pairs read 0.03 to 0.04 higher, and the two stops stand as much higher: 0.82 and 0.85.)
 */
const SUB = 1.6
const BLUR = 2.4
const ALIKE_STOP = 0.82
const ALIKE_SHOWN = 0.7
const ALIKE_BUT_COLOUR = 0.85
/**
 * The body is the whole outline and takes the shape's colour; the face is the same outline RIM units in, in the
 * side's colour, and carries the sign. So a recoloured shape keeps its side and a white sign that reads.
 */
const RIM = 5

/* ============================================================ small helpers */

const n = (v) => String(Number(v.toFixed(2)))
const P = (x, y) => `${n(x)} ${n(y)}`

function rgbOf(hex) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
}
/** Relative luminance and contrast as WCAG 2 defines them. */
function luminance(hex) {
  const [r, g, b] = rgbOf(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** OKLCH -> sRGB hex; chroma is given up, a little at a time, until the colour exists on a screen. */
function oklch(L, C, hue) {
  for (let c = C; c >= 0; c -= 0.004) {
    const a = c * Math.cos((hue * Math.PI) / 180)
    const b = c * Math.sin((hue * Math.PI) / 180)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    if (rgb.some((v) => v < -0.0005 || v > 1.0005)) continue
    return '#' + rgb.map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('')
  }
  throw new Error(`no colour for ${L} ${C} ${hue}`)
}

/** The lightest colour of a hue on which white stands WHITE_ON_FILL : 1. */
function sideColour({ hue, chroma }) {
  let dark = 0.3
  let light = 0.8
  for (let i = 0; i < 30; i++) {
    const mid = (dark + light) / 2
    if (contrast(WHITE, oklch(mid, chroma, hue)) >= WHITE_ON_FILL) dark = mid
    else light = mid
  }
  return oklch(dark, chroma, hue)
}

/* ---------------------------------------------------------------- outlines */

/** A closed polygon (clockwise on screen) with eased corners: `radius` is one number or one per corner. */
function polygon(points, radius) {
  const count = points.length
  let d = ''
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[(i + count - 1) % count]
    const [bx, by] = points[(i + 1) % count]
    const r = Array.isArray(radius) ? radius[i] : radius
    const la = Math.hypot(ax - x, ay - y)
    const lb = Math.hypot(bx - x, by - y)
    const half = Math.acos(Math.max(-1, Math.min(1, ((ax - x) * (bx - x) + (ay - y) * (by - y)) / (la * lb)))) / 2
    const t = Math.min(r / Math.tan(half), la / 2, lb / 2)
    if (!(t > 0.05)) {
      d += `${i ? 'L' : 'M'}${P(x, y)}`
      return
    }
    const right = (x - ax) * (by - y) - (y - ay) * (bx - x) > 0
    const rr = t * Math.tan(half)
    d += `${i ? 'L' : 'M'}${P(x + ((ax - x) / la) * t, y + ((ay - y) / la) * t)}A${n(rr)} ${n(rr)} 0 0 ${right ? 1 : 0} ${P(x + ((bx - x) / lb) * t, y + ((by - y) / lb) * t)}`
  })
  return d + 'Z'
}

/** The same polygon `by` units in: every side moved inwards, the corners where the moved sides meet. */
function inwards(points, by) {
  const count = points.length
  const sides = points.map(([x, y], i) => {
    const [bx, by2] = points[(i + 1) % count]
    const length = Math.hypot(bx - x, by2 - y)
    return [x - ((by2 - y) / length) * by, y + ((bx - x) / length) * by, bx - x, by2 - y]
  })
  return points.map((_, i) => {
    const [px, py, dx, dy] = sides[(i + count - 1) % count]
    const [qx, qy, ex, ey] = sides[i]
    const t = ((qx - px) * ey - (qy - py) * ex) / (dx * ey - dy * ex)
    return [px + dx * t, py + dy * t]
  })
}

/** Whether a polygon's corner turns right (it is convex, the polygon running clockwise on screen). */
function convex(points, i) {
  const count = points.length
  const [ax, ay] = points[(i + count - 1) % count]
  const [x, y] = points[i]
  const [bx, by] = points[(i + 1) % count]
  return (x - ax) * (by - y) - (y - ay) * (bx - x) > 0
}

/**
 * An outline as data, so that it can be drawn as it is (the body) and `by` units in (the face):
 *   { poly: [[x, y]…], r }   a polygon with eased corners
 *   { circle: [cx, cy, r] }
 *   { drum: [x, y, w, d, e] }   a drum seen from the front, its lid e deep
 *   { pipe: [x, y, w, d, e] }   the drum on its side
 */
function outline(shape, by = 0) {
  if (shape.poly) {
    const radii = shape.poly.map((_, i) => (Array.isArray(shape.r) ? shape.r[i] : shape.r))
    if (by === 0) return polygon(shape.poly, radii)
    return polygon(inwards(shape.poly, by), radii.map((r, i) => (convex(shape.poly, i) ? Math.max(r - by, 0) : r + by)))
  }
  if (shape.circle) {
    const [cx, cy, r0] = shape.circle
    const r = r0 - by
    return `M${P(cx - r, cy)}A${n(r)} ${n(r)} 0 1 0 ${P(cx + r, cy)}A${n(r)} ${n(r)} 0 1 0 ${P(cx - r, cy)}Z`
  }
  if (shape.drum) {
    const [x0, y0, w0, d0, e0] = shape.drum
    const [x, y, w, d] = [x0 + by, y0 + by, w0 - 2 * by, d0 - 2 * by]
    const e = (e0 * w) / w0
    return `M${P(x, y + e)}A${n(w / 2)} ${n(e)} 0 0 1 ${P(x + w, y + e)}L${P(x + w, y + d - e)}A${n(w / 2)} ${n(e)} 0 0 1 ${P(x, y + d - e)}Z`
  }
  if (shape.pipe) {
    const [x0, y0, w0, d0, e0] = shape.pipe
    const [x, y, w, d] = [x0 + by, y0 + by, w0 - 2 * by, d0 - 2 * by]
    const e = (e0 * d) / d0
    return `M${P(x + e, y)}L${P(x + w - e, y)}A${n(e)} ${n(d / 2)} 0 0 1 ${P(x + w - e, y + d)}L${P(x + e, y + d)}A${n(e)} ${n(d / 2)} 0 0 1 ${P(x + e, y)}Z`
  }
  throw new Error('an outline this generator does not draw')
}
const box = (x, y, w, d, r) => ({ poly: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], r })

/* ------------------------------------------------------------------- signs */

const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }

/** Path data -> absolute commands, every point put through `at`, lengths through `scale`, an arc's own angle turned by `turn`. */
function placePath(d, at, scale, turn = 0) {
  const tokens = []
  let letter = ''
  let seen = 0
  for (let i = 0; i < d.length; ) {
    const ch = d[i]
    if (/[a-zA-Z]/.test(ch)) {
      tokens.push(ch)
      letter = ch.toUpperCase()
      seen = 0
      i++
    } else if (letter === 'A' && (seen % 7 === 3 || seen % 7 === 4) && (ch === '0' || ch === '1')) {
      tokens.push(Number(ch)) // an arc's two flags are one digit each, with or without a separator after
      seen++
      i++
    } else {
      const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(d.slice(i))
      if (m) {
        tokens.push(Number(m[0]))
        seen++
        i += m[0].length
      } else i++
    }
  }
  let out = ''
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let cmd = ''
  for (let i = 0; i < tokens.length; ) {
    if (typeof tokens[i] === 'string') cmd = tokens[i++]
    const C = cmd.toUpperCase()
    const rel = cmd !== C
    const a = tokens.slice(i, i + ARGS[C])
    i += ARGS[C]
    const pt = (k) => [a[k] + (rel ? cx : 0), a[k + 1] + (rel ? cy : 0)]
    if (C === 'Z') {
      out += 'Z'
      cx = sx
      cy = sy
      continue
    }
    if (a.length < ARGS[C]) break
    let end
    if (C === 'H') end = [a[0] + (rel ? cx : 0), cy]
    else if (C === 'V') end = [cx, a[0] + (rel ? cy : 0)]
    else end = pt(ARGS[C] - 2)
    if (C === 'M') {
      out += `M${P(...at(end))}`
      sx = end[0]
      sy = end[1]
      cmd = rel ? 'l' : 'L' // further pairs after a move are lines
    } else if (C === 'L' || C === 'H' || C === 'V' || C === 'T') out += `${C === 'T' ? 'T' : 'L'}${P(...at(end))}`
    else if (C === 'C') out += `C${P(...at(pt(0)))} ${P(...at(pt(2)))} ${P(...at(end))}`
    else if (C === 'S' || C === 'Q') out += `${C}${P(...at(pt(0)))} ${P(...at(end))}`
    else if (C === 'A') out += `A${n(a[0] * scale)} ${n(a[1] * scale)} ${n(a[2] + turn)} ${a[3]} ${a[4]} ${P(...at(end))}`
    cx = end[0]
    cy = end[1]
  }
  return out
}

const icons = new Map()
/** The elements of a lucide icon (scripts/gen-glyphs.mjs reads them the same way). */
async function icon(name) {
  if (!icons.has(name)) {
    const file = path.join(ROOT, 'node_modules/lucide-react/dist/esm/icons', `${name}.mjs`)
    const nodes = fs.existsSync(file) ? (await import(pathToFileURL(file).href)).__iconData?.node : null
    if (!Array.isArray(nodes) || nodes.length === 0) throw new Error(`lucide has no icon that loads as "${name}"`)
    icons.set(name, nodes)
  }
  return icons.get(name)
}

/** One lucide icon as a single path, GLYPH units across and centred on (x, y); a TURNED one a quarter clockwise. */
async function sign(name, x, y) {
  const k = GLYPH / 24
  const turned = TURNED.has(name)
  const at = turned ? ([px, py]) => [x + (12 - py) * k, y + (px - 12) * k] : ([px, py]) => [x + (px - 12) * k, y + (py - 12) * k]
  const num = (v) => Number(v ?? 0)
  const oval = (cx, cy, rx, ry) => `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
  let d = ''
  for (const [tag, a] of await icon(name)) {
    let own
    if (tag === 'path') own = a.d
    else if (tag === 'circle') own = oval(num(a.cx), num(a.cy), num(a.r), num(a.r))
    else if (tag === 'ellipse') own = oval(num(a.cx), num(a.cy), num(a.rx), num(a.ry))
    else if (tag === 'line') own = `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`
    else if (tag === 'polyline' || tag === 'polygon') own = 'M' + String(a.points).trim().split(/[\s,]+/).join(' ') + (tag === 'polygon' ? 'Z' : '')
    else if (tag === 'rect') {
      const [rx, ry, w, h] = [num(a.x), num(a.y), num(a.width), num(a.height)]
      const r = Math.min(num(a.rx ?? a.ry), w / 2, h / 2)
      own = r > 0 ? `M${rx + r} ${ry}H${rx + w - r}A${r} ${r} 0 0 1 ${rx + w} ${ry + r}V${ry + h - r}A${r} ${r} 0 0 1 ${rx + w - r} ${ry + h}H${rx + r}A${r} ${r} 0 0 1 ${rx} ${ry + h - r}V${ry + r}A${r} ${r} 0 0 1 ${rx + r} ${ry}Z` : `M${rx} ${ry}H${rx + w}V${ry + h}H${rx}Z`
    } else throw new Error(`"${name}" has a <${tag}> this generator does not draw`)
    d += placePath(own, at, k, turned ? 90 : 0)
  }
  return d
}

/* ============================================================ the containers */

/** How far a footprint may be from the concept's picture in `tiles`, each way; and the one step a size is changed by. */
const TOLERANCE = 0.15
const most = (tile) => Math.floor(tile * (1 + TOLERANCE) + 1e-9)
const least = (tile) => Math.ceil(tile * (1 - TOLERANCE) - 1e-9)
/**
 * A footprint side for a container that fills its frame: its own, and where that is more than 15% from the
 * tile's, the nearest step of 15% up or down that is not. So a container has one size and a few named steps,
 * never whatever number fits.
 */
function stepped(own, tile) {
  for (let k = 0; k < 12; k++) {
    for (const way of k ? [1, -1] : [1]) {
      const side = Math.round(own * (1 + TOLERANCE) ** (way * k))
      if (side >= least(tile) && side <= most(tile)) return side
    }
  }
  throw new Error(`no step of ${own} is within ${TOLERANCE * 100}% of ${tile}`)
}
/**
 * A container with proportions of its own (hexagon, bust, drum, circle, diamond, shield, balloon) has one size,
 * whatever the tile: size is not rank here. Only where it would stand more than 15% over the tile is it drawn
 * smaller, as far as the tile allows.
 */
function regular(w, d, tw, td) {
  const k = Math.min(1, most(tw) / w, most(td) / d)
  return [Math.floor(w * k + 1e-9), Math.floor(d * k + 1e-9)]
}

/** Heights in 3D are a ladder with rungs this far apart. */
const RUNG = 8

/** How far half the ink of a sign reaches from its centre: lucide keeps 2 of its 24 units free all round. */
const INK = (GLYPH * 10) / 24 + HALF

/**
 * What a height says: how long a thing stays. Every container stands on one of these rungs (the run stops on
 * another height); a concept may stand one rung higher or lower than its container (see `rung`, below).
 */
const LADDER = { 8: 'what passes', 16: 'a step, a gate, the ground things run on', 24: 'what works or runs', 32: 'what holds state' }

/** A sheet lies where its tile does (a piece of work) and stands upright where its tile does (a document). */
const LYING = [124, 78]
const UPRIGHT = [90, 104]
/** A diamond is square, this much each way. */
const DIAMOND = 115

/**
 * Each container. `tells` is the question it answers (who does the work, or what the thing is), `says` and
 * `outline` are its line in the legend (GRAMMAR.md in the pack): what it means and what is drawn. `height` is how
 * tall it stands in 3D, a rung of LADDER. `own` is its one size, and `fills` says how a tile changes it: a
 * container that fills its frame takes steps of 15% towards the tile (`stepped`), one with proportions of its own
 * keeps its size whatever the tile (`regular`); `size` is the rule of the two that have their own. `draw` gives
 * its outline (one part or several), the white rules that belong to the container (drawn with the sign's own pen,
 * on the face), where the sign is centred, and the free face the sign must keep clear of.
 */
const CONTAINERS = {
  agent: {
    tells: 'who',
    says: 'an agent',
    outline: 'a hexagon, point up',
    height: 24,
    own: [96, 110],
    draw: (w, d) => {
      const shape = { poly: [[w / 2, 0], [w, d / 4], [w, (d * 3) / 4], [w / 2, d], [0, (d * 3) / 4], [0, d / 4]], r: 7 }
      return { parts: [shape], at: [w / 2, d / 2], free: (by) => outline(shape, by) }
    },
  },
  process: {
    tells: 'who',
    says: 'work an agent does',
    outline: 'a bar with pointed ends, along the flow',
    height: 16,
    own: [136, 90],
    fills: true,
    draw: (w, d) => {
      const t = Math.round(d * 0.45)
      const shape = { poly: [[t, 0], [w - t, 0], [w, d / 2], [w - t, d], [t, d], [0, d / 2]], r: [7, 7, 5, 7, 7, 5] }
      return { parts: [shape], at: [w / 2, d / 2], free: (by) => outline(shape, by) }
    },
  },
  person: {
    tells: 'who',
    says: 'a person',
    outline: 'head and shoulders',
    height: 24,
    own: [96, 116],
    draw: (w, d) => {
      const head = w * 0.19
      const top = head * 2 + 6
      const shoulder = Math.min(w * 0.36, (d - top) * 0.55)
      const chest = { poly: [[0, top], [w, top], [w, d], [0, d]], r: [shoulder, shoulder, 6, 6] }
      return { parts: [chest, { circle: [w / 2, head, head] }], at: [w / 2, (top + d) / 2 + 1], free: (by) => outline(chest, by) }
    },
  },
  task: {
    tells: 'who',
    says: 'a step of a flow, or a capability an agent calls on (an extension); plain code does it unless its colour says who',
    outline: 'the rounded box',
    height: 16,
    own: [120, 80],
    fills: true,
    draw: (w, d) => {
      const shape = box(0, 0, w, d, 18)
      return { parts: [shape], at: [w / 2, d / 2], free: (by) => outline(shape, by) }
    },
  },
  system: {
    tells: 'what',
    says: 'a product or a service that runs elsewhere under its own name',
    outline: 'a square box with two rails',
    height: 24,
    own: [110, 90],
    fills: true,
    draw: (w, d) => {
      const rail = RIM + 7
      const line = (x) => `M${P(x, RIM + HALF + 1)}L${P(x, d - RIM - HALF - 1)}`
      return {
        parts: [box(0, 0, w, d, 4)],
        rules: line(rail) + line(w - rail),
        at: [w / 2, d / 2],
        free: (by) => outline(box(rail + HALF, by, w - 2 * (rail + HALF), d - 2 * by, 0)),
      }
    },
  },
  window: {
    tells: 'what',
    says: 'an app with a screen (a harness is the app a model works in)',
    outline: 'a window under its title rule',
    height: 24,
    own: [144, 100],
    fills: true,
    draw: (w, d) => {
      const title = RIM + 13
      return {
        parts: [box(0, 0, w, d, 6)],
        rules: `M${P(RIM + HALF + 1, title)}L${P(w - RIM - HALF - 1, title)}`,
        at: [w / 2, (title + HALF + d - RIM) / 2],
        free: (by) => outline(box(by, title + HALF, w - 2 * by, d - by - title - HALF, 0)),
      }
    },
  },
  chip: {
    tells: 'what',
    says: 'a model',
    outline: 'the chip, its four corners cut',
    height: 24,
    own: [100, 100],
    fills: true,
    draw: (w, d) => {
      const c = 15
      const shape = { poly: [[c, 0], [w - c, 0], [w, c], [w, d - c], [w - c, d], [c, d], [0, d - c], [0, c]], r: 2 }
      return { parts: [shape], at: [w / 2, d / 2], free: (by) => outline(shape, by) }
    },
  },
  store: {
    tells: 'what',
    says: 'holds state',
    outline: 'the drum, with its lid',
    height: 32,
    own: [96, 100],
    draw: (w, d) => {
      const e = 8 // a shallow lid: the room is the sign's
      const [x, y, fw, fe] = [RIM, RIM, w - 2 * RIM, (e * (w - 2 * RIM)) / w] // the face's own frame and lid
      const lid = y + fe
      return {
        parts: [{ drum: [0, 0, w, d, e] }],
        rules: `M${P(x + HALF + 1, lid + 1)}A${n(fw / 2 - HALF - 1)} ${n(fe)} 0 0 0 ${P(x + fw - HALF - 1, lid + 1)}`,
        at: [w / 2, (lid + fe + 1 + HALF + d - RIM) / 2 + 1],
        // Under the lid's rule, inside the drum (`by` units in).
        free: (by) => {
          const [bw, be] = [w - 2 * by, (e * (w - 2 * by)) / w]
          return `M${P(by, lid + 1 + HALF)}A${n(bw / 2)} ${n(be)} 0 0 0 ${P(by + bw, lid + 1 + HALF)}L${P(by + bw, d - by - be)}A${n(bw / 2)} ${n(be)} 0 0 1 ${P(by, d - by - be)}Z`
        },
      }
    },
  },
  queue: {
    tells: 'what',
    says: 'holds what is waiting its turn',
    outline: 'the drum on its side',
    height: 24,
    own: [150, 72],
    fills: true,
    draw: (w, d) => {
      const e = 10
      const [fd, fe] = [d - 2 * RIM, (e * (d - 2 * RIM)) / d]
      // The far end is the whole ellipse of the drum's end, just inside the face: it is the container's, where
      // an arc alone stood beside the sign like a bracket.
      const end = w - RIM - HALF - 1 - fe
      const ry = fd / 2 - HALF - 1
      return {
        parts: [{ pipe: [0, 0, w, d, e] }],
        rules: `M${P(end - fe, d / 2)}A${n(fe)} ${n(ry)} 0 1 0 ${P(end + fe, d / 2)}A${n(fe)} ${n(ry)} 0 1 0 ${P(end - fe, d / 2)}Z`,
        at: [(RIM + fe * 0.4 + end - fe - HALF) / 2, d / 2],
        // Before the far end, inside the drum (`by` units in).
        free: (by) => {
          const [bd, be] = [d - 2 * by, (e * (d - 2 * by)) / d]
          return `M${P(by + be, by)}L${P(end - fe - HALF, by)}L${P(end - fe - HALF, by + bd)}L${P(by + be, by + bd)}A${n(be)} ${n(bd / 2)} 0 0 1 ${P(by + be, by)}Z`
        },
      }
    },
  },
  gate: {
    tells: 'what',
    says: 'decides or limits, as a gate of its own in the flow (a decision, a suite of tests)',
    outline: 'the diamond',
    height: 16,
    own: [DIAMOND, DIAMOND],
    // A diamond is square; where the tile is too shallow for that it is drawn wider, as far as the tile allows.
    size: (tw, td) => (most(td) >= DIAMOND ? regular(DIAMOND, DIAMOND, tw, td) : [Math.min(most(tw), Math.floor((DIAMOND * DIAMOND) / most(td))), most(td)]),
    draw: (w, d) => {
      const shape = { poly: [[w / 2, 0], [w, d / 2], [w / 2, d], [0, d / 2]], r: 7 }
      return { parts: [shape], at: [w / 2, d / 2], free: (by) => outline(shape, by) }
    },
  },
  trigger: {
    tells: 'what',
    says: 'starts a run; its colour says which side the event comes from',
    outline: 'the circle of an event',
    height: 8,
    own: [90, 90],
    draw: (w, d) => ({ parts: [{ circle: [w / 2, d / 2, w / 2] }], at: [w / 2, d / 2], free: (by) => outline({ circle: [w / 2, d / 2, w / 2] }, by) }),
  },
  sheet: {
    tells: 'what',
    says: 'written down and handed on',
    outline: 'a sheet, its corner turned',
    height: 8,
    own: LYING,
    upright: UPRIGHT,
    fills: true,
    // Upright where the tile is (a document), lying where the tile is (a piece of work).
    size: (tw, td) => (td > tw ? [stepped(UPRIGHT[0], tw), stepped(UPRIGHT[1], td)] : [stepped(LYING[0], tw), stepped(LYING[1], td)]),
    draw: (w, d) => {
      const f = 22
      const shape = { poly: [[0, 0], [w - f, 0], [w, f], [w, d], [0, d]], r: [4, 0, 0, 4, 4] }
      const fold = `M${P(w - f, RIM + 2 * HALF + 2)}L${P(w - f, f)}L${P(w - RIM - 2 * HALF - 2, f)}`
      // The sign goes under the turned corner where it would otherwise come too near it.
      const top = w / 2 + INK + CLEARANCE > w - f - HALF ? f + HALF : RIM
      return {
        parts: [shape],
        rules: fold,
        at: [w / 2, (top + d - RIM) / 2],
        free: (by) => outline({ poly: [[by, by], [w - f - HALF, by], [w - f - HALF, f + HALF], [w - by, f + HALF], [w - by, d - by], [by, d - by]], r: 0 }),
      }
    },
  },
  channel: {
    tells: 'what',
    says: 'where people talk to the factory',
    outline: 'the balloon',
    height: 24,
    own: [100, 100],
    draw: (w, d) => {
      const b = d - 14
      const shape = { poly: [[0, 0], [w, 0], [w, b], [46, b], [28, d], [28, b], [0, b]], r: [14, 14, 14, 0, 3, 0, 14] }
      const face = box(RIM, RIM, w - 2 * RIM, b - 2 * RIM, 8)
      return { parts: [shape], faces: [face], at: [w / 2, b / 2], free: (by) => outline(box(by, by, w - 2 * by, b - 2 * by, 14 - by)) }
    },
  },
  shield: {
    tells: 'what',
    says: 'guards',
    outline: 'the shield',
    height: 24,
    own: [100, 112],
    draw: (w, d) => {
      const shape = { poly: [[0, 0], [w, 0], [w, d * 0.52], [w / 2, d], [0, d * 0.52]], r: [8, 8, w * 0.4, 5, w * 0.4] }
      return { parts: [shape], at: [w / 2, d * 0.4], free: (by) => outline(shape, by) }
    },
  },
  stage: {
    tells: 'who',
    says: 'a stage of a pipeline, a check among them (lint, security scan)',
    outline: 'the chevron',
    height: 16,
    own: [124, 72],
    fills: true,
    draw: (w, d) => {
      const p = 18
      const shape = { poly: [[0, 0], [w - p, 0], [w, d / 2], [w - p, d], [0, d], [p, d / 2]], r: [5, 5, 5, 5, 5, 3] }
      const reach = INK / (d / 2) // how far up the slopes the sign's ink reaches
      return { parts: [shape], at: [(p * (1 - reach) + w - p * reach) / 2, d / 2], free: (by) => outline(shape, by) }
    },
  },
  plinth: {
    tells: 'what',
    says: 'a place where things run',
    outline: 'a plinth, wider at its foot',
    height: 16,
    own: [160, 90],
    fills: true,
    draw: (w, d) => {
      const shape = { poly: [[16, 0], [w - 16, 0], [w, d], [0, d]], r: 7 }
      return { parts: [shape], at: [w / 2, d / 2], free: (by) => outline(shape, by) }
    },
  },
}

/** The footprint of a container on a tile of tw x td: by its own rule where it has one, else by whether it fills its frame. */
function footprint(container, tw, td) {
  const { own, fills, size } = CONTAINERS[container]
  if (size) return size(tw, td)
  return fills ? [stepped(own[0], tw), stepped(own[1], td)] : regular(own[0], own[1], tw, td)
}

/* ========================================================== reading the catalogue */

const { defaults, parse, relief, check, close } = await loadArt()
const problems = []
const table = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/art/signs.json'), 'utf8'))
const tilesDir = path.join(ROOT, 'builtin/tiles/iconSet')

/** The container of a concept: its own row, else its family's word on its basic shape, else the shape's, else the family's. */
function containerOf(concept) {
  const family = FAMILIES[concept.group]
  return ROWS[concept.id]?.container ?? family.byKind?.[concept.kind] ?? KIND_SAYS[concept.kind] ?? family.container
}

/** Whether a sign's name is in a list of names, where a trailing * is "any name that begins so". */
const named = (name, list) => list.some((item) => (item.endsWith('*') ? name.startsWith(item.slice(0, -1)) : name === item))

const colours = Object.fromEntries(Object.entries(SIDES).map(([side, tone]) => [side, sideColour(tone)]))

// What every built-in folder holds: a shape that wears another's picture (src/art/wears.ts) is not drawn here until this set has rows for it, and a shape of drawn-as.mjs is never drawn by these rules.
const held = drawnByRules(check)
const concepts = []
for (const concept of defaults.CONCEPTS) {
  const tile = path.join(tilesDir, `${concept.id}.svg`)
  if (!fs.existsSync(tile) || !held.has(concept.id)) continue // a zone: the app keeps it a region whatever a theme draws
  const family = FAMILIES[concept.group]
  if (!family) throw new Error(`"${concept.group}" is a family this theme has no row for: add it to FAMILIES`)
  const [tw, td] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(fs.readFileSync(tile, 'utf8')).slice(1).map(Number)
  const kind = defaults.KINDS[concept.kind]
  const container = containerOf(concept)
  const side = ROWS[concept.id]?.side ?? family.side
  if (!(concept.id in table) && !(concept.id in SIGNS)) problems.push(`${concept.id}: no sign in glyphs.json`)
  const name = concept.id in SIGNS ? SIGNS[concept.id].sign : (table[concept.id]?.glyph ?? null)
  // One rung up where the catalogue stands a concept at least half as tall again as its basic shape, one rung
  // down where it stands it at half or less: what leads or never stops, and what lives for one run.
  const stands = (concept.size?.height ?? kind.size.height) / kind.size.height
  const rung = stands >= 1.5 ? RUNG : stands <= 0.5 ? -RUNG : 0
  const [w, d] = footprint(container, tw, td)
  concepts.push({ id: concept.id, title: concept.name, family: concept.group, kind: concept.kind, container, side, name, tile: [tw, td], w, d, rung, height: Math.max(RUNG, CONTAINERS[container].height + rung) })
}
const byId = new Map(concepts.map((c) => [c.id, c]))
/** The zones of the catalogue: the app keeps each a region, so none has a picture. */
const zones = defaults.CONCEPTS.filter((concept) => concept.kind === 'zone').length
for (const id of [...Object.keys(ROWS), ...Object.keys(SIGNS)]) if (!byId.has(id)) problems.push(`${id}: a row for a concept that has no picture`)
for (const [id, row] of Object.entries(SIGNS)) if (row.sign !== null && table[id]?.glyph === row.sign) problems.push(`${id}: SIGNS gives it "${row.sign}", which is what glyphs.json says: take the row out`)

/* ============================================================== the checks */

// Colours: each on both stages, and white on each.
const colourLines = []
const colourFacts = {}
for (const [side, fill] of Object.entries(colours)) {
  const on = Object.fromEntries(Object.entries(STAGES).map(([stage, ground]) => [stage, contrast(fill, ground)]))
  const white = contrast(WHITE, fill)
  const grey = Math.round(255 * (luminance(fill) <= 0.0031308 ? 12.92 * luminance(fill) : 1.055 * luminance(fill) ** (1 / 2.4) - 0.055))
  colourFacts[side] = { fill, white, navy: on.navy, paper: on.paper, grey }
  colourLines.push(`  ${side.padEnd(10)} ${fill}  white on it ${white.toFixed(2)}  on navy ${on.navy.toFixed(2)}  on paper ${on.paper.toFixed(2)}  grey ${grey}  ${concepts.filter((c) => c.side === side).length} concepts`)
  if (white < WHITE_LEAST) problems.push(`${side}: white stands ${white.toFixed(2)} : 1 on ${fill} (${WHITE_LEAST} at least)`)
  for (const [stage, value] of Object.entries(on)) if (value < STAGE_LEAST) problems.push(`${side}: ${fill} stands ${value.toFixed(2)} : 1 on the ${stage} (${STAGE_LEAST} at least)`)
}

// The description is read whole where the theme is chosen; a container stands on a rung of the ladder.
if (MANIFEST.about.length > DESCRIPTION_MOST) problems.push(`the description is ${MANIFEST.about.length} characters, and the app shows two lines of it where the theme is chosen: ${DESCRIPTION_MOST} at most`)
for (const [container, row] of Object.entries(CONTAINERS)) if (!(row.height in LADDER)) problems.push(`${container}: stands ${row.height}, which is not a rung of LADDER (${Object.keys(LADDER).join(', ')})`)

// A sign never draws its own container, and some signs are never drawn at all.
for (const c of concepts) {
  if (!c.name) continue
  if (named(c.name, OWN[c.container] ?? [])) problems.push(`${c.id}: its sign (${c.name}) draws the outline of its own container (${c.container}): give it another in SIGNS, or none`)
  for (const [never, why] of Object.entries(NEVER_DRAWN)) if (named(c.name, [never])) problems.push(`${c.id}: its sign (${c.name}) is never drawn in this set (${why}): give it another in SIGNS`)
}

// One picture, one concept.
const pictures = new Map()
for (const c of concepts) {
  const key = `${c.container} | ${c.side} | ${c.name ?? '(no sign)'}`
  pictures.set(key, [...(pictures.get(key) ?? []), c.id])
}
for (const [key, ids] of pictures) if (ids.length > 1) problems.push(`one picture for ${ids.join(' and ')}: ${key}`)

// The same sign is the same thing: every sign that stands for more than one concept, in the whole pack.
const users = new Map()
for (const c of concepts) if (c.name) users.set(c.name, [...(users.get(c.name) ?? []), c])
const sameSign = []
for (const [name, list] of users) {
  if (list.length < 2) continue
  const row = SAME_SIGN[name]
  const line = `${name}: ${list.map((c) => `${c.id} (${c.container}, ${c.side})`).join(', ')}`
  if (!row) problems.push(`a sign for ${list.length} concepts, and SAME_SIGN does not say what the same thing is: ${line}`)
  else if (list.some((c) => !(c.id in row.of)) || Object.keys(row.of).some((id) => !list.some((c) => c.id === id))) problems.push(`SAME_SIGN names "${name}" for ${Object.keys(row.of).join(', ')}, and it stands for ${list.map((c) => c.id).join(', ')}`)
  else sameSign.push(`  ${name.padEnd(27)} ${row.is}: ${list.map((c) => `${row.of[c.id]} (${c.id}: ${c.container})`).join('; ')}`)
}
for (const name of Object.keys(SAME_SIGN)) if ((users.get(name)?.length ?? 0) < 2) problems.push(`SAME_SIGN names "${name}", which does not stand for two concepts`)

// A harness's sign says its kind.
const harnessLines = []
for (const c of concepts.filter((x) => x.family === 'Harnesses')) {
  const kinds = Object.entries(HARNESS_KINDS).filter(([, kind]) => kind.of.includes(c.id))
  if (kinds.length !== 1) problems.push(`${c.id}: a harness needs one kind in HARNESS_KINDS (it has ${kinds.length})`)
  else if (!c.name || !named(c.name, kinds[0][1].signs)) problems.push(`${c.id}: its sign (${c.name}) is not of the family for its kind of harness, "${kinds[0][0]}" (${kinds[0][1].signs.join(', ')})`)
}
for (const [kind, row] of Object.entries(HARNESS_KINDS)) {
  for (const id of row.of) if (byId.get(id)?.family !== 'Harnesses') problems.push(`HARNESS_KINDS names ${id}, which is not a harness`)
  harnessLines.push(`  ${kind.padEnd(18)} ${row.says}: ${row.of.map((id) => `${id} (${byId.get(id)?.name})`).join(', ')}`)
}

/* ============================================================= the drawing */

/** A path as the app draws its line: the points of every stroke, centred on the middle of a w x d picture. */
function strokes(d, w, depth) {
  const text = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(depth)}"><path d="M0 0H${n(w)}V${n(depth)}H0Z" fill="#000000" data-role="body"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="${STROKE}"/></svg>`
  const built = relief.buildRelief(parse.parseArtwork(text).artwork, { width: w, depth, height: 10 })
  return built.marks.flatMap((mark) => mark.lines)
}

/** The outer ring of a filled path, in the same coordinates. */
function ringOf(d, w, depth) {
  const text = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(depth)}"><path d="${d}" fill="#000000" data-role="body"/></svg>`
  return relief.buildRelief(parse.parseArtwork(text).artwork, { width: w, depth, height: 10 }).layers[0].regions[0].outer
}

/** The least distance from the ink of a sign to the edge of the free face it stands on (negative: outside it). */
function clearance(free, lines, w, d) {
  const ring = ringOf(free, w, d)
  let least = Infinity
  for (const line of lines) {
    for (const p of line.points) {
      let inside = false
      let near = Infinity
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]
        const b = ring[(i + 1) % ring.length]
        if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside
        const [ex, ez] = [b.x - a.x, b.z - a.z]
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)))
        near = Math.min(near, Math.hypot(p.x - a.x - ex * t, p.z - a.z - ez * t))
      }
      least = Math.min(least, (inside ? near : -near) - HALF)
    }
  }
  return least
}

/** A sign by itself: the length of its line, and its drawing at 40% (sharp, for the share it inks; softened, to compare). */
const SIDE = Math.ceil(GLYPH * SUB)
const measured = new Map()
async function measure(name) {
  if (measured.has(name)) return measured.get(name)
  const lines = strokes(await sign(name, GLYPH / 2, GLYPH / 2), GLYPH, GLYPH)
  let length = 0
  const sharp = new Float64Array(SIDE * SIDE)
  const half = HALF * SUB
  for (const line of lines) {
    const pts = line.points.map((p) => [(p.x + GLYPH / 2) * SUB, (p.z + GLYPH / 2) * SUB])
    for (let i = 0; i < pts.length - (line.closed ? 0 : 1); i++) {
      const [ax, ay] = pts[i]
      const [bx, by] = pts[(i + 1) % pts.length]
      const [ex, ey] = [bx - ax, by - ay]
      length += Math.hypot(ex, ey) / SUB
      const reach = half + 1
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - reach)); y <= Math.min(SIDE - 1, Math.ceil(Math.max(ay, by) + reach)); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - reach)); x <= Math.min(SIDE - 1, Math.ceil(Math.max(ax, bx) + reach)); x++) {
          const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * ex + (y + 0.5 - ay) * ey) / (ex * ex + ey * ey || 1)))
          const cover = Math.max(0, Math.min(1, half + 0.5 - Math.hypot(x + 0.5 - ax - ex * t, y + 0.5 - ay - ey * t)))
          if (cover > sharp[y * SIDE + x]) sharp[y * SIDE + x] = cover
        }
      }
    }
  }
  const reach = Math.ceil(BLUR * 3)
  const bell = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * BLUR * BLUR)))
  const pass = (from, dx, dy) => {
    const to = new Float64Array(SIDE * SIDE)
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        let sum = 0
        for (let i = -reach; i <= reach; i++) {
          const [xx, yy] = [x + i * dx, y + i * dy]
          if (xx >= 0 && xx < SIDE && yy >= 0 && yy < SIDE) sum += from[yy * SIDE + xx] * bell[i + reach]
        }
        to[y * SIDE + x] = sum
      }
    }
    return to
  }
  const soft = pass(pass(sharp, 1, 0), 0, 1)
  const result = { length, ink: sharp.reduce((sum, v) => sum + v, 0) / (SIDE * SIDE), soft, norm: Math.sqrt(soft.reduce((sum, v) => sum + v * v, 0)) }
  measured.set(name, result)
  return result
}
/** How alike two signs are at 40%: 1 is the same drawing. */
function alike(a, b) {
  const [p, q] = [measured.get(a), measured.get(b)]
  let sum = 0
  for (let i = 0; i < p.soft.length; i++) sum += p.soft[i] * q.soft[i]
  return sum / (p.norm * q.norm)
}

const files = new Map()
for (const c of concepts) {
  const fill = colours[c.side]
  const drawn = CONTAINERS[c.container].draw(c.w, c.d)
  const faces = drawn.faces ?? drawn.parts
  const elements = [
    ...drawn.parts.map((part) => `<path d="${outline(part)}" fill="${fill}" data-role="body" data-raise="0"/>`),
    ...faces.map((part) => `<path d="${outline(part, drawn.faces ? 0 : RIM)}" fill="${fill}" data-raise="1"/>`),
  ]
  const pen = `fill="none" stroke="${WHITE}" stroke-width="${n(STROKE)}" stroke-linecap="round" stroke-linejoin="round"`
  if (drawn.rules) elements.push(`<path d="${drawn.rules}" ${pen}/>`)
  c.clear = null
  if (c.name) {
    const d = await sign(c.name, ...drawn.at)
    elements.push(`<path d="${d}" ${pen}/>`)
    const lines = strokes(d, c.w, c.d)
    c.clear = clearance(drawn.free(0), lines, c.w, c.d)
    c.onFace = clearance(drawn.free(RIM), lines, c.w, c.d)
    c.line = (await measure(c.name)).length
    if (c.clear < CLEARANCE) problems.push(`${c.id}: its sign (${c.name}) comes within ${c.clear.toFixed(1)} units of the outline of its ${c.container} of ${c.w} x ${c.d} (${CLEARANCE} at least)`)
    if (c.onFace < ON_FACE) problems.push(`${c.id}: its sign (${c.name}) has ${c.onFace.toFixed(1)} units of face around it in its ${c.container} of ${c.w} x ${c.d} (${ON_FACE} at least)`)
  }
  const text = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(c.w)} ${n(c.d)}" data-height="${c.height}">\n  ${elements.join('\n  ')}\n</svg>\n`
  const read = parse.parseArtwork(text)
  if (!read.artwork || read.problems.length) problems.push(`${c.id}: not sound artwork: ${read.problems.join(' ')}`)
  files.set(`${PICTURES}/${c.id}.svg`, text)
}
// The rows of drawn-as.mjs: the part that turns is the FACE, in the colour of the other shape's side.
const FACE_TURNS = (other) => `fill="${colours[concepts.find((c) => c.id === other).side]}" data-raise="1"`
for (const [id, text] of copies({ defaults, parse, problems, made: (other) => files.get(`${PICTURES}/${other}.svg`), part: FACE_TURNS })) files.set(`${PICTURES}/${id}.svg`, text)
files.set(MANIFEST_FILE, JSON.stringify(MANIFEST, null, 2) + '\n')
if (process.env.NOTATION_ALIKE) {
  // To choose a sign before the run stops on it: the weight of each name, and how alike every two are at 40%.
  const names = process.env.NOTATION_ALIKE.split(',')
  for (const name of names) console.log(`${name.padEnd(30)} line ${(await measure(name)).length.toFixed(0).padStart(4)}  ink ${(measured.get(name).ink * 100).toFixed(0)}%`)
  for (const a of names) console.log(`${a.padEnd(30)} ${names.map((b) => (a === b ? ' -- ' : alike(a, b).toFixed(2))).join(' ')}`)
  await close()
  process.exit(0)
}
await close()

/* ===================================================== the checks on the drawings */

const signed = concepts.filter((c) => c.name)

// One weight.
const lengths = signed.map((c) => c.line).sort((a, b) => a - b)
const median = (lengths[(lengths.length - 1) >> 1] + lengths[lengths.length >> 1]) / 2
const asItIs = []
const asItIsFacts = []
for (const [name, list] of users) {
  const line = measured.get(name).length
  const outside = line < LIGHTEST * median || line > HEAVIEST * median
  const who = list.map((c) => c.id).join(', ')
  if (outside && AS_IT_IS[name]) {
    asItIs.push(`  ${name.padEnd(16)} ${line.toFixed(0).padStart(4)} (${(line / median).toFixed(2)} of the median)  ${who}: ${AS_IT_IS[name]}`)
    asItIsFacts.push({ name, line, of: list.map((c) => c.id), why: AS_IT_IS[name] })
  }
  else if (outside) problems.push(`${who}: the line of its sign (${name}) is ${line.toFixed(0)} units, ${(line / median).toFixed(2)} of the median ${median.toFixed(0)} (${LIGHTEST} to ${HEAVIEST}): take a ${line < median ? 'fuller' : 'lighter'} sign in SIGNS, or say in AS_IT_IS why not`)
}
for (const name of Object.keys(AS_IT_IS)) if (!asItIs.some((line) => line.trimStart().startsWith(`${name} `))) problems.push(`AS_IT_IS names "${name}", which is not a sign outside the band: take the line out`)

// Told apart at 40%: two signs in one container.
const alikeShown = []
const butColour = []
const twoNames = []
const twoNamesFacts = []
const alikeFacts = []
const kindred = (a, b) => KINDRED.find(([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id))
const isTwin = (a, b) => TWINS.some(([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id))
for (let i = 0; i < signed.length; i++) {
  for (let j = i + 1; j < signed.length; j++) {
    const [a, b] = [signed[i], signed[j]]
    if (a.container !== b.container) {
      // Two names for one drawing, in one colour and two outlines: printed, since a reader may take them for the
      // same sign in two roles. Not a stop: the outline, the first thing read, tells the two apart.
      if (a.side === b.side && a.name !== b.name && alike(a.name, b.name) >= ALIKE_BUT_COLOUR) {
        const same = kindred(a, b)
        twoNames.push(`  ${alike(a.name, b.name).toFixed(2)}  ${a.id} (${a.name}, ${a.container}) and ${b.id} (${b.name}, ${b.container}): ${a.side}${same ? `: one thing (${same[2]})` : ''}`)
        twoNamesFacts.push({ value: alike(a.name, b.name), a, b, same: same?.[2] ?? null })
      }
      continue
    }
    const value = a.name === b.name ? 1 : alike(a.name, b.name)
    const line = `${value.toFixed(2)}  ${a.id} (${a.name}) and ${b.id} (${b.name}): ${a.container}, ${a.side === b.side ? a.side : `${a.side} and ${b.side}`}`
    if (a.side === b.side) {
      if (value >= ALIKE_STOP) problems.push(`one drawing at 40% in one container and one colour: ${line} (under ${ALIKE_STOP})`)
      else if (value >= ALIKE_SHOWN) {
        alikeShown.push([value, `  ${line}`])
        alikeFacts.push({ value, a, b })
      }
    } else if (value >= ALIKE_BUT_COLOUR) {
      if (isTwin(a, b)) butColour.push(`  ${line}: ${TWINS.find(([x, y]) => [x, y].includes(a.id) && [x, y].includes(b.id))[2]}`)
      else problems.push(`one picture but for the colour: ${line} (under ${ALIKE_BUT_COLOUR}, or a line in TWINS)`)
    }
  }
}
for (const c of concepts.filter((x) => !x.name)) for (const other of concepts.filter((x) => !x.name && x.container === c.container && x.id > c.id)) problems.push(`one picture but for the colour: ${c.id} and ${other.id}, both a plain ${c.container}`)
for (const [a, b] of TWINS) if (!butColour.some((line) => line.includes(` ${a} (`) && line.includes(` ${b} (`))) problems.push(`TWINS allows ${a} and ${b}, which are not one picture but for the colour: take the line out`)
for (const [x, y] of KINDRED) if (!twoNamesFacts.some(({ a, b }) => (a.id === x && b.id === y) || (a.id === y && b.id === x))) problems.push(`KINDRED names ${x} and ${y}, which are not one drawing at 40% under two names in one colour and two outlines: take the line out`)
alikeShown.sort((x, y) => y[0] - x[0])
alikeFacts.sort((x, y) => y.value - x.value)

/* ============================================================== the report */

const count = (list, key) => {
  const seen = new Map()
  for (const item of list) seen.set(key(item), (seen.get(key(item)) ?? 0) + 1)
  return [...seen].sort((a, b) => b[1] - a[1])
}
const off = (c) => [c.w / c.tile[0] - 1, c.d / c.tile[1] - 1]
const pct = (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)}%`

if (FLAGS.has('--table')) {
  for (const c of concepts) {
    console.log(
      `${c.id.padEnd(22)} ${c.family.padEnd(18)} ${c.container.padEnd(8)} ${c.side.padEnd(10)} ${`${c.w}x${c.d}`.padEnd(8)} tile ${`${c.tile[0]}x${c.tile[1]}`.padEnd(8)} ${pct(off(c)[0]).padStart(5)} ${pct(off(c)[1]).padStart(5)}  h${String(c.height).padEnd(3)} clear ${(c.clear === null ? '-' : c.clear.toFixed(1)).padStart(5)}  line ${(c.name ? c.line.toFixed(0) : '-').padStart(4)}  ${c.name ?? '(no sign)'}`,
    )
  }
  console.log('')
}
console.log(`Notation: ${concepts.length} concepts in ${new Set(concepts.map((c) => c.family)).size} families`)
console.log(`\nContainers (${new Set(concepts.map((c) => c.container)).size}):`)
for (const [container, total] of count(concepts, (c) => c.container)) {
  const members = concepts.filter((c) => c.container === container)
  const sides = count(members, (c) => c.side).map(([side, k]) => `${side} ${k}`).join(', ')
  const sizes = count(members, (c) => `${c.w}x${c.d}`).map(([size, k]) => `${size}${k > 1 ? ` (${k})` : ''}`).join(' ')
  const heights = [...new Set(members.map((c) => c.height))].sort((a, b) => a - b).join('/')
  const clears = members.filter((c) => c.name).map((c) => c.clear).sort((a, b) => a - b)
  console.log(`  ${container.padEnd(8)} ${String(total).padStart(3)}  h ${heights.padEnd(8)} room ${clears.length ? `${clears[0].toFixed(1)} to ${clears[clears.length - 1].toFixed(1)}`.padEnd(13) : '-'.padEnd(13)} ${sizes}   [${sides}]`)
}
console.log(`\nColours (white on each at least ${WHITE_ON_FILL} : 1 by construction; each at least ${STAGE_LEAST} : 1 on both stages):`)
console.log(colourLines.join('\n'))
console.log(`\nFootprints: ${new Set(concepts.map((c) => `${c.w}x${c.d}`)).size} sizes, ${new Set(concepts.map((c) => c.height)).size} heights (${[...new Set(concepts.map((c) => c.height))].sort((a, b) => a - b).join(', ')}).`)
console.log(`  a rung up (the catalogue stands it half as tall again as its basic shape): ${concepts.filter((c) => c.rung > 0).map((c) => c.id).join(', ')}`)
console.log(`  a rung down (the catalogue stands it at half or less): ${concepts.filter((c) => c.rung < 0).map((c) => c.id).join(', ')}`)
const wide = concepts.filter((c) => off(c).some((v) => v > 0.155))
const narrow = concepts.filter((c) => off(c).some((v) => v < -0.155))
console.log(`  over the tile by more than 15%: ${wide.length ? wide.map((c) => `${c.id} ${pct(off(c)[0])} ${pct(off(c)[1])}`).join(', ') : 'none'}`)
console.log(`  under the tile by more than 15% (a container with proportions of its own): ${narrow.length ? narrow.map((c) => `${c.id} ${pct(off(c)[0])} ${pct(off(c)[1])}`).join(', ') : 'none'}`)
const nearest = [...signed].sort((a, b) => a.clear - b.clear)
console.log(`\nSigns: ${users.size} for ${signed.length} concepts, ${concepts.length - signed.length} plain (${concepts.filter((c) => !c.name).map((c) => c.id).join(', ')}).`)
console.log(`  nearest to its container's outline or rules: ${nearest.slice(0, 6).map((c) => `${c.id} ${c.clear.toFixed(1)}`).join(', ')} (the run stops under ${CLEARANCE}; under ${ON_FACE} to the edge of the face)`)
const byLine = [...users.keys()].sort((a, b) => measured.get(a).length - measured.get(b).length)
console.log(`  one weight: the median line is ${median.toFixed(0)} units, the band ${(LIGHTEST * median).toFixed(0)} to ${(HEAVIEST * median).toFixed(0)}; lightest ${byLine.slice(0, 4).map((name) => `${name} ${measured.get(name).length.toFixed(0)}`).join(', ')}; heaviest ${byLine.slice(-4).map((name) => `${name} ${measured.get(name).length.toFixed(0)}`).join(', ')}`)
console.log(`  kept outside the band, each with its reason (${asItIs.length}):\n${asItIs.join('\n')}`)
const thin = byLine.filter((name) => measured.get(name).ink < 0.16)
console.log(`  inking under 16% of their square at 40% (${thin.length}): ${thin.map((name) => `${name} ${(measured.get(name).ink * 100).toFixed(0)}%`).join(', ')}`)
console.log(`  taken otherwise than glyphs.json says (${Object.keys(SIGNS).length}): ${Object.entries(SIGNS).map(([id, s]) => `${id} = ${s.sign ?? 'none'}`).join(', ')}`)
console.log(`\nThe same sign is the same thing, in two roles (${sameSign.length} signs):\n${sameSign.join('\n')}`)
console.log(`\nA harness's sign says its kind:\n${harnessLines.join('\n')}`)
console.log(`\nOne picture but for the colour, on purpose (${butColour.length}; any other stops the run):\n${butColour.join('\n')}`)
console.log(`\nAlike at 40% in one container and one colour, ${ALIKE_SHOWN} and over (${alikeShown.length}; the run stops at ${ALIKE_STOP}):\n${alikeShown.map(([, line]) => line).join('\n')}`)
console.log(`\nOne drawing at 40% under two names, in one colour and two outlines, ${ALIKE_BUT_COLOUR} and over (${twoNames.length}, ${twoNamesFacts.filter((pair) => pair.same).length} of them one thing in KINDRED; printed only: the outline tells them apart, but a reader may take the two for one sign):\n${twoNames.join('\n')}`)

// The grammar in words: the legend, then every rule and every row with its reason, from the tables and from what
// was measured above. Tables in a state it cannot put into words are a problem like any other, said below.
try {
  files.set(
    GRAMMAR,
    grammar({
      manifest: MANIFEST,
      pictures: PICTURES,
      concepts,
      zones,
      drawnAs: drawnAsWords(defaults, 'its face'),
      table,
      colours: colourFacts,
      tables: { SIDES, FAMILIES, KIND_SAYS, ROWS, OWN, NEVER_DRAWN, TURNED, SIGNS, SAME_SIGN, TWINS, HARNESS_KINDS, CONTAINERS, LADDER },
      limits: { GLYPH, STROKE, CLEARANCE, ON_FACE, LIGHTEST, HEAVIEST, ALIKE_STOP, ALIKE_SHOWN, ALIKE_BUT_COLOUR, SUB, BLUR, RIM, RUNG, TOLERANCE, WHITE_ON_FILL, WHITE_LEAST, STAGE_LEAST, DESCRIPTION_MOST },
      median,
      asItIs: asItIsFacts,
      alike: alikeFacts,
      twoNames: twoNamesFacts,
      wide,
      narrow,
    }),
  )
  for (const [, shown] of files.get(GRAMMAR).matchAll(/<img src="([^"]*)"/g)) if (!files.has(shown)) problems.push(`${GRAMMAR} shows ${shown}, which is not a picture of this pack`)
} catch (error) {
  problems.push(`${GRAMMAR} could not be put into words: ${error.message}`)
}
const drawn = [...files].filter(([name]) => name.endsWith('.svg'))
const bytes = drawn.reduce((sum, [, text]) => sum + Buffer.byteLength(text), 0)
console.log(`\n${drawn.length} pictures (${(bytes / 1024).toFixed(0)} KB), ${MANIFEST_FILE} and ${GRAMMAR}.`)

if (problems.length) {
  console.log(`\n${problems.length} problem(s), nothing written:\n${problems.map((p) => `  ${p}`).join('\n')}`)
  if (!process.env.NOTATION_ANYWAY) process.exit(1)
}

/** The files the pack holds on disk, in its own folder and in the folder of its pictures, each by its path from the pack. */
function onDisk() {
  const filesIn = (folder) => {
    const at = path.join(PACK, folder)
    if (!fs.existsSync(at)) return []
    return fs.readdirSync(at, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.posix.join(folder, entry.name))
  }
  return [...filesIn(''), ...filesIn(PICTURES)]
}

if (FLAGS.has('--check')) {
  const stale = onDisk().filter((f) => !files.has(f) && f !== PAGE)
  const differ = [...files].filter(([name, text]) => !fs.existsSync(path.join(PACK, name)) || fs.readFileSync(path.join(PACK, name), 'utf8') !== text).map(([name]) => name)
  if (stale.length || differ.length) {
    console.log(`\n${path.relative(ROOT, PACK)} is not what this file makes: ${[...differ, ...stale.map((f) => `${f} (not made here)`)].slice(0, 12).join(', ')}`)
    process.exit(1)
  }
  console.log(`\n${path.relative(ROOT, PACK)} is what this file makes.`)
} else {
  fs.mkdirSync(path.join(PACK, PICTURES), { recursive: true })
  for (const name of onDisk()) if (!files.has(name) && name.endsWith('.svg')) fs.rmSync(path.join(PACK, name))
  for (const [name, text] of files) fs.writeFileSync(path.join(PACK, name), text)
  console.log(`\nwrote ${path.relative(ROOT, PACK)}`)
}
