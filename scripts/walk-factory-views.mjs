#!/usr/bin/env node
// The walk, second half: five views of one diagram must feel like one. Acceptance checks 26, 27 and 28 of
// docs/design/ai-factory-spec.md (section 16) and the last clause of check 11, as steps of the walk.
//
// THE FIFTH VIEW. Bottleneck (Alt+Shift+5; the chapter "What work waits for, and the view Bottleneck") is one
// of the views of each check: 27 goes Shift+2, Shift+3, Shift+4, Alt+Shift+5, Shift+1 (the chapter's check 14)
// and names the what-if in Bottleneck's strip too; 26 presses Shift+0 from it as from the other four, and holds
// of Basic that the scene draws no sign and no tie of what work waits for (the chapter's check 7). Before that
// Shift+0 it holds the playhead's rule of the view (the chapter's T3.6) and presses no key for it: the lead was
// stepped in Build and in Story and the load's own playhead never moved, so Bottleneck opens with the load at
// its worst moment, where signs and ties stand when the view is left. 28 drags and changes "Takes" in it. It
// plays the load, as Simulate and Observe do.
//
//   node scripts/walk-factory-views.mjs                     both themes, every step → tmp/walk-views/
//   node scripts/walk-factory-views.mjs --theme light       one theme
//   node scripts/walk-factory-views.mjs --only 26,27        only these checks (26, 27, 28, 11; or a step's name)
//   node scripts/walk-factory-views.mjs --out tmp/w2        another folder
//   node scripts/walk-factory-views.mjs --url http://127.0.0.1:5173/   an app that is already up
//
// It starts a private app (the one a wave of engineers shares, when there is one), takes its turn for a browser
// (scripts/lib/slots.mjs), opens the reference ("Agent platform 2027") with "Month-end close" in hand at
// 1280 x 720, runs the steps in the dark theme and again in the light one, saves a picture a step
// (<out>/<theme>/<nn>-<step>.png) and <out>/views.json (every expectation with what was seen, and the figures
// the steps are pinned to), prints a line a step, and exits 1 unless every expectation passed.
//
// `viewSteps` is what scripts/walk-factory.mjs runs after check 1's steps (the shape of a step is written at
// the head of that file): `{ name, check, run(page, ctx) }` with `ctx = { theme, expect, shot, log }`,
// `ctx.expect(clause, seen, ok, expected?)` where `ok` is true, false or 'not yet', and `ctx.shot(label?)`. A
// step's name begins with the number of its check, so `--only 26` finds it in both runners.
//
// WHAT AN EXPECTATION'S RESULT MEANS
//   pass      seen as the specification says.
//   fail      the app was tried and did otherwise. `seen` says what it did.
//   not yet   it could not be tried as written, because something it stands on is not in the app: a scenario
//             or a shape of the reference, a field, a what-if on the stage. `seen` says what was there instead.
//             Where there is a sound stand-in (the scenario in hand, another shape the work visits) the step
//             goes on with it and says so; where there is none, what follows from it is 'not yet' as well.
// Nothing passes on an empty stage: two selections are "the same" only when three shapes are in them, a
// what-if is "the same" only when there is one, a playhead only when the lead has walked.
// And nothing is left out: a line that cannot be tried is written all the same, under the name it has when it
// is tried, as 'not yet' with what was missing. A walk writes the same lines (309 a theme) whatever the app
// shows; only an app that does not come up at all ends a step in one failed line.
//
// INPUT is real: the mouse for what check 27 and 28 do with it (Shift-click, a drag with the button that
// orbits, a drag of a shape, a press on a field), the keyboard for everything else, as the physical keys of a
// US keyboard. The stores are read (never written) for what is written nowhere on the page.
//
// Every step opens the reference afresh, so that a step stands on nothing an earlier one left behind, and
// every wait has a limit. An app that does not come up (a source file that does not load while somebody saves
// it) is opened again every ten seconds; after the time a fresh app may take, the step says so in one failed
// expectation, with what the page said, and ends. The steps touch no source file: what they find wrong is in
// views.json.
//
// CHECK 25 is held at the five switches of step 27 as well (the first walk holds it at its own): what the view
// that was left had put on the stage (its plates, by their owner; its caption; its light) is not there after.
//
// THE DRAG of check 28 is a short one that must leave the shape in its zones (a run reads where a zone's shapes
// stand, 4.8). The engine is asked where each way of the drag would leave the shape before any is made; a press
// is made only where the stage says the pointer is over the shape (never on one of its connection dots), with
// nothing selected; and every try is in what the expectation saw (the way, what the pointer was over, the
// gesture, how far, into which zone, what the run did, whether it was taken back).
//
// TIMES. Check 28 holds two times: a new run within half a second of the Enter, and a strip that says what the
// change did for six seconds. Both are measured in the page itself. On a machine that draws a frame every
// quarter of a second (WebGL in software, many people at work) the first cannot be shown: where the browser
// says its WebGL is drawn in software the step allows one second, on a graphics card it keeps the letter; either
// way it writes how many frames the page drew meanwhile, and says in its log when they were few.
//
// FIGURES (the second pass of 14.2: "until then those seats assert shapes and words, not numbers"). Where a
// check says a sentence with a sum or a time in it, the steps hold the figure, three ways, each an
// expectation of its own so that one that fails says which of the three it was:
//   the engine   the strip says what the engine's own record on the stage comes to (the sentence the one
//                writer of the strip makes of that record, 2.5), and what the engine gives when it is asked
//                afresh, in the page, for the drawing, the scenario, the part and the what-if as they are at
//                that moment: the same sentence, and the record's sums the afresh run's to the digit (a sentence
//                rounds; the sums do not). A strip that says a run that is no longer the factory's fails here.
//   the same     wherever a check says "the same" or "as they were", the sentence is the same to the figure,
//                what the run comes to is the same to the digit, and the record is the one it was (2.3: both
//                runs of a scenario are kept while the factory does not change). Section 16 asks exactly this:
//                "Sums and times are whatever the engine gives; what is checked is that they are the same
//                wherever the check says 'the same'."
//   the pin      the sentence is the one in FIGURES below. A figure there was read from the engine and the
//                app as they were on 23 November 2026 (ENGINE_VERSION 2), by this script's own runs, never
//                from a note or a table of the specification. When the reference or the engine is meant to
//                give another figure, these are the lines that fail and FIGURES is what to bring in line.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { variableValue } from '../src/api/variables.mjs'
import { PLAY_KEY } from '../src/factory/words/playKey.ts'
import { allowedFor, drawnInSoftware, withinSaid } from './lib/drawn.mjs'

/** The reference and what of it the checks name (7.4, A). These are the only names used. */
const SAMPLE = 'agent-platform-2027'
const SCENARIO = 'Month-end close'
const TOUR = 'The platform, part by part'
const REVIEWER = 'Reviewer'
const VISITED = 'Classify documents'
const WHAT_IF = 'What if: Reviewer: 2 at once'

/**
 * What the reference comes to, as it ships: the sentences these steps meet, to the figure. Each was read in
 * the real app, from the strip and from the engine's record beside it, by this script (see FIGURES at the head
 * of the file); none is copied from a note. The engine's version they were read at is the first of them.
 */
const FIGURES = {
  engineVersion: 2,
  /** "Month-end close": its lead alone (Build, Story), and everything it sends (Simulate, Observe). */
  lead: 'Done in 1 day, $0.79',
  load: '40 of 40 done in 3.3 days, $0.88 each',
  /** The same with Reviewer 2 at once. The lead travels alone and meets no line at Reviewer: its sentence reads as without. */
  leadWithWhatIf: 'Done in 1 day, $0.79',
  loadWithWhatIf: '40 of 40 done in 3 days, $0.88 each',
  /** The lead's playhead after ' three times, as the playback bar says it. */
  thirdStep: 'Step 3 of 12',
  /** The reference's connectors as the engine reads them: Basic's data flow is on along the first two only. */
  connectors: { handOffs: 19, calls: 28, uses: 5, relations: 4 },
  /** "Takes" of Classify documents, 2 min as drawn, typed over with 3 h: the run after it, and what the strip says the change did. */
  takes: { drawn: '2 min', typed: '3 h', written: 10800 },
  leadChanged: 'Done in 1.1 days, $2.27',
  leadChange: 'After your change: cost $2.27, was $0.79. Lead time 1.1 days, was 1 day.',
  loadChanged: '40 of 40 done in 7.3 days, $2.60 each',
  loadChange: 'After your change: time waiting 3 days, was 1 day. Cost $103.96, was $35.29. Lead time 4.1 days, was 2.2 days.',
  /** "The platform, part by part": a tour, which sends nothing; the shapes on the stage at its third step. */
  tour: 'A tour in 8 steps: nothing travels',
  shapes: 51,
  shownAtStepThree: 16,
}

const VIEWS = [
  { id: 'build', name: 'Build', key: 'Shift+Digit1' },
  { id: 'story', name: 'Story', key: 'Shift+Digit2' },
  { id: 'simulate', name: 'Simulate', key: 'Shift+Digit3' },
  { id: 'observe', name: 'Observe', key: 'Shift+Digit4' },
  // The fifth view (ai-factory-toc.md, T3.1): it has no key of the row Shift+1 to Shift+4.
  { id: 'bottleneck', name: 'Bottleneck', key: 'Alt+Shift+Digit5' },
]
const view = (id) => VIEWS.find((v) => v.id === id)
/** The part a view plays (2.3; T3.1): the lead in Build and Story, the load in Simulate, Observe and Bottleneck. */
const partOf = (id) => (id === 'simulate' || id === 'observe' || id === 'bottleneck' ? 'load' : 'lead')

const bootAsked = Number(variableValue(process.env, 'BOOT_TIMEOUT'))
/** How long a fresh page may take to come up (the harness's own limit: two minutes on a busy machine). */
const BOOT = bootAsked > 0 ? bootAsked : 120_000

// ───────────────────────────────────────────────────────────────────────────── reading the page

/** Everything the steps compare, read in one go: the page as a person reads it, then the stores. */
function snapshot(page) {
  return page.evaluate(() => {
    const a = window.__app
    const ui = a.useUI.getState()
    const doc = a.useDoc.getState().doc
    const run = a.factory?.useRun.getState() ?? null
    const text = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
    const one = (id) => document.querySelector(`[data-testid="${id}"]`)
    const chip = one('run-chip')
    const headline = text(one('run-chip-headline'))
    const all = text(chip)
    // "What if: …" stands before the headline (2.5): from those words to where the headline begins.
    let whatIfSaid = ''
    const at = all.indexOf('What if:')
    if (at >= 0) {
      const rest = all.slice(at)
      const cut = headline && !headline.startsWith('What if:') ? rest.indexOf(headline) : -1
      whatIfSaid = (cut > 0 ? rest.slice(0, cut) : rest).trim()
    }
    // The legend: the card with the test id "legend", and failing that anything on the page that says
    // "Lens: …" (case apart), so that a legend with another id is still a legend.
    let legend = one('legend') ? text(one('legend')).slice(0, 80) : null
    for (const el of legend === null ? document.querySelectorAll('body *') : []) {
      if (el.closest('[role="menu"], [role="menubar"], [role="dialog"]')) continue
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')
      if (/^\s*lens\s*:/i.test(own) || /^\s*lens\s*:/i.test(el.getAttribute('aria-label') ?? '')) {
        legend = text(el.closest('[data-stage-bar]') ?? el).slice(0, 80)
        break
      }
    }
    // What the scene itself draws: the groups of the shapes that are on the stage, and those on their way out.
    let drawn = 0
    let leaving = 0
    a.bridge.root?.scene?.traverse((o) => {
      const name = o.name ?? ''
      if (name.startsWith('node-leaving:')) leaving++
      if (!name.startsWith('node:') || !doc.nodes[name.slice(5)]) return
      for (let p = o; p; p = p.parent) if (!p.visible) return
      drawn++
    })
    // And of what work waits for (ai-factory-toc.md, T2): the discs of the signs the scene holds and shows
    // (`wait:<shape>`), and the dashed lines of the ties it shows (`tie`: one along every connector that carries
    // a tie, src/scene/edges/EdgeLine.tsx, and one for every tie drawn where no connector runs, under
    // `wait-ties`; a tie's end and its arrowhead are objects of their own and are not counted).
    let signs = 0
    let ties = 0
    a.bridge.root?.scene?.traverse((o) => {
      const name = o.name ?? ''
      if (!name.startsWith('wait:') && name !== 'tie') return
      for (let p = o; p; p = p.parent) if (!p.visible) return
      if (name === 'tie') ties++
      else signs++
    })
    const pose = a.bridge.camera?.getPose() ?? null
    const canvas = a.bridge.root?.gl?.domElement?.getBoundingClientRect()
    // The figures of the run on the stage, read from the engine's own record of it: the sentence the one writer
    // of the strip (2.5, `runHeadline`) makes of that record and of the factory as the engine reads the drawing
    // now; what it comes to, number by number; and a number for the record itself, so that two looks can say
    // whether a run was worked out again in between (a record is never changed once it is whole).
    const record = run?.run ?? null
    let engineSays = null
    try {
      engineSays = record && record.totals ? (a.factory.words?.runHeadline(record, a.factory.factoryGraph()) ?? null) : null
    } catch {
      engineSays = null
    }
    const records = (window.__walkRecords ??= { seen: new WeakMap(), count: 0 })
    if (record && !records.seen.has(record)) records.seen.set(record, ++records.count)
    const totals = record?.totals ?? null
    return {
      engineSays,
      record: record ? records.seen.get(record) : null,
      totals: totals ? JSON.stringify(totals) : null,
      comesTo: totals
        ? { started: totals.started, done: totals.done, failed: totals.failed, seconds: Math.round(record.ended ?? 0), cost: Math.round((totals.cost ?? 0) * 10000) / 10000 }
        : null,
      engineVersion: a.factory.engine?.ENGINE_VERSION ?? null,
      readout: one('playback-readout') ? text(one('playback-readout')) : null,
      time: run?.time ?? null,
      // Where the playhead's rule of Bottleneck puts a load's playhead that never moved (ai-factory-toc.md, T3.6):
      // the moment the reading of the bottleneck names as the worst, capped by the run's end; 0 where it names
      // none; null until the bottleneck of the run on the stage is read.
      worst: run?.constraint ? (run.constraint.moment > 0 ? Math.min(run.constraint.moment, record?.ended ?? run.constraint.moment) : 0) : null,
      stageHeight: a.bridge.root?.size?.height ?? canvas?.height ?? null,
      app: ui.appMode,
      view: ui.factoryView,
      mode: ui.viewMode,
      theme: document.documentElement.dataset.theme ?? null,
      selection: [...ui.selection.nodeIds],
      scenarioId: ui.scenarioId ?? null,
      picker: text(one('scenario-picker')?.querySelector('button')),
      strip: one('factory-strip') ? text(one('factory-strip')) : null,
      chip: chip ? all : null,
      headline,
      whatIfSaid,
      legend,
      card: !!one('stage-card'),
      flowBar: !!one('flow-bar'),
      showOnlyBar: !!one('show-only-bar'),
      shown: ui.shownNodeIds ? ui.shownNodeIds.length : null,
      shownBy: ui.shownBy ?? null,
      shapes: Object.keys(doc.nodes).length,
      drawn,
      leaving,
      signs,
      ties,
      pose: pose && { position: [...pose.position], target: [...pose.target], projection: pose.projection, zoom: pose.zoom },
      status: run?.status ?? null,
      hasRun: !!run?.run,
      part: run?.part ?? null,
      motion: run?.motion ?? null,
      playing: run?.playing ?? false,
      beat: run?.beat ?? null,
      beats: run?.beats ?? null,
      whatIf: run?.whatIf ?? null,
      whatIfName: run?.run?.whatIf?.name ?? null,
      lastChange: run?.lastChange?.say ?? null,
      // What a view puts on the stage beside the run (check 25): its plates with their owners, its caption, its light.
      plates: (run?.callouts ?? []).map((plate) => ({ id: plate.id, owner: plate.owner ?? null, says: String(plate.title ?? plate.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) })),
      caption: run?.caption ? String(run.caption.text ?? '').replace(/\s+/g, ' ').trim() : null,
      lit: run?.spotlight ? { nodes: [...run.spotlight.nodes], edges: [...run.spotlight.edges] } : null,
    }
  })
}

