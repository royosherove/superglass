#!/usr/bin/env node
// Slate: quiet slate tiles with one white line sign, made from rules. Nothing here is drawn by hand. The pictures
// that these rules do not make are the rows of drawn-as.mjs: each is the picture that this file makes for another
// shape, with its band in the shape's own colour.
//
//   node scripts/themes/slate.mjs [--list]     writes builtin/slate/iconSet/<concept id>.svg and builtin/slate/superglass-pack.json
//
// A picture is four elements, always in this order: the plate, the band of colour (the body: it takes the
// shape's colour), the edge line, the sign. Four things vary, each by a rule:
//
//   the corners   what kind of element it is: a thing (square), an activity (a pill), a rule (cut)
//   the band      which part of the factory it belongs to, or who does the work; and how it holds things: whole
//                 for what works, a tab for one piece of work or one document, slots for a queue, two layers
//                 for a store
//   the edge      whole, or dashed for what lives for one run
//   the sign      which concept it is: one glyph from scripts/themes/glyphs.json (shared by the generated
//                 themes); a person is the figure, with the sign of the role beside it
//
// The footprint follows from the kind (two formats, and a third for a person with a role), so it says nothing.
// What a concept is comes from the catalogue (src/model/defaults.ts): its family and its basic shape. The few
// facts the catalogue does not hold are the short tables below, each row with its reason. The glyphs are the
// lucide set's (ISC License, © Lucide Contributors), which the app depends on.
//
// The script stops, writing nothing, when a colour is too weak on its ground or two band colours are too near
// each other (to full colour sight, or with no green or no red); when a sign's ink comes too near the edge or
// the band, or is much lighter or heavier than the others; when two concepts come out as one picture whatever
// the band's colour; when one sign stands twice on a colour; when two signs are alike at 40% on one colour, or
// on one tile shape under two colours that are near; when two families show the same sign in the app's rail;
// when the description is longer than the app shows where a theme is chosen. The specification is
// builtin/slate/GRAMMAR.md.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TECH } from '../../src/name.mjs'
import { loadArt } from '../lib/art.mjs'
import { copies, drawnByRules } from './drawn-as.mjs'
import { GLYPH, LINE, glyph } from './slate-glyph.mjs'
import { SIGHTS, apart, contrast, lab, likeness, sampled } from './slate-measure.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
// Slate is a pack the app ships: its pictures lie in the pack's iconSet/, and the pack's small file says what it is.
const PACK = path.join(ROOT, 'builtin/slate')
const OUT = path.join(PACK, 'iconSet')
const MANIFEST_FILE = path.join(PACK, TECH.packFile.written)
const TILES = path.join(ROOT, 'builtin/tiles/iconSet')

const MANIFEST = {
  format: `${TECH.fileMark.written}-pack`,
  version: 1,
  name: 'Slate',
  about: 'Slate tiles. Corners: thing, activity, rule. Band colour: whose work; its cut: piece, queue, store.',
  release: '1.0.0',
  brings: { iconSet: { contract: 1, order: 4 } },
}
/**
 * The longest a description may be. Where the theme is chosen the app shows two lines of it and cuts the rest:
 * beside the rail's field (250 px) and in its list (292 px), in Barlow at 11 px. A hundred characters is what
 * two lines of 250 px hold; the whole legend is in builtin/slate/GRAMMAR.md.
 */
const DESCRIPTION_MOST = 100

/* ------------------------------------------------------------------ the tables */

/** The three neutrals: the plate, the edge line, the sign. */
const SLATE = '#414f6c'
const EDGE = '#7f8ca6'
const WHITE = '#ffffff'
/** The two grounds the app draws on: its navy stage and paper. Only measured against, never drawn. */
const NAVY = '#0f2440'
const PAPER = '#f3f5f9'

/**
 * Eight colours. A colour is a part of the factory, never a single concept. They differ in lightness as well
 * as in hue (the plate leaves room above 3 : 1), so that every two stay apart without green or red.
 */
const PALETTE = {
  agent: '#45db95', // work done by AI agents: kept for that alone
  people: '#f674a2', // people, and the places they meet the agents
  flow: '#f5b83d', // what starts work, orders it and decides its way
  model: '#eab3ff', // models and the harnesses that drive them
  knowledge: '#3cbac8', // what agents know and can reach for
  delivery: '#8397fd', // the change on its way to users
  safety: '#f0825f', // what limits and protects
  plain: '#d2d0d4', // general-purpose shapes
}
/** How far apart every two band colours must be (CIEDE2000): as drawn, and to an eye with no green or no red. */
const APART = 20
const APART_WITHOUT = 10
/**
 * Two band colours are near when they are under this, as drawn or to an eye with no green or no red: a quarter
 * above the least allowed. Between two near colours the band alone does not tell two tiles apart at 40%, so on
 * one tile shape their signs are held to the rule of one colour (rule 3 below).
 */
const NEAR = 25
const NEAR_WITHOUT = 12.5

const CUT = 20 // the length cut off each side of a rule's corner: one corner at every size, as the radius is
const RADIUS = 6

/**
 * The three kinds of element, said by the corners (the code of ArchiMate). `corner` and `size` are the
 * outline (a radius, or the length cut off each side, for a tile `D` deep); `height` is how tall it stands in 3D.
 */
const KINDS = {
  thing: { corner: 'round', size: () => RADIUS, height: 24 }, // it exists: an actor, a system, a document
  activity: { corner: 'round', size: (D) => D / 2, height: 12 }, // it happens: a process, a step, an event
  rule: { corner: 'cut', size: () => CUT, height: 18 }, // it checks, decides or limits: a test, a gate, a policy
}

/**
 * The footprints, by what the element is. What stands is square; what passes is low and wide: 88 deep leaves
 * 9 above and below the sign's box (80 left 5), and a pill 88 deep needs 120 to keep CLEAR round the box at its
 * round ends. Nothing is sized after its Icon tile: on a Slate tile the sign is the same 48 units at any size,
 * so a larger tile would only read as a more important one.
 */
const FORMATS = {
  stands: [104, 104], // a thing, a store, a rule
  passes: [120, 88], // an activity, a piece of work, a queue
  role: [136, 104], // a person with a role: the figure and the role's sign side by side
}
/** Concept → footprint, where its kind's is wrong. Each row with its reason. None today. */
const FORMAT_OF = {}

