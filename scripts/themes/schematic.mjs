#!/usr/bin/env node
// Schematic: the generator of the shape theme in builtin/schematic/, a pack.
//
//   node scripts/themes/schematic.mjs            writes iconSet/<concept id>.svg for every concept that has a tile, and superglass-pack.json
//   node scripts/themes/schematic.mjs --table    the same, and prints one line per concept (frame, pen, sign, size)
//   node scripts/themes/schematic.mjs --near     the same, and prints the pictures nearest each other at a squint
//   node scripts/themes/schematic.mjs --style    the same, and prints the grammar in words (Markdown) with this run's
//                                                numbers, in place of the summary: > a file to keep it
//   SCHEMATIC_OUT=<folder> ...                   writes there instead: to try a change without touching the pack
//
// Nothing is drawn by hand and no file is written when a check fails. The pictures that these rules do not make are
// the rows of drawn-as.mjs: each is the picture that this file makes for another shape, with the line of its frame
// in the shape's own colour. A picture is made of four answers:
//
//   FRAME   what the thing is     the catalogue's kind where it says so (a store is a drum in any family),
//                                 else the family's frame; the few exceptions are written down in FRAME_OF
//   PEN     who does the work     plain code (slate), a model (green), a person (orchid); the family says, the
//                                 exceptions are in WHO_OF; three concepts are a fault (red)
//   LINE    how long it lives     dashed for what lives for one run (TRANSIENT), else solid
//   SIGN    which one it is       scripts/themes/glyphs.json, shared by every generated theme; where this set
//                                 draws another sign, a rule says why (KINDS, NEVER_DRAWN, SIGNS_BY_RULE)
//
// The grammar in words is this generator's too: scripts/themes/schematic-style.mjs holds the sentences and
// --style prints them with the tables and the measures of the run, so the text cannot fall behind the pack. A
// new concept needs a line in glyphs.json and nothing here, unless a check below stops the run and says which
// rule its sign breaks.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { TECH } from '../../src/name.mjs'
import { loadArt } from '../lib/art.mjs'
import { copies, drawnAsWords, drawnByRules } from './drawn-as.mjs'
import { squint, apartIn, ZOOM, ICON } from './schematic-squint.mjs'
import { styleOf } from './schematic-style.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const PACK = process.env.SCHEMATIC_OUT ? path.resolve(process.env.SCHEMATIC_OUT) : path.join(ROOT, 'builtin/schematic')
const OUT = path.join(PACK, 'iconSet')
const MANIFEST_FILE = path.join(PACK, TECH.packFile.written)
const ICONS = path.join(ROOT, 'node_modules/lucide-react/dist/esm/icons')
const TILES = path.join(ROOT, 'builtin/tiles/iconSet')
const MANIFEST = {
  format: `${TECH.fileMark.written}-pack`,
  version: 1,
  name: 'Schematic',
  about: "Outlined frames and line symbols in one pen weight; the pen's colour says who does the work.",
  release: '1.0.0',
  brings: { iconSet: { contract: 1, order: 3 } },
}

/* ------------------------------------------------------------------ the constants of the grammar */

/** The one line weight: frames, rules, dashes and signs. */
const PEN_WIDTH = 4
/** The frame's centre line stands this far inside the footprint: the line's outer edge is the footprint's edge. */
const INSET = PEN_WIDTH / 2
/** A plain corner of a frame is rounded by this much; a radius that IS the frame (a callout, a shield, a shoulder) is its own. */
const CORNER = 4
/** A corner made by a cut, a fold or the edge of a solid (a chip, a turned corner, a node, a lug) is this sharp. */
const SHARP = 1
/** The block under the plate reaches this far outside the frame's centre line: just short of the line's outer edge. */
const BLOCK_GROW = PEN_WIDTH / 2 - 0.1
/**
 * The sign is a lucide icon drawn this many units square: the first, unless that is under GLYPH_SHARE of the
 * picture's longer side, and then the smallest step that reaches it for which the frame has room. The line
 * stays PEN_WIDTH at every step. (At 32 px on the longer side a sign is then about 12.8 px wherever the frame
 * has room and a step reaches that far.)
 */
const GLYPH_STEPS = [52, 64, 72]
const GLYPH_SHARE = 0.4
/** A frame has room for a step when the step's whole square stays this far from the middle of every line of the frame. */
const BOX_CLEAR = 8
/** The middle of the sign's line stays this far from the middle of any line of the frame: a line and a half of plate between them. */
const GLYPH_CLEAR = 10
/**
 * The weight of a sign: the share of its square that its line covers (length of line times PEN_WIDTH, over the
 * square). Under the least a sign looks unfinished in its frame, over the most it clots at 40%. The two are
 * 60 and 260 units of line in a sign drawn 52 square: 8.9% and 38.5%.
 */
const SIGN_WEIGHT = { least: (60 * PEN_WIDTH) / 52 ** 2, most: (260 * PEN_WIDTH) / 52 ** 2 }
/** No footprint is shallower than this: the sign and a clear margin above and under it. */
const MIN_DEPTH = 72
/** A footprint may differ from the concept's tile by this share of a side, and no more. */
const FOOTPRINT_GIVE = 0.15
/** The side of a diamond: the one size every gate has where its tile allows (Notation's diamond is the same). */
const DIAMOND = 115
/**
 * The line of what lives for one run: dashes this long, gaps this long, middle to middle (evened out along the
 * line). With the round ends that is 20 of line and 6 of plate: about a quarter of the edge is bare.
 */
const DASH = { on: 16, off: 10 }
/** The sign is always this ink: the navy of the stage, so on the stage it reads as cut out of the plate. */
const INK = '#10233f'
/** What the app draws on: the navy stage and the paper of a light diagram (scripts/art-sheet.mjs shows both). */
const STAGE = { navy: '#0f2440', paper: '#f3f5f9' }
/** A line must stand out by this much (WCAG contrast) from its plate, from paper and from the navy; the ink from its plate by more. */
const MIN_CONTRAST = 3
const MIN_INK_CONTRAST = 7
/**
 * Any two pens are at least this far apart (OKLab x 100) for a reader with full colour vision, and at least
 * PENS_APART.blind for one who does not tell red from green (deuteranopia and protanopia, simulated).
 */
const PENS_APART = { full: 14, blind: 9 }
/** Any two pens differ by at least this much lightness, and any two plates are this far apart: a grey print keeps an order. */
const LIGHTNESS_STEP = 0.02
const PLATES_APART = 5
/**
 * Two pictures nearer than this at a squint are refused (scripts/themes/schematic-squint.mjs is the measure):
 * at 40% zoom two of one frame and one pen (two of another frame or pen are never near), at 32 px any two.
 * One thing that the catalogue files twice is one picture on purpose (SAME_THING).
 */
const TOO_ALIKE = 0.45

/**
 * The pens: who does the work. `at` is the line and `on` the plate under it, as OKLCH lightness, chroma, hue.
 * The lines step in lightness from the plainest pen (lightest) to the model's (darkest) and the plates from
 * the plainest (palest) down, so a grey print and a reader who does not tell red from green still have an
 * order; the alarm's plate is the one that is not pale.
 */
const PENS = {
  code: { name: 'slate', at: [0.61, 0.03, 258], on: [0.955, 0.01, 258], means: 'plain code does it' },
  model: { name: 'green', at: [0.535, 0.15, 160], on: [0.93, 0.045, 160], means: 'a model or an agent does it' },
  person: { name: 'orchid', at: [0.585, 0.19, 318], on: [0.905, 0.04, 318], means: 'a person does it' },
  alarm: { name: 'red', at: [0.56, 0.19, 36], on: [0.905, 0.09, 55], means: 'something is wrong' },
}

/**
 * Family → the frame of its members and who does their work. A frame says what a thing is, and each is a
 * symbol an engineer has seen: sixteen in all, none of them made up for one concept. `kinds`: the members
 * the catalogue draws with another basic shape because they are another sort of thing.
 */
const FAMILY = {
  Agents: { frame: 'hexagon', who: 'model' },
  'Agent processes': { frame: 'stadium', who: 'model' },
  People: { frame: 'person', who: 'person' },
  Channels: { frame: 'callout', who: 'code', kinds: { box: 'window' } }, // its screens: an app people open, not a place to talk
  Triggers: { frame: 'signal', who: 'code' },
  Workflows: { frame: 'stadium', who: 'code' },
  Harnesses: { frame: 'window', who: 'model' },
  Models: { frame: 'chip', who: 'model' },
  Decisions: { frame: 'diamond', who: 'code' },
  Context: { frame: 'sheet', who: 'code' },
  Extensions: { frame: 'component', who: 'code' },
  Tools: { frame: 'box', who: 'code' },
  'Work and code': { frame: 'sheet', who: 'code' },
  'CI/CD': { frame: 'chevron', who: 'code' },
  Tests: { frame: 'diamond', who: 'code' }, // a suite of tests is a gate: it lets a change through or stops it
  Environments: { frame: 'node', who: 'code' },
  'Access and safety': { frame: 'shield', who: 'code' },
  Flow: { frame: 'stadium', who: 'code' },
  Architecture: { frame: 'box', who: 'code' },
}

/** What the thing is beats the family it is filed under: these kinds of the catalogue have one frame in every family. */
const KIND_FRAME = { cylinder: 'drum', pipe: 'pipe', diamond: 'diamond', person: 'person', actor: 'person', note: 'sheet', parallelogram: 'sheet' }