/**
 * Check 25 at one switch of view: what of the view that was left is still on the stage of the one that opened.
 * `before` and `after` are snapshots; `from` is the id of the view that was left. A plate is that view's by its
 * owner (the store writes it), a caption and a light by being the very ones it had.
 */
function leftOnStage(before, after, from) {
  const stayed = []
  for (const plate of after.plates) {
    if (plate.owner === from || before.plates.some((was) => was.id === plate.id && was.says === plate.says)) stayed.push(`the plate "${plate.says}" (${plate.id}, owner ${plate.owner ?? 'not written'})`)
  }
  if (before.caption !== null && after.caption === before.caption) stayed.push(`the caption "${before.caption.slice(0, 60)}"`)
  if (before.lit && after.lit && sameList(before.lit.nodes, after.lit.nodes) && sameList(before.lit.edges, after.lit.edges)) stayed.push(`the light on ${before.lit.nodes.length} shapes and ${before.lit.edges.length} connectors`)
  const had = [`${before.plates.length} plate${before.plates.length === 1 ? '' : 's'}`, before.caption !== null ? 'a caption' : 'no caption', before.lit ? 'a light' : 'no light'].join(', ')
  return { stayed, had, hadSomething: before.plates.length > 0 || before.caption !== null || before.lit !== null }
}

const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

/** The largest difference between two poses, over every number of both; Infinity when they are not alike. */
function poseApart(a, b) {
  if (!a || !b || a.projection !== b.projection) return Infinity
  const numbers = (p) => [...p.position, ...p.target, p.zoom ?? 0]
  const x = numbers(a)
  const y = numbers(b)
  return Math.max(...x.map((v, i) => Math.abs(v - y[i])))
}

/**
 * The pose a camera with a lens would have at another height of the stage. The rig keeps a diagram's size on
 * screen when the stage changes height (src/scene/stage/Rig.ts, `resize`: the distance goes with the height),
 * and a view's dock changes the stage's height. So "the same camera" in two views is the same pose once that is
 * taken out: the same point in the middle, seen from the same side, at the same size on screen.
 */
function atHeight(pose, from, to) {
  if (!pose || pose.projection !== 'perspective' || !from || !to || from === to) return pose
  const k = to / from
  return { ...pose, position: pose.position.map((v, i) => pose.target[i] + (v - pose.target[i]) * k) }
}

/** Which way the camera looks from: a unit vector from the target to the eye. */
function direction(pose) {
  const d = pose.position.map((v, i) => v - pose.target[i])
  const length = Math.hypot(...d) || 1
  return d.map((v) => v / length)
}

const round = (pose) =>
  pose && { position: pose.position.map((v) => +v.toFixed(3)), target: pose.target.map((v) => +v.toFixed(3)), zoom: +(pose.zoom ?? 0).toFixed(4) }

/** Polls `read` until `good(value)` or the limit; returns the last value either way. */
async function until(page, read, good, limit = 5000, every = 100) {
  const end = Date.now() + limit
  let value = await read()
  while (!good(value) && Date.now() < end) {
    await page.waitForTimeout(every)
    value = await read()
  }
  return value
}

/**
 * Lets what a key press set going come to rest: time for an animation to show, two frames, and a camera that
 * has stood still for half a second. While a view's framing is still the automatic one, the camera glides to
 * the view's own free part of the stage a moment after the switch, and on a machine
 * that draws few frames two looks close together can find it unmoved in the middle of that.
 */
async function settle(page, ms = 700) {
  await page.waitForTimeout(ms)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))))
  let last = (await snapshot(page)).pose
  let since = Date.now()
  const end = since + 6000
  while (Date.now() - since < 500 && Date.now() < end) {
    await page.waitForTimeout(120)
    const now = (await snapshot(page)).pose
    if (poseApart(last, now) !== 0) since = Date.now()
    last = now
  }
}

/** Waits until a run is on the stage and worked out; returns the snapshot it stopped at. */
const runReady = (page, limit = 20_000) => until(page, () => snapshot(page), (s) => s.status === 'ready' && s.hasRun, limit, 150)

/**
 * The same, and the strip says the run again. For six seconds after an edit it says what the edit did instead
 * (5.4), and a switch between two views that play the same part does not end that: a person who wants the
 * run's own sentence reads the strip when those seconds are over, and so does a step.
 */
const stripAtRest = (page, limit = 12_000) => until(page, () => snapshot(page), (s) => s.status === 'ready' && s.hasRun && !/^After your change/.test(s.headline), limit, 150)

// ───────────────────────────────────────────────────────────────────────────── the figures

/**
 * The engine, asked afresh in the page: a run of the drawing as it stands, of the scenario in hand, for the
 * part and the what-if that are on the stage, worked out to its end there and then (nothing of the store's
 * record is used). What it comes to, to the digit, and its sentence by the one writer of the strip.
 */
function engineAfresh(page) {
  return page.evaluate(() => {
    const f = window.__app.factory
    const state = f.useRun.getState()
    try {
      const graph = f.factoryGraph()
      const run = f.engine.simulate(graph, f.openScenario(), { part: state.part, whatIf: state.whatIf ?? null })
      return { says: f.words.runHeadline(run, graph), totals: JSON.stringify(run.totals), why: null }
    } catch (error) {
      return { says: null, totals: null, why: `the engine could not be asked: ${String(error?.message ?? error).split('\n')[0]}` }
    }
  })
}

/**
 * The strip's sentence in a view, held to the figure: against the engine (its record on the stage, and a run
 * worked out afresh, whose sums the record's must be to the digit: a sentence rounds, the sums do not), and
 * against the pin. `seen` is a snapshot with a run at rest; `part` is the part the view plays (2.3). Returns
 * whether both held.
 *
 * `missing`, when given, says what the two lines stand on that is not on the stage (a what-if, a run, a field):
 * they are written all the same, as 'not yet' with that reason, so that a walk writes the same lines whatever
 * the app shows. `seen` may be null then.
 */
async function figure(page, ctx, where, seen, part, pinned, asPinned = true, missing = null) {
  const lines = [
    `${where} the strip says what the ${part} comes to: the sentence of the engine's record on the stage, and of the engine asked afresh`,
    `${where} that sentence is the one pinned for the reference`,
  ]
  const held = `the ${part}'s sentence, the same from the strip, the record and the engine, and the record's sums the ones the engine gives afresh, to the digit`
  if (missing !== null) {
    for (const [i, expected] of [held, pinned].entries()) ctx.expect(lines[i], { why: missing, strip: seen?.headline ?? null }, 'not yet', expected)
    return false
  }
  const afresh = seen.engineSays === null ? { says: null, totals: null, why: 'no run on the stage' } : await engineAfresh(page)
  const toTheDigit = afresh.totals !== null && afresh.totals === seen.totals
  const engine = ctx.expect(
    lines[0],
    {
      strip: seen.headline,
      record: seen.engineSays,
      afresh: afresh.says ?? afresh.why,
      part: seen.part,
      comesTo: seen.comesTo,
      afreshToTheDigit: toTheDigit,
    },
    seen.engineSays === null ? 'not yet' : seen.part === part && seen.headline === seen.engineSays && seen.headline === afresh.says && toTheDigit,
    held,
  )
  // `asPinned` false: the step went on with a stand-in (another shape, another number), and the pin is of what it names.
  const pin = ctx.expect(
    lines[1],
    { strip: seen.headline, engineVersion: seen.engineVersion, pinnedAtEngineVersion: FIGURES.engineVersion, ...(asPinned ? {} : { why: 'the step could not be made as the pin was read: see the expectations before' }) },
    !asPinned ? 'not yet' : seen.headline === pinned,
    pinned,
  )
  return engine && pin
}

/**
 * What the strip says an edit did, worked out once more in the page from the two records the store holds: the
 * run that stood before the edit (set aside, 5.4) and the run on the stage, by the one writer of that sentence
 * and the engine's own reading of both. With them: what each of the two runs comes to, in the strip's words.
 */
function changeSaid(page) {
  return page.evaluate(() => {
    const f = window.__app.factory
    const { run, lastChange } = f.useRun.getState()
    const none = { store: lastChange?.say ?? null, engine: null, was: null, now: null, beforeTotals: null }
    if (!run || !lastChange) return { ...none, why: 'the store holds no run from before the change' }
    try {
      const graph = f.factoryGraph()
      const before = lastChange.before
      const where = { before: f.engine.readRun(before, graph).cases(), after: f.engine.readRun(run, graph).cases(), names: { ...before.names, ...run.names } }
      return {
        store: lastChange.say,
        engine: f.words.describeDifference(before.totals, run.totals, where),
        was: f.words.runHeadline(before, graph),
        now: f.words.runHeadline(run, graph),
        beforeTotals: JSON.stringify(before.totals),
        why: null,
      }
    } catch (error) {
      return { ...none, why: `the two records could not be read: ${String(error?.message ?? error).split('\n')[0]}` }
    }
  })
}

/**
 * "The same" in figures, between two looks at a run that nothing was to change in between: the same sentence
 * in the strip, the same sums and times to the digit, and the record itself the one it was (not worked out
 * again). Nothing is the same as nothing: with no run in either look it is "not yet".
 *
 * `missing`, when given, says what the two lines stand on that is not on the stage: they are written all the
 * same, as 'not yet' with that reason (see `figure`). The two looks may be null then.
 */
function asBefore(ctx, clause, first, then, missing = null) {
  if (missing !== null) {
    const seen = { why: missing, strip: then?.headline ?? null, was: first?.headline ?? null }
    ctx.expect(`${clause}, to the figure`, seen, 'not yet', 'the same sentence, and the same sums to the digit')
    ctx.expect(`${clause}: the run is the record it was (not worked out again)`, seen, 'not yet', 'the same record')
    return
  }
  const both = first.engineSays !== null && then.engineSays !== null
  ctx.expect(
    `${clause}, to the figure`,
    { strip: then.headline, was: first.headline, comesTo: then.comesTo, cameTo: first.comesTo },
    !both ? 'not yet' : then.headline === first.headline && then.totals === first.totals,
    first.headline,
  )
  ctx.expect(
    `${clause}: the run is the record it was (not worked out again)`,
    { record: then.record, was: first.record },
    !both ? 'not yet' : then.record === first.record,
    'the same record',
  )
}

// ───────────────────────────────────────────────────────────────────────────── the stage, with a hand

/** Where a shape is on the page, through the live camera: a point a little above the foot of it. */
function screenOf(page, id) {
  return page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const doc = useDoc.getState().doc
    const node = doc.nodes[nodeId]
    const root = bridge.root
    if (!node || !root) return null
    const ground = doc.layers.findIndex((l) => l.id === doc.groundLayerId)
    const layer = doc.layers.findIndex((l) => l.id === node.layerId)
    const y = (layer - Math.max(0, ground)) * doc.settings.layerSpacing + (node.lift ?? 0) + Math.min(12, node.size.height / 2)
    const rect = root.gl.domElement.getBoundingClientRect()
    root.camera.updateMatrixWorld()
    const v = root.camera.position.clone().set(node.position.x, y, node.position.z).project(root.camera)
    const x = rect.left + ((v.x + 1) / 2) * rect.width
    const top = rect.top + ((1 - v.y) / 2) * rect.height
    const inside = x > rect.left + 4 && x < rect.right - 4 && top > rect.top + 4 && top < rect.bottom - 4
    // Nothing of the interface lies over that point: the press would reach the stage.
    const over = inside ? document.elementFromPoint(x, top) : null
    const free = !!over && over.tagName === 'CANVAS'
    // In words, for the log: where it is, and what of the interface lies over it.
    const lies = !inside ? 'off the stage' : free ? 'on the stage' : `under ${over?.closest('[data-testid]')?.getAttribute('data-testid') ?? over?.tagName.toLowerCase() ?? 'something'}`
    return { x, y: top, free, where: `${lies}, at ${Math.round(x)}, ${Math.round(top)} of the page` }
  }, id)
}