/** Family → [colour, the kind of its members unless their basic shape or KIND_OF says otherwise]. All 19. */
const FAMILIES = {
  Agents: ['agent', 'thing'],
  'Agent processes': ['agent', 'activity'],
  People: ['people', 'thing'],
  Channels: ['people', 'thing'],
  Triggers: ['flow', 'activity'],
  Workflows: ['flow', 'activity'],
  Decisions: ['flow', 'rule'],
  Harnesses: ['model', 'thing'],
  Models: ['model', 'thing'],
  Context: ['knowledge', 'thing'],
  Extensions: ['knowledge', 'thing'],
  Tools: ['knowledge', 'thing'],
  'Work and code': ['delivery', 'thing'],
  'CI/CD': ['delivery', 'activity'],
  Tests: ['delivery', 'rule'], // a test is a check a change must pass
  Environments: ['delivery', 'thing'],
  'Access and safety': ['safety', 'rule'],
  Flow: ['plain', 'activity'],
  Architecture: ['plain', 'thing'],
}

/**
 * The catalogue's basic shape → what the concept is, where the shape says it. A rounded box says nothing: it
 * takes its family's kind (--list marks those, so each is read once). `form` is what the band and the sign
 * add: one piece (an item), a queue, a store, a person.
 */
const BY_SHAPE = {
  ellipse: { kind: 'activity' },
  diamond: { kind: 'rule' }, // a decision
  hexagon: { kind: 'rule' }, // a gateway or a guard
  box: { kind: 'thing' },
  cloud: { kind: 'thing' },
  note: { kind: 'thing', form: 'item' }, // a document
  parallelogram: { kind: 'thing', form: 'item' }, // what comes out: an artifact, a release, a result
  cylinder: { kind: 'thing', form: 'store' },
  pipe: { kind: 'thing', form: 'queue' },
  person: { kind: 'thing', form: 'person' },
  actor: { kind: 'thing', form: 'person' },
}

/** Concept → kind, where neither the basic shape nor the family is right. Each row with its reason. */
const KIND_OF = {
  'cicd-system': 'thing', // the six systems that run pipelines are systems, not steps of a pipeline
  'github-actions': 'thing',
  'gitlab-ci': 'thing',
  jenkins: 'thing',
  'azure-pipelines': 'thing',
  codepipeline: 'thing',
  lint: 'rule', // a check the change must pass, as a test is: on one pipeline a scan and a test are one kind
  'security-scan': 'rule', // the same
  'code-review': 'activity', // somebody reads the change: it happens
  'feature-flag': 'rule', // a switch that decides who gets the change
  budget: 'rule', // a limit on spending
  steering: 'rule', // standing instructions the agent always follows
  listener: 'activity', // it listens and passes signals on: a process, not a gate
  'system-step': 'thing', // "an artefact or system of record": it is there, among the steps of Flow
}

/** Concept → form, where the basic shape does not say it. */
const FORM_OF = {
  storage: 'store', // object or file storage, a box in the catalogue
  'production-issue': 'item', // the four pieces of work that move down the line, rounded boxes in the catalogue
  'customer-need': 'item',
  'task-item': 'item',
  'pull-request': 'item',
}

/**
 * Concept → colour, for a step, a process or a gate that somebody carries out: it takes the colour of who does
 * it, not its family's. This is what shows, tile by tile, where the agents and the people are. A trigger is an
 * event and keeps its family's colour whoever caused it. Two rows name the usual doer where the catalogue
 * leaves it open; whoever draws the other case recolours the shape, and the band follows.
 */
const DONE_BY = {
  'agent-step': 'agent', // a step done by an agent's judgement
  'decision-model': 'agent', // a model decides
  evaluator: 'agent', // "tests, evals or a model acting as judge": the model is the case this set is for
  agent: 'agent', // the general-purpose shape for an AI agent
  'human-step': 'people', // work done by a person
  'approval-gate': 'people', // "someone or something approves": a person is the case worth a gate of its own
  'ask-person': 'people', // the agent stops and a person answers
}

/** What lives for one run or one session, then is gone: a dashed edge, and it stands lower. */
const FOR_ONE_RUN = new Set(['ephemeral-agent', 'agent-session', 'short-term-memory', 'preview-environment'])

/** The figure every person's tile shows. A role's own sign stands beside it at full size. */
const FIGURE = 'user'

/**
 * Concept → glyph, where the shared table's does not work in this set: [glyph, the table's, why]. The rules
 * that refuse a sign are below; most rows here answer one of them. `node scripts/themes/slate.mjs` prints them.
 */