/**
 * The exceptions to the two rules above, each with its reason. Four rules make them: the plain member of a
 * doer's family is that doer wherever it is filed; in CI/CD and in Work and code only a stage of the line or a
 * piece of work has the family's frame, and the system that runs the line, watches it or keeps the work is a
 * box (a watcher that starts a run, as `listener` and `monitor` do, is a trigger: its family's signal); what
 * holds state is a drum; and a thing filed in a family for what it is used with, not for what it is, has the
 * frame of what it is (the audit log among the safeguards, the service twin among the tests).
 */
const A_SYSTEM = 'a system that runs the line or watches it, not a stage of it'
const A_PLACE = 'where work is kept, not a piece of work'
const FRAME_OF = {
  agent: ['hexagon', 'an agent is a hexagon in any family (Flow files it as a cloud)'],
  model: ['chip', 'a model is a chip in any family (Architecture files it as a cloud)'],
  'cicd-system': ['box', A_SYSTEM],
  'github-actions': ['box', A_SYSTEM],
  'gitlab-ci': ['box', A_SYSTEM],
  jenkins: ['box', A_SYSTEM],
  'azure-pipelines': ['box', A_SYSTEM],
  codepipeline: ['box', A_SYSTEM],
  monitoring: ['box', A_SYSTEM],
  'source-control': ['box', A_PLACE],
  github: ['box', A_PLACE],
  gitlab: ['box', A_PLACE],
  'azure-devops': ['box', A_PLACE],
  repo: ['box', A_PLACE],
  'task-board': ['box', A_PLACE],
  'audit-log': ['sheet', 'a record that is read, not a safeguard'],
  storage: ['drum', 'object or file storage holds state: a store is a drum in any family (the catalogue draws this one as a box)'],
  'service-twin': ['box', 'a stand-in for an outside service, to test against: a system, not a suite of tests (the catalogue draws it as a cloud)'],
}

/**
 * Who does the work where it is not the family's answer, each with its reason (the catalogue's own words).
 * One rule for all of them: a step, a gate, a trigger or a safeguard takes the pen of who does it, decides it,
 * fires it or works it. Red is for a fault and nothing else: the remedy (`rollback`) is plain code again.
 */
const WHO_OF = {
  'agent-step': ['model', "a step done by an agent's judgement"],
  'custom-agent': ['model', 'a named agent with its own instructions'],
  agent: ['model', 'an AI agent doing the work'],
  model: ['model', 'a hosted AI model'],
  'decision-model': ['model', 'a model decides what happens next'],
  evaluator: ['model', 'a model acting as judge'],
  'agent-handoff': ['model', 'another agent hands work over'],
  'approval-gate': ['person', 'work waits here until someone approves it'],
  'human-step': ['person', 'work done by a person'],
  'manual-run': ['person', 'a person starts it by hand'],
  'chat-message': ['person', 'someone asks in a channel'],
  'incoming-email': ['person', 'someone writes to the mailbox the agent watches'],
  'kill-switch': ['person', 'a way for a person to stop an agent, a branch or the whole line'],
  'llm-gateway': ['code', 'routing, keys, quotas and logging: plain code in front of the models, not a model'],
  'failed-build': ['alarm', 'a pipeline or a test run fails'],
  alarm: ['alarm', 'monitoring raises an alarm'],
  'production-issue': ['alarm', 'something broke in production'],
}

/** What lives for one run and is then gone: drawn with a dashed line, and standing one step lower. */
const TRANSIENT = {
  'ephemeral-agent': 'spins up for one task, then goes away',
  'agent-session': 'one run of an agent, from its first turn to its last',
  'short-term-memory': 'lasts for one session or task',
  'preview-environment': 'a short-lived environment for one change',
}

/**
 * How tall a frame stands in 3D. Height says how long a thing stays: what passes through lies low, a step of
 * work or a part stands 16, what does the work or stands guard 24, what keeps things 32.
 */
const HEIGHT = {
  sheet: 8, signal: 8,
  stadium: 16, chevron: 16, diamond: 16, callout: 16, component: 16, node: 16,
  hexagon: 24, person: 24, window: 24, chip: 24, box: 24, shield: 24,
  drum: 32, pipe: 32,
}
const HEIGHT_STEP = 8

/* ------------------------------------------------------------------ the signs */

/**
 * Products of one kind carry signs of one family. Sixteen harnesses are one green window and six CI/CD systems
 * one box, so there the sign is all that parts them: it says the kind (something typed, something of an
 * editor), never whose product it is, and the name under the picture says which product. Each product has a
 * sign of its own, so two of a kind side by side are still two pictures. `signs` is the family: a product
 * whose sign is not of it is refused, and so is a harness that has no kind. The first of `of` is the plain
 * member of the kind. (The four kinds of harness are the four Notation has.)
 */
const KINDS = {
  'a command line': {
    says: 'something typed: a prompt, a key, code',
    signs: ['square-terminal', 'file-terminal', 'text-cursor-input', 'chevrons-right', 'square-chevron-right', 'corner-down-left', 'arrow-right-to-line', 'keyboard', 'braces', 'code-xml'],
    of: ['terminal-agent', 'kiro-cli', 'claude-code', 'codex-cli', 'deepseek-harness', 'gemini-cli', 'opencode'],
  },
  'an editor': {
    says: 'something of an editor: the pen, the caret, the folder of code and its tree, an add-on',
    signs: ['pen-line', 'text-cursor', 'folder-open', 'folder-code', 'folder-tree', 'file-code', 'puzzle'],
    of: ['ide', 'kiro-ide', 'cursor', 'vscode-copilot', 'windsurf'],
  },
  'a desktop assistant': {
    says: 'the balloon: the app you talk to',
    signs: ['messages-square', 'message-circle', 'message-square', 'message-circle-more', 'message-square-more'],
    of: ['claude-desktop', 'chatgpt-desktop'],
  },
  'a hosted session': { says: 'where it runs: the web, the cloud', signs: ['globe', 'cloud'], of: ['kiro-web', 'cloud-session'] },
  'a CI/CD system': {
    says: 'something of a pipeline run: its loop, the event that starts it, its stages, its route, the build',
    signs: ['refresh-cw', 'zap', 'workflow', 'milestone', 'route', 'hammer'],
    of: ['cicd-system', 'github-actions', 'gitlab-ci', 'jenkins', 'azure-pipelines', 'codepipeline'],
  },
  'a code host': {
    says: "the folder the code is kept in, or one of git's own signs",
    signs: ['folder-git-2', 'folder-git', 'git-fork', 'git-branch', 'git-graph', 'git-compare'],
    of: ['source-control', 'github', 'gitlab', 'azure-devops'],
  },
}

/**
 * The one pair that is one picture, as [a, b, why]: one thing that the catalogue files in two families, and
 * to which the shared table gives one sign. (They differ by the 4 units their tiles differ by.)
 */
const SAME_THING = [['llm-inference', 'model', "Architecture's Model is the Models family's LLM inference: a hosted model, filed twice"]]

/** A sign of the shared table that this set never draws wherever it is named, and what stands for it: one mark for each doer. */
const NEVER_DRAWN = {
  bot: ['hexagon', "a robot's head is a face: an agent is this set's own hexagon, drawn small"],
  'bot-message-square': ['hexagon', "a robot's head in a balloon: the callout is the balloon, the hexagon the agent people reach through it"],
  'brain-circuit': ['cpu', "anatomy standing for AI: a model is this set's own chip, drawn small"],
}
/** The plain member of a doer's family carries the doer's mark, which is its own frame drawn small: said here, so the check on FRAME_IS lets it by. */
const PLAIN = { agent: 'hexagon', model: 'cpu', 'llm-inference': 'cpu', person: 'user' }

/** The sign names a frame already is: a concept whose sign is one of these in that frame is refused (a balloon in a balloon). */
const FRAME_IS = {
  callout: /^(message|messages|bot-message)/,
  window: /^(app-window|panels|picture-in-picture|layout-panel|monitor$)/,
  chip: /^(cpu|microchip)$/,
  sheet: /^(file|files|sticky-note)/,
  person: /^(user|users|circle-user|square-user|contact)/,
  shield: /^shield/,
  drum: /^(database|warehouse|landmark|library|cylinder)/,
  hexagon: /^hexagon$/,
  diamond: /^diamond/,
}
/** Signs that are an object of another trade (a fishing hook, a stethoscope): refused wherever the table names them. */
const PROPS = new Set(['fishing-hook', 'ear', 'telescope', 'stethoscope', 'microscope', 'flask-conical', 'truck', 'landmark', 'scale', 'siren'])
/** Signs that draw a letter or a digit: nothing is written on a plate (a mark of notation, as # § / ? ! { }, is a sign). */
const LETTERS = new Set(['spell-check', 'list-ordered', 'languages', 'binary', 'type', 'whole-word', 'a-large-small', 'case-sensitive', 'book-a', 'coins'])
/** Signs whose outline is the agent's hexagon or a ring of its size: refused in any frame where a concept carries the agent's mark. */
const LIKE_THE_AGENT = /^(package|box|boxes|badge)/
const AGENT_MARK = 'hexagon'

/**
 * The signs that do not work in this set for the concept, under the rule that refuses the shared table's, each
 * with its reason. A line that names the table's own sign is refused: it would hide a change of the table.
 */