/**
 * Two frames drawn by the page: what the mouse did before them has reached the stage by then. A page that is
 * busy (a fresh one on a busy machine: seen twice) hands a move of the pointer on later than any number of
 * milliseconds allows for, and a look that comes before it finds the pointer over no shape, or over the one
 * before.
 */
const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))))

/** True when the pointer, moved there with the real mouse, is over that shape and nothing else. */
async function reaches(page, id) {
  const at = await screenOf(page, id)
  if (!at || !at.free) return null
  await page.mouse.move(at.x, at.y, { steps: 3 })
  await page.waitForTimeout(140)
  await frames(page)
  const hovered = await page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)
  return hovered === id ? at : null
}

/**
 * Like `reaches`, and when the shape is off the stage or under a card, pans the stage as a person would (a drag
 * with the right button) until it is near the middle. Only for steps that compare no camera afterwards.
 */
async function bring(page, id) {
  // Places to bring it to, in turn: clear of the card at the top left and of the bars at the bottom.
  const places = [[0.55, 0.6], [0.7, 0.45], [0.45, 0.75], [0.62, 0.3]]
  let way = 1
  for (const [fx, fy] of places) {
    const at = await reaches(page, id)
    if (at) return at
    const where = await screenOf(page, id)
    if (!where) return null
    const box = await page.evaluate(() => {
      const r = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
      return { x: r.left, y: r.top, w: r.width, h: r.height }
    })
    const from = await emptyPoint(page)
    const clamp = (v, low, high) => Math.min(high, Math.max(low, v))
    const want = { x: box.x + box.w * fx - where.x, y: box.y + box.h * fy - where.y }
    const to = {
      x: clamp(from.x + way * want.x, box.x + 8, box.x + box.w - 8),
      y: clamp(from.y + way * want.y, box.y + 8, box.y + box.h - 8),
    }
    await drag(page, from, to, 'left')
    await settle(page, 400)
    // Which way did the stage go? Should a pan move it against the hand, the next one is made the other way.
    const now = await screenOf(page, id)
    if (now && (now.x - where.x) * (to.x - from.x) + (now.y - where.y) * (to.y - from.y) < 0) way = -way
  }
  return reaches(page, id)
}

/** The shapes of the open diagram, by what is written on them; those that are not zones, top layer first. */
function shapes(page) {
  return page.evaluate(() => {
    const doc = window.__app.useDoc.getState().doc
    const layer = (n) => doc.layers.findIndex((l) => l.id === n.layerId)
    return Object.values(doc.nodes)
      .filter((n) => n.kind !== 'zone' && !n.parentId)
      .sort((p, q) => layer(q) - layer(p))
      .map((n) => ({ id: n.id, label: (n.label ?? '').replace(/\s+/g, ' ').trim() }))
  })
}

/** Up to `count` shapes the pointer can reach, those named first. */
async function reachable(page, count, names = []) {
  const all = await shapes(page)
  const first = names.map((name) => all.find((s) => s.label === name)).filter(Boolean)
  const found = []
  for (const shape of [...first, ...all.filter((s) => !first.includes(s))]) {
    if (found.length >= count) break
    if (found.some((f) => f.id === shape.id)) continue
    const at = await reaches(page, shape.id)
    if (at) found.push({ ...shape, at })
  }
  return found
}

/** A point of the stage with no shape, no connector and nothing of the interface under it. */
async function emptyPoint(page) {
  const box = await page.evaluate(() => {
    const r = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    return { x: r.left, y: r.top, w: r.width, h: r.height }
  })
  const tries = [[0.5, 0.86], [0.5, 0.12], [0.86, 0.5], [0.14, 0.5], [0.78, 0.8], [0.22, 0.8], [0.7, 0.2], [0.5, 0.5]]
  for (const [fx, fy] of tries) {
    const p = { x: box.x + fx * box.w, y: box.y + fy * box.h }
    const free = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', [p.x, p.y])
    if (!free) continue
    await page.mouse.move(p.x, p.y, { steps: 2 })
    await page.waitForTimeout(140)
    await frames(page)
    const over = await page.evaluate(() => {
      const ui = window.__app.useUI.getState()
      return ui.hoveredNodeId ?? ui.hoveredEdgeId ?? null
    })
    if (over === null) return p
  }
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 }
}

/**
 * A drag as a hand makes it: down, a dozen small moves, up. `held`, when given, is asked while the button is
 * still down (what the stage says it is doing), and its answer is returned.
 */
async function drag(page, from, to, button = 'left', held = null) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button })
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 })
  await page.mouse.move(to.x, to.y, { steps: 6 })
  const seen = held ? await held() : null
  await page.mouse.up({ button })
  await page.waitForTimeout(250)
  return seen
}

/** What the stage says the pointer is over, in words: a shape by its name, a connector, or no shape. */
function pointerOver(page) {
  return page.evaluate(() => {
    const a = window.__app
    const ui = a.useUI.getState()
    const doc = a.useDoc.getState().doc
    if (ui.hoveredNodeId) return (doc.nodes[ui.hoveredNodeId]?.label ?? '').replace(/\s+/g, ' ').trim() || ui.hoveredNodeId
    if (ui.hoveredEdgeId) return `a connector (${ui.hoveredEdgeId})`
    return 'no shape'
  })
}

/** Esc until nothing is selected (twice at the most): a selected shape has handles on its outline and a toolbar beside it, and both take a press. */
async function letGo(page) {
  for (let i = 0; i < 2 && (await snapshot(page)).selection.length > 0; i++) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }
}

/** What has the keyboard: its tag, its accessible name, its value and the part of the interface it is in. */
function focused(page) {
  return page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return { tag: 'BODY', name: '', value: '', field: false, inside: '' }
    const text = (node) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim()
    const by = el.getAttribute('aria-labelledby')
    const name =
      el.getAttribute('aria-label') ??
      (by ? by.split(/\s+/).map((id) => text(document.getElementById(id))).join(' ').trim() : '') ??
      ''
    const label = name || text(el.closest('label')) || (el.id ? text(document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) : '')
    return {
      tag: el.tagName,
      name: label,
      value: 'value' in el ? String(el.value) : text(el),
      field: el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.getAttribute('role') === 'spinbutton',
      inside: el.closest('[data-testid]')?.getAttribute('data-testid') ?? '',
    }
  })
}

/** The field of the Design tab that is called so: where it is on the page and what it says. */
function designField(page, called) {
  return page.evaluate((source) => {
    const wanted = new RegExp(source, 'i')
    const text = (node) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim()
    for (const el of document.querySelectorAll('[data-testid="inspector"] input')) {
      const by = el.getAttribute('aria-labelledby')
      const name = el.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => text(document.getElementById(id))).join(' ') : text(el.closest('label')))
      if (!wanted.test(name.trim())) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      el.scrollIntoView({ block: 'center' })
      const box = el.getBoundingClientRect()
      return { name: name.trim(), value: el.value, x: box.left + box.width / 2, y: box.top + box.height / 2 }
    }
    return null
  }, called)
}

// ───────────────────────────────────────────────────────────────────────────── getting somewhere

/** Opens the reference afresh, in this theme, with "Month-end close" asked for; in AI factory, Build, 3D. */
async function arrive(page, ctx) {
  const url = new URL(page.url())
  // The address says the interface and the view, over what this browser remembers from the step before.
  // An example from a link opens flat unless the address says otherwise: these checks are
  // done in 3D, where a camera can be orbited.
  url.search = `?sample=${SAMPLE}&scenario=${encodeURIComponent(SCENARIO)}&theme=${ctx.theme}&app=factory&view=build&mode=3d`
  // The app is the working tree, and somebody may be saving a file this very moment: a module that does not load
  // leaves an empty page that never mends itself. So the page is opened again, ten seconds later, until the app
  // is up or the time a fresh app may take is over; then the step says what the page said, and ends.
  const said = []
  const onError = (error) => said.push(String(error?.message ?? error).split('\n')[0])
  page.on('pageerror', onError)
  const end = Date.now() + BOOT
  let up = false
  let why = 'the page said nothing'
  for (let tries = 1; !up && Date.now() < end; tries++) {
    said.length = 0
    await page.goto(url.href, { timeout: BOOT }).catch((error) => said.push(String(error?.message ?? error).split('\n')[0]))
    while (!up && Date.now() < end) {
      up = await page.waitForFunction(() => !!window.__app?.bridge?.root && !!window.__app?.factory?.useRun, null, { timeout: 5000 }).then(() => true, () => false)
      if (!up && said.length > 0) break
    }
    if (up) break
    why = said[0] ?? 'the page said nothing'
    ctx.log(`The app did not come up (try ${tries}): ${why}`)
    if (Date.now() + 10_000 < end) await page.waitForTimeout(10_000)
  }
  page.off('pageerror', onError)
  if (!up) return { up: false, why }
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
  // The card of a first visit takes the keyboard (2.11): Esc is its "Not now".
  if (await page.evaluate(() => /AI factory\s*\w+ views of this diagram:/i.test(document.body.textContent ?? ''))) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    ctx.log('The welcome card was up: Esc ("Not now").')
  }
  let now = await snapshot(page)
  if (now.mode !== '3d') {
    // The address asked for 3D; should the app open flat all the same, 3 is the key a person presses.
    await page.keyboard.press('Digit3')
    await settle(page, 900)
    ctx.log('The reference opened flat though the address says mode=3d: pressed 3 for the 3D view.')
    now = await snapshot(page)
  }
  return { ...now, up: true }
}

/**
 * How every step begins: the reference, afresh, and the first expectation says so. Null when the app did not
 * come up: that is said, with what the page said, and the step has nothing to stand on.
 */
async function begin(page, ctx, n) {
  const start = await arrive(page, ctx)
  if (!start.up) {
    ctx.expect(`${n}: the app comes up with the reference`, start.why, false, 'the app, within the time a fresh one may take')
    return null
  }
  ctx.expect(`${n}: the reference is open in AI factory, in Build`, { app: start.app, view: start.view, shapes: start.shapes }, start.app === 'factory' && start.view === 'build' && start.shapes > 3)
  ctx.expect(`${n}: the page is in the ${ctx.theme} theme`, start.theme, start.theme === ctx.theme, ctx.theme)
  return start
}

/** Presses a view's chord and waits for the view; returns the snapshot once the stage is at rest. */
async function open(page, id) {
  await page.keyboard.press(view(id).key)
  await until(page, () => snapshot(page), (s) => s.app === 'factory' && s.view === id, 5000)
  await settle(page)
  return snapshot(page)
}

/** Presses on a shape with the real mouse, with Shift when it is to be added to the selection. */
async function press(page, at, { shift = false } = {}) {
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.click(at.x, at.y)
  if (shift) await page.keyboard.up('Shift')
  await page.waitForTimeout(250)
  await frames(page)
}

/**
 * Puts a what-if on the stage as a person does in Simulate (check 1 e, check 17): Reviewer selected, Shift+Q,
 * ArrowUp. Says what it saw at each of the three, and returns the snapshot after them.
 */
async function reviewerTwoAtOnce(page, ctx, n) {
  // Esc first: with several shapes selected their frame and its toolbar lie over them, and a person would
  // let go of the selection before pressing on one of them.
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  const reviewer = (await shapes(page)).find((s) => s.label === REVIEWER)
  const at = reviewer ? await bring(page, reviewer.id) : null
  if (!reviewer || !at) {
    ctx.expect(`${n}: ${REVIEWER} can be selected with the mouse in Simulate`, reviewer ? 'the pointer does not reach it' : 'no such shape in the document', 'not yet')
  } else {
    await press(page, at)
    const selected = (await snapshot(page)).selection
    ctx.expect(`${n}: a press on ${REVIEWER} selects it in Simulate`, selected, sameList(selected, [reviewer.id]), [reviewer.id])
  }
  await page.keyboard.press('Shift+KeyQ')
  await page.waitForTimeout(500)
  const field = await focused(page)
  const inAtOnce = field.field && /at once/i.test(field.name)
  ctx.expect(`${n}: Shift+Q puts the keyboard in the card's "At once"`, field, inAtOnce, { field: true, name: 'At once' })
  if (!inAtOnce) {
    // ArrowUp outside a field moves the selection or the camera: it is not pressed.
    const now = await snapshot(page)
    ctx.expect(`${n}: after ArrowUp the strip says "${WHAT_IF}"`, { chip: now.chip, pressed: false, why: 'the keyboard is not in "At once"' }, 'not yet', WHAT_IF)
    ctx.expect(`${n}: a what-if is on the stage in Simulate`, now.whatIf, 'not yet', 'the id of a what-if')
    return now
  }
  await page.keyboard.press('ArrowUp')
  const now = await until(page, () => snapshot(page), (s) => (s.chip ?? '').includes('What if:') && s.status === 'ready', 4000)
  ctx.expect(`${n}: after ArrowUp the strip says "${WHAT_IF}"`, now.chip, (now.chip ?? '').includes(WHAT_IF), WHAT_IF)
  ctx.expect(`${n}: a what-if is on the stage in Simulate`, { id: now.whatIf, name: now.whatIfName }, now.whatIf !== null, 'the id of a what-if')
  return now
}

// ───────────────────────────────────────────────────────────────────────────── check 27