const GLYPH_OF = {
  // No face: a robot's head reads as cute. An agent is a circuit board (the machine that
  // works); the brain with circuits stays the model's alone.
  agent: ['circuit-board', 'bot', "a robot's head; the agent's own sign, apart from the model's"],
  'agent-step': ['circuit-board', 'bot', 'the same: a step the agent does'],
  'custom-agent': ['circuit-board', 'bot', "the same: an agent defined in files, on the extensions' colour"],
  telegram: ['at-sign', 'bot-message-square', "a robot's face in a balloon; a bot is reached by its @name"],
  // No object where a plainer sign says it: no body part, vehicle or instrument.
  dreaming: ['clock-fading', 'moon', 'a crescent moon is drawn for charm; the hours when nobody works'],
  listener: ['satellite-dish', 'ear', 'a body part; a receiver turned to a stream of signals'],
  hook: ['link', 'fishing-hook', 'a pun on the name; code linked in at a set point'],
  'cd-pipeline': ['arrow-big-right-dash', 'truck', 'a vehicle; the passing build moved on to production'],
  'smoke-tests': ['heart-pulse', 'stethoscope', 'an instrument; the health check after a deployment'],
  // A sign that says something else to a room of managers.
  'credential-vault': ['vault', 'landmark', 'the front of a bank or a ministry; a vault'],
  budget: ['wallet', 'scale', 'the scales of justice read as compliance; what there is to spend'],
  user: ['mouse-pointer-click', 'mouse-pointer-2', "the app's own select tool; a click on the product"],
  // A person's tile already shows the figure: the role's sign is what is left of the table's glyph.
  'domain-owner': ['signature', 'user-check', 'the figure stands beside it; the named person signs the change off'],
  'factory-engineer': ['sliders-horizontal', 'user-cog', 'the figure stands beside it; the person who tunes the factory'],
  // One picture but for the band's colour (the formats are by kind now, so a shared glyph is a shared picture).
  openrouter: ['shuffle', 'route', 'codepipeline has it on the same square tile; one door, many providers'],
  service: ['container', 'server', 'jenkins has it on the same square tile; a deployable unit'],
  computer: ['pc-case', 'server', 'jenkins has it, and inference-endpoint the chip, on the same square tile; a machine'],
  'kiro-web': ['mouse-pointer-click', 'globe', 'production has it on the same square tile; a session clicked through in a browser'],
  'agent-console': ['layout-dashboard', 'monitor', 'claude-desktop has it on the same square tile; one screen of every session'],
  storage: ['archive', 'hard-drive', 'long-term-memory has it on the same store tile; what is put away'],
  'access-policy': ['shield-user', 'shield-check', 'security-scan has it on the same cut tile; who may pass'],
  'egress-gateway': ['router', 'external-link', 'the web\'s "opens in a new tab"; a gateway is the router on a cut tile in every family'],
  // One frame with another small mark in it, on one tile shape under two near band colours: alike at 40%, and
  // the band hardly tells them apart. The frame goes, here or on the other tile.
  'dev-environment': ['construction', 'terminal', "terminal-agent has the prompt on the same square tile (and brackets were claude-code's braces at 40%); where changes are being built"],
  'aws-context': ['tags', 'cloud', "cloud-session has it on the same square tile (and a cloud with any mark in it is bedrock's at 40%); facts kept as tags on every resource"],
  'sagemaker-endpoint': ['sliders-vertical', 'server-cog', "jenkins' server with a small cog in it, on the same square tile; a model trained and tuned"],
  'rag-db': ['text-search', 'database-search', "database's drum with a small glass in it, on the same store tile; text searched for what is relevant"],
  windsurf: ['diff', 'folder-code', "folder's and source-control's folder with a small mark in it, on the same square tile; an editor that proposes changes"],
  function: ['variable', 'square-function', 'one of six framed squares on the same square tile (ide, terminal-agent and cursor keep theirs); a function of x'],
  'saved-command': ['copy-slash', 'square-slash', 'the same; the slash of a slash command, kept for the next time'],
  'task-board': ['layout-list', 'square-kanban', 'the same; the shared list of tasks'],
  table: ['table-of-contents', 'grid-2x2', 'the same, and every other grid is a framed square too; rows of records in two columns'],
  // One sign twice on one colour, or two that are alike at 40%.
  'tool-call': ['plug', 'wrench', "ci-fixer-agent has it on the same green; the sign of the tool it calls"],
  evaluator: ['scale', 'gavel', 'a third green tool beside the wrench at 40%; a judge weighs'],
  'decision-model': ['diamond', 'brain-circuit', "the model's sign, and the rail showed it for two families; the flowchart's decision"],
  'triage-agent': ['list-filter', 'list-checks', "planning's numbered list beside it on the same green; it sorts and drops intake"],
  'system-step': ['notebook-tabs', 'database', 'database has it on the same grey; the book of record'],
  'security-tests': ['crosshair', 'shield-exclamation-point', "security-scan's shield beside it on the same blue; the defences attacked on purpose"],
  'azure-devops': ['list-tree', 'clipboard-list', "acceptance-tests' clipboard beside it on the same blue; a backlog as a tree of work items"],
  'feature-flag': ['flag', 'toggle-right', "code-review's eye beside it on the same blue at 40%; a flag"],
  swarm: ['component', 'boxes', 'three cubes read as packages, and are the heaviest sign of the set; four like units in formation'],
  // Too little ink beside the others.
  decision: ['circle-question-mark', 'question-mark', 'a third of the ink of its neighbours; the same question, ringed'],
  'terminal-agent': ['square-terminal', 'terminal', 'a third of the ink of its neighbours; the same prompt, framed'],
  'deepseek-harness': ['search-code', 'chevrons-right', 'little ink, and a second prompt beside terminal-agent; it seeks through code'],
  traces: ['chart-gantt', 'chart-no-axes-gantt', 'little ink; the same spans with their axes'],
  'code-push': ['arrow-up-to-line', 'git-commit-horizontal', 'little ink, a 40 by 16 mark; pushed up onto the line, and no second branch drawing beside pr-event'],
  'self-learning-loop': ['chart-line', 'trending-up', 'a flat mark; the same rising line on its axes'],
  cursor: ['square-pen', 'text-cursor', "a narrow mark, and a second I-beam beside kiro-cli's; an editor"],
  whatsapp: ['message-square-lock', 'check-check', 'little ink, and two ticks read as done or approved; a private message'],
}

/**
 * Concepts that are one idea and may share a sign: on one colour (the corners tell them apart), or on one tile
 * (only the band's colour does). Each group with its reason; a group no rule needs is refused.
 */
const SAME_IDEA = [
  [['agent', 'agent-step', 'custom-agent'], 'the agent: itself, a step it does, and one defined in files (an extension, so its band is teal)'],
  [['llm-inference', 'model'], 'the model: in its own family and as the general-purpose shape'],
  [['llm-gateway', 'tool-gateway', 'egress-gateway', 'gateway'], 'the gateway: a router on a cut tile in every family; the band says whose door it is'],
  [['person', 'human-step'], 'a person, and a step a person does'],
  [['human-in-the-loop', 'ask-person'], 'the raised hand: the person who answers, and the step that asks'],
  [['handoff', 'agent-handoff'], 'the handoff: passing work on (an agent does it) and its arrival (a trigger)'],
]

/**
 * How alike two signs may be at 40% where the band does not tell their tiles apart: on one band colour, and on
 * one tile shape under two near colours (`likeness` of slate-measure.mjs: 1 is the same drawing).
 */
const ALIKE = 0.78
/**
 * Pairs of glyphs the measure calls alike that were looked at on the 40% strip and are told apart, each with
 * what tells them apart. The measure is a soft comparison of two blurred drawings: it cannot see a different
 * outline under the same amount of ink. One frame with another small mark in it is not such a pair: it gets
 * another sign (GLYPH_OF). "a|b", in alphabetical order.
 */
const LOOKED_AT = {
  'activity|spell-check': 'a pulse line across the whole width against a letter with a tick under it',
  'rotate-ccw-clock|shield-check': 'a clock in a turning arrow against a shield: a round outline against a pointed one',
  'braces|smartphone': 'two brackets with nothing between them against one closed upright outline',
  'circuit-board|cpu': 'a plain frame with tracks inside against a chip bristling with pins all round',
  'component|mic': 'four diamonds in formation against one capsule on its stand',
  'cpu|globe': 'a square bristling with pins against a ring with its meridians',
  'mic|plug': 'a round capsule in its cradle against two prongs over a square body',
}

