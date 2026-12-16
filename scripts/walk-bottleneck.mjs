#!/usr/bin/env node
// The walk of the view Bottleneck: acceptance check 1 of the chapter "What work waits for, and the view
// Bottleneck" (its T12), done by keyboard alone at 1280 x 720 on "Review becomes the bottleneck" and, for its
// last step, on the reference. A picture of every step is saved.
//
//   node scripts/walk-bottleneck.mjs                 both themes, pictures and walk.json → tmp/walk-bottleneck/
//   node scripts/walk-bottleneck.mjs --theme light   one theme
//   node scripts/walk-bottleneck.mjs --only a,b      as far as its step (b); only (a) and (b) are reported
//   node scripts/walk-bottleneck.mjs --out tmp/w2    another folder
//
// Exits 1 unless every expectation passed. `bottleneckWalk()` is what scripts/walk-factory.mjs runs after the
// steps of section 16 (`--only bottleneck` there walks these alone; `e2e/factory-walk.spec.ts` does so under
// `npm run e2e`). A step has the shape that file's head describes: `{ name, run(page, ctx) }` with
// `ctx = { theme, expect, shot, log }`; it never throws on a missing part and every wait in it has a limit.
//
// THE STEPS are the check's (a) to (i), one sequence in one browser that has never run the app: each starts
// where the one before ended. They are read as follows:
//   (b)  "F6, then Tab to the strip's button": on the stage Tab selects the next shape, as in
//        Basic, so the keyboard goes to the window's bars with F6 first.
//   (e)  Y is pressed only where the dock is closed: the dock "Tried" opens by itself
//        with the first try, and Y is "Show or hide the panel under the drawing".
//   (f)  the line of the five stands behind "More" where the card is short by itself: the step
//        unfolds the card from the palette ("Fold or unfold the card") before it reads that line.
//   (g)  the four keys as written, Shift+3, Shift+Y, Shift+1 and the key of Play, and no Esc among them: the
//        shape Shift+Y selected in Simulate is still selected when the lead plays in Build. (The chapter wrote
//        P for the key of Play; every step presses the app's own word for it, PLAY_KEY.)
//   (i)  what a sign says is settled, word for word: the step holds which
//        shapes carry which sign and their words: "waits" and how long on Lead agent, "in line" on Inbox,
//        "closed · holds up 1" on Reviewer; at the end "waited" and the same length, and "closed · " and how long.
// "Opens the example" and "opens the reference" are an address of the app (`?sample=…`, with the scenario for
// (i)); everything after it is the keyboard, as the physical keys of a US keyboard.
//
// THE FIGURES. "Sums and times are whatever the engine gives" (T12): no figure of a run is written down here.
// "was 108" is held to what the session's own row "No what-if" says was done; a row of the dock to the trail;
// the verdict to Simulate's own writer on the record that is on the stage (`factory.simulate.verdictText` of
// `verdict`: Bottleneck's card says in one line what Simulate's card says in two, and (g) reads that card too);
// whose Simulate's first "Try" is, to Simulate's own list (`thingsToTry`: the shape its change is made at).
//
// THE SIGNS are read as the scene reads them, `window.__app.factory.waits.signs()`, on every frame drawn
// while a scenario plays: which shape carries which sign, which one is the bottleneck's (`pace`: the larger
// size and the second rim are drawn from it) and which one beats (`beat` leaving 1); and in (b) that the scene
// itself holds a disc for each (`wait:<shape>`), and "the larger" by measure: the side of each disc's plate in
// pixels of the stage on every frame it is shown. The second rim is paint inside that plate and is not measured.
// Whether a person can read them is judged on the pictures by somebody who was told nothing (T11), never here.
//
// TIMES. (d) holds one: the what-if's name in the strip within half a second of Shift+Z, measured in the page
// from the key to the strip's own words. The bound stays as the chapter has it where a graphics card draws the
// stage; where software does, the step allows it twice and says so (./lib/drawn.mjs holds that rule for every
// walk). The machine's load at that moment is written beside it, since a bound of time is judged on a quiet
// machine.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { variableValue } from '../src/api/variables.mjs'
import { PLAY_KEY } from '../src/factory/words/playKey.ts'
import { allowedFor, withinSaid } from './lib/drawn.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const bootAsked = Number(variableValue(process.env, 'BOOT_TIMEOUT'))
/** How long a fresh app may take to come up (scripts/lib/harness.mjs has the same rule). */
const BOOT_TIMEOUT = bootAsked > 0 ? bootAsked : 120_000

/* ------------------------------------------------------------------ the names of T12, check 1 */

const EXAMPLE_ID = 'review-bottleneck'
const EXAMPLE = 'Review becomes the bottleneck'
const REFERENCE_ID = 'agent-platform-2027'
const APPROVAL = 'An approval that waits over a weekend'
const BOTTLENECK = 'Reviewers'
const SECOND_LINE = 'Coding agents'
const FIRST_TRY = 'Open when work is waiting'
const NEXT_IN_HAND = 'Cover the closed hours'
const NOTHING_HELD = 'Nothing held this piece of work up.'
const STREAM_BUTTON = 'Play all the work from the start'
const VIEW_TABS = ['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck']
/** The three shapes of the case that was reported, and what each does there (check 3). */
const ASKS = 'Lead agent'
const ASK_STANDS = 'Inbox'
const HOLDS = 'Reviewer'
/** What two of the three signs say there, word for word. */
const IN_LINE = 'in line'
const HOLDS_ONE = 'closed · holds up 1'

/* ------------------------------------------------------------------------------ small helpers */

const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const pause = (page, ms) => page.waitForTimeout(ms)
const some = (list, most = 6) => (list.length <= most ? list.join(', ') : `${list.slice(0, most).join(', ')} and ${list.length - most} more`)
const quoted = (text) => (text === null || text === undefined || text === '' ? 'nothing' : `"${text}"`)

/** The machine's load as the system says it ("47.7"), for a line that holds a time; null where it cannot be read. */
function loadNow() {
  try {
    return fs.readFileSync('/proc/loadavg', 'utf8').split(' ')[0]
  } catch {
    return null
  }
}
const underLoad = () => {
  const load = loadNow()
  return load === null ? '' : ` (the machine's load: ${load})`
}

/** Asks again until the answer is true of `test`, or the limit is reached: then the last answer, whatever it is. */
async function until(page, ask, test, { limit = 10_000, every = 150 } = {}) {
  const end = Date.now() + limit
  let last = await ask()
  while (!test(last) && Date.now() < end) {
    await pause(page, every)
    last = await ask()
  }
  return last
}

/** Lets the page draw so many frames (a page that draws none is not waited for), then waits a moment. */
async function settle(page, ms = 250, count = 2) {
  try {
    await page.evaluate(
      (wanted) =>
        new Promise((done) => {
          let left = wanted
          const tick = () => (--left <= 0 ? done(null) : requestAnimationFrame(tick))
          requestAnimationFrame(tick)
          setTimeout(() => done(null), 3000)
        }),
      count,
    )
  } catch {
    // A page that is navigating draws no frame of the app: the wait below is all there is.
  }
  await pause(page, ms)
}

/** Presses one physical key (or chord) and lets the page settle. */
async function press(page, key, ms = 300) {
  await page.keyboard.press(key)
  await settle(page, ms)
}

/**
 * Everything these steps read of the page, in one go. It runs in the page and writes nothing: the page's own
 * words first (the strip, the tabs, the card, the tab "Bottleneck", the dock, the legend, the status bar), and
 * the stores for what is written nowhere. Null while the app is not up.
 */