const A_PROP = 'an object of another trade'
const SIGNS_BY_RULE = {
  'The frame is the sign already (`FRAME_IS`): the sign is then what is in it, what it holds or what it is for': {
    'domain-owner': ['signature', 'the table says user-check: the bust is the person already, and a bare check is too light and reads "done": the named person signs'],
    'factory-engineer': ['sliders-horizontal', "the table says user-cog and the bust is the person already; a cog beside the product person's target is two rings of one size: the one who tunes the factory"],
    'access-policy': ['list-checks', 'the table says shield-check and the frame is the shield already: who may read, write and call, ticked off'],
    'rag-db': ['search', 'the table says database-search and the frame is the drum already'],
    database: ['table-2', 'the table says database and the frame is the drum already: the sign is what it holds'],
    'audit-log': ['search', 'the table says file-search and the frame is the sheet already'],
    'web-chat': ['text-cursor-input', 'the table says message-circle, a balloon in a balloon: the box on a website that people type in'],
    conversation: ['list', 'the table says messages-square, balloons in a balloon: the thread of turns people see'],
    app: ['file-pen-line', 'the table says app-window, a window in a window: a screen kept as files that people and agents change'],
    'agent-console': ['layout-dashboard', 'the table says monitor, a screen in a screen: what it shows, every running session in its pane'],
    ide: ['folder-open', 'the table says panels-top-left, a window in a window: the folder of code that every editor opens'],
    'claude-desktop': ['messages-square', 'the table says monitor, a screen in a screen: a desktop assistant is the app you talk to'],
    'chatgpt-desktop': ['message-circle', 'the table says picture-in-picture-2, a window in a window: a desktop assistant is the app you talk to'],
    'inference-endpoint': ['container', 'the table says cpu, a chip in a chip: a model you host yourself, in the container it runs in'],
    'file-context': ['notebook-text', 'the table says files, sheets on a sheet: rules and notes, kept'],
    'artifact-registry': ['package', 'the table says warehouse, a store in a store: the sign is what it holds'],
    'credential-vault': ['key-round', "the table says landmark, a bank in a store (and a bank reads as money): the sign is what it holds, the secret's own key"],
    'skill-registry': ['graduation-cap', "the table says library, a store in a store: the sign is what it holds, the skill's own cap"],
  },
  'Two concepts would be one picture (a sign is used once in a frame)': {
    storage: ['archive', 'hard-drive in a drum is long-term-memory: files and objects, put away'],
    cache: ['zap', 'memory-stick in a drum is short-term-memory: a cache is the store that answers at once'],
    jenkins: ['hammer', 'server in a box is service: the build server is the build, as a product'],
  },
  "No sign of its kind's family (`KINDS`)": {
    'azure-devops': ['git-graph', "clipboard-list is a tracker's sign, not a code host's: the graph of the history it keeps"],
  },
  'Too light or too heavy a sign (`SIGN_WEIGHT`), or too near its frame (`GLYPH_CLEAR`)': {
    'terminal-agent': ['square-terminal', 'a bare prompt is too light a sign: the same prompt, in its frame'],
    'dev-environment': ['square-terminal', 'a bare prompt is too light a sign in the widest frame: a terminal where changes are tried'],
    'deepseek-harness': ['arrow-right-to-line', 'two bare chevrons are too light a sign: the key that completes what was typed'],
    swarm: ['copy', "boxes is three of the agent's hexagons and the heaviest sign of the table: many copies of one agent"],
    decision: ['route', 'a bare question mark is too light a sign: routes work one way or another'],
    spec: ['ruler', 'pencil-ruler is a tangle at 40% and touches the turned corner: the measure everything is built to'],
    join: ['git-merge', "merge's arrowhead stands under the diamond's apex and doubles it: branches meeting"],
  },
  'Too near another picture at a squint (`TOO_ALIKE`)': {
    'self-learning-loop': ['chart-line', 'trending-up beside forward is two thin arrows to the right: each pass measurably better'],
    'reviewer-agent': ['scan-eye', 'eye beside infinity is two flat lenses: looks over finished work'],
    voice: ['audio-waveform', 'mic beside hash is two upright signs of one weight: people speak'],
    'security-tests': ['crosshair', "shield-exclamation-point beside guardrail's shield-ban is two shields in two diamonds: the defences are aimed at on purpose"],
    windsurf: ['folder-tree', "folder-code beside gemini-cli's keyboard is two wide boxes of small marks: the tree of the codebase it works across"],
  },
  "The agent's own outline beside the agent's mark (`LIKE_THE_AGENT`)": {
    'verifier-agent': ['search-check', "badge-check is a ring the size of the agent's hexagon: looks closely, then passes it"],
    batch: ['square-stack', "package is the agent's hexagon with seams: items gathered and passed on together"],
  },
  'An object of another trade (`PROPS`)': {
    hook: ['link-2', `${A_PROP} (a fishing hook): code linked onto a set point`],
    listener: ['rss', `${A_PROP} (an ear): subscribed to a stream, the event stream's own sign in a trigger's frame`],
    monitor: ['scan-search', `${A_PROP} (a telescope): a watch for one condition`],
    'smoke-tests': ['activity', `${A_PROP} (a stethoscope): a quick check that a deployment is alive`],
    'unit-tests': ['focus', `${A_PROP} (a microscope): one small piece, on its own`],
    staging: ['copy-check', `${A_PROP} (a flask): a rehearsal copy of production`],
    'cd-pipeline': ['fast-forward', `${A_PROP} (a lorry): takes a passing build straight through to production`],
    'production-issue': ['server-crash', `${A_PROP} (a siren): something broke in production`],
    budget: ['wallet', `${A_PROP} (scales, which say law): a limit on what may be spent`],
  },
  'A letter or a digit (`LETTERS`)': {
    planning: ['list-tree', 'list-ordered draws a 1 and a 2: a goal broken into steps'],
    lint: ['scan-text', 'spell-check draws an A: the source read line by line'],
  },
}
const SIGN_OF = Object.assign({}, ...Object.values(SIGNS_BY_RULE))

/** Pairs of pictures that may stand nearer than TOO_ALIKE, as [a, b, why]: none today. */
const ALIKE = []

/* ------------------------------------------------------------------ numbers and colour */

const f = (n) => String(Number(n.toFixed(2)))
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

/** The colour at a lightness, chroma and hue (OKLCH); chroma gives way until the colour can be shown. */
function hexOf([L, C, h]) {
  for (let c = C; c >= 0; c -= 0.002) {
    const a = c * Math.cos((h * Math.PI) / 180)
    const b = c * Math.sin((h * Math.PI) / 180)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) {
      return '#' + rgb.map((v) => Math.round(255 * toSrgb(clamp(v, 0, 1))).toString(16).padStart(2, '0')).join('')
    }
  }
  return '#808080'
}

const linearOf = (hex) => [1, 3, 5].map((i) => toLinear(Number.parseInt(hex.slice(i, i + 2), 16) / 255))

/** Contrast of two colours as WCAG measures it (1 to 21). */
function contrast(a, b) {
  const light = (hex) => {
    const [r, g, bl] = linearOf(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl + 0.05
  }
  const [x, y] = [light(a), light(b)]
  return Math.max(x, y) / Math.min(x, y)
}

/** How a colour is seen: with full colour vision, and without the green or the red cone (Machado, Oliveira and Fernandes 2009, in full). */
const SEES = {
  full: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
}
/** How far apart two colours are (OKLab x 100) for a way of seeing. */
function coloursApart(a, b, sees) {
  const lab = (hex) => {
    const rgb = linearOf(hex)
    const [R, G, B] = sees.map((row) => clamp(row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2], 0, 1))
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
  }
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * 100
}

for (const pen of Object.values(PENS)) {
  pen.line = hexOf(pen.at)
  pen.plate = hexOf(pen.on)
}

/* ------------------------------------------------------------------ outlines */

/**
 * A closed outline through corners given clockwise as [x, y, radius]: straight edges, each corner rounded by
 * its radius (less where the edges are too short for it). `grow` moves the whole outline outwards by that much.
 */
function outline(corners, grow = 0) {
  const at = grow ? grown(corners, grow) : corners
  const n = at.length
  const turns = at.map(([x, y, r = 0], i) => {
    const [px, py] = at[(i + n - 1) % n]
    const [nx, ny] = at[(i + 1) % n]
    const [ax, ay, bx, by] = [px - x, py - y, nx - x, ny - y]
    const [la, lb] = [Math.hypot(ax, ay), Math.hypot(bx, by)]
    const half = Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1)) / 2
    let reach = r > 0 ? r / Math.tan(half) : 0
    let radius = r
    const room = Math.min(la, lb) / 2
    if (reach > room) [reach, radius] = [room, room * Math.tan(half)]
    return {
      from: [x + (ax / la) * reach, y + (ay / la) * reach],
      to: [x + (bx / lb) * reach, y + (by / lb) * reach],
      radius,
      sweep: ax * by - ay * bx < 0 ? 1 : 0,
    }
  })
  let d = `M${f(turns[0].to[0])} ${f(turns[0].to[1])}`
  for (let i = 1; i <= n; i++) {
    const t = turns[i % n]
    d += `L${f(t.from[0])} ${f(t.from[1])}`
    if (t.radius > 0.01) d += `A${f(t.radius)} ${f(t.radius)} 0 0 ${t.sweep} ${f(t.to[0])} ${f(t.to[1])}`
  }
  return `${d}Z`
}