/** How much lighter or heavier than the median a sign's line may be, and the least side of the box its ink takes. */
const INK = { least: 0.5, most: 1.7, side: 28 }
/** Glyph → why it stays although its ink is outside INK. */
const INK_AS_IS = {
  infinity: 'the sign for "without end" lies flat; nothing fuller says it',
  section: 'the section sign is narrow; it is the mark of standing written rules',
  forward: 'the forward arrow of every mail client; a frame round it would make it a button',
  'arrow-right': 'the plainest sign for the plainest step; a ring round it would make it a button',
  globe: 'a ring, a meridian and the equator: a long line, and still the lightest drawing there is of the world',
  warehouse: 'a roof, a door and two shelves in outline: long lines round empty space; archive and container are taken',
}

const BAND = 18 // depth of the band, from the front edge (the edge line covers its last 4)
const LAYER = 5 // a store's band: two layers this deep, with a gap between, inside the same 18
const GAP = 4
const SLOT = 27 // a queue's band: slots about this wide, this far apart
const SLOT_GAP = 6
const TAB = 0.4 // an item's band: one tab at the left, this share of the width
const DASH = [12, 8] // a dashed edge: on, off (fitted to the outline)
const CLEAR = 8 // the least room between a sign's ink and the edge line or the band: two lines
const BESIDE = 12 // between the figure's box and the role's
const HEIGHT = { store: 32, queue: 16, item: 12 } // a store stands tallest, a queue and a piece of work lie low; else by kind
const ONE_RUN_LOWER = 8

/* ------------------------------------------------------------------ colour, measured */

/** Every pair of colours that meet in a picture or on a ground, with the least contrast it must have. */
function contrastChecks() {
  const rows = [
    ['the white sign on the slate plate', WHITE, SLATE, 4.5],
    ['the edge on the navy stage', EDGE, NAVY, 3],
    ['the edge on paper', EDGE, PAPER, 3],
    ['the slate plate on paper', SLATE, PAPER, 3],
  ]
  for (const [name, colour] of Object.entries(PALETTE)) {
    rows.push([`the ${name} band on the slate plate`, colour, SLATE, 3])
    rows.push([`the ${name} band on the navy stage`, colour, NAVY, 3])
  }
  return rows.map(([what, a, b, least]) => ({ what, ratio: contrast(a, b), least }))
}

/* ------------------------------------------------------------------ outlines */

const n = (v) => Number(v.toFixed(2)).toString()

/**
 * The outline of a tile from (x0, y0) to (x1, y1) as stretches, clockwise from the left end of its top side:
 * straight lines and, for round corners, quarter turns. `size` is the radius, or the length cut off.
 */
function outline(x0, y0, x1, y1, corner, size) {
  const r = Math.max(0, Math.min(size, (x1 - x0) / 2, (y1 - y0) / 2))
  const parts = []
  const line = (ax, ay, bx, by) => {
    const length = Math.hypot(bx - ax, by - ay)
    if (length > 1e-9) parts.push({ arc: false, ax, ay, bx, by, length })
  }
  const turn = (cx, cy, from) => {
    if (r <= 0) return
    const a = (from * Math.PI) / 180
    const b = a + Math.PI / 2
    const [ax, ay, bx, by] = [cx + r * Math.cos(a), cy + r * Math.sin(a), cx + r * Math.cos(b), cy + r * Math.sin(b)]
    if (corner === 'cut') line(ax, ay, bx, by)
    else parts.push({ arc: true, cx, cy, r, a, b, ax, ay, bx, by, length: (r * Math.PI) / 2 })
  }
  line(x0 + r, y0, x1 - r, y0)
  turn(x1 - r, y0 + r, -90)
  line(x1, y0 + r, x1, y1 - r)
  turn(x1 - r, y1 - r, 0)
  line(x1 - r, y1, x0 + r, y1)
  turn(x0 + r, y1 - r, 90)
  line(x0, y1 - r, x0, y0 + r)
  turn(x0 + r, y0 + r, 180)
  return { parts, length: parts.reduce((sum, p) => sum + p.length, 0) }
}

/** The point a distance `t` along one stretch. */
function pointOn(p, t) {
  if (!p.arc) return [p.ax + ((p.bx - p.ax) * t) / p.length, p.ay + ((p.by - p.ay) * t) / p.length]
  const angle = p.a + t / p.r
  return [p.cx + p.r * Math.cos(angle), p.cy + p.r * Math.sin(angle)]
}

/** The point a distance `s` along an outline. */
function pointAt(o, s) {
  let at = 0
  for (const p of o.parts) {
    if (s <= at + p.length + 1e-9) return pointOn(p, Math.max(0, s - at))
    at += p.length
  }
  return pointOn(o.parts[0], 0)
}

/**
 * The outline from distance s0 to s1 along it (s1 may run past the end, into a second round) as path data.
 * It opens with a move, or with a line when it carries on a path already begun.
 */
function stretch(o, s0, s1, carriesOn = false) {
  let d = ''
  let at = 0
  let last = null
  const to = (x, y) => {
    const out = last && n(y) === n(last[1]) ? `H${n(x)}` : last && n(x) === n(last[0]) ? `V${n(y)}` : `L${n(x)} ${n(y)}`
    last = [x, y]
    return out
  }
  for (const p of [...o.parts, ...o.parts]) {
    const from = Math.max(s0, at)
    const until = Math.min(s1, at + p.length)
    if (until - from > 1e-9) {
      if (!last) {
        const [x, y] = pointOn(p, from - at)
        d += carriesOn ? `L${n(x)} ${n(y)}` : `M${n(x)} ${n(y)}`
        last = [x, y]
      }
      const [x, y] = pointOn(p, until - at)
      if (p.arc) {
        d += `A${n(p.r)} ${n(p.r)} 0 0 1 ${n(x)} ${n(y)}`
        last = [x, y]
      } else d += to(x, y)
    }
    at += p.length
    if (at >= s1) break
  }
  return d
}