function readPage(tabNames) {
  const app = window.__app
  const factory = app?.factory
  if (!app || !factory?.useRun || !factory.stage || !factory.engine || typeof factory.factoryGraph !== 'function') return null
  const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
  const words = (el) => (el ? flat(el.innerText ?? el.textContent) : null)
  const lines = (el) =>
    el
      ? String(el.innerText ?? el.textContent ?? '')
          .split('\n')
          .map(flat)
          .filter((line) => line !== '')
      : []
  const shown = (el) => {
    if (!el) return false
    const box = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
  }
  const byTest = (id) => document.querySelector(`[data-testid="${id}"]`)
  const all = (id, root = document) => [...root.querySelectorAll(`[data-testid="${id}"]`)]
  const ui = app.useUI.getState()
  const docState = app.useDoc.getState()
  const doc = docState.doc
  const run = factory.useRun.getState()
  const graph = factory.factoryGraph()
  const scenario = typeof factory.openScenario === 'function' ? factory.openScenario() : null
  const label = (id) => (id === null || id === undefined ? null : flat(doc.nodes[graph.stations.get(id)?.nodeId ?? id]?.label ?? graph.stations.get(id)?.label ?? id))
  const said = (name, value) => (typeof factory.words?.[name] === 'function' && value !== null && value !== undefined ? factory.words[name](value) : null)

  // The tabs of the views, in the strip (the side panel has a tab named "Bottleneck" too: T3.4).
  const tabs = [...(document.querySelector('[role="tablist"][aria-label="Views"]') ?? document.querySelector('.factory-tabs') ?? document).querySelectorAll('[role="tab"]')].filter((el) => tabNames.includes(flat(el.textContent)))
  const card = byTest('bottleneck-card')
  const part = (name) => (card ? [...card.querySelectorAll(`[data-part="${name}"]`)] : [])
  const simulate = byTest('stage-card')
  const dock = byTest('bottleneck-dock')
  const before = byTest('bottleneck-before')
  const panel = byTest('bottleneck-panel')
  const ground = byTest('bottleneck-ground')
  const legend = byTest('legend')
  const active = document.activeElement

  // Simulate's verdict of the record on the stage, by Simulate's own writer: what its card says of this run.
  let verdict = null
  try {
    if (run.run && typeof factory.simulate?.verdict === 'function') {
      const answer = factory.simulate.verdict(run.run, graph, factory.engine.readRun(run.run, graph), null)
      // In one line, as Simulate's own writer joins the two (`verdictText`): what Bottleneck's card says first.
      const text = typeof factory.simulate.verdictText === 'function' ? flat(factory.simulate.verdictText(answer)) : null
      verdict = { kind: answer.kind, say: flat(answer.say), more: answer.more === undefined ? null : flat(answer.more), text, at: label(answer.at ?? null) }
    }
  } catch {
    verdict = null
  }
  // The shape Simulate says to change for this run (10.3): what its Shift+Y selects.
  let toChange = null
  try {
    if (run.run && typeof factory.simulate?.shapeToChange === 'function') toChange = label(factory.simulate.shapeToChange(run.run, graph, factory.engine.readRun(run.run, graph)))
  } catch {
    toChange = null
  }
  // Simulate's first thing to try for this run, by Simulate's own list (10.5; T4.4): its button's words, the line
  // above it, and the shapes its change is made at. Asked in Simulate only, where the card shows it.
  let firstTry = null
  try {
    if (ui.factoryView === 'simulate' && run.run && typeof factory.simulate?.thingsToTry === 'function') {
      const staged = run.whatIf ? ((scenario?.whatIfs ?? []).find((one) => one.id === run.whatIf) ?? null) : null
      const first = factory.simulate.thingsToTry(run.run, graph, { scenario, whatIf: staged }, factory.engine.readRun(run.run, graph))[0]
      if (first) {
        const at = first.changes.map((change) => ('node' in change.target ? label(change.target.node) : 'concept' in change.target ? `every ${change.target.concept}` : 'a connector'))
        firstTry = { label: flat(first.label), above: first.above === undefined ? null : flat(first.above), at: [...new Set(at)] }
      }
    }
  } catch {
    firstTry = null
  }
  let signs = []
  try {
    signs = factory.waits.signs().map((sign) => ({ at: label(sign.at), sign: sign.sign, cause: sign.cause, line: sign.line, keeps: sign.keeps, past: sign.past, pace: sign.pace, text: sign.text }))
  } catch {
    signs = []
  }
  let legendSays = null
  try {
    legendSays = typeof factory.stage.stageWaits === 'function' ? (factory.stage.stageWaits().says ?? null) : null
  } catch {
    legendSays = null
  }
  const constraint = run.constraint ?? null
  const tried = (run.tried ?? []).map((row) => ({ name: flat(row.name), done: row.summary?.totals?.done ?? null, doneSaid: said('formatCount', row.summary?.totals?.done ?? null) }))

  return {
    app: ui.appMode,
    view: ui.factoryView,
    theme: document.documentElement.dataset.theme ?? ui.theme ?? null,
    dialog: ui.dialog ?? null,
    document: flat(doc.name),
    welcome: !!byTest('factory-welcome'),
    tabs: tabs.map((el) => {
      // The line under the chosen tab is drawn by its `::after` (src/styles/kit.css): there, two pixels high, in a colour.
      const under = getComputedStyle(el, '::after')
      return { name: flat(el.textContent), selected: el.getAttribute('aria-selected') === 'true', underlined: under.content !== 'none' && parseFloat(under.height) >= 1 && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(under.backgroundColor) }
    }),
    selected: ui.selection.nodeIds.map((id) => flat(doc.nodes[id]?.label ?? id)),
    hint: words(document.querySelector('.chrome-status__hint')),
    toasts: (ui.toasts ?? []).map((toast) => flat(toast.message)),
    focus: !active || active === document.body ? 'the stage' : flat(`${active.tagName.toLowerCase()} ${active.getAttribute('data-testid') ?? active.getAttribute('aria-label') ?? (active.textContent ?? '').slice(0, 40)}`),
    focusTest: active?.getAttribute?.('data-testid') ?? null,
    undo: Array.isArray(docState.past) ? docState.past.length : null,
    scenario: scenario
      ? {
          name: flat(scenario.name),
          whatIfs: (scenario.whatIfs ?? []).map((one) => flat(one.name)),
          own: (scenario.changes ?? []).length,
          // The scenario as the file holds it, for "as it was".
          text: JSON.stringify(scenario),
        }
      : null,
    run: {
      has: !!run.run,
      part: run.part,
      of: run.run?.part ?? null,
      status: run.status,
      playing: run.playing,
      time: run.time,
      started: run.run?.started ?? null,
      ended: run.run?.ended ?? null,
      beat: run.beat,
      beats: run.beats,
      whatIf: run.whatIf ?? null,
      whatIfName: run.whatIf ? (flat((scenario?.whatIfs ?? []).find((one) => one.id === run.whatIf)?.name) || null) : null,
      spotlight: run.spotlight ? run.spotlight.nodes.map(label) : null,
    },
    constraint: constraint ? { none: constraint.none ?? null, at: label(constraint.at ?? null), kind: constraint.kind ?? null, moment: constraint.moment ?? null } : null,
    tried,
    plates: run.callouts.map((plate) => ({ owner: plate.owner ?? null, title: plate.title ?? null, text: flat(plate.text), at: 'node' in plate.at ? label(plate.at.node) : null })),
    signs,
    strip: {
      headline: words(byTest('run-chip-headline')),
      chip: words(byTest('run-chip')),
      before: words(byTest('run-chip-before')),
      waits: words(byTest('run-chip-waits')),
      stream: words(byTest('run-chip-stream')),
    },
    legend: legend
      ? { title: lines(legend)[0] ?? '', block: !!byTest('legend-waits') && shown(byTest('legend-waits')), on: byTest('legend-waits')?.hasAttribute('data-on') ?? false, says: words(byTest('legend-waits-says')), stage: legendSays, height: Math.round(legend.getBoundingClientRect().height) }
      : null,
    card: card
      ? {
          form: card.getAttribute('data-form'),
          low: card.getAttribute('data-low') === 'true',
          state: card.getAttribute('data-state'),
          busy: card.getAttribute('aria-busy') === 'true',
          verdict: part('verdict').flatMap(lines),
          bottleneck: part('bottleneck').flatMap((el) => [...el.querySelectorAll('p')].map(words)),
          five: words(card.querySelector('.bn-card-of')),
          at: card.querySelector('.bn-card-number[aria-current="step"]')?.getAttribute('data-of') ?? null,
          hand: words(card.querySelector('.bn-card-handname')),
          rows: [...card.querySelectorAll('[data-row]')].map((row) => ({ id: row.getAttribute('data-row'), text: words(row), better: row.querySelector('.bn-card-mark')?.getAttribute('data-better') ?? null, went: row.querySelector('.bn-card-mark')?.getAttribute('data-went') ?? null })),
          noLoad: part('noLoad').map(words),
          text: words(card),
        }
      : null,
    simulate:
      simulate && shown(simulate)
        ? {
            verdict: lines(simulate.querySelector('[data-part="verdict"]')),
            above: [...simulate.querySelectorAll('[data-part="tries"] .sim-card-above')].map(words),
            tries: [...simulate.querySelectorAll('[data-part="tries"] .sim-card-try')].map(words),
            // The first thing under "tries": the line above the first button, when it has one.
            firstIsLine: simulate.querySelector('[data-part="tries"]')?.firstElementChild?.classList.contains('sim-card-above') ?? false,
            rows: [...simulate.querySelectorAll('[data-row]')].map((row) => ({ label: words(row.querySelector('dt')) ?? '', text: words(row) ?? '' })),
          }
        : null,
    dock: {
      open: !!ui.dock?.bottleneck?.open,
      there: !!dock && shown(dock),
      rows: dock ? all('bottleneck-tried-row', dock).map((row) => ({ text: words(row), muted: row.classList.contains('is-muted'), staged: row.classList.contains('is-staged'), before: !!before && before.contains(row) })) : [],
      before: before ? (lines(before)[0] ?? '') : null,
    },
    panel: panel && shown(panel) ? { text: words(panel).slice(0, 400), ground: words(ground?.closest('section') ?? ground?.parentElement ?? null), groundRows: ground ? [...ground.children].map(words) : [], drops: ground ? ground.querySelectorAll('button').length : 0, five: words(byTest('bottleneck-five')) } : null,
    toChange,
    firstTry,
    simulateVerdict: verdict,
  }
}

async function see(page) {
  try {
    return await page.evaluate(`(${readPage.toString()})(${JSON.stringify(VIEW_TABS)})`)
  } catch {
    return null
  }
}

/**
 * Starts watching the stage on every frame drawn (reads only): the signs as the scene reads them, each shape's
 * frames, on how many its sign was the bottleneck's and on how many its beat had left 1; every change of what
 * the stage shows of waiting (the signs, the ties along the connectors, the status bar's sentence); and where
 * the playhead stood when a run of the load was first seen playing.
 */