/** One selection, one camera, one scenario, one what-if, through all five views. */
async function check27(page, ctx) {
  if (!(await begin(page, ctx, 27))) return

  // Three shapes, Shift-clicked with the real mouse.
  const three = await reachable(page, 3, [REVIEWER, 'Inbox', 'Partner'])
  for (const [i, shape] of three.entries()) await press(page, shape.at, { shift: i > 0 })
  const chosen = (await snapshot(page)).selection
  const wanted = three.map((s) => s.id)
  ctx.expect('27: three shapes are selected in Build by Shift-click', { selection: chosen, pressed: three.map((s) => s.label) }, three.length === 3 && sameList(chosen, wanted), wanted)

  // The camera, orbited with the button the app orbits with: Shift and the right button.
  const from = await emptyPoint(page)
  const before = (await snapshot(page)).pose
  await page.keyboard.down('Shift')
  await drag(page, from, { x: from.x + 48, y: from.y - 14 }, 'right')
  await page.keyboard.up('Shift')
  await settle(page, 500)
  const kept = await snapshot(page)
  const turned = before && kept.pose ? Math.hypot(...direction(before).map((v, i) => v - direction(kept.pose)[i])) : 0
  ctx.expect('27: a drag with Shift and the right button orbits the camera', { turnedBy: +turned.toFixed(4), from: round(before), to: round(kept.pose) }, turned > 0.02, 'the camera looks from another side')
  ctx.expect('27: the three shapes are still selected after the orbit', kept.selection, sameList(kept.selection, wanted) && wanted.length === 3, wanted)
  const whole = kept.selection.length === 3

  // The scenario, as the strip names it.
  ctx.expect(`27: the scenario in hand is "${SCENARIO}"`, kept.picker, kept.picker === SCENARIO ? true : 'not yet', SCENARIO)
  ctx.expect('27: the strip names the scenario in hand', { picker: kept.picker, strip: kept.strip }, kept.picker !== '' && (kept.strip ?? '').includes(kept.picker), 'a name, in the strip')

  /** The views that had something of their own on the stage when they were left (check 25 is said of those). */
  const told = []
  /** Each view as it stood with its run at rest: what its strip said, and the engine's record beside it. */
  const said = {}
  for (const id of ['story', 'simulate', 'observe', 'bottleneck', 'build']) {
    const { name, key } = view(id)
    const leaving = await snapshot(page)
    const now = await open(page, id)
    ctx.expect(`27: ${key.replace('Digit', '')} opens ${name}`, { app: now.app, view: now.view }, now.app === 'factory' && now.view === id, id)
    // Check 25, at this switch: nothing of the view that was left is on the stage of the one that opened.
    const leftName = view(leaving.view)?.name ?? 'the view before'
    const rest = leftOnStage(leaving, now, leaving.view)
    ctx.expect(
      `27: nothing of ${leftName} is left on the stage in ${name} (check 25)`,
      rest.stayed.length > 0
        ? { stillThere: rest.stayed, had: `${leftName} had ${rest.had}` }
        : { had: `${leftName} had ${rest.had}`, now: `${now.plates.length} plate${now.plates.length === 1 ? '' : 's'}, ${now.caption !== null ? 'a caption' : 'no caption'}, ${now.lit ? 'a light' : 'no light'}`, owners: [...new Set(now.plates.map((plate) => plate.owner ?? 'not written'))] },
      now.view === id && rest.stayed.length === 0,
      `no plate, caption or light that ${leftName} had put there`,
    )
    if (rest.hadSomething) told.push(leftName)
    ctx.expect(
      `27: the same selection in ${name} (ids, in order)`,
      now.selection,
      !whole ? 'not yet' : sameList(now.selection, kept.selection),
      kept.selection,
    )
    const apart = poseApart(kept.pose, atHeight(now.pose, now.stageHeight, kept.stageHeight))
    const raw = poseApart(kept.pose, now.pose)
    ctx.expect(
      `27: the same camera in ${name} (the pose to a thousandth, the stage's own change of height taken out)`,
      {
        apart: Number.isFinite(apart) ? +apart.toFixed(5) : 'another projection',
        asItStands: Number.isFinite(raw) ? +raw.toFixed(3) : 'another projection',
        stageHeight: `${kept.stageHeight} px in Build, ${now.stageHeight} px in ${name}`,
        pose: round(now.pose),
      },
      turned > 0.02 ? apart <= 0.001 : 'not yet',
      round(kept.pose),
    )
    ctx.expect(`27: the same scenario name in the strip in ${name}`, now.strip, kept.picker !== '' && (now.strip ?? '').includes(kept.picker), kept.picker)
    ctx.expect(
      `27: the same scenario in the picker in ${name}`,
      { picker: now.picker, id: now.scenarioId },
      kept.picker !== '' && now.picker === kept.picker && now.scenarioId === kept.scenarioId,
      { picker: kept.picker, id: kept.scenarioId },
    )
    // The figures (the second pass of 14.2): the strip says what the part this view plays comes to (2.3: Build and
    // Story the lead alone, Simulate the load, Observe whichever was on the stage last, here the load; Bottleneck
    // the load).
    const part = partOf(id)
    said[id] = await runReady(page, 15_000)
    await figure(page, ctx, `27: in ${name}`, said[id], part, part === 'lead' ? FIGURES.lead : FIGURES.load)
  }
  // "The same" in figures. The lead is one run in Story and in Build, the load one run in Simulate and in Observe:
  // and in Bottleneck: going round the five views works nothing out again, so no sum or time of a story moves
  // because someone simulated.
  asBefore(ctx, "27: Observe's strip says of the load what Simulate's said", said.simulate, said.observe)
  asBefore(ctx, "27: Bottleneck's strip says of the load what Simulate's said", said.simulate, said.bottleneck)
  asBefore(ctx, "27: back in Build the strip says of the lead what Story's said", said.story, said.build)
  // Nothing passes on an empty stage: "nothing is left" is said of something only when a view had something there.
  ctx.expect(
    '27: at least one of the five views had a plate, a caption or a light of its own on the stage when it was left (so that check 25 is said of something)',
    told,
    told.length > 0 ? true : 'not yet',
    "a caption of Story's or a plate of Simulate's, at the least",
  )

  // One what-if: made in Simulate as a person makes it, then named the same in Observe.
  const simulate = await open(page, 'simulate')
  await runReady(page)
  ctx.expect('27: Shift+3 opens Simulate for the what-if', simulate.view, simulate.view === 'simulate', 'simulate')
  const made = await reviewerTwoAtOnce(page, ctx, 27)
  await ctx.shot('simulate-what-if')
  const there = made.whatIf !== null && made.whatIfSaid !== ''
  // With no what-if on the stage its figures have nothing to be held against: each of their lines is written
  // all the same, as 'not yet', with this for a reason.
  const noWhatIf = there ? null : 'no what-if is on the stage in Simulate (see "27: a what-if is on the stage in Simulate"): there is no run with one to read a figure from'
  // The figures of the what-if: the run on the stage is the what-if's own (its record says which it was made
  // with), and the strip says what the load comes to with it.
  const withIt = await until(page, () => snapshot(page), (s) => s.status === 'ready' && s.hasRun && s.whatIfName !== null, 10_000, 150)
  ctx.expect(
    '27: the run on the stage in Simulate is the one worked out with the what-if',
    { recordMadeWith: withIt.whatIfName, strip: withIt.whatIfSaid, record: withIt.record, asDrawn: said.simulate?.record ?? null },
    !there ? 'not yet' : `What if: ${withIt.whatIfName}` === withIt.whatIfSaid && withIt.record !== (said.simulate?.record ?? null),
    'another record than the one as drawn, made with the what-if the strip names',
  )
  await figure(page, ctx, '27: with the what-if, in Simulate', withIt, 'load', FIGURES.loadWithWhatIf, true, noWhatIf)

  // Shift+4 straight from the card's field, as check 1 goes from (e) to (f).
  let observe = await open(page, 'observe')
  ctx.expect('27: Shift+4 opens Observe from where the what-if was made', { view: observe.view, keyboard: await focused(page) }, observe.view === 'observe', 'observe')
  if (observe.view !== 'observe') {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    observe = await open(page, 'observe')
  }
  await runReady(page)
  observe = await snapshot(page)
  ctx.expect("27: Observe's strip names the same what-if", observe.whatIfSaid || observe.chip, !there ? 'not yet' : observe.whatIfSaid === made.whatIfSaid, made.whatIfSaid || WHAT_IF)
  ctx.expect('27: the what-if on the stage in Observe is the one made in Simulate', observe.whatIf, !there ? 'not yet' : observe.whatIf === made.whatIf, made.whatIf)
  await figure(page, ctx, '27: with the what-if, in Observe', observe, 'load', FIGURES.loadWithWhatIf, true, noWhatIf)
  asBefore(ctx, "27: after the what-if's name Observe's strip says what Simulate's said", withIt, observe, noWhatIf)
  await ctx.shot('observe-what-if')

  // And in the fifth view: the same what-if, named the same, and the same run of the load under it.
  let fifth = await open(page, 'bottleneck')
  ctx.expect('27: Alt+Shift+5 opens Bottleneck with the what-if on the stage', fifth.view, fifth.view === 'bottleneck', 'bottleneck')
  await runReady(page)
  fifth = await snapshot(page)
  ctx.expect("27: Bottleneck's strip names the same what-if", fifth.whatIfSaid || fifth.chip, !there ? 'not yet' : fifth.whatIfSaid === made.whatIfSaid, made.whatIfSaid || WHAT_IF)
  ctx.expect('27: the what-if on the stage in Bottleneck is the one made in Simulate', fifth.whatIf, !there ? 'not yet' : fifth.whatIf === made.whatIf, made.whatIf)
  await figure(page, ctx, '27: with the what-if, in Bottleneck', fifth, 'load', FIGURES.loadWithWhatIf, true, noWhatIf)
  asBefore(ctx, "27: after the what-if's name Bottleneck's strip says what Simulate's said", withIt, fifth, noWhatIf)
  await ctx.shot('bottleneck-what-if')

  const back = await open(page, 'simulate')
  await runReady(page)
  const again = await snapshot(page)
  ctx.expect('27: back in Simulate the strip still names the same what-if', again.whatIfSaid || again.chip, !there ? 'not yet' : back.view === 'simulate' && again.whatIfSaid === made.whatIfSaid, made.whatIfSaid || WHAT_IF)
  asBefore(ctx, "27: back in Simulate the strip says after the what-if's name what it said before Observe", withIt, again, noWhatIf)
}

// ───────────────────────────────────────────────────────────────────────────── check 26

/** The connectors of the reference: what each reads as in a run, and whether Basic's data flow is on along it. */
function connectors(page) {
  return page.evaluate(() => {
    const a = window.__app
    const doc = a.useDoc.getState().doc
    const graph = a.factory.engine.readFactory(doc)
    const words = { flow: 'hand-off', call: 'call', uses: 'use', link: 'relation' }
    const name = (id) => graph.stations.get(id)?.label ?? id
    return [...graph.links.values()]
      .filter((link) => link.diagram === null)
      .map((link) => ({
        edge: link.edgeId,
        label: `${name(link.from)} to ${name(link.to)}${link.label ? ` ("${link.label}")` : ''}`,
        reads: words[link.role] ?? link.role,
        on: doc.edges[link.edgeId]?.flow?.enabled !== false,
      }))
  })
}

/**
 * Basic's data flow, as a script may ask it: whether it plays, its counts, the connectors with a packet on them,
 * and the connectors the simulation runs on (`runsOn`: its own flow graph, the visible connectors with data flow
 * on, src/sim/topology.ts). A packet can travel no other connector, however long one watches; a watch of a few
 * seconds sees packets on some of them only. Null when the engine does not say what it runs on.
 */
function flow(page) {
  return page.evaluate(() => {
    const status = window.superglass.flow.status()
    const engine = window.__app.sim.flowEngine
    let runsOn = null
    try {
      const edges = engine.topology?.edges
      runsOn = edges ? [...edges.keys()] : null
    } catch {
      runsOn = null
    }
    return { playing: status.playing, emitted: status.stats.emitted, inFlight: status.stats.inFlight, edges: [...new Set(engine.packets.map((p) => p.edgeId))], runsOn }
  })
}

/**
 * The playhead's rule of Bottleneck (ai-factory-toc.md, T3.6): "The playhead goes to the worst moment only if it
 * has never moved for this load". When check 26 opens the fifth view the LEAD's playhead has moved (' in Build
 * and in Story, to its third step) and the load's never has: no key of this check plays, steps or seeks the load.
 * So the view opens with the load at the moment the reading of its bottleneck names as the worst, where work
 * waits and the scene holds signs of it. An app that takes the lead's playhead for the load's opens at the
 * load's start, on an empty stage, and fails here. No key is pressed: the bottleneck is read in idle time after
 * the run and the rule waits for it, so the step looks until the rule has had its say, with a limit. One
 * expectation; the snapshot it is said of is what the view is left with at Shift+0, so that "no sign and no tie
 * in Basic" is said of a stage that had both.
 */
async function atTheWorstMoment(page, ctx, n, leadBeat) {
  await until(page, () => snapshot(page), (s) => s.status === 'ready' && s.hasRun && s.worst !== null && s.time === s.worst && s.signs > 0, 8000, 150)
  await settle(page, 300)
  const now = await snapshot(page)
  const stepped = (leadBeat ?? 0) > 0
  ctx.expect(
    `${n}: Bottleneck opens with the load's playhead at the worst moment, where work waits (the lead was stepped, the load's playhead never moved)`,
    {
      seconds: now.time,
      worstMoment: now.worst === null ? 'the bottleneck of the run on the stage was not read' : now.worst === 0 ? 'the reading names none on this run' : now.worst,
      signs: now.signs,
      ties: now.ties,
      theLead: stepped ? `stepped to step ${leadBeat + 1} in Build and in Story before` : 'not stepped past its first step before',
    },
    // Another view or part on the stage, or a bottleneck that is never read: failed. Nothing to hold the rule to
    // (the lead's playhead never moved, or the reading names no moment on this run): not tried. Else: the
    // playhead stands at that very moment, and a sign of what waits there stands in the scene.
    now.view !== 'bottleneck' || now.part !== 'load' || now.worst === null ? false : !stepped || now.worst === 0 ? 'not yet' : now.time === now.worst && now.signs > 0,
    "the load's playhead at the moment the reading of the bottleneck names as the worst (capped by the run's end), and signs of what work waits for in the scene there",
  )
  return now
}