/** Where an outline crosses the level `y`: going down its right side and coming up its left, as distances along it. */
function crossings(o, y) {
  let at = 0
  let down = null
  let up = null
  for (const p of o.parts) {
    const [low, high] = [Math.min(p.ay, p.by), Math.max(p.ay, p.by)]
    if (high - low > 1e-9 && y >= low - 1e-9 && y <= high + 1e-9) {
      let t
      if (!p.arc) t = ((y - p.ay) / (p.by - p.ay)) * p.length
      else {
        const base = Math.asin(Math.max(-1, Math.min(1, (y - p.cy) / p.r)))
        const angle = [base, Math.PI - base, base + 2 * Math.PI, base - 2 * Math.PI].find((c) => c >= p.a - 1e-9 && c <= p.b + 1e-9)
        t = (angle - p.a) * p.r
      }
      if (p.by > p.ay && down === null) down = at + t
      if (p.by < p.ay && up === null) up = at + t
    }
    at += p.length
  }
  if (down === null || up === null) throw new Error(`the outline does not cross the level ${y}`)
  return { down, up }
}

/** The part of a tile between two levels, as a closed path; null stands for the tile's own top or bottom. */
function slice(o, top, bottom) {
  if (top === null && bottom === null) return `${stretch(o, 0, o.length)}Z`
  if (bottom === null) {
    const a = crossings(o, top)
    return `${stretch(o, a.down, a.up)}Z`
  }
  const b = crossings(o, bottom)
  if (top === null) return `${stretch(o, 0, b.down)}${stretch(o, b.up, o.length, true)}Z`
  const a = crossings(o, top)
  return `${stretch(o, a.down, b.down)}${stretch(o, b.up, a.up, true)}Z`
}

/** An outline as dashes: whole dashes, evenly spaced, one of them centred on the middle of the top side. */
function dashes(o) {
  const count = Math.max(4, Math.round(o.length / (DASH[0] + DASH[1])))
  const period = o.length / count
  const on = (period * DASH[0]) / (DASH[0] + DASH[1])
  const middle = o.parts[0].arc ? 0 : o.parts[0].length / 2
  let d = ''
  for (let k = 0; k < count; k++) {
    const from = (((middle - on / 2 + k * period) % o.length) + o.length) % o.length
    d += stretch(o, from, from + on)
  }
  return d
}

/**
 * A tile W × D: its plate, its band, its edge, the level where the band begins, and the middle line of the edge
 * as points (what a sign's ink is measured against).
 * `form` is 'store' (the band in two layers), 'queue' (in slots), 'item' (one tab) or nothing; `dashed` is the edge.
 */
function tile(W, D, kind, form, dashed) {
  const { corner, size } = KINDS[kind]
  const outer = outline(0, 0, W, D, corner, size(D))
  // The edge is drawn inside the tile: its middle runs half a line in from the outline, parallel to it.
  const inset = LINE / 2
  const inner = outline(inset, inset, W - inset, D - inset, corner, corner === 'cut' ? size(D) - inset * (2 - Math.SQRT2) : size(D) - inset)
  const edge = dashed ? dashes(inner) : `${stretch(inner, 0, inner.length)}Z`
  // The band is the same 18 in every tile, so the sign stands at the same height in all of them.
  const seam = D - BAND
  let plate
  let band
  if (form === 'store') {
    // Two layers, as a drum has rings. The gap between them is plate.
    const lower = D - LINE - LAYER
    const gap = lower - GAP
    if (gap - LAYER !== seam) throw new Error('a store\'s two layers and their gap do not fill the band')
    plate = slice(outer, null, seam) + slice(outer, gap, lower)
    band = slice(outer, seam, gap) + slice(outer, lower, null)
  } else if (form === 'item') {
    // One tab at the left, as a label on a ticket or a file. The rest of the front is plate.
    if (corner !== 'round' || size(D) > BAND - LINE) throw new Error('an item\'s band is only drawn on a tile with square corners')
    const r = size(D)
    const tab = Math.round(W * TAB)
    plate = `${slice(outer, null, seam)}M${n(tab)} ${n(seam)}H${n(W)}V${n(D - r)}A${n(r)} ${n(r)} 0 0 1 ${n(W - r)} ${n(D)}H${n(tab)}Z`
    band = `M0 ${n(seam)}H${n(tab)}V${n(D)}H${n(r)}A${n(r)} ${n(r)} 0 0 1 0 ${n(D - r)}Z`
  } else if (form === 'queue') {
    // Slots in a row, as things wait in line. The gaps between them are plate.
    if (corner !== 'round' || size(D) > BAND - LINE) throw new Error('a queue\'s band is only drawn on a tile with square corners')
    const r = size(D)
    const count = Math.max(3, Math.round(W / SLOT))
    const width = (W - (count - 1) * SLOT_GAP) / count
    plate = slice(outer, null, seam)
    band = ''
    for (let k = 0; k < count; k++) {
      const [a, b] = [k * (width + SLOT_GAP), k * (width + SLOT_GAP) + width]
      if (k === 0) band += `M0 ${n(seam)}H${n(b)}V${n(D)}H${n(r)}A${n(r)} ${n(r)} 0 0 1 0 ${n(D - r)}Z`
      else if (k === count - 1) band += `M${n(a)} ${n(seam)}H${n(W)}V${n(D - r)}A${n(r)} ${n(r)} 0 0 1 ${n(W - r)} ${n(D)}H${n(a)}Z`
      else band += `M${n(a)} ${n(seam)}H${n(b)}V${n(D)}H${n(a)}Z`
      if (k < count - 1) plate += `M${n(b)} ${n(seam)}H${n(b + SLOT_GAP)}V${n(D)}H${n(b)}Z`
    }
  } else {
    plate = slice(outer, null, seam)
    band = slice(outer, seam, null)
  }
  const rim = []
  for (let s = 0; s < inner.length; s += 1) rim.push(pointAt(inner, s))
  return { plate, band, edge, seam, rim }
}

/** The least room between a sign's ink (the points of its line, in place) and the edge line or the band. */
function roomRound(points, { rim, seam }) {
  let room = Infinity
  for (const [x, y] of points) {
    room = Math.min(room, seam - (y + LINE / 2))
    for (const [ex, ey] of rim) room = Math.min(room, Math.hypot(x - ex, y - ey) - LINE) // half the edge line, half the sign's
  }
  return room
}

/* ------------------------------------------------------------------ the catalogue */

const { defaults, parse, check, close } = await loadArt()
const TABLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/art/signs.json'), 'utf8'))
const problems = []