function startWatching() {
  const app = window.__app
  const factory = app.factory
  const kept = (window.__walkBottleneck ??= {})
  kept.stop?.()
  const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
  const seen = { frames: 0, withSigns: 0, shapes: {}, moments: [], firstLoad: null, most: 0 }
  let on = true
  let last = ''
  const look = () => {
    if (!on) return
    try {
      const doc = app.useDoc.getState().doc
      const run = factory.useRun.getState()
      const graph = factory.factoryGraph()
      const label = (id) => flat(doc.nodes[graph.stations.get(id)?.nodeId ?? id]?.label ?? graph.stations.get(id)?.label ?? id)
      const signs = factory.waits.signs()
      seen.frames++
      if (signs.length > 0) seen.withSigns++
      seen.most = Math.max(seen.most, signs.length)
      if (seen.firstLoad === null && run.run && run.run.part === 'load' && run.playing) seen.firstLoad = { time: run.time, started: run.run.started ?? 0, ended: run.run.ended ?? null }
      const now = []
      for (const sign of signs) {
        const name = label(sign.at)
        const row = (seen.shapes[name] ??= { frames: 0, sign: [], causes: [], pace: 0, beating: 0, least: 1, past: 0, texts: [], drawn: 0, shown: 0, smallest: null, largest: null })
        row.frames++
        // And in the scene itself: the disc it holds for this shape's sign (`wait:<shape>`), shown.
        const disc = app.bridge.root?.scene?.getObjectByName(`wait:${sign.at}`)
        if (disc && disc.visible) row.drawn++
        // Measured: the side of that disc's plate in pixels of the stage, the number the graphics card draws it
        // by, on every frame it is laid out and shown (a plate is nowhere, at no opacity, until it is laid out).
        const plate = disc && disc.visible ? disc.material?.uniforms : null
        const side = plate && plate.opacity?.value > 0.5 && typeof plate.size?.value?.x === 'number' ? plate.size.value.x : null
        if (side !== null) {
          row.shown++
          row.smallest = row.smallest === null ? side : Math.min(row.smallest, side)
          row.largest = row.largest === null ? side : Math.max(row.largest, side)
        }
        if (!row.sign.includes(sign.sign)) row.sign.push(sign.sign)
        if (!row.causes.includes(sign.cause)) row.causes.push(sign.cause)
        if (sign.pace) row.pace++
        if (sign.beat < 1) row.beating++
        if (sign.beat < row.least) row.least = sign.beat
        if (sign.past) row.past++
        if (sign.text && !row.texts.includes(sign.text) && row.texts.length < 8) row.texts.push(sign.text)
        now.push({ at: name, sign: sign.sign, cause: sign.cause, line: sign.line, keeps: sign.keeps, past: sign.past, pace: sign.pace, text: sign.text })
      }
      const hint = flat(document.querySelector('.chrome-status__hint')?.textContent)
      const key = JSON.stringify([now, hint, run.beat, run.playing])
      if (key !== last && seen.moments.length < 160) {
        last = key
        // The ties along the connectors at this frame: which two shapes each joins, which way its dashes travel
        // and how it ends.
        const ties = []
        for (const edge of Object.values(doc.edges)) {
          const tie = factory.stage.connectorLook(edge.id).tie
          if (tie) ties.push({ from: label(edge.source.nodeId), to: label(edge.target.nodeId), toward: tie.toward, end: tie.end })
        }
        let loose = 0
        try {
          loose = typeof factory.stage.stageTies === 'function' ? factory.stage.stageTies().length : 0
        } catch {
          loose = 0
        }
        seen.moments.push({ beat: run.beat, time: Math.round(run.time), playing: run.playing, signs: now, ties, loose, hint })
      }
    } catch (error) {
      seen.error = String(error?.message ?? error).slice(0, 160)
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
  kept.stop = () => {
    on = false
  }
  kept.seen = seen
  return true
}

function stopWatching() {
  const kept = window.__walkBottleneck
  kept?.stop?.()
  return kept?.seen ?? null
}

/**
 * Arms a stopwatch in the page for (d): the moment Shift+Z goes down, the moment the store has a what-if on
 * the stage, and the moment the strip itself says "What if: …". Reads only.
 */
function armStopwatch() {
  const kept = (window.__walkBottleneck ??= {})
  kept.disarm?.()
  const factory = window.__app.factory
  const clock = { key: null, store: null, strip: null }
  const onKey = (event) => {
    if (clock.key === null && event.code === 'KeyZ' && event.shiftKey) clock.key = performance.now()
  }
  window.addEventListener('keydown', onKey, true)
  const stripSays = () => /^What if: /.test(String(document.querySelector('[data-testid="run-chip-before"]')?.textContent ?? '').trim())
  const off = factory.useRun.subscribe((state) => {
    if (clock.store === null && clock.key !== null && state.whatIf !== null && state.whatIf !== undefined) clock.store = performance.now()
  })
  const strip = document.querySelector('[data-testid="factory-strip"]') ?? document.body
  const watcher = new MutationObserver(() => {
    if (clock.strip === null && clock.key !== null && stripSays()) clock.strip = performance.now()
  })
  watcher.observe(strip, { subtree: true, childList: true, characterData: true })
  kept.disarm = () => {
    window.removeEventListener('keydown', onKey, true)
    off()
    watcher.disconnect()
  }
  kept.clock = clock
  return true
}

const readStopwatch = () => {
  const kept = window.__walkBottleneck
  const clock = kept?.clock ?? null
  return clock ? { ...clock } : null
}

/** Opens the app at an address of its own site and waits until the stage and the AI factory are up. */
async function open(page, address) {
  await page.goto(address, { timeout: BOOT_TIMEOUT })
  try {
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: BOOT_TIMEOUT })
  } catch {
    throw new Error(`the app did not come up at ${address} within ${Math.round(BOOT_TIMEOUT / 1000)} s: its stage never mounted`)
  }
  await page.evaluate(() => document.fonts.ready)
  await until(
    page,
    () => see(page),
    (now) => now !== null && now.tabs.length > 0,
    { limit: 60_000 },
  )
  await settle(page, 700)
}

/** True when the app is on the page; else one failed expectation of the step, which then has nothing to walk. */
async function appIsUp(page, expect, step) {
  const now = await until(
    page,
    () => see(page),
    (state) => state !== null,
    { limit: 4000 },
  )
  if (now !== null) return true
  expect({ expectation: `${step} the app is on the page`, expected: 'the app, up, as the step before left it' }, 'the page holds no app: it did not come up, or it was lost on the way', false)
  return false
}

/** The run on the stage once it is worked out, with the bottleneck of a load once the rule has named it. */
async function runReady(page, limit = 90_000) {
  const now = await until(
    page,
    () => see(page),
    (state) => !!state && state.run.status === 'ready' && state.run.has,
    { limit },
  )
  if (now?.run.of !== 'load') return now
  // The bottleneck comes a moment after the verdict (5.5: "the card shows the verdict first, and the bottleneck when it comes").
  return until(
    page,
    () => see(page),
    (state) => !!state && state.run.status === 'ready' && state.run.has && state.constraint !== null && !state.card?.busy,
    { limit: 30_000 },
  )
}

/** The lead played to its end: the playhead on the last step, paused. */
const leadAtEnd = (state) => !!state && state.run.status === 'ready' && state.run.playing === false && state.run.beats > 0 && state.run.beat >= state.run.beats - 1

/**
 * A command by the palette, as a person types it: `/`, its title, Enter. Returns what the palette had first in
 * its list when Enter was pressed (null when the palette did not open).
 */
async function palette(page, title) {
  await page.keyboard.press('Slash')
  const opened = await until(
    page,
    () => see(page),
    (state) => state?.dialog === 'palette',
    { limit: 5000, every: 100 },
  )
  if (opened?.dialog !== 'palette') return null
  await page.keyboard.type(title, { delay: 12 })
  await settle(page, 350)
  const first = await page.evaluate(() => {
    const row = document.querySelector('[role="option"][aria-selected="true"]') ?? document.querySelector('[role="option"]')
    return row ? String(row.innerText ?? row.textContent).split('\n')[0].replace(/\s+/g, ' ').trim() : ''
  })
  await page.keyboard.press('Enter')
  await until(
    page,
    () => see(page),
    (state) => state?.dialog !== 'palette',
    { limit: 5000, every: 100 },
  )
  await settle(page, 350)
  return first
}

const signLine = (sign) => `${sign.at} ${sign.sign === 'holds' ? 'holds work up' : 'waits'} (${sign.sign === 'waits' && sign.line ? 'in line' : sign.cause}${sign.keeps ? ', keeps its place' : ''}${sign.pace ? ', sets the pace' : ''}${sign.past ? ', passed' : ''})${sign.text ? ` "${sign.text}"` : ''}`

/* ------------------------------------------------------------------- check 1 of T12, (a) to (i) */

/** What the steps hand on to each other. */
const newMemory = (base = '') => ({ base, scenario: null, done: null })