/** Basic as it was, from each view, and back to Build with the scenario, the what-if and the lead's playhead. */
async function check26(page, ctx) {
  if (!(await begin(page, ctx, 26))) return

  // What the drawing says of its connectors, before anything plays.
  const drawn = await connectors(page)
  const carries = drawn.filter((c) => c.on)
  const wrong = carries.filter((c) => c.reads === 'use' || c.reads === 'relation')
  const quiet = drawn.filter((c) => !c.on)
  const reading = (reads) => drawn.filter((c) => c.reads === reads).length
  const roles = { handOffs: reading('hand-off'), calls: reading('call'), uses: reading('use'), relations: reading('relation') }
  // The rule is held by something only when the reference has both: connectors that carry work, and uses or relations.
  const both = roles.handOffs + roles.calls > 0 && roles.uses + roles.relations > 0
  ctx.expect(
    '26: the reference has hand-offs and calls, and uses or relations beside them',
    roles,
    both ? true : 'not yet',
    'at least one connector that carries work and one that is a use or a relation',
  )
  ctx.expect(
    '26: on the reference every connector whose data flow is on reads as a hand-off or a call',
    { ...roles, on: carries.length, off: quiet.length, break: wrong.map((c) => `${c.label}: a ${c.reads} with data flow on`) },
    !both && wrong.length === 0 ? 'not yet' : carries.length > 0 && wrong.length === 0,
    'none that reads as a use or a relation has data flow on',
  )
  const dark = quiet.filter((c) => c.reads === 'hand-off' || c.reads === 'call')
  ctx.expect(
    '26: on the reference packets can travel every hand-off and every call (data flow is on along them)',
    { on: carries.length, break: dark.map((c) => `${c.label}: a ${c.reads} with data flow off`) },
    carries.length > 0 && dark.length === 0,
    'none',
  )
  // The figure: the engine reads the reference's connectors as pinned, and data flow is on along exactly its hand-offs and calls.
  const pinned = FIGURES.connectors
  ctx.expect(
    "26: the engine reads the reference's connectors as pinned, and data flow is on along as many as it has hand-offs and calls",
    { ...roles, on: carries.length, off: quiet.length },
    roles.handOffs === pinned.handOffs &&
      roles.calls === pinned.calls &&
      roles.uses === pinned.uses &&
      roles.relations === pinned.relations &&
      carries.length === roles.handOffs + roles.calls &&
      quiet.length === roles.uses + roles.relations,
    { ...pinned, on: pinned.handOffs + pinned.calls, off: pinned.uses + pinned.relations },
  )

  // Something to keep, so that "as they were" is said of something: a what-if on the stage (made in Simulate,
  // as check 17 makes it), and then the lead's playhead at a step past the first.
  await open(page, 'simulate')
  await runReady(page)
  await reviewerTwoAtOnce(page, ctx, 26)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)

  /** In a view that plays the lead a step at a time: ' until the playhead stands at the third step (four presses at most). */
  const stepIn = async () => {
    let now = await snapshot(page)
    for (let i = 0; i < 4 && now.part === 'lead' && now.motion === 'beats' && (now.beat ?? -1) < 2; i++) {
      await page.keyboard.press('Quote')
      await page.waitForTimeout(700)
      now = await runReady(page, 10_000)
    }
    return now
  }

  let leadBeat = null
  /** Build as it stood before the first Shift+0: the lead's run with the what-if, its playhead at the third step. */
  let inBuild = null
  const carried = new Set()
  /** The views that had a card on the stage when they were left. */
  const cards = []
  /** The views that had a sign of what work waits for on the stage when they were left, and those that had a tie. */
  const signed = []
  const tied = []
  for (const id of ['build', 'story', 'simulate', 'observe', 'bottleneck']) {
    const { name } = view(id)
    await open(page, id)
    let left = await stepIn()
    if (left.part === 'lead') leadBeat = left.beat
    ctx.expect(`26: ${name} is open before Shift+0`, left.view, left.view === id, id)
    // The fifth view opens where its rule puts the load's playhead, with work waiting there, and is left so (the
    // chapter's T3.6, and its check 7: "in each view, with a run on the stage … no sign, no tie"): nothing passes
    // on an empty stage.
    if (id === 'bottleneck') left = await atTheWorstMoment(page, ctx, 26, leadBeat)
    if (id === 'build') {
      ctx.expect("26: in Build, ' walks the lead, and its playhead stands past the first step", { part: left.part, beat: left.beat, beats: left.beats }, left.part === 'lead' && (left.beat ?? 0) > 0, 'the lead, at a step after the first')
      // The figures of what is to be kept: what the lead comes to with the what-if, and where its playhead stands.
      inBuild = left
      await figure(page, ctx, '26: in Build, before the first Shift+0,', inBuild, 'lead', FIGURES.leadWithWhatIf)
      ctx.expect("26: in Build the playback bar says where the lead's playhead stands, as pinned", { bar: inBuild.readout, seconds: inBuild.time }, inBuild.readout === FIGURES.thirdStep, FIGURES.thirdStep)
    }

    await page.keyboard.press('Shift+Digit0')
    const basic = await until(page, () => snapshot(page), (s) => s.app === 'basic', 5000)
    await settle(page, 400)
    const seen = await snapshot(page)
    ctx.expect(`26: Shift+0 from ${name} gives Basic`, basic.app, basic.app === 'basic', 'basic')
    // "No strip" and "no legend" are said of something only when the view that was left had them.
    const gone = (inBasic, inTheViewLeft) => (seen.app !== 'basic' || inBasic ? false : inTheViewLeft ? true : 'not yet')
    ctx.expect(
      `26: from ${name}, Basic has no strip`,
      { inBasic: seen.strip ?? seen.chip, inTheViewLeft: left.strip },
      gone(seen.strip !== null || seen.chip !== null, left.strip !== null),
      'no strip',
    )
    ctx.expect(`26: from ${name}, Basic has no legend`, { inBasic: seen.legend, inTheViewLeft: left.legend }, gone(seen.legend !== null, left.legend !== null), 'no legend')
    // Not every view has a card on the stage: that one of the five had is asked once, after the fifth.
    ctx.expect(`26: from ${name}, Basic has no stage card`, { inBasic: seen.card, inTheViewLeft: left.card }, seen.app === 'basic' && seen.card === false, 'no card')
    if (left.card) cards.push(name)
    // Nor a sign or a tie of what work waits for (ai-factory-toc.md, T12, check 7: "Basic as it was: no sign, no
    // tie"): what the scene itself draws. That a view had a sign when it was left, and one a tie, is asked once,
    // after the fifth.
    ctx.expect(
      `26: from ${name}, Basic has no sign and no tie of what work waits for`,
      { inBasic: { signs: seen.signs, ties: seen.ties }, inTheViewLeft: { signs: left.signs, ties: left.ties } },
      seen.app === 'basic' && seen.signs === 0 && seen.ties === 0,
      'no sign and no tie in the scene',
    )
    if (left.signs > 0) signed.push(name)
    if (left.ties > 0) tied.push(name)
    // "Back" is said of a bar that was away: one left standing in the view would be no flow bar come back.
    ctx.expect(
      `26: from ${name}, the flow bar is back`,
      { inBasic: seen.flowBar, inTheViewLeft: left.flowBar },
      seen.app === 'basic' && seen.flowBar === true && left.flowBar === false,
      `the flow bar in Basic, and none in ${name} before Shift+0`,
    )

    const quietFlow = await flow(page)
    await page.keyboard.press(PLAY_KEY)
    const travelled = new Set()
    let last = quietFlow
    let rises = 0
    const end = Date.now() + 9000
    while (Date.now() < end && (rises < 3 || travelled.size === 0)) {
      await page.waitForTimeout(350)
      const now = await flow(page)
      if (now.emitted > last.emitted) rises++
      for (const edge of now.edges) travelled.add(edge)
      last = now
    }
    ctx.expect(
      `26: from ${name}, ${PLAY_KEY} plays packets in Basic (the counts rise)`,
      { playing: last.playing, emitted: `${quietFlow.emitted} to ${last.emitted}`, wasPlaying: quietFlow.playing, connectorsWithPackets: travelled.size },
      last.playing && last.emitted > quietFlow.emitted && rises >= 2 && travelled.size > 0,
      'playing, and more packets sent at each look',
    )
    for (const edge of travelled) carried.add(edge)
    // "None travels a use or a relation" is held of every connector a packet can travel, not of the few that
    // had one in the seconds watched: the simulation as it plays here runs on no use and no relation (its own
    // flow graph, read while it plays), and no packet was seen on one. The first names the connector at once
    // where the second would have to wait for a packet to get there.
    const apart = (c) => c.reads === 'use' || c.reads === 'relation'
    const runsOn = last.runsOn
    const canCarry = runsOn ? drawn.filter((c) => runsOn.includes(c.edge) && apart(c)) : []
    const astray = drawn.filter((c) => travelled.has(c.edge) && apart(c))
    ctx.expect(
      `26: from ${name}, no packet travels a use or a relation`,
      {
        connectorsTheDataFlowRunsOn: runsOn ? runsOn.length : 'the flow engine does not say what it runs on',
        connectorsWithPackets: travelled.size,
        break: [...canCarry.map((c) => `${c.label}: a ${c.reads} the data flow runs on`), ...astray.map((c) => `${c.label}: a ${c.reads} with a packet on it`)],
      },
      // A use or a relation that packets can travel, or one seen with a packet: failed. Nothing to say it of
      // (no packet seen, or a flow graph that cannot be read or is empty): not tried.
      canCarry.length > 0 || astray.length > 0 ? false : travelled.size === 0 || !runsOn || runsOn.length === 0 ? 'not yet' : true,
      'no use and no relation among the connectors the data flow runs on (the only ones a packet can travel), and none among those seen with a packet',
    )
    if (id === 'build') await ctx.shot('basic-playing')

    await page.keyboard.press('Shift+Digit1')
    await until(page, () => snapshot(page), (s) => s.app === 'factory' && s.view === 'build', 5000)
    await settle(page)
    const home = await snapshot(page)
    ctx.expect(`26: from ${name}, Shift+1 leads back to AI factory, in Build`, { app: home.app, view: home.view }, home.app === 'factory' && home.view === 'build', 'factory, build')
    ctx.expect(
      `26: from ${name}, back in Build the scenario in hand is as it was`,
      { picker: home.picker, id: home.scenarioId },
      left.picker !== '' && home.picker === left.picker && home.scenarioId === left.scenarioId,
      { picker: left.picker, id: left.scenarioId },
    )
    ctx.expect(
      `26: from ${name}, back in Build the what-if on the stage is as it was, and the strip names it as before`,
      { whatIf: home.whatIf, strip: home.whatIfSaid },
      left.whatIf === null || left.whatIfSaid === '' ? 'not yet' : home.whatIf === left.whatIf && home.whatIfSaid === left.whatIfSaid,
      left.whatIf === null ? 'a what-if on the stage before Shift+0 (there was none)' : { whatIf: left.whatIf, strip: left.whatIfSaid },
    )
    ctx.expect(
      `26: from ${name}, back in Build the lead's playhead is as it was`,
      {
        beat: home.beat,
        part: home.part,
        was: left.part === 'lead' ? `step ${left.beat} in ${name} (moving in ${left.motion}), before Shift+0` : `step ${leadBeat} in the last view that played the lead (${name} plays the ${left.part})`,
      },
      (leadBeat ?? 0) > 0 ? home.part === 'lead' && home.beat === leadBeat : 'not yet',
      leadBeat,
    )
    if (home.part === 'lead') leadBeat = home.beat
    // "As they were", in figures: the strip says of the lead what it said, of the record it was, and the playhead
    // stands at the same moment of it.
    if (inBuild) {
      const rested = await runReady(page, 10_000)
      asBefore(ctx, `26: from ${name}, back in Build the strip says of the lead what it said in Build before`, inBuild, rested)
      ctx.expect(
        `26: from ${name}, back in Build the lead's playhead stands where it stood, to the moment`,
        { bar: rested.readout, seconds: rested.time, was: { bar: inBuild.readout, seconds: inBuild.time } },
        inBuild.readout === null || inBuild.engineSays === null ? 'not yet' : rested.readout === inBuild.readout && rested.time === inBuild.time,
        { bar: inBuild.readout, seconds: inBuild.time },
      )
    }
    const stopped = await flow(page)
    ctx.expect(`26: from ${name}, Basic's packets do not play on in AI factory`, stopped.playing, stopped.playing === false, false)
  }

  ctx.expect(
    '26: a card stood on the stage of at least one view before Shift+0 (so that "no stage card" is said of something)',
    cards,
    cards.length > 0 ? true : 'not yet',
    'the scorecard of Simulate, at the least',
  )
  ctx.expect(
    '26: a sign and a tie of what work waits for stood on the stage of at least one view before Shift+0 (so that "no sign and no tie" is said of something)',
    { aSign: signed, aTie: tied },
    signed.length > 0 && tied.length > 0 ? true : 'not yet',
    'the signs and the ties of the load in Bottleneck at its worst moment, at the least',
  )
  const on = (reads) => drawn.filter((c) => carried.has(c.edge) && c.reads === reads).length
  ctx.expect(
    '26: on the reference packets travel hand-offs and calls',
    { connectorsWithPackets: carried.size, handOffs: on('hand-off'), calls: on('call'), uses: on('use'), relations: on('relation') },
    on('hand-off') > 0 && on('call') > 0,
    'packets seen on hand-offs and on calls, over the five visits to Basic',
  )
}