/** What a concept is, by the rules: its kind (the corners) and where that came from, its form, its colour, whether it lives for one run. */
function nature(concept) {
  const family = FAMILIES[concept.group]
  if (!family) throw new Error(`the family "${concept.group}" has no row in FAMILIES`)
  const shape = BY_SHAPE[concept.kind] ?? {}
  return {
    kind: KIND_OF[concept.id] ?? shape.kind ?? family[1],
    kindFrom: KIND_OF[concept.id] ? 'its row' : shape.kind ? 'its shape' : 'its family',
    form: FORM_OF[concept.id] ?? shape.form ?? 'plain',
    colour: DONE_BY[concept.id] ?? family[0],
    oneRun: FOR_ONE_RUN.has(concept.id),
  }
}

/** The footprint of a concept: by its kind and form, unless it has a row of its own. */
function format(id, kind, form, withRole) {
  if (FORMAT_OF[id]) return FORMAT_OF[id][0]
  if (withRole) return FORMATS.role
  return kind === 'activity' || form === 'item' || form === 'queue' ? FORMATS.passes : FORMATS.stands
}

/* ------------------------------------------------------------------ the pack */

if (MANIFEST.about.length > DESCRIPTION_MOST) problems.push(`the description is ${MANIFEST.about.length} characters (at most ${DESCRIPTION_MOST}): the app shows two lines of it where a theme is chosen and cuts the rest`)
const weak = contrastChecks().filter((c) => c.ratio < c.least)
for (const c of weak) problems.push(`${c.what} is ${c.ratio.toFixed(2)} : 1 (at least ${c.least} : 1)`)
const distances = apart(PALETTE)
for (const d of distances) {
  if (d.drawn < APART) problems.push(`the band colours ${d.pair} are ${d.drawn.toFixed(1)} apart (at least ${APART})`)
  for (const sight of SIGHTS) if (d[sight] < APART_WITHOUT) problems.push(`the band colours ${d.pair} are ${d[sight].toFixed(1)} apart with ${sight} (at least ${APART_WITHOUT})`)
}

const pictured = new Set(fs.readdirSync(TILES).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)))
const files = new Map()
const rows = []
// What every built-in folder holds: a shape that wears another's picture (src/art/wears.ts) is not drawn here until this set has rows for it, and a shape of drawn-as.mjs is never drawn by these rules.
const held = drawnByRules(check)
for (const concept of defaults.CONCEPTS) {
  if (!pictured.has(concept.id) || !held.has(concept.id)) continue // a region: Icon tiles does not draw it, and it stays a region in the app
  const id = concept.id
  const { kind, kindFrom, form, colour, oneRun } = nature(concept)
  const tabled = TABLE[id]?.glyph
  const own = GLYPH_OF[id]
  if (own && own[1] !== tabled) problems.push(`${id}: GLYPH_OF says the shared table has "${own[1]}", it has "${tabled}": read the row again`)
  if (own && own[0] === tabled) problems.push(`${id}: GLYPH_OF repeats the shared table's "${tabled}": delete the row`)
  const name = own?.[0] ?? tabled
  if (!name) {
    problems.push(`${id}: no glyph in scripts/themes/glyphs.json`)
    continue
  }
  // A person is the figure; a role's sign stands beside it. Every other tile has its one sign.
  const person = form === 'person'
  const names = person ? (name === FIGURE ? [FIGURE] : [FIGURE, name]) : [name]
  const [W, D] = format(id, kind, form, names.length === 2)
  const { plate, band, edge, seam, rim } = tile(W, D, kind, person ? 'plain' : form, oneRun)
  const cy = (LINE + seam) / 2 // the sign stands in the middle of the plate that shows, between the edge and the band
  const centres = names.length === 2 ? [W / 2 - (GLYPH + BESIDE) / 2, W / 2 + (GLYPH + BESIDE) / 2] : [W / 2]
  let sign = ''
  let room = Infinity
  try {
    for (const [k, each] of names.entries()) {
      const g = await glyph(each)
      sign += g.at(centres[k], cy)
      room = Math.min(room, roomRound(sampled(g.strokes).map(([x, y]) => [x + centres[k], y + cy]), { rim, seam }))
    }
  } catch (error) {
    problems.push(`${id}: ${error.message}`)
    continue
  }
  if (room < CLEAR - 1e-6) problems.push(`${id}: the ink of ${names.join(' and ')} comes ${room.toFixed(1)} from the edge or the band of its ${W} × ${D} tile (at least ${CLEAR})`)
  const height = Math.max(4, (HEIGHT[form] ?? KINDS[kind].height) - (oneRun ? ONE_RUN_LOWER : 0))
  const line = `stroke-width="${LINE}" stroke-linecap="${oneRun ? 'butt' : 'round'}" stroke-linejoin="round"`
  files.set(
    `${id}.svg`,
    [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${D}" data-height="${height}">`,
      `  <path d="${plate}" fill="${SLATE}" data-raise="0"/>`,
      `  <path d="${band}" fill="${PALETTE[colour]}" data-role="body" data-raise="0"/>`,
      `  <path d="${edge}" fill="none" stroke="${EDGE}" ${line}/>`,
      `  <path d="${sign}" fill="none" stroke="${WHITE}" stroke-width="${LINE}" stroke-linecap="round" stroke-linejoin="round"/>`,
      '</svg>',
      '',
    ].join('\n'),
  )
  const was = parse.parseArtwork(fs.readFileSync(path.join(TILES, `${id}.svg`), 'utf8')).artwork
  rows.push({
    id, group: concept.group, kind, kindFrom, form, colour, oneRun, names, W, D, room, height,
    // What tells it apart on its tile: the role's sign beside the figure, the one sign elsewhere.
    sign: names[names.length - 1],
    code: [colour, kind, form, oneRun ? 'one run' : 'lasting'].join(' · '),
    was: `${was.width}×${was.depth}`,
    off: Math.max(Math.abs(W / was.width - 1), Math.abs(D / was.depth - 1)),
    grows: Math.max(W / was.width - 1, D / was.depth - 1),
  })
}
// The rows of drawn-as.mjs: the part that turns is the BAND, in the colour that the other shape's band has.
const BAND_TURNS = (other) => `fill="${PALETTE[rows.find((r) => r.id === other).colour]}" data-role="body"`
for (const [id, text] of copies({ defaults, parse, problems, made: (other) => files.get(`${other}.svg`), part: BAND_TURNS })) files.set(`${id}.svg`, text)
await close()

/* ------------------------------------------------------------------ the rules about signs */