/** The corners of the outline that runs `g` outside the one through `corners`: each edge moved out, each radius with it. */
function grown(corners, g) {
  const n = corners.length
  const unit = (x, y) => [x / Math.hypot(x, y), y / Math.hypot(x, y)]
  return corners.map(([x, y, r = 0], i) => {
    const [px, py] = corners[(i + n - 1) % n]
    const [nx, ny] = corners[(i + 1) % n]
    const [d1, d2] = [unit(x - px, y - py), unit(nx - x, ny - y)]
    // Clockwise on screen, the outside of an edge is on its left hand.
    const [n1, n2] = [[d1[1], -d1[0]], [d2[1], -d2[0]]]
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1]
    const convex = d1[0] * d2[1] - d1[1] * d2[0] > 0
    return [x + (g * (n1[0] + n2[0])) / k, y + (g * (n1[1] + n2[1])) / k, Math.max(0, convex ? r + g : r - g)]
  })
}

const box = (x0, y0, x1, y1, r) => [[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]]

/**
 * The frames. Each takes the drawing area (x0, y0, x1, y1, its middle cx, cy, its width w and depth d) and the
 * side of the sign's square, and answers the plate's outline (`body`: corners, or for a curved one a function
 * of how far to grow it), any further plates standing on it (`parts`), any rules drawn on it (`rules`, path
 * data), and where the middle of the sign goes (`at`). The proportions a frame is drawn in are in FIT, below.
 */
const FRAMES = {
  /** An agent. An upright hexagon: a cell, one of many. This set's own. */
  hexagon: ({ x0, y0, x1, y1, cx, cy, d }) => {
    const q = d / 4
    return { body: [[cx, y0, CORNER], [x1, y0 + q, CORNER], [x1, y1 - q, CORNER], [cx, y1, CORNER], [x0, y1 - q, CORNER], [x0, y0 + q, CORNER]], at: [cx, cy] }
  },
  /** A step of work: an agent's process, a step of a workflow or of a flow. Round ends: something under way. */
  stadium: ({ x0, y0, x1, y1, cx, cy, d }) => ({ body: box(x0, y0, x1, y1, d / 2), at: [cx, cy] }),
  /** A person. The actor of an architecture diagram (C4's person): a head on rounded shoulders, one outline; the sign is on the body. */
  person: ({ x0, y0, x1, y1, cx, w }) => {
    // The head is nearly half as wide as the shoulders and stands in them by a quarter of its height.
    const head = w * 0.24
    const top = y0 + head * 1.72
    const shoulder = w * 0.26
    const arc = (radius, x, y, large = 0) => `A${f(radius)} ${f(radius)} 0 ${large} 1 ${f(x)} ${f(y)}`
    const body = (g) => {
      const reach = Math.sqrt(Math.max(0, (head + g) ** 2 - (top - g - (y0 + head)) ** 2))
      return (
        `M${f(cx + reach)} ${f(top - g)}H${f(x1 - shoulder)}${arc(shoulder + g, x1 + g, top + shoulder)}V${f(y1 - CORNER)}${arc(CORNER + g, x1 - CORNER, y1 + g)}` +
        `H${f(x0 + CORNER)}${arc(CORNER + g, x0 - g, y1 - CORNER)}V${f(top + shoulder)}${arc(shoulder + g, x0 + shoulder, top - g)}` +
        `H${f(cx - reach)}${arc(head + g, cx + reach, top - g, 1)}Z`
      )
    }
    return { body, at: [cx, (top + y1) / 2 + 1] }
  },
  /** A channel. A callout: where something is said. Its pointer is the corner itself, drawn down. */
  callout: ({ x0, y0, x1, y1, cx }) => {
    const yb = y1 - 14
    return { body: [[x0, y0, 10], [x1, y0, 10], [x1, yb, 10], [x0 + 24, yb, 0], [x0, y1, SHARP]], at: [cx, (y0 + yb) / 2] }
  },
  /** A trigger. The port of a schematic: flat at the back, pointed where the run goes. */
  signal: ({ x0, y0, x1, y1, cy, w }) => {
    const p = w * 0.3
    return { body: [[x0, y0, CORNER], [x1 - p, y0, CORNER], [x1, cy, CORNER], [x1 - p, y1, CORNER], [x0, y1, CORNER]], at: [x0 + (w - p * 0.6) / 2, cy] }
  },
  /** A screen: what people open and work in. A window: a square frame with a title rule. In the model's pen it is a harness. */
  window: ({ x0, y0, x1, y1, cx }) => {
    const yh = y0 + 20
    return { body: box(x0, y0, x1, y1, CORNER), rules: `M${f(x0)} ${f(yh)}H${f(x1)}`, at: [cx, (yh + y1) / 2] }
  },
  /** A model. A package with cut corners: a chip. */
  chip: ({ x0, y0, x1, y1, cx, cy }) => {
    const c = 16
    return {
      body: [[x0 + c, y0, SHARP], [x1 - c, y0, SHARP], [x1, y0 + c, SHARP], [x1, y1 - c, SHARP], [x1 - c, y1, SHARP], [x0 + c, y1, SHARP], [x0, y1 - c, SHARP], [x0, y0 + c, SHARP]],
      at: [cx, cy],
    }
  },
  /** A gate: it decides, or lets a change through or stops it (a decision, a suite of tests). The flow chart's diamond. */
  diamond: ({ x0, y0, x1, y1, cx, cy }) => ({ body: [[cx, y0, CORNER], [x1, cy, CORNER], [cx, y1, CORNER], [x0, cy, CORNER]], at: [cx, cy] }),
  /** A document or a piece of work. A sheet with a turned corner; the sign moves down where the corner would touch its square. */
  sheet: ({ x0, y0, x1, y1, cx, cy }, glyph) => {
    const fold = 22
    const half = glyph / 2
    const touches = cx + half > x1 - fold - BOX_CLEAR
    const down = touches ? clamp(y0 + fold + BOX_CLEAR - (cy - half), 0, Math.max(0, y1 - BOX_CLEAR - (cy + half))) : 0
    return {
      body: [[x0, y0, CORNER], [x1 - fold, y0, SHARP], [x1, y0 + fold, SHARP], [x1, y1, CORNER], [x0, y1, CORNER]],
      rules: `M${f(x1 - fold)} ${f(y0)}V${f(y0 + fold)}H${f(x1)}`,
      at: [cx, cy + down],
    }
  },
  /** An extension. The component of UML: a box with two lugs on its edge, made to be plugged in. */
  component: ({ x0, y0, x1, y1, cy }) => {
    const [lw, lh, apart] = [22, 14, 18]
    const lug = (y) => box(x0, y - lh / 2, x0 + lw, y + lh / 2, SHARP)
    return { body: box(x0 + lw / 2, y0, x1, y1, CORNER), parts: [lug(cy - apart), lug(cy + apart)], at: [(x0 + lw + x1) / 2, cy] }
  },
  /** A stage of a pipeline. A chevron: notched where the stage before ends, pointed where the next begins. */
  chevron: ({ x0, y0, x1, y1, cx, cy }) => {
    const [notch, point] = [18, 26]
    return {
      body: [[x0, y0, CORNER], [x1 - point, y0, CORNER], [x1, cy, CORNER], [x1 - point, y1, CORNER], [x0, y1, CORNER], [x0 + notch, cy, CORNER]],
      at: [cx + (notch - point) * 0.3, cy],
    }
  },
  /** A safeguard. A shield. */
  shield: ({ x0, y0, x1, y1, cx, d }) => {
    const ys = y0 + d * 0.5
    return { body: [[x0, y0, CORNER], [x1, y0, CORNER], [x1, ys, 16], [cx, y1, CORNER], [x0, ys, 16]], at: [cx, y0 + d * 0.41] }
  },
  /** A system: software that runs somewhere. The plain box. */
  box: ({ x0, y0, x1, y1, cx, cy }) => ({ body: box(x0, y0, x1, y1, CORNER), at: [cx, cy] }),
  /** An environment: where software runs. The node of a deployment diagram: a box with its top and its side showing. */
  node: ({ x0, y0, x1, y1 }) => {
    const k = 10
    return {
      body: [[x0, y0 + k, SHARP], [x0 + k, y0, SHARP], [x1, y0, SHARP], [x1, y1 - k, SHARP], [x1 - k, y1, SHARP], [x0, y1, SHARP]],
      rules: `M${f(x0)} ${f(y0 + k)}H${f(x1 - k)}V${f(y1)}M${f(x1 - k)} ${f(y0 + k)}L${f(x1)} ${f(y0)}`,
      at: [(x0 + x1 - k) / 2, (y0 + k + y1) / 2],
    }
  },
  /** A store. The drum. */
  drum: ({ x0, y0, x1, y1, cx, w }) => {
    const [rx, ry] = [w / 2, 11]
    const arc = (g, sweep, x, y) => `A${f(rx + g)} ${f(ry + g)} 0 0 ${sweep} ${f(x)} ${f(y)}`
    return {
      body: (g) => `M${f(x0 - g)} ${f(y0 + ry)}${arc(g, 1, x1 + g, y0 + ry)}V${f(y1 - ry)}${arc(g, 1, x0 - g, y1 - ry)}Z`,
      rules: `M${f(x0)} ${f(y0 + ry)}${arc(0, 0, x1, y0 + ry)}`,
      at: [cx, (y0 + 2 * ry + y1) / 2 - 2],
    }
  },
  /** A queue. A pipe: the drum laid along the flow, open where things come out. */
  pipe: ({ x0, y0, x1, y1, cy, d }) => {
    const [rx, ry] = [11, d / 2]
    const arc = (g, sweep, x, y) => `A${f(rx + g)} ${f(ry + g)} 0 0 ${sweep} ${f(x)} ${f(y)}`
    return {
      body: (g) => `M${f(x0 + rx)} ${f(y0 - g)}H${f(x1 - rx)}${arc(g, 1, x1 - rx, y1 + g)}H${f(x0 + rx)}${arc(g, 1, x0 + rx, y0 - g)}Z`,
      rules: `M${f(x1 - rx)} ${f(y0)}${arc(0, 0, x1 - rx, y1)}`,
      at: [(x0 + x1 - 2 * rx) / 2 + 1, cy],
    }
  },
}