// ───────────────────────────────────────────────────────────────────────────── check 28

/** Arms a watch in the page: every status the run goes through, the moment of Enter, the moment of a new run. */
function watchRun(page) {
  return page.evaluate(() => {
    const { useRun } = window.__app.factory
    window.__walkWatch?.stop()
    const watch = { run: useRun.getState().run, statuses: [useRun.getState().status], enter: null, fresh: null, frames: 0, said: null, gone: null, stop: () => {} }
    const onKey = (e) => {
      if (e.key === 'Enter' && watch.enter === null) watch.enter = performance.now()
    }
    window.addEventListener('keydown', onKey, true)
    const off = useRun.subscribe((s) => {
      if (watch.statuses[watch.statuses.length - 1] !== s.status) watch.statuses.push(s.status)
      if (watch.fresh === null && s.run && s.run !== watch.run && s.status === 'ready') watch.fresh = performance.now()
    })
    // The strip, read in the page itself after the Enter (a look from outside can come late on a busy machine):
    // when it began to say "After your change", and when it stopped.
    const says = () => /^After your change/.test((document.querySelector('[data-testid="run-chip"]')?.textContent ?? '').replace(/\s+/g, ' ').trim())
    const look = setInterval(() => {
      if (watch.enter === null) return
      const now = says()
      if (now && watch.said === null) watch.said = performance.now()
      if (!now && watch.said !== null && watch.gone === null) watch.gone = performance.now()
    }, 40)
    // The frames the page draws between the Enter and the new run: a run is worked out a slice a frame (5.5), so a
    // page that draws three frames a second cannot show half a second, and the log can say that it was so.
    let counting = true
    const frame = () => {
      if (!counting) return
      if (watch.enter !== null && watch.fresh === null) watch.frames++
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    watch.stop = () => {
      off()
      counting = false
      clearInterval(look)
      window.removeEventListener('keydown', onKey, true)
    }
    window.__walkWatch = watch
  })
}

function watched(page) {
  return page.evaluate(() => {
    const watch = window.__walkWatch
    const now = window.__app.factory.useRun.getState()
    return {
      sameRun: !!watch.run && now.run === watch.run,
      statuses: watch.statuses,
      afterEnter: watch.enter !== null && watch.fresh !== null ? Math.round(watch.fresh - watch.enter) : null,
      entered: watch.enter !== null,
      frames: watch.frames,
      // The strip's sentence, in milliseconds after the Enter: from when it was there, and when it was gone.
      saidFrom: watch.enter !== null && watch.said !== null ? Math.round(watch.said - watch.enter) : null,
      saidUntil: watch.enter !== null && watch.gone !== null ? Math.round(watch.gone - watch.enter) : null,
    }
  })
}

/** The shapes of the open diagram the run on the stage worked at, the one the check names first. */
function visited(page, named) {
  return page.evaluate((label) => {
    const a = window.__app
    const doc = a.useDoc.getState().doc
    const run = a.factory.useRun.getState().run
    const flat = (n) => (n.label ?? '').replace(/\s+/g, ' ').trim()
    const worked = Object.values(doc.nodes).filter((n) => (run?.stations[n.id]?.arrived ?? 0) > 0 && (run?.stations[n.id]?.worked ?? 0) > 0)
    worked.sort((p, q) => Number(flat(q) === label) - Number(flat(p) === label))
    return worked.map((n) => ({ id: n.id, label: flat(n) }))
  }, named)
}

/** What of a shape's place a run depends on (4.8): whether work starts there, and the zone it stands in. */
function standing(page, id) {
  return page.evaluate((nodeId) => {
    const a = window.__app
    const doc = a.useDoc.getState().doc
    const graph = a.factory.engine.readFactory(doc)
    const zones = [...graph.zones].filter(([, inside]) => inside.includes(nodeId)).map(([zone]) => zone).sort()
    const called = (zone) => (doc.nodes[zone]?.label ?? '').replace(/\s+/g, ' ').trim() || zone
    // `zones` is compared (the ids); `named` is for a person to read.
    return { entry: graph.entries.includes(nodeId), zones: zones.join(' '), named: zones.map(called).join(', ') || 'none' }
  }, id)
}

/**
 * Where each of these short drags, begun at `from` on the page, would leave a shape, before any is made: the
 * pointer's ray is followed to the shape's layer at both ends of the drag, and the engine reads a copy of the
 * document with the shape standing there. A drag snaps and a hand is not exact, so it is asked at half the
 * way, at the whole of it and at half as far again: `keeps` is true when the shape is in the zones it is in
 * now at all three. `into` names the zones it would be in at the drag's end.
 */
function dragWays(page, id, from, ways) {
  return page.evaluate(
    ([nodeId, start, list]) => {
      const a = window.__app
      const doc = a.useDoc.getState().doc
      const node = doc.nodes[nodeId]
      const root = a.bridge.root
      const rect = root.gl.domElement.getBoundingClientRect()
      const ground = doc.layers.findIndex((l) => l.id === doc.groundLayerId)
      const layer = doc.layers.findIndex((l) => l.id === node.layerId)
      const y = (layer - Math.max(0, ground)) * doc.settings.layerSpacing + (node.lift ?? 0)
      root.camera.updateMatrixWorld()
      const onLayer = (px, py) => {
        const nx = ((px - rect.left) / rect.width) * 2 - 1
        const ny = 1 - ((py - rect.top) / rect.height) * 2
        const near = root.camera.position.clone().set(nx, ny, -1).unproject(root.camera)
        const far = root.camera.position.clone().set(nx, ny, 1).unproject(root.camera)
        const t = (y - near.y) / (far.y - near.y)
        return Number.isFinite(t) ? { x: near.x + (far.x - near.x) * t, z: near.z + (far.z - near.z) * t } : null
      }
      const called = (zone) => (doc.nodes[zone]?.label ?? '').replace(/\s+/g, ' ').trim() || zone
      const zonesAt = (x, z) => {
        const copy = structuredClone(doc)
        copy.nodes[nodeId].position = { ...copy.nodes[nodeId].position, x, z }
        const graph = a.factory.engine.readFactory(copy)
        return [...graph.zones].filter(([, inside]) => inside.includes(nodeId)).map(([zone]) => zone).sort()
      }
      const now = zonesAt(node.position.x, node.position.z).join(' ')
      const begin = onLayer(start.x, start.y)
      return list.map(([dx, dy]) => {
        const end = onLayer(start.x + dx, start.y + dy)
        if (!begin || !end) return { dx, dy, by: null, keeps: false, into: 'not known: the pointer does not meet the layer there' }
        const by = { x: end.x - begin.x, z: end.z - begin.z }
        const at = [0.5, 1, 1.5].map((k) => zonesAt(node.position.x + by.x * k, node.position.z + by.z * k))
        return { dx, dy, by: Math.round(Math.hypot(by.x, by.z)), keeps: at.every((zones) => zones.join(' ') === now), into: at[1].map(called).join(', ') || 'none' }
      })
    },
    [id, from, ways],
  )
}

const takesOf = (page, id) => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId]?.factory?.takes ?? null, id)
const placeOf = (page, id) => page.evaluate((nodeId) => ({ ...window.__app.useDoc.getState().doc.nodes[nodeId].position }), id)