const idea = (a, b) => SAME_IDEA.findIndex(([ids]) => ids.includes(a) && ids.includes(b))
const needed = new Set()
const allowed = (a, b) => {
  const at = idea(a, b)
  if (at >= 0) needed.add(at)
  return at >= 0
}
const pairs = (list) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b]))
const byKey = (key) => {
  const groups = new Map()
  for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r])
  return [...groups]
}

// 1. One picture whatever the band's colour: same corners, band form, edge, footprint and signs.
for (const [picture, same] of byKey((r) => [r.kind, r.form, r.oneRun ? 'one run' : 'lasting', `${r.W}×${r.D}`, r.names.join(' + ')].join(' · '))) {
  for (const [a, b] of pairs(same)) if (!allowed(a.id, b.id)) problems.push(`${a.id} and ${b.id} are one picture but for the band's colour (${picture})`)
}
// 2. One sign twice on one band colour: the corners alone would tell two ideas apart.
for (const [colour, same] of byKey((r) => r.colour)) {
  for (const [a, b] of pairs(same)) {
    if (a.sign === b.sign && !allowed(a.id, b.id)) problems.push(`${a.id} and ${b.id} both have ${a.sign} on the ${colour} band`)
  }
}
// 3. Two signs that are alike at 40%: on one band colour, or on one tile shape under two band colours that are near.
const nearColours = new Map()
for (const d of distances) {
  const by = [d.drawn < NEAR ? `${d.drawn.toFixed(1)} apart` : null, ...SIGHTS.map((s) => (d[s] < NEAR_WITHOUT ? `${d[s].toFixed(1)} with ${s}` : null))].filter(Boolean)
  if (by.length) nearColours.set([...d.names].sort().join('|'), by.join(', '))
}
const tileShape = (r) => [r.kind, r.form, r.oneRun ? 'one run' : 'lasting', `${r.W}×${r.D}`].join(' · ')
const likenesses = new Map()
const near = []
const lookedAt = new Set()
for (const [a, b] of pairs(rows)) {
  if (a.sign === b.sign) continue
  const nearBy = a.colour === b.colour ? null : tileShape(a) === tileShape(b) ? nearColours.get([a.colour, b.colour].sort().join('|')) : undefined
  if (nearBy === undefined) continue // two colours that are far apart, or two tile shapes: the band or the outline tells them apart
  const key = [a.sign, b.sign].sort().join('|')
  if (!likenesses.has(key)) likenesses.set(key, likeness((await glyph(a.sign)).squint, (await glyph(b.sign)).squint))
  const alike = likenesses.get(key)
  const where = nearBy ? `on one tile under the near colours ${a.colour} and ${b.colour} (${nearBy})` : `on the ${a.colour} band`
  const [first, second] = a.sign < b.sign ? [a, b] : [b, a] // in the order of the key, which is the order LOOKED_AT speaks in
  near.push({ where: nearBy ? `${first.colour} ~ ${second.colour}` : a.colour, across: Boolean(nearBy), a: `${first.id} (${first.sign})`, b: `${second.id} (${second.sign})`, key, alike })
  if (alike < ALIKE) continue
  if (LOOKED_AT[key]) lookedAt.add(key)
  else problems.push(`${a.id} (${a.sign}) and ${b.id} (${b.sign}) are alike at 40% ${where}: ${alike.toFixed(2)} (under ${ALIKE}, or a row in LOOKED_AT)`)
}
for (const key of Object.keys(LOOKED_AT)) if (!lookedAt.has(key)) problems.push(`LOOKED_AT has ${key}, which no two concepts show any more on one colour or on one tile shape under near colours: delete the row`)
for (const [at, [ids]] of SAME_IDEA.entries()) if (!needed.has(at)) problems.push(`SAME_IDEA has ${ids.join(' | ')}, which no rule needs: delete the row`)
// 4. The app's rail shows a family by its first concept: no two families with one sign.
const faces = byKey((r) => r.group).map(([group, members]) => ({ group, face: members[0] }))
for (const [sign, same] of [...new Set(faces.map((f) => f.face.sign))].map((s) => [s, faces.filter((f) => f.face.sign === s)])) {
  if (same.length > 1) problems.push(`the rail shows ${sign} for ${same.map((f) => `${f.group} (${f.face.id})`).join(' and ')}`)
}
// 5. A sign's ink: its line against the median of the set, and the box it takes.
const used = [...new Set(rows.flatMap((r) => r.names))]
const inks = new Map()
for (const name of used) inks.set(name, (await glyph(name)).ink)
const lengths = [...inks.values()].map((i) => i.length).sort((a, b) => a - b)
const median = (lengths[Math.floor((lengths.length - 1) / 2)] + lengths[Math.ceil((lengths.length - 1) / 2)]) / 2
const asIs = new Set()
for (const [name, ink] of inks) {
  const side = Math.min(ink.x1 - ink.x0, ink.y1 - ink.y0) + LINE
  const said = []
  if (ink.length < INK.least * median) said.push(`a line of ${ink.length.toFixed(0)}, under ${INK.least} of the median ${median.toFixed(0)}`)
  if (ink.length > INK.most * median) said.push(`a line of ${ink.length.toFixed(0)}, over ${INK.most} of the median ${median.toFixed(0)}`)
  if (side < INK.side) said.push(`ink ${side.toFixed(0)} across its narrow side (at least ${INK.side} of ${GLYPH})`)
  if (!said.length) continue
  if (INK_AS_IS[name]) asIs.add(name)
  else problems.push(`${name} (${rows.filter((r) => r.names.includes(name)).map((r) => r.id).join(', ')}) has ${said.join(' and ')}: a fuller or lighter sign, or a row in INK_AS_IS`)
}
for (const name of Object.keys(INK_AS_IS)) if (!asIs.has(name)) problems.push(`INK_AS_IS has ${name}, which is within the rule or not used: delete the row`)
for (const id of Object.keys(GLYPH_OF)) if (!rows.some((r) => r.id === id)) problems.push(`GLYPH_OF has ${id}, which is no concept with a picture`)

if (problems.length) {
  for (const p of problems) console.error(p)
  console.error(`\n${problems.length} problem(s): nothing was written`)
  process.exit(1)
}