function stepsOfCheckOne(kept = newMemory()) {
  return [
    {
      name: 'bottleneck-a-the-lead-meets-no-wait',
      async run(page, { theme, expect, log }) {
        // A new browser: nothing of the app is in it but what the walk keeps before every load. Then the example, by
        // its address.
        if (/^https?:/.test(page.url())) {
          await page.evaluate(() => {
            window.localStorage.clear()
            window.sessionStorage.clear()
          })
        }
        await open(page, `${kept.base}/?sample=${EXAMPLE_ID}&theme=${theme}`)
        if (!(await appIsUp(page, expect, '(a)'))) return
        let now = await see(page)
        if (now.welcome || now.dialog) {
          // The card of a first run takes the keyboard: Esc puts it away, as a person would.
          await press(page, 'Escape', 400)
          now = await see(page)
        }
        expect(
          { expectation: `(a) the example opens in AI factory, in Build, in the ${theme} theme`, expected: `"${EXAMPLE}" in AI factory, the view Build, the page in the ${theme} theme` },
          `"${now.document}" in ${now.app === 'factory' ? 'AI factory' : now.app}, the view ${now.view}, the page in the ${now.theme} theme`,
          now.document === EXAMPLE && now.app === 'factory' && now.view === 'build' && now.theme === theme,
        )
        expect(
          { expectation: '(a) the strip has five views from the first paint, Bottleneck the fifth', expected: `the tabs ${VIEW_TABS.join(', ')}, Build chosen` },
          now.tabs.map((tab) => `${tab.name}${tab.selected ? ' (chosen)' : ''}`).join(', ') || 'no tab of a view',
          now.tabs.length === 5 && now.tabs.every((tab, index) => tab.name === VIEW_TABS[index]) && now.tabs.filter((tab) => tab.selected).map((tab) => tab.name).join() === 'Build',
        )
        kept.scenario = now.scenario
        log(`The scenario in hand: "${now.scenario?.name}", with ${now.scenario?.whatIfs.length} what-ifs (${some(now.scenario?.whatIfs ?? [])}) and ${now.scenario?.own} changes of its own.`)

        await page.evaluate(`(${startWatching.toString()})()`)
        await press(page, PLAY_KEY, 300)
        await until(
          page,
          () => see(page),
          (state) => state?.run.playing === true || leadAtEnd(state),
          { limit: 60_000 },
        )
        const ended = await until(page, () => see(page), leadAtEnd, { limit: 180_000, every: 300 })
        await settle(page, 500)
        const watched = await page.evaluate(`(${stopWatching.toString()})()`)
        if (watched?.error) log(`The watch of the stage met an error on a frame: ${watched.error}.`)
        expect(
          { expectation: `(a) ${PLAY_KEY}: the lead walks to its end in Build`, expected: 'a run of the lead, the playhead on its last step, paused, the view still Build' },
          ended ? `a run of the ${ended.run.of ?? 'nothing'}, step ${ended.run.beat + 1} of ${ended.run.beats}, ${ended.run.playing ? 'playing' : 'paused'}, the view ${ended.view}` : 'the page could not be read',
          leadAtEnd(ended) && ended.run.of === 'lead' && ended.view === 'build',
        )
        const carried = Object.keys(watched?.shapes ?? {})
        expect(
          { expectation: '(a) no sign while the lead walks', expected: 'no shape carries a sign of what work waits for on any frame drawn while it played, and none at the end' },
          !watched ? 'the stage could not be watched' : watched.withSigns === 0 && ended?.signs.length === 0 ? `none on ${watched.frames} frames drawn, none at the end` : `a sign on ${watched.withSigns} of ${watched.frames} frames (${some(carried)}); at the end: ${some((ended?.signs ?? []).map(signLine)) || 'none'}`,
          !watched ? 'not yet' : watched.frames > 0 && watched.withSigns === 0 && ended?.signs.length === 0,
        )
        const strip = await until(
          page,
          () => see(page).then((state) => state?.strip ?? null),
          (chip) => !!chip?.headline && /^Done in /.test(chip.headline) && !!chip.waits,
          { limit: 8000 },
        )
        expect(
          { expectation: `(a) after "Done in …" the strip says "${NOTHING_HELD}"`, expected: `"Done in …", then "${NOTHING_HELD}"` },
          strip ? `${quoted(strip.headline)}, then ${quoted(strip.waits)}` : 'no strip on the page',
          !!strip && /^Done in \S/.test(strip.headline ?? '') && strip.waits === NOTHING_HELD,
        )
        expect(
          { expectation: `(a) and has the button "${STREAM_BUTTON}"`, expected: `the button "${STREAM_BUTTON}" after that line, the last thing in the chip` },
          strip ? `the button ${quoted(strip.stream)}; the whole chip: "${strip.chip}"` : 'no strip on the page',
          !!strip && strip.stream === STREAM_BUTTON && flat(strip.chip) === flat(`${strip.headline} ${strip.waits} ${strip.stream}`),
        )
      },
    },

    {
      name: 'bottleneck-b-the-whole-stream',
      async run(page, { expect, shot, log }) {
        if (!(await appIsUp(page, expect, '(b)'))) return
        // F6 takes the keyboard to the window's bars (on the stage Tab selects the next shape).
        await press(page, 'F6', 300)
        const landed = (await see(page))?.focus ?? null
        let presses = 0
        let reached = false
        while (presses < 40 && !reached) {
          await page.keyboard.press('Tab')
          presses++
          reached = (await see(page))?.focusTest === 'run-chip-stream'
        }
        expect(
          { expectation: `(b) F6, then Tab, reaches the strip's button "${STREAM_BUTTON}"`, expected: 'the keyboard on that button' },
          reached ? `F6 lands on ${landed}; ${presses} presses of Tab later the keyboard is on the button` : `F6 lands on ${landed}; not on the button after ${presses} presses of Tab (the keyboard is on ${(await see(page))?.focus})`,
          reached,
        )
        if (!reached) return
        await page.evaluate(`(${startWatching.toString()})()`)
        await page.keyboard.press('Enter')
        const opened = await until(
          page,
          () => see(page),
          (state) => state?.view === 'bottleneck' && state.run.of === 'load' && state.run.status === 'ready',
          { limit: 120_000 },
        )
        expect(
          { expectation: '(b) Enter opens Bottleneck: its tab is the fifth, and underlined', expected: 'the view Bottleneck; of the five tabs of the strip the fifth, "Bottleneck", is the chosen one and has the line under it, and no other has' },
          opened ? `the view ${opened.view}; ${opened.tabs.map((tab) => `${tab.name}${tab.selected ? ' (chosen)' : ''}${tab.underlined ? ' (underlined)' : ''}`).join(', ')}` : 'the page could not be read',
          !!opened &&
            opened.view === 'bottleneck' &&
            opened.tabs.length === 5 &&
            opened.tabs[4].name === 'Bottleneck' &&
            opened.tabs.filter((tab) => tab.selected).map((tab) => tab.name).join() === 'Bottleneck' &&
            opened.tabs.filter((tab) => tab.underlined).map((tab) => tab.name).join() === 'Bottleneck',
        )
        // Ten seconds of the stream, as a person watches it.
        const playing = await until(
          page,
          () => see(page),
          (state) => state?.run.playing === true && state.run.of === 'load',
          { limit: 30_000 },
        )
        await pause(page, 5000)
        await shot('the-stream-plays')
        await pause(page, 5000)
        const after = await see(page)
        const watched = await page.evaluate(`(${stopWatching.toString()})()`)
        if (watched?.error) log(`The watch of the stage met an error on a frame: ${watched.error}.`)
        const first = watched?.firstLoad ?? null
        const length = first && first.ended !== null ? first.ended - first.started : null
        expect(
          { expectation: '(b) the load is playing from its start', expected: 'a run of the load, playing; first seen with the playhead in the first twentieth of the run, and further on ten seconds later' },
          !first ? `no run of the load was seen playing (the run on the stage: of the ${playing?.run.of ?? 'nothing'}, ${playing?.run.playing ? 'playing' : 'paused'})` : `first seen at ${Math.round(first.time - first.started).toLocaleString('en-US')} s of ${length === null ? 'an unknown length' : `${Math.round(length).toLocaleString('en-US')} s`}; ten seconds later at ${Math.round((after?.run.time ?? 0) - first.started).toLocaleString('en-US')} s, ${after?.run.playing ? 'playing' : 'paused'}`,
          !!first && length !== null && first.time - first.started <= length / 20 && !!after && after.run.time > first.time,
        )
        const shapes = watched?.shapes ?? {}
        const names = Object.keys(shapes)
        const told = names.map((name) => `${name}: ${shapes[name].sign.join('/')}, ${shapes[name].causes.join('/')}, on ${shapes[name].frames} frames (the scene held its disc on ${shapes[name].drawn}), the bottleneck's on ${shapes[name].pace}, beating on ${shapes[name].beating}`)
        expect(
          { expectation: '(b) signs come up while it plays', expected: `signs on the stage in the frames drawn, one on ${BOTTLENECK} and one on ${SECOND_LINE} among them, and the scene holds a disc for each` },
          !watched ? 'the stage could not be watched' : `${watched.withSigns} of ${watched.frames} frames had a sign, ${watched.most} at the most at once: ${some(told, 5) || 'none'}`,
          !watched ? 'not yet' : watched.withSigns > 0 && !!shapes[BOTTLENECK] && !!shapes[SECOND_LINE] && shapes[BOTTLENECK].drawn > 0 && shapes[SECOND_LINE].drawn > 0,
        )
        const pace = names.filter((name) => shapes[name].pace > 0)
        // "The larger" is measured as well: the plates the scene holds for the two signs, in pixels of the stage,
        // over every frame each was shown. The second rim is painted into the larger plate from the same "pace".
        const plate = (name) => (shapes[name]?.shown > 0 ? `${Math.round(shapes[name].smallest)} to ${Math.round(shapes[name].largest)} px across on ${shapes[name].shown} frames` : 'never shown')
        const larger = !!shapes[BOTTLENECK] && !!shapes[SECOND_LINE] && shapes[BOTTLENECK].shown > 0 && shapes[SECOND_LINE].shown > 0 && shapes[BOTTLENECK].smallest > shapes[SECOND_LINE].largest
        expect(
          { expectation: `(b) the sign on ${BOTTLENECK} is the larger and has a second rim`, expected: `on every frame it stood, ${BOTTLENECK}'s sign is the bottleneck's (the stage's "pace", from which the larger size and the second rim are drawn), and no other shape's ever is; measured in the scene, its plate is at its smallest larger than ${SECOND_LINE}'s at its largest` },
          !shapes[BOTTLENECK] ? `no sign on ${BOTTLENECK}` : `${BOTTLENECK}'s is the bottleneck's on ${shapes[BOTTLENECK].pace} of its ${shapes[BOTTLENECK].frames} frames; the bottleneck's sign stood on: ${pace.join(', ') || 'no shape'}; the plates in the scene: ${BOTTLENECK}'s ${plate(BOTTLENECK)}, ${SECOND_LINE}'s ${plate(SECOND_LINE)}`,
          !!shapes[BOTTLENECK] && shapes[BOTTLENECK].pace === shapes[BOTTLENECK].frames && pace.join() === BOTTLENECK && larger,
        )
        const beating = names.filter((name) => shapes[name].beating > 0)
        expect(
          { expectation: `(b) and it is the only one that beats; the one on ${SECOND_LINE} stands still`, expected: `the beat of ${BOTTLENECK}'s sign leaves 1 on some frames; the beat of every other sign is 1 on all of them` },
          !shapes[BOTTLENECK] ? `no sign on ${BOTTLENECK}` : `beating: ${beating.map((name) => `${name} on ${shapes[name].beating} of ${shapes[name].frames} frames (least ${Math.round(shapes[name].least * 100) / 100})`).join(', ') || 'no sign'}; ${SECOND_LINE}: ${shapes[SECOND_LINE] ? `${shapes[SECOND_LINE].beating} of ${shapes[SECOND_LINE].frames} frames` : 'no sign'}`,
          !!shapes[BOTTLENECK] && beating.join() === BOTTLENECK && !!shapes[SECOND_LINE] && shapes[SECOND_LINE].beating === 0,
        )
        log(`What the signs said while the stream played: ${some(names.map((name) => `${name}: ${shapes[name].texts.map((text) => `"${text}"`).join(', ') || 'no words'}`), 6)}.`)

        // The key of Play pauses; then the worst moment, from the palette.
        await press(page, PLAY_KEY, 400)
        const paused = await until(
          page,
          () => see(page),
          (state) => state?.run.playing === false,
          { limit: 5000 },
        )
        expect({ expectation: `(b) after ten seconds ${PLAY_KEY} pauses the stream`, expected: 'paused, the playhead where it was' }, paused ? `${paused.run.playing ? 'playing' : 'paused'} at ${Math.round(paused.run.time).toLocaleString('en-US')} s (the keyboard is on ${paused.focus})` : 'the page could not be read', paused?.run.playing === false)
        const first2 = await palette(page, 'Go to the worst moment')
        const worst = await until(
          page,
          () => see(page),
          (state) => !!state && !!state.constraint && state.constraint.moment !== null && state.run.time === Math.min(state.constraint.moment, state.run.ended ?? state.constraint.moment) && state.plates.some((plate) => plate.owner === 'bottleneck'),
          { limit: 10_000 },
        )
        const moment = worst?.constraint?.moment ?? null
        expect(
          { expectation: '(b) /, "Go to the worst moment", Enter: paused at the worst moment', expected: 'the playhead at the moment the rule names as the worst, paused' },
          !worst ? 'the page could not be read' : `the palette's first row was ${quoted(first2)}; the playhead at ${Math.round(worst.run.time).toLocaleString('en-US')} s, ${worst.run.playing ? 'playing' : 'paused'}; the worst moment is ${moment === null ? 'not named' : `${Math.round(moment).toLocaleString('en-US')} s`}`,
          !!worst && moment !== null && worst.run.playing === false && worst.run.time === Math.min(moment, worst.run.ended ?? moment),
        )
        const card = worst?.card ?? null
        const simulates = worst?.simulateVerdict ?? null
        // Simulate's card says its verdict in two lines (the sentence, then its numbers); Bottleneck's says the
        // same words in one, joined by Simulate's own writer. Step (g) reads Simulate's card itself.
        expect(
          { expectation: "(b) the verdict word for word as Simulate's card has it", expected: simulates?.text ? `"${simulates.text}", as Simulate's own writer says it of the record on the stage (on its card: "${simulates.say}"${simulates.more === null ? '' : `, then "${simulates.more}"`})` : "Simulate's verdict of the record on the stage" },
          card ? `the card's verdict: ${quoted(card.verdict[0])}` : 'no card of Bottleneck on the page',
          !card || !simulates?.text ? 'not yet' : card.verdict[0] === simulates.text,
        )
        expect(
          { expectation: `(b) "The bottleneck is ${BOTTLENECK}. Its hours first: …"`, expected: `a sentence that begins "The bottleneck is ${BOTTLENECK}. Its hours first: "` },
          card ? quoted(card.bottleneck[0]) : 'no card of Bottleneck on the page',
          !card ? 'not yet' : new RegExp(`^The bottleneck is ${BOTTLENECK}\\. Its hours first: \\S`).test(card.bottleneck[0] ?? ''),
        )
        const plates = (worst?.plates ?? []).filter((plate) => plate.owner === 'bottleneck')
        expect(
          { expectation: '(b) the plate "The bottleneck" saying "Its hours first."', expected: `a plate of the view on ${BOTTLENECK}, titled "The bottleneck", saying "Its hours first."` },
          plates.length === 0 ? 'no plate of Bottleneck on the stage' : plates.map((plate) => `"${plate.title}" on ${plate.at}: "${plate.text}"`).join('; '),
          plates.some((plate) => plate.title === 'The bottleneck' && plate.text === 'Its hours first.' && plate.at === BOTTLENECK),
        )
        // Check 25 of section 16, on the fifth view's own stage: every plate there is the open view's (the signs
        // and the ties are looks, not plates: T3.6).
        const others = (worst?.plates ?? []).filter((plate) => plate.owner !== 'bottleneck')
        expect(
          { expectation: "(b) every plate on the stage in Bottleneck is Bottleneck's (check 25 of section 16)", expected: 'at least one plate, and the owner of each is "bottleneck"' },
          !worst ? 'the page could not be read' : worst.plates.length === 0 ? 'no plate on the stage' : others.length > 0 ? `not Bottleneck's: ${some(others.map((plate) => `"${plate.title}" (owner ${plate.owner ?? 'not written'})`), 4)}` : `${worst.plates.length} plate${worst.plates.length === 1 ? '' : 's'}, all Bottleneck's by their owner`,
          !!worst && worst.plates.length > 0 && others.length === 0,
        )
        const legend = worst?.legend ?? null
        const sentence = legend?.says ?? legend?.stage ?? null
        expect(
          { expectation: "(b) the legend's block", expected: `the legend has its block of what work waits for, turned on, and its sentence is about ${BOTTLENECK}` },
          !legend ? 'no legend on the page' : `"${legend.title}", ${legend.height} px high; the block ${legend.block ? (legend.on ? 'is there, on' : 'is there, off') : 'is not there'}; its sentence: ${quoted(sentence)}`,
          !legend ? 'not yet' : legend.block && legend.on && new RegExp(`^${BOTTLENECK} `).test(sentence ?? ''),
        )
      },
    },

    {
      name: 'bottleneck-c-what-holds-work-up-now',
      async run(page, { expect }) {
        if (!(await appIsUp(page, expect, '(c)'))) return
        await press(page, 'Alt+KeyG', 500)
        const first = await until(
          page,
          () => see(page),
          (state) => state?.selected.length === 1 && !!state.hint,
          { limit: 4000 },
        )
        expect({ expectation: `(c) Alt+G: ${BOTTLENECK} selected`, expected: `${BOTTLENECK}, alone` }, first ? first.selected.join(', ') || 'nothing selected' : 'the page could not be read', first?.selected.join() === BOTTLENECK)
        expect(
          { expectation: `(c) the status bar says "${BOTTLENECK} holds up …: closed until Mon 09:00."`, expected: `"${BOTTLENECK} holds up", a count, ": closed until Mon 09:00."` },
          first ? quoted(first.hint) : 'the page could not be read',
          new RegExp(`^${BOTTLENECK} holds up \\d[\\d,]*: closed until Mon 09:00\\.$`).test(first?.hint ?? ''),
        )
        await press(page, 'Alt+KeyG', 500)
        const second = await until(
          page,
          () => see(page),
          (state) => state?.selected.join() === SECOND_LINE,
          { limit: 4000 },
        )
        expect({ expectation: `(c) Alt+G again: then ${SECOND_LINE}`, expected: `${SECOND_LINE}, alone` }, second ? `${second.selected.join(', ') || 'nothing selected'}; the status bar: ${quoted(second.hint)}` : 'the page could not be read', second?.selected.join() === SECOND_LINE)
      },
    },

    {
      name: 'bottleneck-d-try-what-is-in-hand',
      async run(page, { expect, log }) {
        if (!(await appIsUp(page, expect, '(d)'))) return
        const before = await see(page)
        kept.done = before?.tried.find((row) => row.name === 'No what-if') ?? null
        await press(page, 'Shift+KeyY', 500)
        const gone = await until(
          page,
          () => see(page),
          (state) => state?.selected.join() === BOTTLENECK,
          { limit: 4000 },
        )
        expect({ expectation: `(d) Shift+Y: ${BOTTLENECK} selected`, expected: `${BOTTLENECK}, alone (with ${SECOND_LINE} selected by the key before)` }, gone ? gone.selected.join(', ') || 'nothing selected' : 'the page could not be read', gone?.selected.join() === BOTTLENECK)

        // Asked before the stopwatch is armed: the question makes a canvas of its own in the page, once.
        const allowed = await allowedFor(page, 500)
        await page.evaluate(`(${armStopwatch.toString()})()`)
        await page.keyboard.press('Shift+KeyZ')
        const named = await until(
          page,
          () => page.evaluate(`(${readStopwatch.toString()})()`),
          (clock) => !!clock && clock.strip !== null,
          { limit: 20_000, every: 100 },
        )
        const load = underLoad()
        const took = named && named.key !== null && named.strip !== null ? Math.round(named.strip - named.key) : null
        const soon = await see(page)
        expect(
          { expectation: `(d) Shift+Z: within half a second "What if: ${FIRST_TRY}" in the strip`, expected: withinSaid(`the strip says "What if: ${FIRST_TRY}"`, 500, allowed, 'the key') },
          took === null ? `the strip never said a what-if (it says ${quoted(soon?.strip.chip)})${load}` : `${quoted(soon?.strip.before)} ${took} ms after the key (the store had it after ${named.store === null ? 'an unknown time' : `${Math.round(named.store - named.key)} ms`})${load}`,
          took !== null && took <= allowed && soon?.strip.before === `What if: ${FIRST_TRY}`,
        )
        const tried = await runReady(page)
        await settle(page, 600)
        const now = (await until(
          page,
          () => see(page),
          (state) => !!state?.card && state.card.rows.some((row) => row.id === 'done' && /was/.test(row.text ?? '')),
          { limit: 20_000 },
        )) ?? tried
        expect(
          { expectation: '(d) alone on the stage', expected: `the one what-if on the stage is "${FIRST_TRY}", and the scenario has one what-if more than it had` },
          now ? `on the stage: ${quoted(now.run.whatIfName)}; the scenario's what-ifs: ${some(now.scenario?.whatIfs ?? [], 8)}` : 'the page could not be read',
          !!now && now.run.whatIfName === FIRST_TRY && !!kept.scenario && now.scenario.whatIfs.length === kept.scenario.whatIfs.length + 1,
        )
        const card = now?.card ?? null
        const done = card?.rows.find((row) => row.id === 'done') ?? null
        const was = kept.done?.doneSaid ?? null
        expect(
          { expectation: '(d) Done first on the card with "was …" and a triangle for better', expected: was ? `the first row is Done, it says "was ${was}" (what "No what-if" got done) and carries the mark for better` : 'the first row is Done, with "was" and the number "No what-if" got done, and the mark for better' },
          !card ? 'no card of Bottleneck on the page' : `the rows: ${card.rows.map((row) => row.id).join(', ') || 'none'}; Done: ${quoted(done?.text)}, its mark: ${done?.better === 'yes' ? 'better' : done?.better === 'no' ? 'worse' : 'none'}; the card is ${card.form}`,
          !card ? 'not yet' : card.rows[0]?.id === 'done' && was !== null && (done?.text ?? '').includes(`was ${was}`) && done?.better === 'yes',
        )
        expect(
          { expectation: `(d) "The bottleneck is still ${BOTTLENECK}: too few at once now."`, expected: `"The bottleneck is still ${BOTTLENECK}: too few at once now."` },
          card ? quoted(card.bottleneck[0]) : 'no card of Bottleneck on the page',
          !card ? 'not yet' : card.bottleneck[0] === `The bottleneck is still ${BOTTLENECK}: too few at once now.`,
        )
        const plates = (now?.plates ?? []).filter((plate) => plate.owner === 'bottleneck')
        expect(
          { expectation: '(d) no plate "Was the bottleneck"', expected: 'no plate with that title on the stage' },
          plates.length === 0 ? 'no plate of Bottleneck on the stage' : `the plates: ${plates.map((plate) => `"${plate.title}" on ${plate.at}`).join('; ')}`,
          !!now && !now.plates.some((plate) => plate.title === 'Was the bottleneck'),
        )
        log(`The trail after the try: ${some((now?.tried ?? []).map((row) => `${row.name} ${row.doneSaid ?? 'not run'}`), 8)}.`)
      },
    },

    {
      name: 'bottleneck-e-the-dock-tried',
      async run(page, { expect, log }) {
        if (!(await appIsUp(page, expect, '(e)'))) return
        let now = await see(page)
        const byItself = now.dock.open
        // Y is "Show or hide the panel under the drawing": it is pressed only where the dock is closed.
        if (!byItself) await press(page, 'KeyY', 500)
        now = await until(
          page,
          () => see(page),
          (state) => !!state && state.dock.there && state.dock.rows.length > 0,
          { limit: 5000 },
        )
        log(byItself ? 'The dock "Tried" had opened by itself with the first try: Y was not pressed.' : 'The dock was closed: Y opened it.')
        expect({ expectation: '(e) the dock "Tried" is open', expected: 'the dock of Bottleneck, open, with rows' }, now ? `${now.dock.there ? 'open' : 'not on the page'}, ${now.dock.rows.length} rows${byItself ? ', opened by itself with the first try' : ', opened by Y'}` : 'the page could not be read', !!now && now.dock.there && now.dock.rows.length > 0)
        const rows = now?.dock.rows ?? []
        const of = (name) => rows.find((row) => (row.text ?? '').startsWith(name)) ?? null
        const none = of('No what-if')
        const first = of(FIRST_TRY)
        const trail = now?.tried ?? []
        const said = (name) => trail.find((row) => row.name === name)?.doneSaid ?? null
        expect(
          { expectation: '(e) "No what-if" and what was tried with their numbers', expected: `a row "No what-if" with ${said('No what-if') ?? 'what it got done'} done and a row "${FIRST_TRY}" with ${said(FIRST_TRY) ?? 'what it got done'} done, as the session's trail has them` },
          rows.length === 0 ? 'no row in the dock' : `${quoted(none?.text)}; ${quoted(first?.text)}`,
          !!none && !!first && said('No what-if') !== null && said(FIRST_TRY) !== null && none.text.includes(said('No what-if')) && first.text.includes(said(FIRST_TRY)),
        )
        const own = kept.scenario?.whatIfs ?? []
        const notRun = own.filter((name) => /not run yet in this session/.test(of(name)?.text ?? ''))
        expect(
          { expectation: `(e) the example's own what-ifs "not run yet in this session"`, expected: `a row for each of the example's ${own.length} what-ifs (${some(own)}), each saying "not run yet in this session"` },
          `${notRun.length} of ${own.length} say so: ${some(own.map((name) => quoted(of(name)?.text)), 4)}`,
          own.length > 0 && notRun.length === own.length,
        )
      },
    },

    {
      name: 'bottleneck-f-keep-it-and-begin-again',
      async run(page, { expect, shot, log }) {
        if (!(await appIsUp(page, expect, '(f)'))) return
        const before = await see(page)
        const first = await palette(page, 'Keep this change and look for the next bottleneck')
        await until(
          page,
          () => see(page),
          (state) => !!state && state.run.whatIf === null && state.scenario.own === (before?.scenario.own ?? 0) + 1,
          { limit: 20_000 },
        )
        let now = await runReady(page)
        await settle(page, 800)
        now = (await see(page)) ?? now
        expect(
          { expectation: '(f) /, "Keep this change and look for the next bottleneck", Enter: "No what-if" on the stage', expected: 'no what-if on the stage, and the change it held is now one of the scenario\'s own' },
          now ? `the palette's first row was ${quoted(first)}; on the stage: ${now.run.whatIfName ? `"${now.run.whatIfName}"` : 'No what-if'}; the scenario has ${now.scenario.own} change${now.scenario.own === 1 ? '' : 's'} of its own (it had ${before?.scenario.own}) and the what-ifs ${some(now.scenario.whatIfs, 8)}` : 'the page could not be read',
          !!now && now.run.whatIf === null && now.scenario.own === (before?.scenario.own ?? 0) + 1,
        )
        const panel = now?.panel ?? null
        expect(
          { expectation: `(f) the tab begins "On top of: ${BOTTLENECK}: works all hours (drawn: office hours)…×"`, expected: `the tab "Bottleneck" begins with "On top of:", and under it "${BOTTLENECK}: works all hours (drawn: office hours)" with its ×` },
          !panel ? 'the tab "Bottleneck" is not on the page' : `the tab begins: "${panel.text.slice(0, 150)}"; under "On top of:": ${some(panel.groundRows.map(quoted), 3) || 'nothing'}, ${panel.drops} button${panel.drops === 1 ? '' : 's'}`,
          !panel ? 'not yet' : /^On top of:/.test(panel.text) && panel.groundRows.some((row) => (row ?? '').startsWith(`${BOTTLENECK}: works all hours (drawn: office hours)`)) && panel.drops >= 1,
        )
        let card = now?.card ?? null
        expect(
          { expectation: `(f) the card says "The line is longest at ${SECOND_LINE} … What gets done is set further on, at ${BOTTLENECK}: too few at once."`, expected: `a sentence that begins "The line is longest at ${SECOND_LINE}" and ends "What gets done is set further on, at ${BOTTLENECK}: too few at once."` },
          card ? quoted(card.bottleneck[0]) : 'no card of Bottleneck on the page',
          !card ? 'not yet' : new RegExp(`^The line is longest at ${SECOND_LINE}\\b.* What gets done is set further on, at ${BOTTLENECK}: too few at once\\.$`).test(card.bottleneck[0] ?? ''),
        )
        // The line of the five is behind "More" where the card is short by itself: unfold it, by the palette.
        if (card && card.form === 'short') {
          await shot('the-card-short-by-itself')
          const fold = await palette(page, 'Fold or unfold the card')
          const whole = await until(
            page,
            () => see(page),
            (state) => state?.card?.form === 'whole',
            { limit: 5000 },
          )
          log(`The card was short by itself (the dock is open): "Fold or unfold the card" from the palette (its first row: ${quoted(fold)}) left it ${whole?.card?.form ?? 'unread'}.`)
          card = whole?.card ?? card
          now = whole ?? now
        }
        expect(
          { expectation: '(f) the five are at 2 again', expected: 'the card\'s line of the five begins "2 of 5", and of its five numbers the second is the one in hand' },
          card ? `${quoted(card.five)}; the number in hand: ${card.at ?? 'none'}; the card is ${card.form}${panel ? `; the tab's five: "${(panel.five ?? '').slice(0, 90)}"` : ''}` : 'no card of Bottleneck on the page',
          !card ? 'not yet' : /^2 of 5\b/.test(card.five ?? '') && card.at === '2',
        )
        expect({ expectation: `(f) "${NEXT_IN_HAND}" in hand`, expected: `the thing in hand on the card is "${NEXT_IN_HAND}"` }, card ? quoted(card.hand) : 'no card of Bottleneck on the page', !card ? 'not yet' : card.hand === NEXT_IN_HAND)
        const dock = now?.dock ?? null
        const old = (dock?.rows ?? []).filter((row) => row.before)
        expect(
          { expectation: '(f) the dock keeps the rows of before, muted, under "Before, as drawn:"', expected: 'a group that begins "Before, as drawn:" with the rows "No what-if" and what was tried, each muted' },
          !dock?.there ? 'the dock is not on the page' : `the group: ${quoted(dock.before)}; under it ${old.length} row${old.length === 1 ? '' : 's'}, ${old.filter((row) => row.muted).length} muted: ${some(old.map((row) => quoted((row.text ?? '').slice(0, 60))), 3)}`,
          !dock?.there ? 'not yet' : /^Before, as drawn:/.test(dock.before ?? '') && old.length >= 2 && old.every((row) => row.muted) && old.some((row) => (row.text ?? '').startsWith('No what-if')),
        )
      },
    },

    {
      name: 'bottleneck-g-simulate-and-build',
      async run(page, { expect, shot, log }) {
        if (!(await appIsUp(page, expect, '(g)'))) return
        const left = await see(page)
        await press(page, 'Shift+Digit3', 500)
        await until(
          page,
          () => see(page),
          (state) => state?.view === 'simulate' && !!state.simulate && state.simulate.verdict.length > 0 && state.run.status === 'ready',
          { limit: 30_000 },
        )
        await settle(page, 600)
        const sim = await see(page)
        const card = sim?.simulate ?? null
        // The same run, and the same verdict word for word: Simulate's card has it in two lines (the sentence,
        // then its numbers), Bottleneck's had the two in one, joined by Simulate's own writer.
        const says = sim?.simulateVerdict ?? null
        const onCard = card ? [card.verdict[0] ?? null, says?.more === null ? null : (card.verdict[1] ?? null)] : []
        expect(
          { expectation: "(g) Shift+3: Simulate's card on the same run", expected: `Simulate, a run of the load with no what-if, and its card's verdict word for word what Bottleneck's card said: ${quoted(left?.card?.verdict[0])}` },
          !sim ? 'the page could not be read' : `the view ${sim.view}; its card's verdict: ${onCard.filter((line) => line !== null).map(quoted).join(', then ') || 'none'}; on the stage: ${sim.run.whatIfName ? `"${sim.run.whatIfName}"` : 'No what-if'}, a run of the ${sim.run.of}`,
          !card || !says?.text ? 'not yet' : sim.view === 'simulate' && sim.run.of === 'load' && sim.run.whatIf === null && onCard[0] === says.say && onCard[1] === says.more && !!left?.card && left.card.verdict[0] === says.text,
        )
        // Whose the first "Try" is: by Simulate's own list of things to try for this run, whose first makes its
        // change at a shape; the card's first button carries that one's words.
        const first = sim?.firstTry ?? null
        expect(
          { expectation: `(g) its first "Try" is for ${BOTTLENECK}, under the line "What gets done is set at ${BOTTLENECK}."`, expected: `under the verdict first the line "What gets done is set at ${BOTTLENECK}.", then the first "Try" button, which makes its change at ${BOTTLENECK}` },
          !card ? "Simulate's card is not on the page" : `above the buttons: ${some(card.above.map(quoted), 3) || 'no line'}; the buttons: ${some(card.tries.map(quoted), 3) || 'none'}; Simulate's first thing to try: ${first ? `"${first.label}", at ${first.at.join(', ') || 'no shape'}` : 'none'}`,
          !card || !first
            ? 'not yet'
            : card.firstIsLine && (card.above[0] ?? '').startsWith(`What gets done is set at ${BOTTLENECK}.`) && card.tries.length > 0 && /^Try: /.test(card.tries[0] ?? '') && card.tries[0] === first.label && first.at.join() === BOTTLENECK,
        )
        const row = card?.rows.find((one) => one.label === 'Waits most') ?? null
        await press(page, 'Shift+KeyY', 500)
        const went = await until(
          page,
          () => see(page),
          (state) => state?.selected.length === 1,
          { limit: 4000 },
        )
        expect(
          { expectation: '(g) Shift+Y selects the shape the row "Waits most" names, as it did before this chapter', expected: sim?.toChange ? `${sim.toChange}: the shape to change, which the row "Waits most" names` : 'the shape the row "Waits most" names' },
          !went ? 'the page could not be read' : `selected: ${went.selected.join(', ') || 'nothing'}; the row: ${quoted(row?.text)}`,
          !row || !sim?.toChange ? 'not yet' : went.selected.join() === sim.toChange && (row.text ?? '').includes(sim.toChange),
        )
        // Check 25 of section 16 at this switch: nothing of the view that was left is on the stage. Bottleneck had
        // its plates there and its light on the bottleneck's chain; read as Simulate opened, before its own Shift+Y.
        const own = (sim?.plates ?? []).filter((plate) => plate.owner === 'bottleneck')
        const had = (left?.plates ?? []).filter((plate) => plate.owner === 'bottleneck')
        const lit = (state) => (state?.run.spotlight ? state.run.spotlight.join(', ') : null)
        const lightStayed = lit(left) !== null && lit(sim) === lit(left)
        expect(
          { expectation: '(g) no plate of Bottleneck is on the stage', expected: 'in Simulate no plate whose owner is Bottleneck, and not the light Bottleneck had put on its chain (check 25 of section 16)' },
          !sim
            ? 'the page could not be read'
            : `Bottleneck had ${had.length} plate${had.length === 1 ? '' : 's'} (${some(had.map((plate) => `"${plate.title}"`), 3) || 'none'}) and ${lit(left) === null ? 'no light' : `its light on ${left.run.spotlight.length} shapes`}; in Simulate: ${own.length === 0 ? 'none of its plates' : `still ${own.map((plate) => `"${plate.title}" on ${plate.at}`).join('; ')}`}, ${lit(sim) === null ? 'no light' : lightStayed ? 'the same light' : `a light on ${sim.run.spotlight.length} shapes, not that one`}; the plates there: ${some(sim.plates.map((plate) => `"${plate.title}" (${plate.owner})`), 4) || 'none'}`,
          !!sim && own.length === 0 && !lightStayed,
        )
        expect(
          { expectation: '(g) and the signs are', expected: 'signs of what work waits for on the stage in Simulate, at its playhead' },
          !went ? 'the page could not be read' : `${went.signs.length} sign${went.signs.length === 1 ? '' : 's'} at ${Math.round(went.run.time).toLocaleString('en-US')} s: ${some(went.signs.map(signLine), 4) || 'none'}`,
          !!went && went.signs.length > 0,
        )
        await shot('simulate')

        // Back in Build; the lead is played once more, and the strip now knows what the whole stream does. The
        // check's four keys and no other: the shape Shift+Y selected in Simulate stays selected.
        await press(page, 'Shift+Digit1', 500)
        const build = await until(
          page,
          () => see(page),
          (state) => state?.view === 'build',
          { limit: 10_000 },
        )
        await press(page, PLAY_KEY, 300)
        await until(
          page,
          () => see(page),
          (state) => state?.run.of === 'lead' && (state.run.playing === true || leadAtEnd(state)),
          { limit: 60_000 },
        )
        const ended = await until(page, () => see(page), (state) => leadAtEnd(state) && state.run.of === 'lead', { limit: 180_000, every: 300 })
        const strip = await until(
          page,
          () => see(page).then((state) => state?.strip ?? null),
          (chip) => !!chip?.headline && /^Done in /.test(chip.headline) && !!chip.waits,
          { limit: 10_000 },
        )
        expect(
          { expectation: `(g) Shift+1, ${PLAY_KEY}: back in Build the lead walks to its end`, expected: 'Build, a run of the lead, the playhead on its last step, paused' },
          ended ? `the view ${ended.view}, a run of the ${ended.run.of}, step ${ended.run.beat + 1} of ${ended.run.beats}, ${ended.run.playing ? 'playing' : 'paused'}` : `the page could not be read (Build was ${build?.view === 'build' ? 'open' : 'not open'})`,
          leadAtEnd(ended) && ended.run.of === 'lead' && ended.view === 'build',
        )
        expect(
          { expectation: '(g) the strip says "With all the work … wait at …" and has the button', expected: `"Done in …", then "With all the work", a count, "wait at" and a shape, then the button "${STREAM_BUTTON}"` },
          strip ? `${quoted(strip.headline)}, then ${quoted(strip.waits)}, the button ${quoted(strip.stream)}` : 'no strip on the page',
          !!strip && /^With all the work \d[\d,]* waits? at \S.*\.$/.test(strip.waits ?? '') && strip.stream === STREAM_BUTTON,
        )
        log(`Where the stream waits, as the strip says it: ${quoted(strip?.waits)}.`)
      },
    },

    {
      name: 'bottleneck-h-undo-everything',
      async run(page, { expect, log }) {
        if (!(await appIsUp(page, expect, '(h)'))) return
        let now = await see(page)
        let presses = 0
        // Mod+Z until nothing is left to undo (thirty presses at the most: the walk made two changes).
        while (presses < 30 && (now?.undo ?? 0) > 0) {
          await press(page, 'ControlOrMeta+KeyZ', 300)
          presses++
          now = await see(page)
        }
        await settle(page, 500)
        now = await see(page)
        log(`Mod+Z was pressed ${presses} time${presses === 1 ? '' : 's'}; ${now?.undo === 0 ? 'nothing is left to undo' : `${now?.undo ?? 'an unknown number of'} steps are still left`}.`)
        expect({ expectation: '(h) Mod+Z until nothing is left to undo', expected: 'at least two presses (the try and the keep), and then nothing left to undo' }, `${presses} presses; left to undo: ${now?.undo ?? 'unknown'}`, presses >= 2 && now?.undo === 0)
        const was = kept.scenario
        expect(
          { expectation: '(h) the scenario as it was: its four what-ifs, no change of its own', expected: was ? `"${was.name}" with its ${was.whatIfs.length} what-ifs (${some(was.whatIfs)}) and no change of its own, to the letter what it was before (a)'s P` : 'the scenario as step (a) found it' },
          !now?.scenario ? 'no scenario in hand' : `"${now.scenario.name}": ${now.scenario.whatIfs.length} what-ifs (${some(now.scenario.whatIfs, 8)}), ${now.scenario.own} change${now.scenario.own === 1 ? '' : 's'} of its own; ${was && now.scenario.text === was.text ? 'to the letter what it was' : 'not what it was to the letter'}`,
          !was ? 'not yet' : !!now?.scenario && now.scenario.whatIfs.length === 4 && now.scenario.own === 0 && now.scenario.text === was.text,
        )
      },
    },

    {
      name: 'bottleneck-i-an-approval-over-a-weekend',
      async run(page, { theme, expect, shot, log }) {
        await open(page, `${kept.base}/?sample=${REFERENCE_ID}&scenario=${encodeURIComponent(APPROVAL)}&theme=${theme}`)
        if (!(await appIsUp(page, expect, '(i)'))) return
        let now = await see(page)
        if (now.welcome || now.dialog) {
          await press(page, 'Escape', 400)
          now = await see(page)
        }
        expect(
          { expectation: `(i) the reference opens in Build with "${APPROVAL}" in hand`, expected: `the reference in AI factory, Build, the scenario "${APPROVAL}"` },
          `"${now.document}", the view ${now.view}, the scenario ${quoted(now.scenario?.name)}`,
          now.app === 'factory' && now.view === 'build' && now.scenario?.name === APPROVAL,
        )
        await page.evaluate(`(${startWatching.toString()})()`)
        await press(page, PLAY_KEY, 300)
        await until(
          page,
          () => see(page),
          (state) => state?.run.playing === true || leadAtEnd(state),
          { limit: 60_000 },
        )
        // The step where the ask reaches Inbox: the first moment the three signs stand together.
        const three = (signs) => {
          const at = (name) => signs.find((sign) => sign.at === name) ?? null
          const asks = at(ASKS)
          const stands = at(ASK_STANDS)
          const holds = at(HOLDS)
          return !!asks && !!stands && !!holds && asks.sign === 'waits' && stands.sign === 'waits' && holds.sign === 'holds' && !asks.past && !holds.past
        }
        const reached = await until(
          page,
          () => see(page),
          (state) => (!!state && three(state.signs)) || leadAtEnd(state),
          { limit: 120_000, every: 120 },
        )
        if (reached && three(reached.signs)) await shot('the-ask-reaches-inbox')
        const ended = await until(page, () => see(page), leadAtEnd, { limit: 240_000, every: 300 })
        await settle(page, 600)
        const watched = await page.evaluate(`(${stopWatching.toString()})()`)
        if (watched?.error) log(`The watch of the stage met an error on a frame: ${watched.error}.`)
        const end = await see(page)
        expect(
          { expectation: `(i) ${PLAY_KEY} plays the lead to its end`, expected: 'a run of the lead, the playhead on its last step, paused' },
          ended ? `step ${ended.run.beat + 1} of ${ended.run.beats}, ${ended.run.playing ? 'playing' : 'paused'}, a run of the ${ended.run.of}` : 'the page could not be read',
          leadAtEnd(ended) && ended.run.of === 'lead',
        )
        const moments = watched?.moments ?? []
        const moment = moments.find((one) => three(one.signs)) ?? null
        const at = (name) => moment?.signs.find((sign) => sign.at === name) ?? null
        expect(
          { expectation: '(i) at the step where the ask reaches Inbox the three signs of check 3', expected: `${ASKS} waits, held for an answer, and keeps its place; ${ASK_STANDS} waits, in line; ${HOLDS} holds work up, closed; and no other shape carries a sign` },
          !watched ? 'the stage could not be watched' : !moment ? `the three never stood together on ${watched.frames} frames; the signs seen: ${some(Object.keys(watched.shapes).map((name) => `${name} (${watched.shapes[name].sign.join('/')}, ${watched.shapes[name].causes.join('/')})`), 6) || 'none'}` : `at step ${moment.beat + 1}: ${moment.signs.map(signLine).join('; ')}`,
          !watched ? 'not yet' : !!moment && moment.signs.length === 3 && at(ASKS).cause === 'answer' && at(ASKS).keeps === true && at(ASK_STANDS).line === true && at(HOLDS).cause === 'closed',
        )
        // Word for word, as they are settled for this case: how long on the one
        // that asks, "in line" where its ask stands, the cause and its count on what holds it up. How long is the
        // engine's; the count is the lead itself, the one piece of work this scenario sends.
        const says = (name) => flat(at(name)?.text)
        const howLong = /^waits (\S.*)$/.exec(says(ASKS))?.[1] ?? null
        expect(
          { expectation: '(i) each of the three says something, and the long text stands on the one that asks', expected: `${ASKS}: "waits" and how long; ${ASK_STANDS}: "${IN_LINE}"; ${HOLDS}: "${HOLDS_ONE}"` },
          !moment ? 'the three never stood together' : moment.signs.map((sign) => `${sign.at}: ${quoted(sign.text)}`).join('; '),
          !moment ? (watched ? false : 'not yet') : moment.signs.every((sign) => !!sign.text) && howLong !== null && says(ASK_STANDS) === IN_LINE && says(HOLDS) === HOLDS_ONE,
        )
        // The tie of check 3: dashes from Lead agent by Ask a person and Inbox to Reviewer, ending in a bar.
        const ties = moment?.ties ?? []
        const joined = [...new Set(ties.flatMap((tie) => [tie.from, tie.to]))]
        const ending = ties.filter((tie) => tie.end !== null)
        const endAt = (tie) => (tie.toward === 'to' ? tie.to : tie.from)
        expect(
          { expectation: '(i) and the tie of check 3', expected: `dashes along the connectors that join ${ASKS}, ${ASK_STANDS} and ${HOLDS}, ending in one bar, at ${HOLDS}` },
          !moment ? 'the three never stood together' : ties.length === 0 ? `no connector carries a tie at that moment (${moment.loose} drawn where no connector runs)` : `${ties.length} connector${ties.length === 1 ? '' : 's'} carry it: ${ties.map((tie) => `${tie.from} to ${tie.to}, toward ${endAt(tie)}${tie.end ? `, ending in a ${tie.end}` : ''}`).join('; ')}`,
          !moment ? (watched ? false : 'not yet') : ties.length > 0 && [ASKS, ASK_STANDS, HOLDS].every((name) => joined.includes(name)) && ending.length === 1 && ending[0].end === 'bar' && endAt(ending[0]) === HOLDS,
        )
        // The wait's sentence comes into the status bar a moment after the signs (check 3 holds it; here it is written down).
        const sentence = moments.find((one) => three(one.signs) && /\bwaits\b/.test(one.hint))?.hint ?? null
        log(`The status bar while the step rested: ${quoted(sentence)}.`)
        const still = end?.signs ?? []
        // The same wait, passed: "waited" and the very length its sign said while it lasted; what held it up
        // says its cause and how long.
        const atEnd = (name) => flat(still.find((sign) => sign.at === name)?.text)
        expect(
          { expectation: '(i) at the end the signs of the waits the lead met are still on the drawing, with how long', expected: `signs on ${ASKS} and ${HOLDS} at the least, each of a wait that is past, each saying how long: ${ASKS} "waited ${howLong ?? '…'}" (what its sign said while it waited), ${HOLDS} "closed · " and how long` },
          !end ? 'the page could not be read' : still.length === 0 ? 'no sign on the stage at the end' : still.map(signLine).join('; '),
          !!end &&
            still.length > 0 &&
            still.every((sign) => sign.past) &&
            [ASKS, HOLDS].every((name) => still.some((sign) => sign.at === name)) &&
            still.every((sign) => /\d/.test(sign.text ?? '')) &&
            howLong !== null &&
            atEnd(ASKS) === `waited ${howLong}` &&
            /^closed · \d/.test(atEnd(HOLDS)),
        )
        const strip = await until(
          page,
          () => see(page).then((state) => state?.strip ?? null),
          (chip) => !!chip?.headline && !!chip.waits,
          { limit: 8000 },
        )
        expect(
          { expectation: '(i) and the strip says how much of its time it waited', expected: `after the headline, "It waited … of its …, longest for ${HOLDS}."` },
          strip ? `${quoted(strip.headline)}, then ${quoted(strip.waits)}` : 'no strip on the page',
          !!strip && new RegExp(`^It waited \\S.* of its \\S.*, longest for ${HOLDS}\\.$`).test(strip.waits ?? ''),
        )
      },
    },
  ]
}