/** An edit that changes nothing of a run makes no run; one that does, says what it did. In each view in turn. */
async function check28(page, ctx) {
  if (!(await begin(page, ctx, 28))) return

  for (const id of ['build', 'story', 'simulate', 'observe', 'bottleneck']) {
    const { name } = view(id)
    // The part this view plays (2.3; T3.1): the lead in Build and Story, the load in Simulate, Observe and Bottleneck.
    const part = partOf(id)
    // The lines of a view by their names, in one place: where the step cannot go on (no run on the stage, no
    // shape under the pointer, no field) the lines it does not reach are written all the same, under the names
    // they have when they are tried, as 'not yet' with what was missing. A walk writes the same lines whatever
    // the app shows.
    const line = {
      beforeAnyEdit: `28: in ${name}, before any edit,`,
      moves: (label) => `28: in ${name}, the drag moves ${label} a little, inside its zone`,
      sameRun: `28: in ${name}, after the drag the run on the stage is the same one (not worked out again)`,
      ready: `28: in ${name}, the run's status never left 'ready' during the drag`,
      asBeforeTheDrag: `28: in ${name}, after the drag the strip says of the run what it said before it`,
      visits: `28: in ${name}, the work visits "${VISITED}"`,
      selects: (label) => `28: in ${name}, a press on ${label} selects it`,
      inARun: '28: in Build, Shift+Q puts the keyboard in the Design tab\'s "In a run"',
      differs: `28: in ${name}, the strip's sentence is what the run before the change and the run after it differ by, as the engine's two records have it`,
      pinnedChange: `28: in ${name}, that sentence is the one pinned for this change ("Takes" of ${VISITED}, ${FIGURES.takes.drawn} as drawn, typed over with ${FIGURES.takes.typed})`,
      afterSeven: `28: in ${name}, seven seconds after the change,`,
      undone: `28: in ${name}, after Mod+Z the run comes to what it came to before the change, to the digit`,
    }
    const clauses = [
      `28: in ${name}, the field "Takes" of a shape the work visits takes the keyboard`,
      `28: in ${name}, after "Takes" changes the run is new within half a second of the Enter`,
      `28: in ${name}, one second after the change the strip begins "After your change"`,
      `28: in ${name}, five seconds after the change the strip still says it`,
      `28: in ${name}, seven seconds after the change the strip no longer says it`,
      `28: in ${name}, Mod+Z takes the change back`,
    ]
    const pins = { run: part === 'lead' ? FIGURES.lead : FIGURES.load, changed: part === 'lead' ? FIGURES.leadChanged : FIGURES.loadChanged }
    /** The drag's five lines, not tried. */
    const noDrag = (why) => {
      for (const clause of [line.moves(REVIEWER), line.sameRun, line.ready]) ctx.expect(clause, why, 'not yet')
      asBefore(ctx, line.asBeforeTheDrag, null, null, why)
    }
    /** The lines that follow the field "Takes" (the new run, the strip, the figures, the undo), not tried. */
    const noChange = async (why) => {
      for (const clause of clauses.slice(1, 5)) ctx.expect(clause, why, 'not yet')
      for (const clause of [line.differs, line.pinnedChange]) ctx.expect(clause, why, 'not yet')
      await figure(page, ctx, line.afterSeven, null, part, pins.changed, true, why)
      for (const clause of [clauses[5], line.undone]) ctx.expect(clause, why, 'not yet')
    }
    /** The same from the press on the shape on: nothing to press on. */
    const noShape = async (why) => {
      ctx.expect(line.selects(VISITED), why, 'not yet')
      if (id === 'build') ctx.expect(line.inARun, why, 'not yet')
      ctx.expect(clauses[0], why, 'not yet')
      await noChange(why)
    }

    const opened = await open(page, id)
    ctx.expect(`28: ${name} is open`, opened.view, opened.view === id, id)
    if (id === 'build') {
      // In Build the first run is made by the key of Play (5.3): play it, faster, and wait for its end.
      await page.keyboard.press(PLAY_KEY)
      for (let i = 0; i < 4; i++) await page.keyboard.press('Period')
      const ended = await until(page, () => snapshot(page), (s) => s.status === 'ready' && s.hasRun && !s.playing, 60_000, 250)
      if (ended.playing) await page.keyboard.press(PLAY_KEY)
    }
    const staged = await runReady(page)
    ctx.expect(`28: in ${name} a run is on the stage`, { status: staged.status, part: staged.part }, staged.status === 'ready' && staged.hasRun, 'ready')
    if (!(staged.status === 'ready' && staged.hasRun)) {
      // Nothing of this view can be tried: every line of it says so.
      const why = `no run on the stage in ${name} (its status: ${staged.status ?? 'none'})`
      await figure(page, ctx, line.beforeAnyEdit, null, part, pins.run, true, why)
      noDrag(why)
      ctx.expect(line.visits, why, 'not yet')
      await noShape(why)
      continue
    }
    // The figures of the run that is on the stage before anything is edited.
    // Read when the strip says the run: the undo that ended the view before is an edit too, and the strip may
    // still be saying what it did.
    await figure(page, ctx, line.beforeAnyEdit, await stripAtRest(page), part, pins.run)

    // A drag of a shape, with the real mouse.
    // Where a shape stands is nothing a run depends on, but for two things (4.8): where work starts is read in
    // the order the sources stand in, and a zone with a budget counts the shapes inside it. So the shape dragged
    // is one no work starts at, and the drag is a short one that leaves it in its zone.
    const tried = await reachable(page, 4, [REVIEWER])
    let shape = null
    for (const one of tried) {
      if (!(await standing(page, one.id)).entry) {
        shape = one
        break
      }
    }
    if (!shape) {
      // Nothing under the pointer's reach as the camera stands: bring Reviewer to the middle of the stage.
      const reviewer = (await shapes(page)).find((s) => s.label === REVIEWER)
      const at = reviewer ? await bring(page, reviewer.id) : null
      if (at) shape = { ...reviewer, at }
    }
    if (!shape) {
      noDrag('the pointer reaches no shape on this stage: no drag could be made')
    } else {
      const was = await placeOf(page, shape.id)
      const stood = await standing(page, shape.id)
      const far = (place) => Math.hypot(place.x - was.x, place.z - was.z)
      // The four ways a short drag can go on the page. On the fitted reference 18 px are some 140 units, more
      // than a shape is wide, and a zone may lie that near (Apps, east of Reviewer): the engine is asked first
      // where each way would leave the shape, and the ways that keep it in its zones are tried first.
      const ways = await dragWays(page, shape.id, shape.at, [[18, 6], [-18, -6], [6, -18], [-6, 18]])
      ways.sort((p, q) => Number(q.keeps) - Number(p.keeps))
      /** Every try, as it went: said in the expectation, so that a drag that fails says where it failed. */
      const tries = []
      let moved = 0
      let stands = stood
      let after = null
      /** The run as it stood right before the last press of a drag. */
      let pressedAt = null
      for (const way of ways.slice(0, 3)) {
        const attempt = { way: `${way.dx}, ${way.dy} px of the page`, foreseen: way.by === null ? way.into : `${way.by} units, into ${way.into === 'none' ? 'no zone' : way.into}` }
        tries.push(attempt)
        // Nothing is selected when the press comes, and the press is made only where the stage says the pointer
        // is over the shape itself (panned into reach when it is not). Round a shape the pointer is on or has
        // just left stand its connection dots, and a press on one pulls a connector out of the shape instead
        // of moving it: after a drag that was taken back the pointer is that near.
        await letGo(page)
        const at = await bring(page, shape.id)
        attempt.pointerOver = await pointerOver(page)
        if (!at) {
          attempt.pressed = false
          attempt.why = `the pointer does not reach ${shape.label} (${(await screenOf(page, shape.id))?.where ?? 'not in this diagram'})`
          continue
        }
        const drawn = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)
        pressedAt = await stripAtRest(page)
        await watchRun(page)
        attempt.gesture = await drag(page, at, { x: at.x + way.dx, y: at.y + way.dy }, 'left', () => page.evaluate(() => window.__app.useUI.getState().gesture ?? 'none'))
        await page.waitForTimeout(1100)
        moved = far(await placeOf(page, shape.id))
        stands = await standing(page, shape.id)
        after = await watched(page)
        attempt.movedBy = Math.round(moved)
        attempt.zonesAfter = stands.named
        attempt.run = after.sameRun && after.statuses.every((s) => s === 'ready') ? 'the same, ready throughout' : `${after.sameRun ? 'the same' : 'another'}, through ${after.statuses.join(', ')}`
        const pulled = (await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)) - drawn
        if (pulled > 0) attempt.connectorsDrawn = pulled
        if (moved > 1 && stands.zones === stood.zones) break
        // It left its zone, or did not move: what the try did is taken back, and the next way is tried.
        if (moved > 1 || pulled > 0) {
          await page.keyboard.press('ControlOrMeta+KeyZ')
          const back = await until(page, () => placeOf(page, shape.id), (place) => far(place) < 0.5, 3000)
          attempt.takenBack = far(back) < 0.5
          moved = far(back)
          stands = await standing(page, shape.id)
        }
        await page.waitForTimeout(600)
        await runReady(page, 10_000)
      }
      const plain = moved > 1 && stands.zones === stood.zones && !stood.entry
      const dragged = await snapshot(page)
      ctx.expect(
        line.moves(shape.label),
        { movedBy: Math.round(moved), zonesBefore: stood.named, zonesAfter: stands.named, workStartsThere: stood.entry, tries },
        // A drag that was made and left the shape where it was, or in another zone, at every try: failed. No
        // press at all, because the pointer never came over the shape: not tried.
        plain ? true : tries.some((attempt) => attempt.pressed !== false) ? false : 'not yet',
        'the shape is somewhere else, in the same zone',
      )
      // What the run did is said of the drag that stayed; with none, of the last one made (and then held to nothing).
      const unmoved = 'no drag moved the shape inside its zone: see the tries of the expectation before'
      ctx.expect(
        line.sameRun,
        after ? { sameRun: after.sameRun, statuses: after.statuses, ...(plain ? {} : { why: unmoved }) } : unmoved,
        plain ? after.sameRun : 'not yet',
        'the same run',
      )
      ctx.expect(
        line.ready,
        after ? (plain ? after.statuses : { statuses: after.statuses, why: unmoved }) : unmoved,
        plain ? after.statuses.every((s) => s === 'ready') : 'not yet',
        ['ready'],
      )
      // The same, in figures: the strip says of the run what it said before the press, and the record is the one it was.
      asBefore(ctx, line.asBeforeTheDrag, pressedAt, dragged, plain && pressedAt ? null : unmoved)
      if (moved > 1) await page.keyboard.press('ControlOrMeta+KeyZ')
      await page.waitForTimeout(500)
      await runReady(page, 10_000)
    }

    // "Takes" of a shape the work visits, changed as a person changes it. Esc first: the shape that was dragged
    // is still selected, and on a low stage (Observe's, over its dock) its toolbar lies over the shape to press.
    await letGo(page)
    const candidates = await visited(page, VISITED)
    ctx.expect(line.visits, candidates.slice(0, 6).map((c) => c.label), candidates[0]?.label === VISITED ? true : 'not yet', VISITED)
    // The shape the check names, panned into reach when a card or the dock lies over it; failing that, the
    // next shape the work visits that the pointer does reach.
    let target = null
    if (candidates.length > 0) {
      const at = await bring(page, candidates[0].id)
      if (at) target = { ...candidates[0], at }
    }
    for (const candidate of target ? [] : candidates.slice(1, 8)) {
      const at = await reaches(page, candidate.id)
      if (at) {
        target = { ...candidate, at }
        const stands = await screenOf(page, candidates[0].id)
        const hovered = await page.evaluate(() => window.__app.useUI.getState().hoveredNodeId ?? null)
        ctx.log(
          `In ${name} the pointer does not reach ${candidates[0].label} (${stands?.where ?? 'not in this diagram'}; the pointer, moved there, is over ${hovered ?? 'no shape'}): ` +
            `"Takes" is changed on ${candidate.label}, which the work visits too.`,
        )
        break
      }
    }
    if (!target) {
      await noShape('the pointer reaches no shape the work visits on this stage')
      continue
    }
    await press(page, target.at)
    const selected = (await snapshot(page)).selection
    ctx.expect(line.selects(target.label), selected, sameList(selected, [target.id]), [target.id])

    let field = null
    if (id === 'build') {
      // Shift+Q is "edit what is here": the Design tab's "In a run". Tab walks its fields to "Takes".
      await page.keyboard.press('Shift+KeyQ')
      await page.waitForTimeout(500)
      let at = await focused(page)
      ctx.expect(line.inARun, at, at.inside === 'inspector', 'the keyboard in the Design tab')
      for (let i = 0; i < 14 && at.inside === 'inspector' && !/^takes\b/i.test(at.name); i++) {
        await page.keyboard.press('Tab')
        at = await focused(page)
      }
      if (/^takes\b/i.test(at.name) && at.field) field = at
    }
    if (!field) {
      // The same field through the Design tab, with the mouse.
      const tab = await page.evaluate(() => {
        const el = [...document.querySelectorAll('[role="tab"], button')].find((b) => (b.textContent ?? '').trim() === 'Design')
        if (!el) return null
        const r = el.getBoundingClientRect()
        return r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
      })
      if (tab) await page.mouse.click(tab.x, tab.y)
      await page.waitForTimeout(400)
      const takes = await designField(page, '^takes\\b')
      if (takes) {
        await page.mouse.click(takes.x, takes.y)
        await page.waitForTimeout(200)
        const at = await focused(page)
        if (/^takes\b/i.test(at.name) && at.field) field = at
      }
    }
    ctx.expect(clauses[0], field ?? (await focused(page)), field ? true : 'not yet', { field: true, name: 'Takes' })
    if (!field) {
      await noChange('no field "Takes" for the selected shape in the Design tab')
      await page.keyboard.press('Escape')
      continue
    }

    const before = await takesOf(page, target.id)
    const typed = /^\s*3\s*h/i.test(field.value) ? '6 h' : FIGURES.takes.typed
    // The pins of this change were read on the shape the check names, as drawn, with this time typed over it.
    const asPinned = target.label === VISITED && field.value.trim() === FIGURES.takes.drawn && typed === FIGURES.takes.typed
    /** The run as it stands right before the change: what "was" must speak of, and what the undo must give back. */
    const asItStood = await runReady(page, 10_000)
    await page.keyboard.press('ControlOrMeta+KeyA')
    await page.keyboard.type(typed)
    await watchRun(page)
    await page.keyboard.press('Enter')
    const entered = Date.now()
    await until(page, () => watched(page), (w) => w.afterEnter !== null, 5000, 50)
    const result = await watched(page)
    const written = await takesOf(page, target.id)
    // Half a second, where a graphics card draws the stage; one second where software does, said in what the
    // step expected (TIMES, at the head of this file, and ./lib/drawn.mjs, which holds the rule for every walk).
    const software = await drawnInSoftware(page)
    const allowed = await allowedFor(page, 500)
    // And the strip's first words have the same half second more there. Measured on 24
    // November on three checkpoints side by side: from the new run to the strip's words the page takes 130 to
    // 180 ms in Observe and Bottleneck where a graphics card draws (the strip 410 to 465 ms after the Enter), and
    // 330 to 480 ms drawn in software on a machine at a load of 40 (680 to 990 ms after the Enter), more when it
    // is busier: three long checks were red by that reading alone, at 1,193 and 1,206 ms, and green when walked
    // again. One second by the letter is held by the same walk drawn on a card.
    const slack = software ? 500 : 0
    ctx.expect(
      clauses[1],
      { msFromEnterToTheNewRun: result.afterEnter, framesDrawnMeanwhile: result.frames, sameRun: result.sameRun, statuses: result.statuses, takes: `${field.value} typed over with ${typed}`, written, drawnInSoftware: software },
      !result.sameRun && result.afterEnter !== null && result.afterEnter <= allowed,
      withinSaid('a new run,', 500, allowed, 'the Enter'),
    )
    // How late the run was: charged to the expectation above, once, and taken out of the three readings of the strip.
    const late = result.afterEnter !== null ? Math.max(0, result.afterEnter - 500) : 0
    if (late > 0 && result.frames < result.afterEnter / 34) {
      ctx.log(
        `In ${name} the page drew ${result.frames} frames in the ${result.afterEnter} ms between the Enter and the new run (one every ${Math.round(result.afterEnter / Math.max(1, result.frames))} ms): ` +
          'the machine was too busy to show half a second. Walk again when it is quiet before holding this against the app.',
      )
    }
    // The strip, read three times after the Enter: at one second (there), at five (still there) and at seven
    // (gone). The page keeps the moments itself (`watchRun`); the looks from here say the words. The first look
    // from here comes when the strip's first words are due (a second, and the half second more in software).
    await page.waitForTimeout(Math.max(0, 1000 + late + slack - (Date.now() - entered)))
    const atOne = await snapshot(page)
    const change = await changeSaid(page)
    await page.waitForTimeout(Math.max(0, 7200 + late - (Date.now() - entered)))
    const atSeven = await snapshot(page)
    const strip = await watched(page)
    await page.evaluate(() => window.__walkWatch?.stop())
    const times = { saidFromMs: strip.saidFrom, saidUntilMs: strip.saidUntil, ...(late > 0 ? { readLaterByMs: late } : {}) }
    // Was it ever said? Only then can it be still there, or gone.
    const ever = strip.saidFrom !== null
    const there = (ms, more = 0) => ever && strip.saidFrom <= ms + late + more && (strip.saidUntil === null || strip.saidUntil > ms + late)
    ctx.expect(
      clauses[2],
      { ...times, chipAtOneSecond: atOne.chip, store: atOne.lastChange, ...(software ? { drawnInSoftware: true } : {}) },
      there(1000, slack),
      software ? 'After your change: …, said at most 1500 ms after the change (the stage is drawn in software; 1000 ms where a graphics card draws it)' : 'After your change: …',
    )
    ctx.expect(clauses[3], { ...times, chipAtOneSecond: atOne.chip }, !ever ? 'not yet' : there(5000), 'After your change: …, still')
    ctx.expect(
      clauses[4],
      { ...times, chipAtSevenSeconds: atSeven.chip },
      !ever ? 'not yet' : strip.saidUntil !== null && strip.saidUntil <= 7000 + late && !/After your change/.test(atSeven.chip ?? ''),
      'the headline of the run again',
    )
    // What the change did, in figures: the strip's sentence is the difference of the two runs as the engine's
    // records have them (the one set aside is the run that stood before the Enter), and it is the pinned one.
    const sentence = /^After your change/.test(atOne.headline) ? atOne.headline : (atOne.chip ?? '')
    ctx.expect(
      line.differs,
      {
        strip: sentence,
        engine: change.engine ?? change.why,
        runBefore: change.was,
        runAfter: change.now,
        theRunSetAsideIsTheOneThatStood: change.beforeTotals !== null && change.beforeTotals === asItStood.totals,
      },
      !ever ? 'not yet' : change.engine !== null && sentence === change.engine && change.beforeTotals === asItStood.totals && change.was === asItStood.engineSays,
      'the difference of the two runs, in the words of the one writer of that sentence (5.4)',
    )
    const pinnedChange = part === 'lead' ? FIGURES.leadChange : FIGURES.loadChange
    ctx.expect(
      line.pinnedChange,
      { strip: sentence, shape: target.label, takes: `${field.value} typed over with ${typed}`, written },
      !asPinned ? 'not yet' : sentence === pinnedChange && written === FIGURES.takes.written,
      pinnedChange,
    )
    await figure(page, ctx, line.afterSeven, atSeven, part, pins.changed, asPinned)

    // Out of the field, then undo: the factory is as it was before the next view.
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
    let undone = await takesOf(page, target.id)
    for (let i = 0; i < 3 && undone !== before; i++) {
      await page.keyboard.press('ControlOrMeta+KeyZ')
      await page.waitForTimeout(400)
      undone = await takesOf(page, target.id)
    }
    ctx.expect(clauses[5], { takes: undone, was: before, written }, written !== before && undone === before, before)
    // The way back, in figures: the run is worked out again and comes to what it came to before the change, to
    // the digit (the strip itself says what the undo did meanwhile, so the engine's record is read).
    const restored = await until(page, () => snapshot(page), (s) => s.status === 'ready' && s.hasRun && s.totals === asItStood.totals, 10_000, 150)
    ctx.expect(
      line.undone,
      { engine: restored.engineSays, was: asItStood.engineSays, comesTo: restored.comesTo, cameTo: asItStood.comesTo, status: restored.status },
      asItStood.totals === null ? 'not yet' : restored.status === 'ready' && restored.totals === asItStood.totals && restored.engineSays === asItStood.engineSays,
      asItStood.engineSays,
    )
  }
}