/**
 * The proportions a frame is drawn in: the footprint (w, d) it wants, given its tile's. A footprint moves
 * towards it as far as FOOTPRINT_GIVE allows, so the members of a frame are one shape in a few sizes. A frame
 * that is not here (a box, a sheet, a callout, a signal, a shield, a node) keeps its tile's proportions.
 */
const FIT = {
  /** A hexagon is 104 wide to 110 deep. */
  hexagon: (w, d) => [(d * 104) / 110, d],
  /** A person is 6 wide to 7 deep. */
  person: (w, d) => [(d * 6) / 7, d],
  /** A step is two deep to three wide. */
  stadium: (w, d) => [w, Math.min(d, Math.round(w / 3) * 2)],
  /** A window is 150 by 106. */
  window: () => [150, 106],
  /** A chip is square. */
  chip: (w, d) => [(w + d) / 2, (w + d) / 2],
  /** A component is 11 wide to 9 deep. */
  component: (w, d) => [(d * 11) / 9, d],
  /** A stage is no wider than 124 to 72 deep. */
  chevron: (w, d) => [Math.min(w, (Math.max(d, MIN_DEPTH) * 124) / 72), d],
  /** A drum is 8 wide to 9 deep, and deep enough for its rim, the sign and the room between them. */
  drum: (w, d) => [(Math.max(d, 100) * 8) / 9, Math.max(d, 100)],
  /** A pipe is as shallow as the sign lets it be. */
  pipe: (w) => [w, MIN_DEPTH],
  /** A diamond is DIAMOND square; where the tile is too shallow for that it keeps the tile's width, so its slopes do not close on the sign. */
  diamond: (w, d) => (d * (1 + FOOTPRINT_GIVE) + 1e-9 >= DIAMOND ? [DIAMOND, DIAMOND] : [w, DIAMOND]),
}

/* ------------------------------------------------------------------ path data: reading, placing, flattening */

const ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }

/** Path data as a list of commands with their numbers (an arc's two flags may be written with no space). */
function commands(d) {
  const out = []
  let i = 0
  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++
  }
  const number = () => {
    skip()
    const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(i))
    if (!m) throw new Error(`no number at ${i} in "${d}"`)
    i += m[0].length
    return Number.parseFloat(m[0])
  }
  const flag = () => {
    skip()
    if (d[i] !== '0' && d[i] !== '1') throw new Error(`no flag at ${i} in "${d}"`)
    return Number(d[i++])
  }
  for (skip(); i < d.length; skip()) {
    const letter = d[i++]
    const kind = letter.toUpperCase()
    if (!(kind in ARITY)) throw new Error(`"${letter}" is no path command in "${d}"`)
    if (kind === 'Z') {
      out.push({ letter, numbers: [] })
      continue
    }
    for (let first = true; ; first = false) {
      skip()
      if (i >= d.length || /[A-Za-z]/.test(d[i])) break
      const numbers = kind === 'A' ? [number(), number(), number(), flag(), flag(), number(), number()] : Array.from({ length: ARITY[kind] }, number)
      // Pairs after the first of a move are lines.
      out.push({ letter: first || kind !== 'M' ? letter : letter === 'M' ? 'L' : 'l', numbers })
    }
  }
  return out
}

/** Path data scaled by `s` and moved by (tx, ty). */
function placed(d, s, tx, ty) {
  return commands(d)
    .map(({ letter: written, numbers: a }, at) => {
      // A path that opens with a relative move opens at that very point: written so, it can follow another path.
      const letter = at === 0 && written === 'm' ? 'M' : written
      const kind = letter.toUpperCase()
      const absolute = letter === kind
      const X = (v) => f(v * s + (absolute ? tx : 0))
      const Y = (v) => f(v * s + (absolute ? ty : 0))
      if (kind === 'Z') return 'Z'
      if (kind === 'H') return letter + X(a[0])
      if (kind === 'V') return letter + Y(a[0])
      if (kind === 'A') return `${letter}${f(a[0] * s)} ${f(a[1] * s)} ${f(a[2])} ${a[3]} ${a[4]} ${X(a[5])} ${Y(a[6])}`
      return letter + a.map((v, k) => (k % 2 === 0 ? X(v) : Y(v))).join(' ')
    })
    .join('')
}

/** How far a point is from the stretch between two others. */
function distance([px, py], [ax, ay], [bx, by]) {
  const [vx, vy] = [bx - ax, by - ay]
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1)
  return Math.hypot(px - ax - vx * t, py - ay - vy * t)
}

/**
 * The lines of path data written by this file (runs of M, L, H, V, A with no turned axes, closed by Z or left
 * open, all absolute), as points close enough together to walk along: an arc is cut every two units or so.
 */
function runsOf(d) {
  const runs = []
  let run = null
  let [x, y] = [0, 0]
  for (const { letter, numbers: a } of commands(d)) {
    if (letter === 'M') {
      run = { points: [], closed: false }
      runs.push(run)
      ;[x, y] = a
    } else if (letter === 'L') [x, y] = a
    else if (letter === 'H') x = a[0]
    else if (letter === 'V') y = a[0]
    else if (letter === 'A') {
      let [rx, ry, , large, sweep, ex, ey] = a
      const [hx, hy] = [(x - ex) / 2, (y - ey) / 2]
      const wide = Math.sqrt((hx * hx) / (rx * rx) + (hy * hy) / (ry * ry))
      if (wide > 1) [rx, ry] = [rx * wide, ry * wide]
      const top = rx * rx * ry * ry - rx * rx * hy * hy - ry * ry * hx * hx
      const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top) / (rx * rx * hy * hy + ry * ry * hx * hx))
      const [mx, my] = [(k * rx * hy) / ry, (-k * ry * hx) / rx]
      const [ox, oy] = [mx + (x + ex) / 2, my + (y + ey) / 2]
      const from = Math.atan2((hy - my) / ry, (hx - mx) / rx)
      let turn = Math.atan2((-hy - my) / ry, (-hx - mx) / rx) - from
      if (sweep === 0 && turn > 0) turn -= 2 * Math.PI
      if (sweep === 1 && turn < 0) turn += 2 * Math.PI
      const cuts = Math.max(2, Math.ceil((Math.abs(turn) * Math.max(rx, ry)) / 2))
      for (let i = 1; i < cuts; i++) run.points.push([ox + rx * Math.cos(from + (turn * i) / cuts), oy + ry * Math.sin(from + (turn * i) / cuts)])
      ;[x, y] = [ex, ey]
    } else if (letter === 'Z') {
      run.closed = true
      continue
    } else throw new Error(`runsOf() does not read "${letter}"`)
    run.points.push([x, y])
  }
  return runs
}

/** A run of points with those left out that lie within a fifth of a unit of the line through their neighbours: an arc keeps its bend, a corner its point. */
function straightened(points) {
  if (points.length < 3) return points
  let [far, at] = [0, 0]
  for (let i = 1; i < points.length - 1; i++) {
    const off = distance(points[i], points[0], points.at(-1))
    if (off > far) [far, at] = [off, i]
  }
  if (far <= 0.2) return [points[0], points.at(-1)]
  return [...straightened(points.slice(0, at + 1)).slice(0, -1), ...straightened(points.slice(at))]
}

/**
 * Lines as dashes: path data of one open run per dash, the dashes evened out so that none is cut short. A
 * closed line is dashed all the way round; an open one begins and ends with a dash.
 */
function dashes(d) {
  const g = (n) => String(Number(n.toFixed(1)))
  let out = ''
  for (const { points, closed } of runsOf(d)) {
    const at = [0]
    const last = closed ? points.length : points.length - 1
    for (let i = 0; i < last; i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]]
      at.push(at[i] + Math.hypot(b[0] - a[0], b[1] - a[1]))
    }
    const long = at[last]
    const count = closed ? Math.max(3, Math.round(long / (DASH.on + DASH.off))) : Math.max(1, Math.round((long + DASH.off) / (DASH.on + DASH.off)))
    const unit = long / (count * DASH.on + (closed ? count : count - 1) * DASH.off)
    const [on, period] = [DASH.on * unit, (DASH.on + DASH.off) * unit]
    const point = (s) => {
      let i = 0
      while (i < last - 1 && at[i + 1] < s) i++
      const [a, b] = [points[i], points[(i + 1) % points.length]]
      const t = at[i + 1] > at[i] ? (s - at[i]) / (at[i + 1] - at[i]) : 0
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    for (let n = 0; n < count; n++) {
      const [s0, s1] = [n * period, n * period + on]
      const run = [point(s0)]
      for (let i = 1; i < last; i++) if (at[i] > s0 + 0.5 && at[i] < s1 - 0.5) run.push(points[i])
      run.push(point(s1))
      out += straightened(run).map(([px, py], i) => `${i ? 'L' : 'M'}${g(px)} ${g(py)}`).join('')
    }
  }
  return out
}