// Only what differs is written, and what is no longer made is removed: a second run changes nothing.
const targets = new Map([...files].map(([file, text]) => [path.join(OUT, file), text]))
targets.set(MANIFEST_FILE, `${JSON.stringify(MANIFEST, null, 2)}\n`)
fs.mkdirSync(OUT, { recursive: true })
let written = 0
let bytes = 0
for (const [target, text] of targets) {
  bytes += Buffer.byteLength(text)
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === text) continue
  fs.writeFileSync(target, text)
  written++
}
let removed = 0
for (const file of fs.readdirSync(OUT)) {
  if (files.has(file)) continue
  fs.rmSync(path.join(OUT, file))
  removed++
}

/* ------------------------------------------------------------------ the report */

const pad = (cells, widths) => cells.map((cell, k) => String(cell).padEnd(widths[k])).join('  ')
const table = (cells) => {
  const widths = cells[0].map((_, k) => Math.max(...cells.map((c) => String(c[k]).length)))
  for (const c of cells) console.log(`  ${pad(c, widths)}`)
}
if (process.argv.includes('--list')) {
  console.log('Every concept (a kind from "its family" is the family\'s default for a rounded box: read it once):')
  table(rows.map((r) => [r.id, r.group, r.code, `kind from ${r.kindFrom}`, r.names.join(' + '), `${r.W}×${r.D}`, `was ${r.was}`, `room ${r.room.toFixed(1)}`, `stands ${r.height}`]))
  console.log('')
}
const tally = (key) => {
  const counts = new Map()
  for (const r of rows) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
}
console.log('Contrast (least allowed in brackets):')
for (const c of contrastChecks()) console.log(`  ${c.ratio.toFixed(2).padStart(5)} : 1  (${c.least})  ${c.what}`)
console.log('  on paper a band never meets the ground: the edge line runs round it')
console.log(`\nThe band colours, every two (at least ${APART} apart as drawn, ${APART_WITHOUT} with no green and with no red); the nearest:`)
console.log(`  ${Object.entries(PALETTE).map(([name, colour]) => `${name} ${colour} L* ${lab(colour)[0].toFixed(0)}`).join(' · ')}`)
table([
  ['', 'as drawn', ...SIGHTS, 'in a grey print (L*)'],
  ...[...distances].sort((a, b) => Math.min(a.drawn / APART, ...SIGHTS.map((s) => a[s] / APART_WITHOUT)) - Math.min(b.drawn / APART, ...SIGHTS.map((s) => b[s] / APART_WITHOUT))).slice(0, 8).map((d) => [d.pair, d.drawn.toFixed(1), ...SIGHTS.map((s) => d[s].toFixed(1)), d.grey.toFixed(1)]),
])
console.log(`  near, so that rule 3 holds across them on one tile shape (under ${NEAR} as drawn, or ${NEAR_WITHOUT} with no green or no red): ${nearColours.size} of ${distances.length}`)
console.log(`  ${[...nearColours].map(([pair, by]) => `${pair.replace('|', ' ~ ')} (${by})`).join(' · ')}`)
console.log('\nPictures by code (colour · corners · band · edge), with the families in each:')
for (const [code, count] of tally((r) => r.code)) {
  const families = tally((r) => (r.code === code ? r.group : null)).filter(([g]) => g !== null).map(([g, c]) => `${g} ${c}`)
  console.log(`  ${String(count).padStart(3)}  ${code.padEnd(36)} ${families.join(', ')}`)
}
console.log('\nFormats:')
for (const [f, count] of tally((r) => `${r.W}×${r.D}`)) console.log(`  ${String(count).padStart(3)}  ${f}`)
const furthest = [...rows].sort((a, b) => b.off - a.off).slice(0, 3)
const off = (least) => rows.filter((r) => r.off > least).length
console.log(`  against their Icon tiles, for the record: ${off(0.15)} of ${rows.length} are more than 15% off in width or depth, ${off(0.25)} more than 25%; ${rows.filter((r) => r.grows > 0.15).length} are larger by more than 15%`)
console.log(`  the furthest: ${furthest.map((r) => `${r.id} ${(r.off * 100).toFixed(0)}% (${r.was} → ${r.W}×${r.D})`).join(', ')}`)
const tightest = rows.reduce((a, b) => (b.room < a.room ? b : a))
console.log(`\nLeast room round a sign's ink: ${tightest.id}, ${tightest.room.toFixed(1)} units (at least ${CLEAR})`)
const byInk = [...inks].sort((a, b) => a[1].length - b[1].length)
console.log(`A sign's line: median ${median.toFixed(0)} units; the lightest ${byInk[0][0]} ${byInk[0][1].length.toFixed(0)}, the heaviest ${byInk.at(-1)[0]} ${byInk.at(-1)[1].length.toFixed(0)} (allowed ${(INK.least * median).toFixed(0)} to ${(INK.most * median).toFixed(0)})`)
for (const [name, why] of Object.entries(INK_AS_IS)) console.log(`  as it is: ${name} ${inks.get(name).length.toFixed(0)}: ${why}`)
for (const across of [false, true]) {
  console.log(`\nThe most alike two signs ${across ? 'on one tile shape under two near band colours' : 'on one band colour'} (refused from ${ALIKE}):`)
  const seen = new Set()
  for (const p of near.filter((q) => q.across === across).sort((a, b) => b.alike - a.alike)) {
    if (seen.has(p.key)) continue
    seen.add(p.key)
    if (seen.size > 10 && p.alike < ALIKE) break
    console.log(`  ${p.alike.toFixed(2)}  ${p.where.padEnd(across ? 21 : 10)} ${p.a} ~ ${p.b}${LOOKED_AT[p.key] ? `   looked at: ${LOOKED_AT[p.key]}` : ''}`)
  }
}
console.log('\nOne idea, one sign:')
for (const [ids, why] of SAME_IDEA) console.log(`  ${ids.join(' | ')}: ${why}`)
console.log('\nThe faces of the families in the rail (each family\'s first concept):')
console.log(`  ${faces.map((f) => `${f.group}: ${f.face.sign}`).join(' · ')}`)
console.log(`\nGlyphs taken otherwise than the shared table says (${Object.keys(GLYPH_OF).length}):`)
table(Object.entries(GLYPH_OF).map(([id, [to, from, why]]) => [id, `${from} → ${to}`, why]))
console.log(`\nThe description: ${MANIFEST.about.length} characters (at most ${DESCRIPTION_MOST}, which is two lines where a theme is chosen)`)
console.log(`\n${files.size} pictures in ${path.relative(ROOT, OUT)} and ${path.relative(ROOT, MANIFEST_FILE)}: ${(bytes / 1024).toFixed(0)} KB, ${written} written, ${removed} removed`)