// ───────────────────────────────────────────────────────────────────────────── check 11, its last clause

/** The rows of the menu that is open, and which of them is lit. */
function menu(page) {
  return page.evaluate(() => {
    const surface = [...document.querySelectorAll('[role="menu"]')].pop()
    if (!surface) return null
    const rows = [...surface.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')]
    const lit = surface.getAttribute('aria-activedescendant')
    return { rows: rows.map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim()), lit: rows.findIndex((r) => r.id === lit) }
  })
}

/**
 * The shapes a story that builds the factory up has on the stage at the playhead, read from the scenario's own
 * steps (6.6: every shape of the open diagram except those a later step brings), beside the set the stage holds.
 * `why` is null when the steps were read; where the page cannot give them (an app without `openScenario`), it
 * says so, and the lines that stand on the steps are 'not yet'.
 */
function partsOfTheStory(page) {
  return page.evaluate(() => {
    const a = window.__app
    const ui = a.useUI.getState()
    const doc = a.useDoc.getState().doc
    const run = a.factory.useRun.getState()
    try {
      const steps = a.factory.openScenario()?.steps ?? []
      const open = doc.openDiagramId ?? null
      const here = new Set()
      const later = new Set()
      steps.forEach((step, index) => {
        for (const ref of Array.isArray(step.shows) ? step.shows : []) if ((ref.diagram ?? null) === open) (index > run.beat ? later : here).add(ref.node)
      })
      const due = Object.keys(doc.nodes).filter((id) => !later.has(id) || here.has(id))
      const shown = ui.shownNodeIds ? [...ui.shownNodeIds] : null
      const name = (id) => (doc.nodes[id]?.label ?? '').replace(/\s+/g, ' ').trim() || id
      return {
        steps: steps.length,
        stops: run.beats,
        beat: run.beat,
        due: due.length,
        missing: shown ? due.filter((id) => !shown.includes(id)).map(name) : null,
        beyond: shown ? shown.filter((id) => !due.includes(id)).map(name) : null,
        why: null,
      }
    } catch (error) {
      return { steps: 0, stops: run.beats ?? null, beat: run.beat ?? null, due: null, missing: null, beyond: null, why: `the scenario's own steps could not be read: ${String(error?.message ?? error).split('\n')[0]}` }
    }
  })
}

/** A switch of view leaves a story's parts behind: the stage is whole in Build, with no bar to say why. */
async function check11(page, ctx) {
  if (!(await begin(page, ctx, 11))) return

  // The picker by its keys: \ opens it, the arrows go to the row, Enter takes it in hand.
  await page.keyboard.press('Backslash')
  await page.waitForTimeout(400)
  const list = await menu(page)
  const row = list ? list.rows.findIndex((r) => r.startsWith(TOUR)) : -1
  ctx.expect(`11: \\ opens the scenario picker, and "${TOUR}" is in its list`, list ? list.rows : 'no menu opened', row >= 0 ? true : 'not yet', TOUR)
  if (row >= 0) {
    for (let i = 0; i <= list.rows.length + 1; i++) {
      const now = await menu(page)
      if (!now || now.lit === row) break
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(60)
    }
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
  } else {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }
  const picked = await snapshot(page)
  const inHand = picked.picker === TOUR
  ctx.expect(`11: "${TOUR}" is in hand`, picked.picker, inHand ? true : 'not yet', TOUR)

  await open(page, 'story')
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Quote')
    await page.waitForTimeout(800)
  }
  await settle(page, 300)
  // The parts of a step arrive one after the other: the look waits for the last of them, four seconds at most.
  const telling = await until(page, () => snapshot(page), (s) => s.shown !== null && s.drawn === s.shown, 4000)
  const held = telling.shown !== null && telling.shown < telling.shapes && telling.shownBy === 'story'
  ctx.expect(
    "11: in Story, at step 3, fewer shapes are on the stage than the document has, and the story holds the set",
    { shown: telling.shown, of: telling.shapes, shownBy: telling.shownBy, beat: telling.beat, view: telling.view },
    !inHand ? 'not yet' : telling.view === 'story' && held,
    `fewer than ${telling.shapes} shapes, shown by the story`,
  )
  ctx.expect(
    '11: in Story, at step 3, the scene draws the shapes the story shows and no others',
    { drawn: telling.drawn, shown: telling.shown, of: telling.shapes },
    !inHand || !held ? 'not yet' : telling.drawn === telling.shown,
    `${telling.shown} shapes drawn`,
  )
  ctx.expect('11: in Story there is no "show only" bar', telling.showOnlyBar, !inHand ? 'not yet' : telling.showOnlyBar === false, 'no bar')
  // The figures. In a tour every step is a stop of its own, so the playhead's beat is the step's place in the scenario.
  const parts = await partsOfTheStory(page)
  // Two lines stand on the scenario's own steps: where the page cannot give them, both are 'not yet' and say why.
  const stepByStep = parts.why === null && parts.steps > 0 && parts.stops === parts.steps
  ctx.expect(
    "11: at step 3 the stage holds exactly the shapes the scenario's own steps bring up to there (6.6)",
    parts.why !== null
      ? { onTheStage: telling.shown, why: parts.why }
      : { onTheStage: telling.shown, theStepsBring: parts.due, missing: parts.missing, beyond: parts.beyond, step: parts.beat + 1, steps: parts.steps, stops: parts.stops },
    !inHand || !held || !stepByStep ? 'not yet' : parts.beat === 2 && parts.due === telling.shown && parts.missing.length === 0 && parts.beyond.length === 0,
    'the same shapes, none missing and none beyond them',
  )
  ctx.expect(
    '11: that is the pinned figure of the reference: 16 of its 51 shapes at step 3',
    { shown: telling.shown, of: telling.shapes },
    !inHand ? 'not yet' : telling.shown === FIGURES.shownAtStepThree && telling.shapes === FIGURES.shapes,
    { shown: FIGURES.shownAtStepThree, of: FIGURES.shapes },
  )
  ctx.expect(
    '11: in Story the strip says the tour, with the number of its steps, as pinned',
    parts.why !== null ? { strip: telling.headline, why: parts.why } : { strip: telling.headline, steps: parts.steps },
    !inHand || parts.why !== null ? 'not yet' : telling.headline === `A tour in ${parts.steps} steps: nothing travels` && telling.headline === FIGURES.tour,
    FIGURES.tour,
  )
  await ctx.shot('story-step-3')

  await open(page, 'build')
  // The parts come back at once; a look is given three seconds all the same.
  const build = await until(page, () => snapshot(page), (s) => s.view === 'build' && s.drawn === s.shapes && s.leaving === 0, 3000)
  ctx.expect(
    '11: Shift+1 at step 3: the whole platform is back, in Build',
    { view: build.view, shown: build.shown, shownBy: build.shownBy, of: build.shapes },
    !inHand || !held ? 'not yet' : build.view === 'build' && build.shown === null && build.shownBy === null,
    'everything shown',
  )
  ctx.expect(
    '11: in Build the scene draws every shape of the platform, and none is on its way out',
    { drawn: build.drawn, of: build.shapes, leaving: build.leaving },
    !inHand || !held ? 'not yet' : build.drawn === build.shapes && build.leaving === 0,
    `${build.shapes} shapes drawn`,
  )
  ctx.expect('11: in Build there is no "show only" bar', build.showOnlyBar, !inHand || !held ? 'not yet' : build.showOnlyBar === false, 'no bar')
  ctx.expect('11: in Build the strip says the same of the tour, to the figure, as pinned', build.headline, !inHand ? 'not yet' : build.headline === telling.headline && build.headline === FIGURES.tour, FIGURES.tour)
}

// ───────────────────────────────────────────────────────────────────────────── the steps

/** The steps scripts/walk-factory.mjs appends to check 1's: `{ name, check, run(page, ctx) }`. */
export const viewSteps = [
  { name: '27-one-selection-one-camera-one-scenario-one-what-if', check: 27, run: check27 },
  { name: '26-basic-and-back', check: 26, run: check26 },
  { name: '28-what-an-edit-does-to-a-run', check: 28, run: check28 },
  { name: '11-a-switch-leaves-a-storys-parts-behind', check: 11, run: check11 },
]

// ───────────────────────────────────────────────────────────────────────────── the runner

async function main() {
  const { chromium } = await import('@playwright/test')
  const { CHROMIUM_ARGS, keepFlagsOff, startApp } = await import('./lib/harness.mjs')

  const args = process.argv.slice(2)
  let out = 'tmp/walk-views'
  let themes = ['dark', 'light']
  let only = null
  /** An app that is already up (`--url http://127.0.0.1:5173/`), instead of a private one. */
  let at = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = args[++i]
    else if (args[i] === '--theme') themes = [args[++i]]
    else if (args[i] === '--only') only = args[++i].split(',').map((word) => word.trim().toLowerCase()).filter(Boolean)
    else if (args[i] === '--url') at = args[++i]
  }
  // A step is asked for by the number of its check, by its whole name or by its first word, as in scripts/walk-factory.mjs.
  const steps = only ? viewSteps.filter((s) => only.includes(String(s.check)) || only.includes(s.name) || only.includes(s.name.split('-')[0])) : viewSteps
  if (steps.length === 0) {
    console.error(`No step is named ${only.join(' or ')}: the steps are ${viewSteps.map((s) => s.name).join(', ')}.`)
    process.exit(2)
  }

  // A browser is a turn on a machine that many share (./lib/slots.mjs); with nobody else at work this answers at once.
  const { takeSlot } = await import('./lib/slots.mjs')
  const release = await takeSlot('browser', variableValue(process.env, 'AGENT') ?? 'walk-views')
  let app = null
  let browser = null
  const log = []
  const mark = { pass: '✓', fail: '✗', 'not yet': '…' }
  try {
    app = at ? { url: at.endsWith('/') ? at : `${at}/`, close: async () => {} } : await startApp()
    browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
    for (const theme of themes) {
      fs.mkdirSync(path.join(out, theme), { recursive: true })
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
      await keepFlagsOff(context)
      const page = await context.newPage()
      let errors = []
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.split('\n')[0]}`))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console.error: ${m.text().split('\n')[0]}`)
      })
      await page.goto(`${app.url}?sample=${SAMPLE}&scenario=${encodeURIComponent(SCENARIO)}&theme=${theme}`, { timeout: BOOT })

      for (const [index, step] of steps.entries()) {
        errors = []
        const entry = { theme, step: step.name, check: step.check, expectations: [], notes: [], pageErrors: errors, pictures: [] }
        const nn = String(index + 1).padStart(2, '0')
        // <out>/<theme>/<nn>-<step>[-<label>].png, as scripts/walk-factory.mjs names its own.
        const shot = async (label) => {
          const file = path.join(out, theme, `${nn}-${step.name}${label ? `-${label}` : ''}.png`)
          const taken = await page.screenshot({ path: file }).then(() => true, (e) => entry.notes.push(`No picture ${label ?? ''}: ${String(e).split('\n')[0]}`) && false)
          if (taken) entry.pictures.push(file)
          return taken ? file : null
        }
        const ctx = {
          theme,
          expect(clause, seen, ok, expected = null) {
            entry.expectations.push({ expectation: clause, result: ok === true ? 'pass' : ok === 'not yet' ? 'not yet' : 'fail', expected, seen })
            return ok === true
          },
          shot,
          log: (text) => entry.notes.push(text),
        }
        try {
          await step.run(page, ctx)
        } catch (e) {
          // A step never ends the walk: what stopped it is one more thing that was seen.
          ctx.expect(`${step.check}: the step runs to its end`, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '), false, 'no exception')
        }
        await shot()
        // Each error once, with how often it came: one that comes every frame would fill the file.
        const times = new Map()
        for (const error of errors) times.set(error, (times.get(error) ?? 0) + 1)
        entry.pageErrors = [...times].slice(0, 12).map(([error, n]) => (n > 1 ? `${error} (${n} times)` : error))
        log.push(entry)
        const count = (result) => entry.expectations.filter((e) => e.result === result).length
        console.log(
          `${count('fail') ? '✗' : count('not yet') ? '…' : '✓'} ${theme} ${step.name}: ${count('pass')} pass, ${count('fail')} fail, ${count('not yet')} not yet` +
            (entry.pageErrors.length ? `, ${entry.pageErrors.length} page errors` : ''),
        )
        for (const e of entry.expectations) {
          if (e.result !== 'pass') console.log(`    ${mark[e.result]} ${e.expectation}\n        seen: ${JSON.stringify(e.seen)}${e.expected === null ? '' : `\n        expected: ${JSON.stringify(e.expected)}`}`)
        }
        for (const note of entry.notes) console.log(`    · ${note}`)
        for (const error of entry.pageErrors.slice(0, 3)) console.log(`    ! ${error}`)
      }
      await context.close()
    }
  } finally {
    await browser?.close()
    await app?.close()
    release()
  }

  const all = log.flatMap((entry) => entry.expectations)
  const total = (result) => all.filter((e) => e.result === result).length
  const pageErrors = log.reduce((n, entry) => n + entry.pageErrors.length, 0)
  fs.writeFileSync(
    path.join(out, 'views.json'),
    // `figures`: the pins the steps held what they saw against (the table at the head of this file).
    JSON.stringify({ at: new Date().toISOString(), viewport: [1280, 720], themes, pass: total('pass'), fail: total('fail'), notYet: total('not yet'), pageErrors, figures: FIGURES, steps: log }, null, 2),
  )
  console.log(`\n${total('pass')} pass, ${total('fail')} fail, ${total('not yet')} not yet, ${pageErrors} page errors; ${path.join(out, 'views.json')}`)
  process.exit(total('fail') + total('not yet') + pageErrors === 0 ? 0 : 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main()