/** One lucide element as path data on the icon's own 24-unit grid. */
function nodePath(tag, a) {
  const n = (name, fallback = 0) => (a[name] === undefined ? fallback : Number.parseFloat(a[name]))
  if (tag === 'path') return a.d
  if (tag === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`
  if (tag === 'polyline' || tag === 'polygon') {
    const p = String(a.points).trim().split(/[\s,]+/).map(Number)
    let d = ''
    for (let i = 0; i + 1 < p.length; i += 2) d += `${i ? 'L' : 'M'}${p[i]} ${p[i + 1]}`
    return d + (tag === 'polygon' ? 'Z' : '')
  }
  if (tag === 'circle' || tag === 'ellipse') {
    const [cx, cy] = [n('cx'), n('cy')]
    const [rx, ry] = tag === 'circle' ? [n('r'), n('r')] : [n('rx'), n('ry')]
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
  }
  if (tag === 'rect') {
    const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')]
    const rx = Math.min(n('rx', n('ry')), w / 2)
    const ry = Math.min(n('ry', n('rx')), h / 2)
    if (!(rx > 0 && ry > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
    const arc = (ex, ey) => `A${rx} ${ry} 0 0 1 ${ex} ${ey}`
    return `M${x + rx} ${y}H${x + w - rx}${arc(x + w, y + ry)}V${y + h - ry}${arc(x + w - rx, y + h)}H${x + rx}${arc(x, y + h - ry)}V${y + ry}${arc(x + rx, y)}Z`
  }
  throw new Error(`a lucide icon has a <${tag}>: not handled`)
}

/** A lucide icon as one path, `size` units square, its middle at (cx, cy). */
async function glyph(name, cx, cy, size) {
  const file = path.join(ICONS, `${name}.mjs`)
  if (!fs.existsSync(file)) throw new Error(`lucide has no icon "${name}"`)
  const nodes = (await import(pathToFileURL(file).href)).__iconData?.node
  if (!Array.isArray(nodes) || nodes.length === 0) throw new Error(`the lucide icon "${name}" does not load as data: choose another`)
  const s = size / 24
  return nodes.map(([tag, attrs]) => placed(nodePath(tag, attrs), s, cx - size / 2, cy - size / 2)).join('')
}

/* ------------------------------------------------------------------ one picture */

const inside = ([px, py], ring) => {
  let within = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, ay], [bx, by]] = [ring[i], ring[j]]
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) within = !within
  }
  return within
}
/** How near any of `points` comes to the middle of a line of the frame, and whether any lies off its plate. */
function roomOf(points, lines) {
  let least = Infinity
  for (const { points: line, closed } of lines) {
    for (let i = 0; i + 1 < line.length + (closed ? 1 : 0); i++) {
      const [a, b] = [line[i], line[(i + 1) % line.length]]
      for (const p of points) least = Math.min(least, distance(p, a, b))
    }
  }
  return { least, off: points.some((p) => !inside(p, lines[0].points)) }
}

/** The footprint of a concept's tile, or null when it has none (a region: the app keeps it a region in every theme). */
function tileSize(id) {
  const tile = path.join(TILES, `${id}.svg`)
  if (!fs.existsSync(tile)) return null
  const found = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(fs.readFileSync(tile, 'utf8'))
  if (!found) throw new Error(`the tile of "${id}" has no viewBox`)
  return [Number(found[1]), Number(found[2])]
}

/** The footprint a frame is drawn in: the tile's, turned towards the frame's own proportions by no more than the give. */
function footprint(frameName, [tw, td]) {
  // (The 1e-9: 100 x 1.15 is 114.99999999999999 to the machine, and the give of a 100-unit tile is 115.)
  const within = (v, t) => clamp(Math.round(v), Math.ceil(t * (1 - FOOTPRINT_GIVE) - 1e-9), Math.floor(t * (1 + FOOTPRINT_GIVE) + 1e-9))
  const [w, d] = FIT[frameName] ? FIT[frameName](tw, td) : [tw, td]
  return [within(w, tw), within(Math.max(d, MIN_DEPTH), td)]
}

const kindOf = new Map()
for (const [kind, { of }] of Object.entries(KINDS)) for (const id of of) kindOf.set(id, kind)
const sameThing = (a, b) => SAME_THING.some(([x, y]) => (x === a && y === b) || (x === b && y === a))

/** What the tables say of a concept: its frame, pen, line, sign and height. */
function reading(concept, signs) {
  const family = FAMILY[concept.group]
  if (!family) throw new Error(`no frame for the family "${concept.group}"`)
  const frame = FRAME_OF[concept.id]?.[0] ?? KIND_FRAME[concept.kind] ?? family.kinds?.[concept.kind] ?? family.frame
  const who = WHO_OF[concept.id]?.[0] ?? family.who
  const transient = concept.id in TRANSIENT
  const named = signs[concept.id]?.glyph
  if (!named) throw new Error(`scripts/themes/glyphs.json names no glyph for "${concept.id}"`)
  const sign = SIGN_OF[concept.id]?.[0] ?? NEVER_DRAWN[named]?.[0] ?? named
  if (!(frame in FRAMES) || !(frame in HEIGHT)) throw new Error(`"${frame}" is no frame (${concept.id})`)
  if (!(who in PENS)) throw new Error(`"${who}" is no pen (${concept.id})`)
  return { frame, who, transient, named, sign, height: HEIGHT[frame] - (transient ? HEIGHT_STEP : 0) }
}

const shape = (body, grow = 0) => (typeof body === 'function' ? body(grow) : outline(body, grow))
/** The lines of a frame, middle of each: the plate's outline first, then its parts and its rules. */
const linesOf = (frame) => [...runsOf(shape(frame.body)), ...(frame.parts ?? []).flatMap((part) => runsOf(shape(part))), ...runsOf(frame.rules ?? '')]

/** Whether a frame has room for a sign's square: the whole square on the plate and BOX_CLEAR from every line. */
function roomy(frame, side) {
  const [cx, cy] = frame.at
  const edge = []
  for (let t = -side / 2; t <= side / 2; t += 2) edge.push([cx + t, cy - side / 2], [cx + t, cy + side / 2], [cx - side / 2, cy + t], [cx + side / 2, cy + t])
  const room = roomOf(edge, linesOf(frame))
  return !room.off && room.least >= BOX_CLEAR
}

async function picture(concept, read, art) {
  const [w, d] = footprint(read.frame, tileSize(concept.id))
  const area = { x0: INSET, y0: INSET, x1: w - INSET, y1: d - INSET, cx: w / 2, cy: d / 2, w: w - 2 * INSET, d: d - 2 * INSET }
  const wanted = GLYPH_STEPS.find((step) => step >= GLYPH_SHARE * Math.max(w, d)) ?? GLYPH_STEPS.at(-1)
  let [frame, side] = [null, 0]
  for (const step of GLYPH_STEPS.filter((s) => s <= wanted).reverse()) {
    ;[frame, side] = [FRAMES[read.frame](area, step), step]
    if (step === GLYPH_STEPS[0] || roomy(frame, step)) break
  }
  const pen = PENS[read.who]
  const line = `stroke="${pen.line}" stroke-width="${PEN_WIDTH}" stroke-linecap="round" stroke-linejoin="round"`
  const lines = []
  // The block: in plan it lies under the frame line and is not seen; in 3D its walls are the pen's colour.
  lines.push(`  <path d="${shape(frame.body, BLOCK_GROW)}" fill="${pen.line}" data-raise="0"/>`)
  if (read.transient) {
    // No line on the plate itself: it reaches as far as the line would, and the dashes are laid along its edge.
    lines.push(`  <path d="${shape(frame.body, PEN_WIDTH / 2)}" fill="${pen.plate}" data-role="body" data-raise="1"/>`)
    lines.push(`  <path d="${dashes(shape(frame.body))}" fill="none" ${line}/>`)
  } else {
    lines.push(`  <path d="${shape(frame.body)}" fill="${pen.plate}" ${line} data-role="body" data-raise="1"/>`)
  }
  for (const part of frame.parts ?? []) lines.push(`  <path d="${shape(part)}" fill="${pen.plate}" ${line} data-role="body" data-raise="2"/>`)
  // The rules are the same line of the same thing: dashed where the outline is.
  if (frame.rules) lines.push(`  <path d="${read.transient ? dashes(frame.rules) : frame.rules}" fill="none" ${line}/>`)
  const mark = await glyph(read.sign, frame.at[0], frame.at[1], side)
  lines.push(`  <path d="${mark}" fill="none" stroke="${INK}" stroke-width="${PEN_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(d)}" data-height="${read.height}">\n${lines.join('\n')}\n</svg>\n`

  // Measured on what the app itself will draw: its parser's and its relief's reading of the sign.
  const { artwork, problems } = art.parse.parseArtwork(svg)
  if (!artwork || problems.length) throw new Error(`${concept.id} is not artwork: ${problems.join('; ')}`)
  const relief = art.relief.buildRelief(artwork, { width: artwork.width, depth: artwork.depth, height: artwork.height })
  const drawn = relief.marks.at(-1).lines.map((l) => ({ points: l.points.map((p) => [p.x + w / 2, p.z + d / 2]), closed: l.closed }))
  let long = 0
  for (const { points, closed } of drawn) {
    for (let i = 0; i + 1 < points.length + (closed ? 1 : 0); i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]]
      long += Math.hypot(b[0] - a[0], b[1] - a[1])
    }
  }
  const room = roomOf(drawn.flatMap((l) => l.points), linesOf(frame))
  return { svg, w, d, side, room, weight: (long * PEN_WIDTH) / (side * side), seen: squint(relief, artwork) }
}

/* ------------------------------------------------------------------ the pack */

const failures = []
const fail = (message) => failures.push(message)
/** With --style the grammar in words is what the run prints, and the summary goes where the errors go. */
const STYLE = process.argv.includes('--style')
const say = STYLE ? console.error : console.log

// The pens, on everything they are seen against, and against each other.
const penLines = []
for (const [who, pen] of Object.entries(PENS)) {
  const seen = { plate: contrast(pen.line, pen.plate), paper: contrast(pen.line, STAGE.paper), navy: contrast(pen.line, STAGE.navy) }
  const ink = contrast(INK, pen.plate)
  for (const [on, value] of Object.entries(seen)) if (value < MIN_CONTRAST) fail(`the ${pen.name} pen is ${value.toFixed(2)} : 1 on ${on} (at least ${MIN_CONTRAST})`)
  if (ink < MIN_INK_CONTRAST) fail(`the ink is ${ink.toFixed(2)} : 1 on the ${pen.name} plate (at least ${MIN_INK_CONTRAST})`)
  penLines.push(`${pen.name.padEnd(6)} ${who.padEnd(7)} ${pen.line}  ${pen.plate}  ${seen.plate.toFixed(1).padStart(4)} / ${seen.paper.toFixed(1).padStart(4)} / ${seen.navy.toFixed(1).padStart(4)}   ${ink.toFixed(1).padStart(4)}   ${pen.means}`)
  pen.seen = { ...seen, ink }
}
/** The nearest two pens for each way of seeing, the nearest two plates, and the least step of lightness between two pens. */
const pensApart = { lightness: Infinity }
{
  const pens = Object.values(PENS)
  const nearestBy = (colour, sees) => {
    let best = { by: Infinity }
    for (let i = 0; i < pens.length; i++) {
      for (let j = i + 1; j < pens.length; j++) {
        const by = coloursApart(colour(pens[i]), colour(pens[j]), sees)
        if (by < best.by) best = { by, pair: `${pens[i].name} ~ ${pens[j].name}` }
      }
    }
    return best
  }
  for (const [name, sees] of Object.entries(SEES)) {
    const { by, pair } = nearestBy((pen) => pen.line, sees)
    const least = name === 'full' ? PENS_APART.full : PENS_APART.blind
    if (by < least) fail(`the pens ${pair} are ${by.toFixed(1)} apart with ${name} vision (at least ${least})`)
    pensApart[name] = { by, pair }
  }
  const plates = nearestBy((pen) => pen.plate, SEES.full)
  if (plates.by < PLATES_APART) fail(`the plates ${plates.pair} are ${plates.by.toFixed(1)} apart (at least ${PLATES_APART})`)
  pensApart.plates = plates
  for (let i = 0; i < pens.length; i++) {
    for (let j = i + 1; j < pens.length; j++) {
      const step = Math.abs(pens[i].at[0] - pens[j].at[0])
      pensApart.lightness = Math.min(pensApart.lightness, step)
      if (step < LIGHTNESS_STEP - 1e-9) fail(`the ${pens[i].name} and ${pens[j].name} pens are ${step.toFixed(3)} apart in lightness (at least ${LIGHTNESS_STEP})`)
    }
  }
}

const signs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/art/signs.json'), 'utf8'))
const art = await loadArt()
// What every built-in folder holds: a shape that wears another's picture (src/art/wears.ts) is not drawn here until this set has rows for it, and a shape of drawn-as.mjs is never drawn by these rules.
const held = drawnByRules(art.check)
const concepts = art.defaults.CONCEPTS.filter((concept) => tileSize(concept.id) && held.has(concept.id))
const known = new Set(art.defaults.CONCEPTS.map((concept) => concept.id))
const listed = (ids) => Object.fromEntries(ids.map((id) => [id, true]))
const kinds = Object.fromEntries(Object.entries(KINDS).map(([kind, { of }]) => [`KINDS "${kind}"`, listed(of)]))
const pairs = { SAME_THING: listed(SAME_THING.flatMap(([a, b]) => [a, b])), ALIKE: listed(ALIKE.flatMap(([a, b]) => [a, b])) }
for (const [name, table] of Object.entries({ FRAME_OF, WHO_OF, TRANSIENT, SIGNS_BY_RULE: SIGN_OF, PLAIN, ...kinds, ...pairs })) {
  for (const id of Object.keys(table)) if (!known.has(id)) fail(`${name} names "${id}", which is no concept of the catalogue`)
}
for (const [kind, { of }] of Object.entries(KINDS)) for (const id of of) if (kindOf.get(id) !== kind) fail(`${id} is in KINDS "${kind}" and in "${kindOf.get(id)}": one of them`)
for (const id of Object.keys(SIGN_OF)) {
  const rules = Object.entries(SIGNS_BY_RULE).filter(([, lines]) => id in lines)
  if (rules.length > 1) fail(`${id} has ${rules.length} lines in SIGNS_BY_RULE: one of them`)
  if (signs[id]?.glyph === SIGN_OF[id][0]) fail(`${id}: SIGNS_BY_RULE gives it "${SIGN_OF[id][0]}", which is what glyphs.json says: take the line out`)
}
for (const concept of concepts) if (concept.group === 'Harnesses' && !kindOf.has(concept.id)) fail(`${concept.id} is a harness with no kind: name it in KINDS`)

const pictures = []
for (const concept of concepts) {
  const read = reading(concept, signs)
  const drawn = await picture(concept, read, art)
  const [tw, td] = tileSize(concept.id)
  const give = Math.max(Math.abs(drawn.w - tw) / tw, Math.abs(drawn.d - td) / td)
  if (give > FOOTPRINT_GIVE + 1e-9) fail(`${concept.id}: ${drawn.w} x ${drawn.d} is ${(give * 100).toFixed(0)}% from its tile's ${tw} x ${td}`)
  if (drawn.room.off) fail(`${concept.id}: the sign "${read.sign}" reaches off the ${read.frame}`)
  else if (drawn.room.least < GLYPH_CLEAR) fail(`${concept.id}: the sign "${read.sign}" comes within ${drawn.room.least.toFixed(1)} of the ${read.frame}'s line (at least ${GLYPH_CLEAR})`)
  if (drawn.weight < SIGN_WEIGHT.least) fail(`${concept.id}: the sign "${read.sign}" covers ${(drawn.weight * 100).toFixed(1)}% of its ${drawn.side}-unit square: too light (at least ${(SIGN_WEIGHT.least * 100).toFixed(1)}%)`)
  if (drawn.weight > SIGN_WEIGHT.most) fail(`${concept.id}: the sign "${read.sign}" covers ${(drawn.weight * 100).toFixed(1)}% of its ${drawn.side}-unit square: too heavy (at most ${(SIGN_WEIGHT.most * 100).toFixed(1)}%)`)
  // What a sign may not be in this set.
  if (PLAIN[concept.id]) {
    if (read.sign !== PLAIN[concept.id]) fail(`${concept.id}: PLAIN says its sign is "${PLAIN[concept.id]}", the tables make it "${read.sign}"`)
  } else if (FRAME_IS[read.frame]?.test(read.sign)) fail(`${concept.id}: "${read.sign}" in a ${read.frame} is the frame over again: give it a line in SIGNS_BY_RULE`)
  if (read.sign in NEVER_DRAWN) fail(`${concept.id}: "${read.sign}" is never drawn in this set (${NEVER_DRAWN[read.sign][1]}): take it out of SIGNS_BY_RULE`)
  if (PROPS.has(read.sign)) fail(`${concept.id}: "${read.sign}" is an object of another trade: give it a line in SIGNS_BY_RULE`)
  if (LETTERS.has(read.sign)) fail(`${concept.id}: "${read.sign}" draws a letter or a digit: give it a line in SIGNS_BY_RULE`)
  pictures.push({ concept, read, ...drawn })
}
// The rows of drawn-as.mjs: the part that turns is the LINE of the frame, every place of the other shape's pen.
const PEN_TURNS = (other) => `"${PENS[pictures.find((p) => p.concept.id === other).read.who].line}"`
const drawnAs = copies({ ...art, problems: failures, made: (other) => pictures.find((p) => p.concept.id === other)?.svg, part: PEN_TURNS })
const written = [...pictures.map(({ concept, svg }) => [concept.id, svg]), ...drawnAs]
await art.close()

// The agent's mark is the agent's alone: no sign of its outline in a frame where a concept carries it.
const agentFrames = new Set(pictures.filter((p) => p.read.sign === AGENT_MARK).map((p) => p.read.frame))
for (const { concept, read } of pictures) {
  if (agentFrames.has(read.frame) && LIKE_THE_AGENT.test(read.sign)) fail(`${concept.id}: "${read.sign}" in a ${read.frame} reads as the agent's hexagon: give it a line in SIGNS_BY_RULE`)
}

// No two concepts may come out as one picture: a sign is used once in a frame, whatever the pen. The one thing filed twice (SAME_THING) is the exception.
const twins = new Map()
for (const { concept, read } of pictures) {
  const key = `${read.frame} with ${read.sign}`
  twins.set(key, [...(twins.get(key) ?? []), concept.id])
}
for (const [key, ids] of twins) {
  if (ids.length > 1 && !(ids.length === 2 && sameThing(ids[0], ids[1]))) fail(`one picture for ${ids.join(' and ')}: ${key}`)
}
for (const [a, b] of SAME_THING) {
  const [p, q] = [pictures.find((x) => x.concept.id === a), pictures.find((x) => x.concept.id === b)]
  if (p && q && !(p.read.frame === q.read.frame && p.read.sign === q.read.sign && p.read.who === q.read.who)) fail(`SAME_THING says ${a} and ${b} are one picture, and they are not: take the line out`)
}
// Products of one kind: one frame, and each a sign of the kind's family.
for (const [kind, { of, signs: family }] of Object.entries(KINDS)) {
  const members = pictures.filter((p) => of.includes(p.concept.id))
  const frames = new Set(members.map((p) => p.read.frame))
  if (frames.size > 1) fail(`KINDS "${kind}" comes out in ${[...frames].join(' and ')}: products of one kind have one frame`)
  for (const { concept, read } of members) {
    if (!family.includes(read.sign)) fail(`${concept.id}: "${read.sign}" is no sign of ${kind} (${family.join(', ')}): give it one in SIGNS_BY_RULE`)
  }
}

// No two pictures may be taken for each other at a squint: of one frame and one pen at 40% zoom, any two at 32 px.
const allowed = (a, b) => ALIKE.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
const nearest = { zoom: { by: Infinity }, icon: { by: Infinity } }
for (let i = 0; i < pictures.length; i++) {
  for (let j = i + 1; j < pictures.length; j++) {
    const [a, b] = [pictures[i], pictures[j]]
    if (sameThing(a.concept.id, b.concept.id)) continue
    const sameSort = a.read.frame === b.read.frame && a.read.who === b.read.who
    for (const view of sameSort ? ['zoom', 'icon'] : ['icon']) {
      const by = apartIn(a.seen, b.seen, view)
      const name = view === 'zoom' ? ZOOM.name : ICON.name
      if (by < TOO_ALIKE && !allowed(a.concept.id, b.concept.id)) {
        fail(`${a.concept.id} and ${b.concept.id} are ${by.toFixed(2)} apart at ${name} (at least ${TOO_ALIKE}): "${a.read.sign}" in a ${a.read.frame} and "${b.read.sign}" in a ${b.read.frame}`)
      }
      if (by < nearest[view].by) nearest[view] = { by, pair: `${a.concept.id} ~ ${b.concept.id}` }
    }
  }
}
for (const [a, b] of ALIKE) {
  const [p, q] = [pictures.find((x) => x.concept.id === a), pictures.find((x) => x.concept.id === b)]
  if (p && q && Math.min(apartIn(p.seen, q.seen, 'zoom'), apartIn(p.seen, q.seen, 'icon')) >= TOO_ALIKE) fail(`ALIKE allows ${a} and ${b}, which are far enough apart: take the line out`)
}

if (process.argv.includes('--near')) {
  for (const view of ['zoom', 'icon']) {
    const pairs = []
    for (let i = 0; i < pictures.length; i++) {
      for (let j = i + 1; j < pictures.length; j++) {
        const [a, b] = [pictures[i], pictures[j]]
        if (sameThing(a.concept.id, b.concept.id)) continue
        if (view === 'zoom' && !(a.read.frame === b.read.frame && a.read.who === b.read.who)) continue
        pairs.push([apartIn(a.seen, b.seen, view), `${a.concept.id} ~ ${b.concept.id}`])
      }
    }
    pairs.sort((a, b) => a[0] - b[0])
    say(`the nearest pairs at ${view === 'zoom' ? `${ZOOM.name}, of one frame and pen` : `${ICON.name}, of all`}:`)
    for (const [by, pair] of pairs.slice(0, 24)) say(`  ${by.toFixed(2)}  ${pair}`)
  }
  say('')
}

if (process.argv.includes('--table')) {
  say('concept                family              frame      pen    line    sign                               w x d x h      sign  weight  room')
  for (const { concept, read, w, d, side, weight, room } of pictures) {
    const sign = read.sign === read.named ? read.sign : `${read.sign} (for ${read.named})`
    say(
      `${concept.id.padEnd(22)} ${concept.group.padEnd(19)} ${read.frame.padEnd(10)} ${PENS[read.who].name.padEnd(6)} ${(read.transient ? 'dashed' : 'solid').padEnd(7)} ${sign.padEnd(34)} ${`${w} x ${d} x ${read.height}`.padEnd(14)} ${String(side).padEnd(5)} ${`${(weight * 100).toFixed(0)}%`.padStart(5)}   ${room.least.toFixed(1)}`,
    )
  }
  say('')
}

const count = (key) => {
  const tally = new Map()
  for (const p of pictures) tally.set(key(p), (tally.get(key(p)) ?? 0) + 1)
  return [...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')
}
const weights = pictures.map((p) => p.weight).sort((a, b) => a - b)
say('pen    who     line     plate    line on plate / paper / navy   ink   means')
for (const line of penLines) say(line)
say(`nearest two pens: ${['full', 'deuteranopia', 'protanopia', 'plates'].map((name) => `${name} ${pensApart[name].by.toFixed(1)} (${pensApart[name].pair})`).join(', ')}`)
say(`\nframes: ${count((p) => p.read.frame)}`)
say(`pens:   ${count((p) => PENS[p.read.who].name)}`)
say(`signs:  ${count((p) => `${p.side} square`)}; weight ${(weights[0] * 100).toFixed(0)}% to ${(weights.at(-1) * 100).toFixed(0)}% of the square`)
say(`sizes:  ${new Set(pictures.map((p) => `${p.w}x${p.d}`)).size} footprints, ${new Set(pictures.map((p) => `${p.read.frame} ${p.w}x${p.d}`)).size} of frame and footprint`)
say(`dashed: ${pictures.filter((p) => p.read.transient).map((p) => p.concept.id).join(', ')}`)
say(`kinds:  ${Object.entries(KINDS).map(([kind, { of }]) => `${kind} ${of.length}`).join(', ')}: each product a sign of its kind's family`)
say(`one picture on purpose: ${SAME_THING.map(([a, b]) => `${a} and ${b}`).join(', ')}`)
say(`nearest a sign comes to its frame: ${Math.min(...pictures.map((p) => p.room.least)).toFixed(1)} units, line middle to line middle`)
say(`nearest two pictures: ${nearest.zoom.by.toFixed(2)} at ${ZOOM.name} among those of one frame and pen (${nearest.zoom.pair}), ${nearest.icon.by.toFixed(2)} at ${ICON.name} among all (${nearest.icon.pair})`)

if (failures.length) {
  console.error(`\n${failures.length} thing(s) wrong, nothing written:`)
  for (const message of failures) console.error(`  ${message}`)
  process.exit(1)
}

fs.mkdirSync(OUT, { recursive: true })
const wanted = new Set(written.map(([id]) => `${id}.svg`))
for (const file of fs.readdirSync(OUT)) if (file.endsWith('.svg') && !wanted.has(file)) fs.rmSync(path.join(OUT, file))
let bytes = 0
for (const [id, svg] of written) {
  fs.writeFileSync(path.join(OUT, `${id}.svg`), svg)
  bytes += Buffer.byteLength(svg)
}
fs.writeFileSync(MANIFEST_FILE, JSON.stringify(MANIFEST, null, 2) + '\n')
say(`\nwrote ${written.length} pictures (${Math.round(bytes / 1024)} KB) to ${path.relative(ROOT, OUT)} and ${path.relative(ROOT, MANIFEST_FILE)}`)

if (STYLE) {
  // Every picture's nearest neighbour among all the others, for each way of looking: the least, the median and the closest pairs.
  const neighbours = (view) => {
    const best = pictures.map(() => ({ by: Infinity, pair: '' }))
    for (let i = 0; i < pictures.length; i++) {
      for (let j = i + 1; j < pictures.length; j++) {
        if (sameThing(pictures[i].concept.id, pictures[j].concept.id)) continue
        const by = apartIn(pictures[i].seen, pictures[j].seen, view)
        const pair = `${pictures[i].concept.id} ~ ${pictures[j].concept.id}`
        if (by < best[i].by) best[i] = { by, pair }
        if (by < best[j].by) best[j] = { by, pair }
      }
    }
    best.sort((a, b) => a.by - b.by)
    const closest = [...new Map(best.map(({ by, pair }) => [pair, by]))].slice(0, 4).map(([pair, by]) => [by, pair])
    return { least: best[0].by, median: best[Math.floor(best.length / 2)].by, closest }
  }
  console.log(
    styleOf({
      is: { PEN_WIDTH, INSET, CORNER, SHARP, BLOCK_GROW, GLYPH_STEPS, GLYPH_SHARE, BOX_CLEAR, GLYPH_CLEAR, SIGN_WEIGHT, MIN_DEPTH, FOOTPRINT_GIVE, DIAMOND, DASH, INK, MIN_CONTRAST, MIN_INK_CONTRAST, PENS_APART, LIGHTNESS_STEP, PLATES_APART, TOO_ALIKE, HEIGHT_STEP },
      tables: { FAMILY, KIND_FRAME, FRAME_OF, WHO_OF, TRANSIENT, HEIGHT, KINDS, SAME_THING, NEVER_DRAWN, PLAIN, SIGNS_BY_RULE, ALIKE },
      pictures: pictures.map(({ concept, read, svg, w, d, side, weight, room }) => ({ id: concept.id, group: concept.group, ...read, svg, w, d, side, weight, room: room.least, tile: tileSize(concept.id) })),
      pens: PENS,
      pensApart,
      squint: { zoom: neighbours('zoom'), icon: neighbours('icon') },
      bytes,
      drawnAs: { files: drawnAs.length, words: drawnAsWords(art.defaults, 'the line of its window') },
    }),
  )
}