/**
 * The steps of the chapter's check 1 for one walk, in order, each with a memory the others share. `base` is the
 * address of the app ('http://127.0.0.1:5311'; '' opens '/' of the page's context). The first step opens the
 * example in a browser it has emptied, so nothing is needed of whoever calls.
 */
export function bottleneckWalk(base = '') {
  return stepsOfCheckOne(newMemory(String(base ?? '').replace(/\/+$/, '')))
}

/** The same list, for whoever only wants its names. */
export const bottleneckSteps = bottleneckWalk()

/* ------------------------------------------------------------------------------------- the CLI */

async function main() {
  const args = process.argv.slice(2)
  let out = 'tmp/walk-bottleneck'
  let themes = ['dark', 'light']
  let only = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = args[++i]
    else if (args[i] === '--theme') themes = [args[++i]].filter((theme) => ['dark', 'light'].includes(theme))
    else if (args[i] === '--only') only = String(args[++i] ?? '').split(',')
    else {
      console.error(`Unknown option ${args[i]}. Usage: node scripts/walk-bottleneck.mjs [--theme dark|light] [--only a,b,…] [--out tmp/walk-bottleneck]`)
      process.exit(2)
    }
  }
  if (themes.length === 0) {
    console.error('--theme takes dark or light.')
    process.exit(2)
  }
  // The runner is the walk's own (scripts/walk-factory.mjs): one list of expectations, one log, one walk.json.
  const { walk, startWalkApp, sayCounts, WALK_VIEWPORT } = await import('./walk-factory.mjs')
  const outDir = path.resolve(ROOT, out)
  fs.mkdirSync(outDir, { recursive: true })
  const logFile = path.join(outDir, 'walk.log')
  fs.writeFileSync(logFile, '')
  const print = (line) => {
    console.log(line)
    fs.appendFileSync(logFile, `${line}\n`)
  }
  // `--only a,b` names these steps by their letters; with none, every step of this file.
  const asked = only ? only.map((word) => word.trim().toLowerCase()).filter(Boolean).map((word) => (word.startsWith('bottleneck') ? word : `bottleneck-${word}`)) : ['bottleneck']
  const results = []
  const save = () => {
    const rows = results.flatMap((result) => result.rows)
    const counts = { pass: 0, fail: 0, notYet: 0 }
    for (const result of results) for (const key of Object.keys(counts)) counts[key] += result.counts[key]
    const ok = results.length === themes.length && results.every((result) => result.ok)
    fs.writeFileSync(
      path.join(outDir, 'walk.json'),
      `${JSON.stringify(
        {
          when: new Date().toISOString(),
          check: 'ai-factory-toc.md, T12, check 1',
          viewport: WALK_VIEWPORT,
          themes,
          walked: results.map((result) => result.theme),
          only,
          load: loadNow(),
          ok,
          counts,
          expectations: rows,
          steps: results.flatMap((result) => result.steps).map((step) => ({ ...step, picture: step.picture && path.relative(ROOT, step.picture), pictures: step.pictures.map((file) => path.relative(ROOT, file)) })),
        },
        null,
        2,
      )}\n`,
    )
    return { rows, counts, ok }
  }

  const { chromium } = await import('@playwright/test')
  const { CHROMIUM_ARGS, keepFlagsOff } = await import('./lib/harness.mjs')
  const { takeSlot } = await import('./lib/slots.mjs')
  const release = await takeSlot('browser', 'the walk of Bottleneck')
  let app = null
  let browser = null
  try {
    app = await startWalkApp()
    browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
    for (const theme of themes) {
      // A browser of its own for each theme: the check is done "in a new browser".
      const context = await browser.newContext({ baseURL: app.url, viewport: WALK_VIEWPORT, deviceScaleFactor: 1 })
      await keepFlagsOff(context)
      const page = await context.newPage()
      try {
        const result = await walk(page, { theme, shots: path.join(outDir, theme), log: print, only: asked })
        results.push(result)
        save()
        print(`\n${sayCounts(result)}\n`)
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser?.close()
    await app?.close()
    release()
  }
  const { rows, counts, ok } = save()
  print(`${rows.length} expectations: ${counts.pass} passed, ${counts.fail} failed, ${counts.notYet} not yet. ${path.relative(ROOT, path.join(outDir, 'walk.json'))}`)
  process.exit(ok ? 0 : 1)
}

// Not awaited: the walk's runner imports this file for its steps, and a file is only handed out once it has run
// to its end. With `await` here that import would wait for `main`, which waits for the import.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
