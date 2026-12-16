#!/usr/bin/env node
// The walk: what "built and working" means for the AI factory (docs/design/ai-factory-spec.md, 15.2).
// It is acceptance check 1 of section 16, done by keyboard alone on the reference, with check 25 after each
// switch of view; after it come the steps of checks 26 to 28 (scripts/walk-factory-views.mjs, when it is there).
//
//   node scripts/walk-factory.mjs                  both themes, pictures and walk.json → tmp/walk/
//   node scripts/walk-factory.mjs --theme light    one theme
//   node scripts/walk-factory.mjs --only a,b       check 1 as far as its step (b); only (a) and (b) are reported
//   node scripts/walk-factory.mjs --only views     only the steps of checks 26 to 28 (--only 27: one of them)
//   node scripts/walk-factory.mjs --only bottleneck   only the walk of the view Bottleneck (see below)
//   node scripts/walk-factory.mjs --out tmp/w2     another folder
//
// Exits 1 unless every expectation passed. `e2e/factory-walk.spec.ts` runs the same `walk` under `npm run e2e`.
//
// The steps of check 1 are (a) to (g), with the keys the specification gives them (step (f) as it was
// settled later; the key of Play is the app's own word for it, PLAY_KEY, where the specification wrote P).
// One step follows them, (h): Esc, 9 until the path of the piece of work in hand is lit
// again, and Shift+1, back to Build. Check 1 has no such switch and check 25 names it ("no lit path of Observe
// in Build"), so the walk makes it, by the keyboard as well.
//
// Last comes the walk of the fifth view: check 1 of the chapter "What work waits for, and the view Bottleneck"
// (its T12), nine steps by keyboard alone in a browser that has never run the app (scripts/walk-bottleneck.mjs,
// when it is there). Its steps are named `bottleneck-a-…` to `bottleneck-i-…`: `--only bottleneck` walks them
// alone, `--only bottleneck-c` as far as its (c).
//
// THE FIGURES (the second pass of 14.2). Section 16: "sums and times are whatever the engine gives". So the walk
// writes no figure of a run down. Wherever the page says one (the strip's sentence in c, d, e and f, the end plate
// of the last stop, the card's "40 at once", its verdict and its rows, as the factory is drawn and again with the
// what-if on the stage, there with every "was" and the line under the verdict, the dock's count, its rows, the
// trace's own row and the picked row), the same run is worked out again in the page by the engine as it is then
// (the scenario in hand, the part, the what-if and the luck of the record on the stage; `window.__app.factory`:
// engine, factoryGraph, openScenario) and said by the words module (`factory.words`; a view's own sentence by its
// pure half, `factory.simulate` and `factory.observe`), and the page is held to that, character for character;
// the record on the stage is held to it figure for figure. A rate that changes in an example changes both
// sides, and a page that says a figure the engine does not give fails at its step. Not held, being outside
// check 1's clauses: Story's card and its plates at a stop, Observe's card, a lens's own figures, the rows of the
// dock that are not in the page, and the rows of a trace other than its own and the picked one.
// "The camera follows it across the layers" (d) is read as 6.7 has it: at
// every stop the camera's hold is on and no shape of the step in hand stands outside the part of the stage that
// Story's card and the bars leave free; how many poses the camera stood at is a line of the log. The browser of
// (a) also holds what an earlier build of the app left in it, its record of the docks with every dock closed:
// in (f) a dock the store keeps closed is a failure of every row that needs it, not a part that is "not yet" there.
//
// THE SHAPE OF A STEP (both walk scripts write to it)
//
//   { name: string, run(page, ctx): Promise<void> }
//   ctx = { theme, expect, shot, log }
//
//   name      'a-own-diagram': lower case, words joined by '-'. `--only a` finds it by its first word.
//   theme     'dark' | 'light': the theme this pass of the walk is in.
//   expect(clause, seen, ok, expected?)   one expectation in the log. `clause` is the specification's clause
//             in plain words ('the strip says nothing before the first run'), or { expectation, expected } when what is
//             expected is more exact than the clause (the fourth argument says the same). `seen` is what the
//             page showed (a string, or anything JSON can write). `ok` is true (pass), false (fail: the part
//             is there and is not what the specification says) or 'not yet' (the part is not in the tree
//             yet). Returns true when it passed. Never throws.
//   shot(label?)   saves a picture now, <out>/<theme>/<nn>-<step>[-<label>].png, and returns its path (null
//             when the walk keeps no pictures). The runner takes one at the end of every step by itself.
//   log(text) one line under the step, for what a reader of the log should know.
//
// A step never throws on a missing part and every wait in it has a limit; should it throw all the same, the
// runner writes that down as a failed expectation of the step and goes on to the next one. A step leaves the
// page as the next one expects it. The steps of check 1 are one sequence: each starts where the one before
// ended. Input is the keyboard alone, as the physical keys of a US keyboard, after the seed of step (a).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { variableDefault, variableValue } from '../src/api/variables.mjs'
import { PLAY_KEY } from '../src/factory/words/playKey.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const bootAsked = Number(variableValue(process.env, 'BOOT_TIMEOUT'))
/** How long a fresh app may take to come up (scripts/lib/harness.mjs has the same rule). */
const BOOT_TIMEOUT = bootAsked > 0 ? bootAsked : 120_000

/** The size check 1 is done at (section 16). */
export const WALK_VIEWPORT = { width: 1280, height: 720 }
export const WALK_THEMES = ['dark', 'light']

/* -------------------------------------------------------------- the names of 7.4, A */

const SEED_FILE = path.join(ROOT, 'src/persistence/testing/old/dev-workflow.arch3d.json')
const AUTOSAVE_KEY = 'superglass.autosave.v1'
const SECOND_SEED = 'ticket-to-pull-request'
const REFERENCE = 'Agent platform 2027'
const REFERENCE_ID = 'agent-platform-2027'
const SCENARIO = 'Month-end close'
const LEAD = 'Acme, March close'
/** The seven steps of the workflow, west to east. */
const WORKFLOW = ['Fetch ledgers', 'Wait for documents', 'Classify documents', 'Reconcile', 'Explain exceptions', 'Reviewer approves', 'File and notify']
/** The stops of "Month-end close" the walk holds to their words. */
const CAPTIONS = {
  1: 'It is the first of the month. The workflow starts one run for this client.',
  9: "The request lands in the reviewer's inbox, with the workings attached. The run holds nothing while it waits.",
  12: 'And it is on record. One person touched it, once.',
}
/** The five views by their names in the strip (2.1; the fifth is the chapter's, ai-factory-toc.md T3.1). */
const VIEW_NAMES = { build: 'Build', story: 'Story', simulate: 'Simulate', observe: 'Observe', bottleneck: 'Bottleneck', movie: 'Movie' }
/** The lenses in the order 9 walks them (2.7). */
const LENS_COUNT = 12

/* ------------------------------------------------------------------ small helpers */

const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const same = (a, b) => flat(a).toLowerCase() === flat(b).toLowerCase()
const pause = (page, ms) => page.waitForTimeout(ms)

/** What was seen, as one line of the log. */
function say(seen) {
  let text
  if (typeof seen === 'string') text = seen
  else {
    try {
      text = JSON.stringify(seen)
    } catch {
      text = String(seen)
    }
  }
  text = flat(text ?? 'nothing')
  return text.length > 420 ? `${text.slice(0, 417)}…` : text
}

/** Up to `most` of a list, in words. */
const some = (list, most = 6) => (list.length <= most ? list.join(', ') : `${list.slice(0, most).join(', ')} and ${list.length - most} more`)

/**
 * Everything the walk reads of the page. It runs in the page and writes nothing: the page's own words first
 * (the strip, the picker, the bar, the card, the dock, the legend and the welcome card), and the stores for
 * what is written nowhere.
 */
function readPage(what, arg) {
  const app = window.__app
  if (!app) return null
  const ui = app.useUI.getState()
  const doc = app.useDoc.getState().doc
  const factory = app.factory ?? {}
  const run = factory.useRun ? factory.useRun.getState() : null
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
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby')
    const named = by
      ? by
          .split(/\s+/)
          .map((id) => words(document.getElementById(id)) ?? '')
          .join(' ')
      : ''
    const label = el.id ? words(document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) : null
    return flat(el.getAttribute('aria-label')) || flat(named) || flat(label) || words(el.closest('label')) || words(el) || flat(el.getAttribute('title'))
  }
  const isOn = (el) =>
    ['aria-checked', 'aria-selected', 'aria-pressed', 'aria-current'].some((name) => el.getAttribute(name) === 'true') ||
    ['on', 'checked', 'active', 'selected'].includes(el.getAttribute('data-state') ?? '') ||
    (el instanceof HTMLInputElement && el.checked) ||
    el.querySelector('input:checked') !== null
  const label = (id) => flat(doc.nodes[id]?.label)
  /** The cards on the page whose words have a line that begins like this, outermost first. */
  const cardsSaying = (pattern) => {
    const re = new RegExp(pattern, 'i')
    const found = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!re.test(flat(node.textContent))) continue
      const el = node.parentElement
      if (!el || !shown(el)) continue
      const card = el.closest('[data-stage-bar]') ?? el.closest('[role="dialog"], [role="alertdialog"]') ?? el.closest('[class*="legend" i], [class*="welcome" i]') ?? el.parentElement ?? el
      if (!found.includes(card)) found.push(card)
    }
    return found
  }
  const reader = () => (run?.run && factory.engine ? factory.engine.readRun(run.run, factory.engine.readFactory(doc)) : null)

  switch (what) {
    case 'ready':
      return !!(factory.useRun && factory.stage && factory.engine)

    case 'state':
      return {
        app: ui.appMode,
        view: ui.factoryView,
        mode: ui.viewMode,
        theme: ui.theme,
        pageTheme: document.documentElement.dataset.theme ?? null,
        dialog: ui.dialog ?? null,
        lens: ui.lens?.[ui.factoryView] ?? null,
        selected: ui.selection.nodeIds.map((id) => ({ id, label: label(id) })),
        selectedEdges: ui.selection.edgeIds.length,
        strip: !!byTest('factory-strip'),
        // The strip has five tabs from the first paint.
        tab: words([...document.querySelectorAll('[role="tab"][aria-selected="true"]')].find((el) => ['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck'].includes(flat(el.textContent)))),
        doc: { id: doc.id, name: doc.name, shapes: Object.keys(doc.nodes).length, connectors: Object.keys(doc.edges).length, layers: doc.layers.length },
        run: run
          ? {
              has: !!run.run,
              part: run.part,
              of: run.run?.part ?? null,
              status: run.status,
              playing: run.playing,
              motion: run.motion,
              beat: run.beat,
              beats: run.beats,
              whatIf: run.whatIf ?? null,
              follows: run.followCase ?? null,
            }
          : null,
      }

    case 'shapes': {
      // What stands for a shape on the stage. The document may say a shape is a picture (`kind: 'art'`) and the
      // stage still draw a bare block: one whose artwork cannot be found is drawn as the plain block of its
      // footprint (src/scene/nodes/NodeMesh.tsx). So the page is asked as the stage asks it (`artworkFor` of the
      // art registry), and the scene for what it holds under the shape's name: the relief of a picture is lit
      // and painted with the colours of its artwork, which are in its geometry; a block, a name, a badge and an
      // outline are not.
      const scene = app.bridge?.root?.scene ?? null
      const artworkOf = (node) => {
        try {
          return typeof app.art?.artworkFor === 'function' ? app.art.artworkFor(node) !== null : null
        } catch {
          return null
        }
      }
      const drawnAs = (node) => {
        if (!scene) return null
        const group = scene.getObjectByName(`node:${node.id}`)
        if (!group) return 'nothing'
        let relief = false
        group.traverseVisible((part) => {
          if (relief || !part.isMesh) return
          const material = Array.isArray(part.material) ? part.material[0] : part.material
          const colours = part.geometry?.getAttribute?.('color')
          if (colours && colours.count > 0 && material?.vertexColors === true && material.isMeshBasicMaterial !== true) relief = true
        })
        return relief ? 'picture' : 'block'
      }
      return Object.values(doc.nodes).map((node) => ({
        id: node.id,
        label: flat(node.label),
        kind: node.kind,
        concept: node.concept ?? null,
        x: node.position.x,
        z: node.position.z,
        layer: node.layerId ?? null,
        own: node.factory ? Object.keys(node.factory) : [],
        // Only of a shape the document calls a picture: the artwork it names (null when it carries its own),
        // and whether the page finds it: true, false, or null when the registry cannot be asked.
        art: node.kind === 'art' && !node.artSvg ? (node.art ?? null) : null,
        ownArt: node.kind === 'art' && !!node.artSvg,
        artwork: node.kind === 'art' ? artworkOf(node) : null,
        // 'picture', 'block', 'nothing' (the scene holds no such shape), or null when the scene cannot be read.
        drawn: drawnAs(node),
      }))
    }

    case 'advice': {
      if (!factory.engine || !run) return null
      const graph = factory.engine.readFactory(doc)
      const taking = [...graph.stations.values()].filter((station) => station.role !== 'none')
      // The diagram on the stage as a run names it ('' is the main one; `stageScope` of src/factory/runStore.ts):
      // Build's Design tab counts the shapes of that diagram ("20 shapes take part"), the engine the shapes of
      // every diagram inside them as well.
      const scope = (doc.trail ?? []).map((frame) => frame.viaNodeId).join('/')
      return {
        takingPart: taking.length,
        onStage: taking.filter((station) => (station.parent ?? '') === scope).length,
        willNotRun: run.advice.filter((finding) => finding.level === 'error').map((finding) => flat(finding.say)),
      }
    }

    case 'looks': {
      if (!factory.stage) return null
      return Object.keys(doc.nodes).map((id) => {
        const look = factory.stage.stationLook(id)
        return { id, label: label(id), badge: look.badge?.text ?? null, mark: look.mark ?? null, tint: look.tint ?? null, dim: look.emphasis < 1 }
      })
    }

    case 'strip': {
      const picker = byTest('scenario-picker')
      return {
        headline: words(byTest('run-chip-headline')),
        chip: words(byTest('run-chip')),
        // The chip's other parts, each null where it is not drawn: the what-if before the headline; after it the
        // line of what the lead waited for and its button (ai-factory-toc.md, T2.6); last, what is worth fixing.
        before: words(byTest('run-chip-before')),
        waits: words(byTest('run-chip-waits')),
        stream: words(byTest('run-chip-stream')),
        after: words(byTest('run-chip-after')),
        whole: words(byTest('factory-strip')),
        picker: words(picker),
        scenario: picker ? words(picker.querySelector('button')) : null,
      }
    }

    case 'bar': {
      const bar = byTest('playback-bar')
      if (!bar) return null
      const row = bar.closest('.factory-playback') ?? bar
      return { buttons: [...row.querySelectorAll('button')].filter(shown).map(nameOf), readout: words(byTest('playback-readout')) }
    }

    case 'welcome': {
      const cards = cardsSaying('^\\w+ views of this diagram:').filter((card) => /^AI factory\s*\w+ views of this diagram:/.test(words(card))) // by its title and the line under it: "AI factory" alone is the top bar's word too
      const card = cards[0]
      if (!card) return { count: 0 }
      const buttons = [...card.querySelectorAll('button')].filter(shown)
      const active = document.activeElement
      return {
        count: cards.length,
        text: words(card),
        buttons: buttons.map(nameOf),
        focusInside: !!active && card.contains(active),
        focusOn: active && card.contains(active) ? nameOf(active) : null,
        focusFirst: buttons.length > 0 && buttons[0] === active,
      }
    }

    case 'legend': {
      const card = cardsSaying('^Shapes show:')[0]
      if (!card) return null
      const all = lines(card)
      return { title: all[0] ?? '', lines: all.slice(1), text: words(card) }
    }

    case 'stage':
      if (!run) return null
      return {
        plates: run.callouts.map((plate) => ({
          id: plate.id,
          owner: plate.owner ?? null,
          title: plate.title ?? null,
          text: flat(plate.text),
          node: 'node' in plate.at ? plate.at.node : null,
          on: 'node' in plate.at ? 'shape' : 'edge' in plate.at ? 'connector' : 'work',
          at: 'node' in plate.at ? label(plate.at.node) : 'edge' in plate.at ? 'a connector' : 'a piece of work',
        })),
        caption: run.caption ? { title: run.caption.title ?? null, text: flat(run.caption.text) } : null,
        spotlight: run.spotlight ? { nodes: [...run.spotlight.nodes], edges: [...run.spotlight.edges], labels: run.spotlight.nodes.map(label) } : null,
      }

    case 'pose': {
      const pose = app.bridge.camera?.getPose()
      const round = (n) => Math.round(n * 1000) / 1000
      return pose ? { position: pose.position.map(round), target: pose.target.map(round), zoom: round(pose.zoom) } : null
    }

    case 'savedView': {
      const view = (doc.views ?? []).find((one) => one.name === arg)
      return view ? { position: [...view.pose.position], target: [...view.pose.target] } : null
    }

    case 'cases': {
      const read = reader()
      if (!read) return null
      const graph = factory.engine.readFactory(doc)
      const all = read.cases()
      const lead = all.find((one) => one.lead) ?? null
      const kindName = (id) => graph.kinds.get(id)?.name ?? id
      const beats = read.beats(lead ? { case: lead.case } : undefined)
      const visited = []
      for (const beat of beats) for (const id of beat.nodes) if (!visited.includes(label(id))) visited.push(label(id))
      const followed = run.followCase === null || run.followCase === undefined ? null : (all.find((one) => one.case === run.followCase) ?? null)
      return {
        count: all.length,
        part: run.run.part ?? null,
        followed: followed ? followed.name : null,
        lead: lead ? { case: lead.case, name: lead.name, kindId: lead.kind, kind: kindName(lead.kind), endedAs: kindName(lead.endedAs), fate: lead.fate, at: label(graph.stations.get(lead.at)?.nodeId ?? '') } : null,
        visited,
      }
    }

    case 'steps': {
      const scenarios = doc.factory?.scenarios ?? []
      const scenario = scenarios.find((one) => flat(one.name) === arg)
      return scenario ? (scenario.steps ?? []).map((step) => ({ title: step.title ?? null, caption: flat(step.say ?? '') })) : null
    }

    case 'watchBeats': {
      // Every change of the step the playhead stands at, as it happens, for "a hop at a time". Reads only.
      const kept = (window.__walk ??= {})
      kept.stop?.()
      kept.beats = [run.beat]
      kept.stop = factory.useRun.subscribe((state) => {
        if (state.beat !== kept.beats[kept.beats.length - 1]) kept.beats.push(state.beat)
      })
      return true
    }

    case 'beatsSeen': {
      const kept = window.__walk
      kept?.stop?.()
      return kept?.beats ?? null
    }

    case 'watchStage': {
      // What the scene is given to draw at every frame, while the lead plays: for "one piece of work walks".
      // The work itself (a call out is the small tile, and is counted apart). Reads only.
      const kept = (window.__walk ??= {})
      kept.stageOff?.()
      if (!factory.stage?.stagePicture) return false
      const seen = { frames: 0, withWork: 0, most: 0, cases: [], kinds: [], calls: 0, rested: [] }
      let on = true
      const look = () => {
        if (!on) return
        let picture = null
        try {
          picture = factory.stage.stagePicture()
        } catch {
          picture = null
        }
        if (picture) {
          seen.frames++
          const all = [...picture.moving, ...picture.resting]
          const work = all.filter((piece) => !piece.call)
          if (all.length > work.length) seen.calls++
          const cases = [...new Set(work.map((piece) => piece.case))]
          if (cases.length > 0) seen.withWork++
          seen.most = Math.max(seen.most, cases.length)
          for (const id of cases) if (!seen.cases.includes(id)) seen.cases.push(id)
          for (const piece of work) if (!seen.kinds.includes(piece.kind)) seen.kinds.push(piece.kind)
          for (const piece of picture.resting) {
            if (piece.call) continue
            const at = label(piece.nodeId)
            if (seen.rested[seen.rested.length - 1] !== at) seen.rested.push(at)
          }
        }
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
      kept.stageOff = () => {
        on = false
      }
      kept.stage = seen
      return true
    }

    case 'stageSeen': {
      const kept = window.__walk
      kept?.stageOff?.()
      return kept?.stage ?? null
    }

    case 'card': {
      const card = byTest('stage-card')
      if (!card || !shown(card)) return null
      let rows = [...card.querySelectorAll('[data-row]')].map((row) => ({ label: words(row.querySelector('dt, [class*="label"]')) ?? '', text: words(row) ?? '' }))
      if (rows.length === 0) {
        rows = [...card.querySelectorAll('dt')].map((term) => {
          const parts = [words(term)]
          for (let next = term.nextElementSibling; next && next.tagName !== 'DT'; next = next.nextElementSibling) parts.push(words(next))
          return { label: words(term) ?? '', text: flat(parts.join(' ')) }
        })
      }
      const verdict = card.querySelector('[data-part="verdict"]')
      return {
        text: words(card),
        lines: lines(card),
        rows,
        verdict: verdict ? lines(verdict) : null,
        verdictFirst: verdict ? words(verdict.querySelector('p') ?? verdict) : null,
      }
    }

    case 'focus': {
      const el = document.activeElement
      if (!el || el === document.body) return { on: null }
      return {
        on: el.tagName.toLowerCase(),
        field: el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el.isContentEditable,
        name: nameOf(el),
        value: 'value' in el ? String(el.value) : null,
        inCard: !!el.closest('[data-testid="stage-card"]'),
        inDock: !!el.closest('[data-testid="factory-dock"]'),
        row: el.getAttribute('data-row'),
      }
    }

    case 'dock': {
      const dock = byTest('factory-dock')
      if (!dock || !shown(dock)) return null
      const grid = dock.querySelector('[aria-rowcount]')
      const rows = [...dock.querySelectorAll('[role="row"][data-row]')]
      const picked = rows.find((row) => row.getAttribute('aria-selected') === 'true') ?? null
      const where = dock.querySelector('[aria-label="Where you are"]') ?? dock.querySelector('[role="toolbar"]')
      return {
        view: dock.getAttribute('data-view'),
        count: grid ? Number(grid.getAttribute('aria-rowcount')) : null,
        inPage: rows.length,
        where: words(where),
        says: words(dock.querySelector('[data-observe-count]')),
        picked: picked ? { id: picked.getAttribute('data-row'), text: words(picked), says: flat(picked.getAttribute('aria-label')) } : null,
        first: rows.slice(0, 3).map((row) => words(row)),
        rows: rows.map((row) => words(row)),
      }
    }

    case 'export': {
      const dialog = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog')].filter(shown).find((el) => /what to export/i.test(words(el) ?? ''))
      if (!dialog) return { open: false, dialog: ui.dialog ?? null, dialogs: [...document.querySelectorAll('[role="dialog"], dialog')].filter(shown).map((el) => (words(el) ?? '').slice(0, 80)) }
      const choices = {}
      for (const name of arg) {
        const all = [...dialog.querySelectorAll('button, label, [role="radio"], [role="tab"], [role="option"], input')].filter((el) => (el instanceof HTMLInputElement ? true : shown(el)))
        const mine = all.filter((el) => {
          const said = nameOf(el)
          return said === name || said.startsWith(`${name} `) || said.startsWith(`${name}.`) || said.startsWith(`${name}:`) || said.startsWith(`${name},`)
        })
        choices[name] = mine.length === 0 ? null : mine.some(isOn)
      }
      return { open: true, choices }
    }

    case 'docks': {
      // What this browser keeps of the docks: an earlier build's record and this build's own. And
      // what the store holds for the dock of a view (`arg`: its id; else the open view), open or closed, which
      // the page writes nowhere (a closed dock is nothing at all): null when the store keeps no dock for it.
      const kept = {}
      try {
        for (let i = 0; i < window.localStorage.length; i++) {
          const name = window.localStorage.key(i)
          if (name && name.startsWith('superglass.dock')) kept[name] = window.localStorage.getItem(name)
        }
      } catch {
        return null
      }
      const view = arg ?? ui.factoryView
      const mine = ui.dock?.[view] ?? null
      return { kept, view, open: typeof mine?.open === 'boolean' ? mine.open : null }
    }

    case 'hold': {
      // 6.7 as a person meets it: the playback's hold on the camera, and where
      // the shapes of the step in hand stand against the part of the stage that the cards and bars of the
      // interface leave free. Read from the page as it is drawn: the boxes of what floats over the stage, the
      // scene's camera, and the relief of each shape's picture. Nothing is written.
      const root = app.bridge?.root ?? null
      const canvas = root?.gl?.domElement ?? null
      const camera = root?.camera ?? null
      const scene = root?.scene ?? null
      if (!run || !canvas || !camera || !scene) return null
      const stage = canvas.getBoundingClientRect()
      if (!(stage.width > 0) || !(stage.height > 0)) return null
      const round = (n) => Math.round(n * 10) / 10
      // What floats over the stage, in pixels of the stage. A card is taller than a bar (64 px).
      const floats = []
      for (const el of document.querySelectorAll('.app__overlay [role="toolbar"], .app__overlay [data-stage-bar]')) {
        if (!shown(el)) continue
        const box = el.getBoundingClientRect()
        const x0 = Math.max(box.left - stage.left, 0)
        const y0 = Math.max(box.top - stage.top, 0)
        const x1 = Math.min(box.right - stage.left, stage.width)
        const y1 = Math.min(box.bottom - stage.top, stage.height)
        if (x1 <= x0 || y1 <= y0) continue
        floats.push({ x0, y0, x1, y1, card: y1 - y0 > 64, view: el.getAttribute('data-testid') === 'stage-card' })
      }
      // The free part, by the rule a fit frames into: a card along the left or the right edge
      // takes its column, a bar along the top or the foot its height, and a card in the corner at the foot (the
      // legend) nothing. (The rule's caps, 45% a side, bind on no stage of the walk's size.)
      const free = { x0: 0, y0: 0, x1: stage.width, y1: stage.height }
      for (const box of floats) {
        const left = box.x0 <= 16
        const right = stage.width - box.x1 <= 16
        const top = box.y0 <= 16
        const foot = stage.height - box.y1 <= 16
        if (box.card && left !== right) {
          if (!top && stage.height - box.y1 <= 64) continue
          if (left) free.x0 = Math.max(free.x0, box.x1)
          else free.x1 = Math.min(free.x1, box.x0)
        } else if (top !== foot) {
          if (top) free.y0 = Math.max(free.y0, box.y1)
          else free.y1 = Math.min(free.y1, box.y0)
        }
      }
      const card = floats.find((box) => box.view) ?? null
      const point = new camera.position.constructor()
      /** The box on the stage, in pixels, of the picture the scene draws for a shape; null when it draws none. */
      const boxOf = (id) => {
        const group = scene.getObjectByName(`node:${id}`)
        if (!group) return null
        const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
        group.traverseVisible((part) => {
          if (!part.isMesh) return
          const material = Array.isArray(part.material) ? part.material[0] : part.material
          const colours = part.geometry?.getAttribute?.('color')
          if (!(colours && colours.count > 0 && material?.vertexColors === true && material.isMeshBasicMaterial !== true)) return
          const at = part.geometry.getAttribute('position')
          if (!at) return
          const low = [Infinity, Infinity, Infinity]
          const high = [-Infinity, -Infinity, -Infinity]
          for (let i = 0; i < at.count; i++) {
            const here = [at.getX(i), at.getY(i), at.getZ(i)]
            for (let axis = 0; axis < 3; axis++) {
              if (here[axis] < low[axis]) low[axis] = here[axis]
              if (here[axis] > high[axis]) high[axis] = here[axis]
            }
          }
          for (const x of [low[0], high[0]])
            for (const y of [low[1], high[1]])
              for (const z of [low[2], high[2]]) {
                point.set(x, y, z).applyMatrix4(part.matrixWorld).project(camera)
                const px = ((point.x + 1) / 2) * stage.width
                const py = ((1 - point.y) / 2) * stage.height
                box.x0 = Math.min(box.x0, px)
                box.x1 = Math.max(box.x1, px)
                box.y0 = Math.min(box.y0, py)
                box.y1 = Math.max(box.y1, py)
              }
        })
        return box.x1 >= box.x0 && Number.isFinite(box.x0 + box.x1 + box.y0 + box.y1) ? box : null
      }
      /** How far a box reaches beyond the free part, in pixels: 0 when it stands inside it. */
      const beyond = (box) => Math.max(free.x0 - box.x0, box.x1 - free.x1, free.y0 - box.y0, box.y1 - free.y1, 0)
      /** How deep a box lies under the view's card, in pixels each way: 0 or less when it is clear of it. */
      const under = (box) => (card ? Math.min(Math.min(box.x1, card.x1) - Math.max(box.x0, card.x0), Math.min(box.y1, card.y1) - Math.max(box.y0, card.y0)) : 0)
      // The step in hand: the shapes its beat touches, from the list the playback itself counts in
      // (`beatsOf` of src/factory/runStore.ts). Null when the run is not in steps or cannot be read.
      let ids = null
      try {
        const read = reader()
        if (read && run.motion === 'beats' && run.beat >= 0) {
          const beats = run.followCase === null || run.followCase === undefined ? read.beats() : read.beats({ case: run.followCase })
          if (beats.length === run.beats) ids = [...(beats[run.beat]?.nodes ?? [])].filter((id) => doc.nodes[id])
        }
      } catch {
        ids = null
      }
      return {
        held: run.cameraHeld === true,
        stage: { w: round(stage.width), h: round(stage.height) },
        free: { x: round(free.x0), y: round(free.y0), w: round(free.x1 - free.x0), h: round(free.y1 - free.y0) },
        card: card ? { x: round(card.x0), y: round(card.y0), w: round(card.x1 - card.x0), h: round(card.y1 - card.y0) } : null,
        step:
          ids === null
            ? null
            : ids.map((id) => {
                const box = boxOf(id)
                return { id, label: label(id), layer: doc.nodes[id].layerId ?? null, drawn: box !== null, at: box ? [Math.round(box.x0), Math.round(box.y0), Math.round(box.x1), Math.round(box.y1)] : null, beyond: box ? round(beyond(box)) : null, under: box ? round(under(box)) : null }
              }),
        // For the log: the shapes of the whole drawing that lie under the view's card by more than 2 px each way.
        underCard: card
          ? Object.values(doc.nodes)
              .filter((node) => node.kind !== 'zone')
              .filter((node) => {
                const box = boxOf(node.id)
                return box !== null && under(box) > 2
              })
              .map((node) => flat(node.label))
          : [],
      }
    }

    case 'figures': {
      // The figures of the run on the stage, from the engine as it is now (14.2, the second pass). The record in
      // the store is what the page's sentences are said of. Here the same run is worked out a second time, by
      // the engine from the drawing as it stands at this moment (the scenario in hand, the record's part,
      // what-if and luck), and said by the words module: a sentence on the page is held to what the engine
      // gives now, never to a number written down somewhere. With a what-if on the stage the run without it is
      // worked out as well: every "was" of the card is said of that one.
      if (!run?.run || typeof factory.engine?.simulate !== 'function' || typeof factory.factoryGraph !== 'function' || typeof factory.openScenario !== 'function') return null
      const record = run.run
      const graph = factory.factoryGraph()
      const scenario = factory.openScenario()
      const words = factory.words ?? {}
      const said = (name, value) => (typeof words[name] === 'function' && value !== null && value !== undefined ? words[name](value) : null)
      const shape = (id) => (id ? flat(doc.nodes[graph.stations.get(id)?.nodeId ?? '']?.label ?? record.names?.[id] ?? id) : null)
      const work = (whatIf) =>
        factory.engine.simulate(graph, scenario, { part: record.part, seed: record.seed, whatIf, ...(record.asDrawn ? { asDrawn: true } : {}), ...(record.detail === 'light' ? { detail: 'light' } : {}) })
      const told = (made, was) => {
        const read = factory.engine.readRun(made, graph)
        const all = read.cases()
        const lead = all.find((one) => one.lead) ?? null
        const totals = made.totals
        const at = totals.bottleneck
        let verdict = null
        try {
          if (typeof factory.simulate?.verdict === 'function') {
            const answer = factory.simulate.verdict(made, graph, read, was ?? null)
            verdict = { kind: answer.kind, say: answer.say, more: answer.more ?? null, at: shape(answer.at ?? null) }
          }
        } catch {
          verdict = null
        }
        return {
          started: totals.started,
          done: totals.done,
          failed: totals.failed,
          dropped: totals.dropped,
          open: totals.open,
          escaped: totals.escaped,
          cost: totals.cost,
          costPerDone: totals.costPerDone,
          touches: totals.touches,
          typical: totals.leadTime?.typical ?? null,
          slow: totals.leadTime?.slow ?? null,
          ended: made.ended,
          items: made.items.length,
          spans: made.spans.length,
          bottleneck: shape(at),
          line: at ? (made.stations[at]?.longestLine ?? null) : null,
          cases: all.length,
          // Every piece of work, with its figures as the words module says them: what a row of Observe's dock says.
          work: all.map((one) => ({ name: one.name, fate: one.fate, at: shape(one.at), took: one.ended === null ? null : said('formatSpan', one.ended - one.born), cost: said('formatMoney', one.cost) })),
          lead: lead ? { name: lead.name, fate: lead.fate, at: shape(lead.at), cost: lead.cost, took: lead.ended === null ? null : lead.ended - lead.born, touches: lead.touches } : null,
          headline: typeof words.runHeadline === 'function' ? words.runHeadline(made, graph) : null,
          verdict,
          // What Simulate says the what-if changed (10.5), of this run against the one without it: the line under
          // the verdict. Null when it has nothing to say; left out where no run is compared or it cannot be asked.
          ...(() => {
            if (!was || !staged || typeof factory.simulate?.whatChanged !== 'function') return {}
            try {
              return { changed: factory.simulate.whatChanged(made, was, graph, { scenario, whatIf: staged }) ?? null }
            } catch {
              return {}
            }
          })(),
          // The shape Simulate says to change for this run (10.3): whoever serves the line work waits in longest.
          toChange: (() => {
            try {
              return typeof factory.simulate?.shapeToChange === 'function' ? shape(factory.simulate.shapeToChange(made, graph, read)) : null
            } catch {
              return null
            }
          })(),
          said: {
            typical: said('formatSpan', totals.leadTime?.typical),
            slow: said('formatSpan', totals.leadTime?.slow),
            ended: said('formatSpan', made.ended),
            cost: said('formatMoney', totals.cost),
            each: said('formatMoney', totals.costPerDone),
            done: said('formatCount', totals.done),
            started: said('formatCount', totals.started),
            line: at ? said('formatCount', made.stations[at]?.longestLine) : null,
            leadTook: lead && lead.ended !== null ? said('formatSpan', lead.ended - lead.born) : null,
            leadCost: lead ? said('formatMoney', lead.cost) : null,
          },
        }
      }
      // What the what-if on the stage changes, as the scenario in hand holds it: where, and which numbers.
      const staged = record.whatIf ? ((scenario.whatIfs ?? []).find((one) => one.id === record.whatIf.id) ?? null) : null
      const changes = staged
        ? (staged.changes ?? []).map((change) => ({
            at: 'node' in change.target ? label(change.target.node) : 'concept' in change.target ? `every ${change.target.concept}` : 'a connector',
            set: Object.entries(change.set ?? {}).map(([name, value]) => `${name}: ${JSON.stringify(value)}`),
            values: Object.values(change.set ?? {}),
          }))
        : null
      const out = { engine: factory.engine.ENGINE_VERSION ?? null, part: record.part, whatIf: record.whatIf?.name ?? null, changes, luck: record.seed, scenario: flat(scenario.name), store: null, now: null, drawn: null, error: null }
      try {
        const drawn = record.whatIf ? work(null) : null
        out.store = told(record, drawn)
        out.now = told(work(record.whatIf?.id ?? null), drawn)
        out.drawn = drawn ? told(drawn, null) : null
      } catch (error) {
        out.error = flat(String(error?.message ?? error)).slice(0, 200)
      }
      return out
    }

    case 'traceRow': {
      // A row of the trace in the dock, from the engine as it is now (14.2): the run on the stage is worked out
      // again, the trace of the piece of work in hand is read from that run by Observe's pure half
      // (`factory.observe`: traceOf, findRow, sayRow, cells), folded as the dock folds it, and the row of this
      // id (`arg`) is said: its sentence, and what its cells print for how long it took and what it cost.
      const observe = factory.observe ?? {}
      if (!run?.run || typeof factory.engine?.simulate !== 'function' || typeof factory.factoryGraph !== 'function' || typeof factory.openScenario !== 'function') return null
      if (typeof observe.traceOf !== 'function' || typeof observe.findRow !== 'function' || typeof observe.sayRow !== 'function' || typeof observe.cells?.took !== 'function') return null
      if (typeof arg !== 'string' || run.followCase === null || run.followCase === undefined) return null
      const record = run.run
      try {
        const graph = factory.factoryGraph()
        const made = factory.engine.simulate(graph, factory.openScenario(), {
          part: record.part,
          seed: record.seed,
          whatIf: record.whatIf?.id ?? null,
          ...(record.asDrawn ? { asDrawn: true } : {}),
          ...(record.detail === 'light' ? { detail: 'light' } : {}),
        })
        const read = factory.engine.readRun(made, graph)
        const names = new Map(read.cases().map((one) => [one.case, one.name]))
        const fold = observe.useObserve?.getState?.().fold
        const trace = observe.traceOf(made, graph, read, run.followCase, typeof fold === 'boolean' ? { fold } : undefined)
        const row = observe.findRow(trace, arg)
        if (!row) return { found: false, rows: trace.rows.size, work: names.get(run.followCase) ?? null }
        return {
          found: true,
          type: row.type,
          work: names.get(run.followCase) ?? null,
          at: row.station ? flat(doc.nodes[graph.stations.get(row.station)?.nodeId ?? '']?.label ?? row.title) : null,
          says: flat(observe.sayRow(row, { doc, run: made, graph, workName: (id) => names.get(id) ?? 'A piece of work' })),
          seconds: row.end - row.start,
          took: observe.cells.took(row.end - row.start),
          cost: typeof observe.cells.cost === 'function' ? observe.cells.cost(row.costAll) : null,
        }
      } catch (error) {
        return { error: flat(String(error?.message ?? error)).slice(0, 200) }
      }
    }

    default:
      return null
  }
}

/** Reads one thing of the page (see `readPage`). Null when the page cannot be read. */
async function read(page, what, arg = null) {
  try {
    return await page.evaluate(`(${readPage.toString()})(${JSON.stringify(what)}, ${JSON.stringify(arg)})`)
  } catch {
    return null
  }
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

/** One settled frame: two frames drawn, and a moment for what follows a change of the store. */
async function settle(page, ms = 250) {
  await frames(page, 2)
  await pause(page, ms)
}

/** Presses one physical key (or chord) and lets the page settle. */
async function press(page, key, ms = 250) {
  await page.keyboard.press(key)
  await settle(page, ms)
}

/**
 * Lets the page draw so many frames, and waits at least so long. Where WebGL is drawn in software a frame of
 * the reference in motion takes a seventh of a second and now and then a third, so what the walk waits for on
 * the stage is counted in frames drawn, not in milliseconds that were enough on a graphics card.
 */
async function frames(page, count = 3, least = 0) {
  const began = Date.now()
  try {
    await page.evaluate(
      (wanted) =>
        new Promise((done) => {
          let left = wanted
          const tick = () => (--left <= 0 ? done(null) : requestAnimationFrame(tick))
          requestAnimationFrame(tick)
          // A page that draws no frame at all is not waited for: every wait of the walk has a limit.
          setTimeout(() => done(null), 3000)
        }),
      count,
    )
  } catch {
    // A page that is navigating draws no frame of the app: the wait below is all there is.
  }
  const rest = least - (Date.now() - began)
  if (rest > 0) await pause(page, rest)
}

/**
 * The camera once it has come to rest: two readings alike with three frames drawn between them (a camera in
 * flight moves at every frame), or where it is when the limit is reached.
 */
async function restingPose(page, limit = 8000) {
  const end = Date.now() + limit
  let before = await read(page, 'pose')
  for (;;) {
    await frames(page, 3, 160)
    const now = await read(page, 'pose')
    if (JSON.stringify(now) === JSON.stringify(before) || Date.now() > end) return now
    before = now
  }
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
    () => read(page, 'ready'),
    (ready) => ready === true,
    { limit: 30_000 },
  )
  await settle(page, 700)
}

/**
 * True when the app is on the page. Where it is not (it never came up, or the page was lost on the way) that is
 * one failed expectation of the step, which then has nothing to walk: the walk says so once a step and does not
 * wait out every limit of a step on an empty page.
 */
async function appIsUp(page, expect, step) {
  const up = await until(
    page,
    () => read(page, 'ready'),
    (ready) => ready === true,
    { limit: 4000 },
  )
  if (up === true) return true
  expect({ expectation: `${step} the app is on the page`, expected: 'the app, up, as the step before left it' }, 'the page holds no app: it did not come up, or it was lost on the way', false)
  return false
}

/** The run on the stage once it is worked out (or what the store says when the limit is reached). */
const runReady = (page, limit = 60_000) =>
  until(
    page,
    () => read(page, 'state'),
    (state) => state?.run?.status === 'ready' && state.run.has,
    { limit },
  )

/**
 * What a browser that has run the app before holds (2.11): a diagram of its own in the autosave slot and the
 * theme it was left in, and no key of the AI factory. Runs in the page before the app does, at every load: it
 * writes only where the slot is empty, so what the walk does afterwards is kept as a browser keeps it.
 */
function seedBrowser({ key, text, theme, firstWave }) {
  try {
    // Only where the app is opened as in (a), with no address options: a page that is opened on an example (the
    // steps of checks 26 to 28 open the reference so) is left as that browser has it.
    if (window.location.search !== '') return
    if (window.localStorage.getItem(key) !== null) return
    window.localStorage.setItem(key, window.sessionStorage.getItem('walk.seed') ?? text)
    window.localStorage.setItem('superglass.theme', theme)
    // And what the app it ran before left beside the diagram.
    for (const [name, value] of Object.entries(firstWave ?? {})) window.localStorage.setItem(name, value)
  } catch {
    // A page with no storage is not the app's.
  }
}

/**
 * What an earlier build of the app wrote into a browser at every load, here under today's word (that build spelled
 * its keys with the word before today's, and the app's door treats every word alike: src/store/wordInUse.test.ts): the
 * docks of all four views, closed, and a mark of Build's. A person's browser may have run that build, so the browser
 * of (a) holds them too. This build keeps its docks under a key of its own, `superglass.dock.2`, and does not read
 * the earlier record: step (f) holds that Observe's dock has its rows all the same, and that
 * the older record is left where it is.
 */
const FIRST_WAVE_KEYS = {
  'superglass.dock': JSON.stringify({ build: { open: false, height: 200 }, story: { open: false, height: 240 }, simulate: { open: false, height: 240 }, observe: { open: false, height: 240 } }),
  'superglass.build.dockStarted': 'started',
}

/* ------------------------------------------------------- check 25, at every switch */

/**
 * Presses the chord of a view and holds check 25 to what the stage shows after one settled frame: nothing of
 * the view that was left is still there, and every plate is the open view's.
 */
async function switchView(page, { expect, log }, chord, to) {
  const before = await read(page, 'stage')
  const from = (await read(page, 'state'))?.view ?? null
  await press(page, chord, 400)
  const state = await until(
    page,
    () => read(page, 'state'),
    (now) => now?.view === to,
    { limit: 5000 },
  )
  await settle(page, 300)
  const name = VIEW_NAMES[to]
  const left = VIEW_NAMES[from] ?? 'the view before'
  expect({ expectation: `${chord.replace('Digit', '')} opens ${name}`, expected: `the view ${name}, its tab chosen` }, `the view ${VIEW_NAMES[state?.view] ?? 'none'}, the tab "${state?.tab ?? 'none'}" chosen`, state?.view === to && same(state?.tab, name))
  const after = await read(page, 'stage')
  if (!before || !after) {
    expect(`check 25: nothing of ${left} is left on the stage in ${name}`, 'the run store could not be read', 'not yet')
    return state
  }
  const stayed = []
  for (const plate of before.plates) if (after.plates.some((now) => now.id === plate.id && now.text === plate.text)) stayed.push(`the plate "${plate.title ?? plate.text}" (${plate.id})`)
  if (before.caption && after.caption && before.caption.text === after.caption.text) stayed.push(`the caption "${before.caption.text}"`)
  if (before.spotlight && after.spotlight && JSON.stringify(before.spotlight.nodes) === JSON.stringify(after.spotlight.nodes) && JSON.stringify(before.spotlight.edges) === JSON.stringify(after.spotlight.edges))
    stayed.push(`the light on ${some(before.spotlight.labels, 4)}`)
  const had = [`${before.plates.length} plate${before.plates.length === 1 ? '' : 's'}`, before.caption ? 'a caption' : 'no caption', before.spotlight ? 'a spotlight' : 'no spotlight'].join(', ')
  const hadNothing = before.plates.length === 0 && !before.caption && !before.spotlight
  expect(
    { expectation: `check 25: nothing of ${left} is left on the stage in ${name}`, expected: `no plate, caption or spotlight that ${left} had put there` },
    stayed.length > 0 ? `still there after the switch: ${stayed.join('; ')}` : hadNothing ? `${left} had nothing on the stage to leave (${had})` : `${left} had ${had}; none of it is there after the switch`,
    stayed.length === 0,
  )
  // Said plainly, so that nobody reads more into the line above than it held.
  if (hadNothing) log?.(`Check 25 had nothing to hold at this switch: ${left} had put no plate, caption or spotlight on the stage.`)
  // Whose a plate is: by its owner (the store fills it); until that is there, by the head of its id.
  const ownerOf = (plate) => plate.owner ?? (/^([a-z]+)[:-]/.exec(plate.id)?.[1] ?? null)
  const others = after.plates.filter((plate) => ownerOf(plate) !== to)
  const unsigned = after.plates.filter((plate) => plate.owner === null)
  expect(
    { expectation: `check 25: every plate on the stage in ${name} is ${name}'s`, expected: `each plate's owner is "${to}"` },
    after.plates.length === 0
      ? 'no plate on the stage'
      : others.length > 0
        ? `not ${name}'s: ${some(others.map((plate) => `"${plate.title ?? plate.text}" (${plate.id}, owner ${ownerOf(plate) ?? 'unknown'})`), 4)}`
        : `${after.plates.length} plate${after.plates.length === 1 ? '' : 's'}, all ${name}'s${unsigned.length > 0 ? ' by their ids: the store gives a plate no owner yet' : ' by their owner'}`,
    others.length === 0 ? (unsigned.length > 0 ? 'not yet' : true) : false,
  )
  return state
}

/* --------------------------------------------------------------- check 1, (a) to (g) */

/** What the steps of check 1 hand on to each other: the sentence of (c), where the shapes stood, the scenario's name. */
const newMemory = (base = '') => ({ base, sentence: null, lead: null, places: null, scenario: null, seeded: null, secondSeed: false, card: false, loadTotals: null })

function checkOneSteps(kept = newMemory()) {
  return [
    {
      name: 'a-own-diagram',
      async run(page, { theme, expect, log }) {
        const first = fs.readFileSync(SEED_FILE, 'utf8')
        await page.addInitScript(seedBrowser, { key: AUTOSAVE_KEY, text: first, theme, firstWave: FIRST_WAVE_KEYS })
        await open(page, `${kept.base}/`)
        kept.seeded = JSON.parse(first)

        // Before (a): the walk must not blame the product for a red mark that is right. Advice is asked of the
        // seed; one that would not run gives way to an example saved as a document.
        const asked = await until(
          page,
          () => read(page, 'advice'),
          (answer) => answer !== null,
          { limit: 10_000 },
        )
        if (asked && (asked.takingPart === 0 || asked.willNotRun.length > 0)) {
          log(
            `The seed (${path.basename(SEED_FILE)}) ${asked.takingPart === 0 ? 'has no shape that takes part' : `has ${asked.willNotRun.length} finding(s) that will not run: ${some(asked.willNotRun, 2)}`}. Seeding the example "${SECOND_SEED}" saved as a document instead.`,
          )
          await open(page, `${kept.base}/?sample=${SECOND_SEED}`)
          const text = await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
          await page.evaluate((own) => {
            window.localStorage.clear()
            window.sessionStorage.clear()
            window.sessionStorage.setItem('walk.seed', own)
          }, text)
          await open(page, `${kept.base}/`)
          kept.seeded = JSON.parse(text)
          kept.secondSeed = true
        } else if (asked) {
          // The number a reader finds on the page first (Build's Design tab says it of the diagram on the stage),
          // then what else was counted.
          const inside = asked.takingPart - asked.onStage
          log(
            `Advice on the seed: ${asked.onStage === 1 ? '1 shape' : `${asked.onStage} shapes`} of the diagram on the stage take${asked.onStage === 1 ? 's' : ''} part${inside > 0 ? ` (${asked.takingPart} with the shapes of the diagrams inside them)` : ''}; nothing that will not run.`,
          )
        } else {
          log('Advice could not be asked of the seed: the walk goes on with it.')
        }

        // The page once it has settled: the card, the strip and the bar are waited for (each wait has its
        // limit) and then read, whatever they say by then.
        const welcome = await until(
          page,
          () => read(page, 'welcome'),
          (card) => !!card && card.count > 0 && card.focusInside,
          { limit: 8000 },
        )
        const strip = await until(
          page,
          () => read(page, 'strip'),
          (now) => !!now && now.chip !== null && now.headline === null,
          { limit: 8000 },
        )
        const bar = await until(
          page,
          () => read(page, 'bar'),
          (now) => !!now,
          { limit: 4000 },
        )

        const state = await read(page, 'state')
        const shapes = (await read(page, 'shapes')) ?? []
        const seedShapes = Object.values(kept.seeded.nodes ?? {})
        expect(
          { expectation: '(a) their own diagram', expected: `"${kept.seeded.name}" with its ${seedShapes.length} shapes, not the reference` },
          `"${state?.doc.name}" with ${state?.doc.shapes} shapes`,
          !!state && state.doc.id === kept.seeded.id && state.doc.name === kept.seeded.name && state.doc.shapes === seedShapes.length && seedShapes.length > 0,
        )
        expect({ expectation: '(a) in AI factory', expected: 'the interface AI factory, with its strip' }, `the interface "${state?.app}", ${state?.strip ? 'with' : 'without'} the strip`, state?.app === 'factory' && state.strip === true)
        expect({ expectation: '(a) in Build', expected: 'the view Build, its tab chosen' }, `the view "${state?.view}", the tab "${state?.tab ?? 'none'}" chosen`, state?.view === 'build' && same(state?.tab, 'Build'))
        const moved = seedShapes.filter((seed) => {
          const now = shapes.find((shape) => shape.id === seed.id)
          return !now || now.x !== seed.position.x || now.z !== seed.position.z || now.label !== flat(seed.label)
        })
        expect(
          { expectation: '(a) as they left it', expected: 'every shape of the seed where it was, with its words' },
          moved.length === 0 ? `${shapes.length} shapes, each where the seed has it` : `${moved.length} shapes differ: ${some(moved.map((shape) => flat(shape.label)), 4)}`,
          shapes.length > 0 && moved.length === 0,
        )
        // Section 16: each check in the dark theme and again in the light one. The browser was left in this
        // pass's theme (the seed); a pass that is not in its theme would be the other pass walked twice.
        expect(
          { expectation: `(a) in the ${theme} theme, as they left it`, expected: `the app and the page in the ${theme} theme` },
          `the app's theme is "${state?.theme}", the page's "${state?.pageTheme}"`,
          state?.theme === theme && state.pageTheme === theme,
        )

        const looks = await read(page, 'looks')
        if (!looks) {
          expect('(a) no numbers under shapes they never set', 'the stage contract could not be read', 'not yet')
          expect('(a) no marks', 'the stage contract could not be read', 'not yet')
        } else {
          // A shape that holds a number of its own rightly has its line (8.2): only the second seed has such shapes.
          const ownNumbers = new Set(shapes.filter((shape) => shape.own.length > 0).map((shape) => shape.id))
          const lined = looks.filter((look) => look.badge !== null && !ownNumbers.has(look.id))
          expect(
            { expectation: '(a) no numbers under shapes they never set', expected: 'no line under any shape that holds no number of its own' },
            lined.length === 0 ? `${looks.length} shapes, no line under any${ownNumbers.size > 0 ? ` but the ${ownNumbers.size} that hold numbers of their own` : ''}` : `${lined.length} shape${lined.length === 1 ? ' has' : 's have'} a line: ${some(lined.map((look) => `${look.label} "${look.badge}"`), 4)}`,
            looks.length > 0 && lined.length === 0,
          )
          const marked = looks.filter((look) => look.mark !== null)
          expect(
            { expectation: '(a) no marks', expected: 'no mark on any shape' },
            marked.length === 0 ? `${looks.length} shapes, no mark on any` : `${marked.length} shape${marked.length === 1 ? ' is' : 's are'} marked: ${some(marked.map((look) => `${look.label} (${look.mark})`), 4)}`,
            looks.length > 0 && marked.length === 0,
          )
        }

        if (!bar) {
          expect('(a) a playback bar of three buttons', 'no playback bar on the page', 'not yet')
          expect('(a) and Present in the bar', 'no playback bar on the page', 'not yet')
        } else {
          const three = [/^(play|pause)\b/i, /^next step\b/i, /^send one\b/i]
          const present = bar.buttons.filter((name) => /^present\b/i.test(name))
          const others = bar.buttons.filter((name) => !/^present\b/i.test(name) && !three.some((re) => re.test(name)))
          expect(
            { expectation: '(a) a playback bar of three buttons', expected: 'Play, Next step and Send one, and no other until something has run' },
            `${bar.buttons.length} buttons: ${some(bar.buttons, 10)}`,
            three.every((re) => bar.buttons.some((name) => re.test(name))) && others.length === 0,
          )
          expect({ expectation: '(a) and Present in the bar', expected: 'one button "Present"' }, present.length > 0 ? `"${present.join('", "')}"` : 'no button named Present in the bar', present.length === 1 ? true : present.length === 0 ? 'not yet' : false)
        }

        // No headline before the first run: what may stand in the chip alone ("3 worth fixing", 2.5) is the drawing's own.
        expect(
          { expectation: '(a) the strip says nothing before the first run', expected: 'no headline' },
          !strip || strip.chip === null ? 'no run chip on the page' : strip.headline !== null ? `the headline "${strip.headline}" (the whole chip: "${strip.chip}")` : strip.chip === '' ? 'no headline: the chip is empty' : `no headline; the chip says "${strip.chip}"`,
          !strip || strip.chip === null ? 'not yet' : strip.headline === null,
        )

        kept.card = !!welcome && welcome.count > 0
        expect(
          { expectation: '(a) one card, "AI factory"', expected: 'one card that begins "AI factory" over the sentence of the views' },
          !welcome || welcome.count === 0 ? 'no such card on the page' : `${welcome.count} card${welcome.count === 1 ? '' : 's'}: "${welcome.text}"`,
          !welcome || welcome.count === 0 ? 'not yet' : welcome.count === 1,
        )
        expect(
          { expectation: '(a) the card has the keyboard', expected: 'the focus on its first button, "Open Agent platform 2027"' },
          !welcome || welcome.count === 0 ? 'no such card on the page' : welcome.focusInside ? `the focus is on "${welcome.focusOn}"` : `the focus is not in the card (its buttons: ${some(welcome.buttons)})`,
          !welcome || welcome.count === 0 ? 'not yet' : welcome.focusFirst && /^open agent platform 2027/i.test(welcome.focusOn ?? ''),
        )
      },
    },

    {
      name: 'b-reference',
      async run(page, { expect, log }) {
        if (!(await appIsUp(page, expect, '(b)'))) return
        await press(page, 'Enter', 400)
        let state = await until(
          page,
          () => read(page, 'state'),
          (now) => now?.doc.name === REFERENCE,
          { limit: 15_000 },
        )
        expect(
          { expectation: '(b) Enter on the card opens the platform', expected: `the diagram "${REFERENCE}"` },
          `the diagram "${state?.doc.name}"`,
          state?.doc.name === REFERENCE ? true : (await read(page, 'welcome'))?.count ? false : 'not yet',
        )
        if (state?.doc.name !== REFERENCE) {
          // So that what comes after can be tried at all: the reference by its address. Not by the keyboard,
          // which the expectation above has already said.
          log(`Enter did not open the reference. The walk goes on from the address ?sample=${REFERENCE_ID}: from here on it is not by keyboard alone.`)
          await open(page, `${kept.base}/?sample=${REFERENCE_ID}`)
          state = await read(page, 'state')
        }
        // The view mode, the card going, the legend and the picker are waited for (each wait has its limit)
        // and then read, whatever they say by then.
        state =
          (await until(
            page,
            () => read(page, 'state'),
            (now) => now?.mode === '3d',
            { limit: 8000 },
          )) ?? state
        const welcome = await until(
          page,
          () => read(page, 'welcome'),
          (card) => !card || !card.count,
          { limit: 4000 },
        )
        expect(
          { expectation: '(b) the card is gone', expected: 'the card of (a) is no longer on the page' },
          welcome?.count ? `${welcome.count} still on the page` : kept.card ? 'none on the page' : 'there was no card in (a) to go',
          welcome?.count ? false : kept.card ? true : 'not yet',
        )
        expect({ expectation: '(b) on eight layers', expected: '8 layers' }, `${state?.doc.layers} layers`, state?.doc.layers === 8)
        expect({ expectation: '(b) in 3D', expected: 'the 3D view' }, `the ${state?.mode} view`, state?.mode === '3d')
        const shapes = (await read(page, 'shapes')) ?? []
        expect({ expectation: '(b) the platform: fifty-one shapes', expected: '51 shapes' }, `${shapes.length} shapes, ${state?.doc.connectors ?? '?'} connectors`, shapes.length === 51)
        const parts = shapes.filter((shape) => shape.kind !== 'zone')
        // A part is a picture when a person sees one: the document says so, the page finds its artwork, and the
        // scene holds that picture's relief under the shape's name. (A shape whose artwork cannot be found is
        // still a picture in the document, and the stage draws it as a plain block.) Why a part is none, in
        // words; null when it is one, or when the page cannot say.
        const whyBare = (shape) =>
          shape.kind !== 'art'
            ? `the document says "${shape.kind}", not a picture`
            : shape.artwork === false
              ? `${shape.ownArt ? 'the artwork it carries cannot be read' : `its artwork${shape.art ? ` "${shape.art}"` : ''} cannot be found`}, so the stage draws a plain block`
              : shape.drawn === 'block'
                ? 'drawn as a plain block: the scene holds no relief of its picture'
                : shape.drawn === 'nothing'
                  ? 'the scene holds no such shape'
                  : null
        const bare = parts.filter((shape) => whyBare(shape) !== null)
        const untold = parts.filter((shape) => whyBare(shape) === null && (shape.artwork !== true || shape.drawn !== 'picture'))
        expect(
          { expectation: '(b) every part a picture', expected: 'every shape that is not a zone is a picture: in the document, with its artwork found, and drawn from it on the stage' },
          parts.length === 0
            ? `no shape that is not a zone, among ${shapes.length} shapes`
            : bare.length > 0
              ? `${bare.length} of ${parts.length} are not: ${some(bare.map((shape) => `${shape.label} (${whyBare(shape)})`), 5)}`
              : untold.length > 0
                ? `${parts.length} parts are pictures in the document; what the stage draws for ${untold.length === parts.length ? 'them' : `${untold.length} of them`} could not be read: ${untold[0].artwork === null ? 'the page gives no art registry to ask (window.__app.art.artworkFor)' : 'the scene could not be read'}`
                : `${parts.length} parts, each a picture: the document says so, its artwork is found, and the scene holds its relief; ${shapes.length - parts.length} zones`,
          parts.length === 0 || bare.length > 0 ? false : untold.length > 0 ? 'not yet' : true,
        )
        const legend = await until(
          page,
          () => read(page, 'legend'),
          (now) => !!now && same(now.title, 'Shapes show: nothing'),
          { limit: 6000 },
        )
        expect({ expectation: '(b) the legend says "Shapes show: nothing"', expected: '"Shapes show: nothing"' }, legend ? `"${legend.title}"` : 'no legend on the page', legend ? same(legend.title, 'Shapes show: nothing') : 'not yet')
        kept.places = shapes.map((shape) => ({ id: shape.id, label: shape.label, x: shape.x, z: shape.z }))
        kept.scenario =
          (
            await until(
              page,
              () => read(page, 'strip'),
              (now) => !!now?.scenario,
              { limit: 4000 },
            )
          )?.scenario ?? null
        expect({ expectation: `(b) the scenario in hand is the reference's first, "${SCENARIO}"`, expected: `the picker says "${SCENARIO}"` }, kept.scenario === null ? 'no scenario picker on the page' : `the picker says "${kept.scenario}"`, kept.scenario === null ? 'not yet' : kept.scenario.includes(SCENARIO))
        // Where the camera came to rest, for the reader of the log (7.4, A: in 3D the reference opens on its
        // saved view "Overview"). No expectation of check 1: the picture of this step shows it.
        const landed = await restingPose(page)
        const saved = await read(page, 'savedView', 'Overview')
        if (landed && saved) {
          const off = Math.max(...saved.position.map((n, axis) => Math.abs(n - landed.position[axis])))
          log(off <= 1 ? 'The camera came to rest on the saved view "Overview".' : `The camera came to rest ${Math.round(off)} away from the saved view "Overview".`)
        } else log(`The camera's place could not be compared with the saved view "Overview"${saved ? '' : ': the diagram has no view of that name'}.`)
      },
    },

    {
      name: 'c-lead',
      async run(page, { expect, log }) {
        if (!(await appIsUp(page, expect, '(c)'))) return
        await read(page, 'watchBeats')
        const watching = await read(page, 'watchStage')
        await press(page, PLAY_KEY, 300)
        const started = await until(
          page,
          () => read(page, 'state'),
          (now) => now?.run?.playing === true || (now?.run?.status === 'ready' && now.run.beats > 0 && now.run.beat >= now.run.beats - 1),
          { limit: 30_000 },
        )
        // To the end: each hop is under a second and its rest a second or two, so two minutes is generous.
        const ended = await until(
          page,
          () => read(page, 'state'),
          (now) => now?.run?.status === 'ready' && now.run.playing === false && now.run.beats > 0 && now.run.beat >= now.run.beats - 1,
          { limit: 150_000, every: 300 },
        )
        const seen = (await read(page, 'beatsSeen')) ?? []
        const drawn = await read(page, 'stageSeen')
        await settle(page, 400)
        const atEnd = !!ended?.run && ended.run.playing === false && ended.run.beats > 0 && ended.run.beat >= ended.run.beats - 1
        expect(
          { expectation: `(c) ${PLAY_KEY} plays the lead to its end`, expected: 'the playhead on the last hop, paused' },
          ended?.run ? `step ${ended.run.beat + 1} of ${ended.run.beats}, ${ended.run.playing ? 'playing' : 'paused'}, the run ${ended.run.status}${started?.run?.playing ? '' : ' (it was never seen playing)'}` : 'no run in the store',
          atEnd,
        )
        const cases = await read(page, 'cases')
        expect({ expectation: '(c) one piece of work', expected: '1 piece of work in the run' }, cases ? `${cases.count} in the run` : 'no run on the stage', cases ? cases.count === 1 : false)
        // And on the stage, as it played: what the scene was given to draw at each frame (the stage contract's
        // picture). The work itself; a call out is the small tile beside it.
        expect(
          { expectation: '(c) one piece of work is on the stage while it plays', expected: 'the lead on the stage in the frames drawn, and never a second piece of work beside it' },
          watching !== true || !drawn
            ? 'the stage contract gives no picture to read (stage.stagePicture)'
            : drawn.withWork === 0
              ? `${drawn.frames} frames were drawn while it played, and no piece of work was on the stage in any of them`
              : `work was on the stage in ${drawn.withWork} of ${drawn.frames} frames drawn: ${drawn.cases.length === 1 ? 'one piece of work' : `${drawn.cases.length} pieces of work`}, ${drawn.most === 1 ? 'never two at a time' : `${drawn.most} at a time`}${drawn.cases.length === 1 && cases?.lead && drawn.cases[0] === cases.lead.case ? ', the lead' : ''}; it rested at ${some(drawn.rested, 9)}`,
          watching !== true || !drawn ? 'not yet' : drawn.withWork > 0 && drawn.most === 1 && drawn.cases.length === 1 && !!cases?.lead && drawn.cases[0] === cases.lead.case,
        )
        expect({ expectation: "(c) the part is the lead's", expected: "the store's part and the run's are 'lead'" }, `the store's part is '${ended?.run?.part}', the run's '${ended?.run?.of}'`, ended?.run?.part === 'lead' && ended.run.of === 'lead')
        const visited = cases?.visited ?? []
        const missed = WORKFLOW.filter((name) => !visited.includes(name))
        const order = WORKFLOW.map((name) => visited.indexOf(name))
        const inOrder = order.every((at, index) => at >= 0 && (index === 0 || at > order[index - 1]))
        expect(
          { expectation: '(c) it walks the month-end workflow', expected: `its hops touch ${WORKFLOW.join(', ')}, in that order` },
          !cases
            ? 'no run on the stage'
            : missed.length > 0
              ? `its hops never touch ${missed.join(', ')}; they touch ${some(visited, 8)}`
              : inOrder
                ? `its hops touch all seven in that order, among ${visited.length} shapes`
                : `its hops touch all seven, in another order: ${WORKFLOW.map((name, index) => ({ name, at: order[index] }))
                    .sort((a, b) => a.at - b.at)
                    .map((one) => one.name)
                    .join(', ')}`,
          !!cases && missed.length === 0 && inOrder,
        )
        const rises = seen.filter((beat) => beat >= 0)
        const jumps = rises.filter((beat, index) => index > 0 && beat !== rises[index - 1] + 1)
        expect(
          { expectation: '(c) a hop at a time', expected: 'the step in hand rises by one from the first hop to the last' },
          rises.length < 2 ? `the step in hand was seen at ${say(seen)} only` : jumps.length === 0 ? `${rises.length} steps, ${rises[0] + 1} to ${rises[rises.length - 1] + 1}, each one after the one before` : `it went ${rises.map((beat) => beat + 1).join(', ')}`,
          rises.length >= 2 && jumps.length === 0 && rises[0] === 0 && !!ended?.run && rises[rises.length - 1] === ended.run.beats - 1,
        )
        const kind = cases?.lead?.kind ?? null
        // The kind's name as a line of the legend, or as a word of its own in a line that is no sentence (in
        // Build the lens is Nothing, so under the title the legend holds the kinds of work and nothing else).
        const names = (legend, name) => {
          const word = new RegExp(`(^|[^a-z])${name.replace(/[^a-z0-9 ]/gi, '.')}($|[^a-z])`, 'i')
          return legend.lines.some((line) => same(line, name) || (!line.includes('.') && word.test(line)))
        }
        const legend = await until(
          page,
          () => read(page, 'legend'),
          (now) => !!now && !!kind && names(now, kind),
          { limit: 5000 },
        )
        expect(
          { expectation: '(c) its kind can be told from the legend', expected: kind ? `the legend lists "${kind}"` : 'the legend lists the kind of the lead' },
          legend ? `the legend: ${say([legend.title, ...legend.lines])}` : 'no legend on the page',
          !legend ? 'not yet' : !!kind && names(legend, kind),
        )
        const done = /^Done in \S.*, \$\d[\d,.]*$/
        const strip = await until(
          page,
          () => read(page, 'strip'),
          (now) => !!now?.headline && done.test(now.headline),
          { limit: 6000 },
        )
        const sentence = strip?.headline ?? null
        // One sentence: the reference has nothing to fix (7.4), so nothing stands before it in the chip. After it
        // stands the chapter's line of what the lead waited for, and nothing else (ai-factory-toc.md, T2.6):
        // how much of its time it waited, or, where nothing held it, what the whole stream
        // does there with the one button that plays the stream.
        const after = lineOfWaits(strip)
        expect(
          { expectation: '(c) the strip ends on one sentence, "Done in …, $…"', expected: 'one sentence that begins "Done in " and has a sum of money; nothing before it in the chip, and after it only the line of what the lead waited for (T2.6)' },
          sentence === null ? 'no run chip on the page' : strip.chip === sentence ? `"${sentence}"` : `"${sentence}", and after it ${after.said}; the whole chip says "${strip.chip}"`,
          sentence === null ? 'not yet' : done.test(sentence) && after.ok,
        )
        kept.sentence = sentence
        kept.lead = cases?.lead ?? null
        log(`Kept for (d): ${sentence === null ? 'nothing' : `"${sentence}"`}; the lead is ${cases?.lead ? `"${cases.lead.name}", a ${cases.lead.kind}, ${cases.lead.fate} at ${cases.lead.at}` : 'unknown'}.`)
        // The second pass (14.2): the sentence's figures are the engine's, as it is now.
        const figures = await read(page, 'figures')
        holdToEngine(expect, log, '(c)', figures, sentence, 'lead')
        const lead = figures?.now?.lead ?? null
        const sums = sentence === null ? [] : moneyIn(sentence)
        expect(
          { expectation: "(c) the sentence's time and sum are the lead's own", expected: lead ? `"${figures.now.said.leadTook}" for the ${Math.round(lead.took ?? 0).toLocaleString('en-US')} s the lead took and "${figures.now.said.leadCost}" for its $${(lead.cost ?? 0).toFixed(4)}, as the words module says them` : "the lead's time and sum, from the engine" },
          sentence === null ? 'no run chip on the page' : !lead ? 'the engine gives no lead to compare with' : `"${sentence}"; the sum in it is ${sums.length === 1 ? `$${sums[0].toFixed(2)}` : `${sums.length} sums`}`,
          sentence === null || !figures || !figures.now ? 'not yet' : !!lead && lead.took !== null && !!figures.now.said.leadTook && !!figures.now.said.leadCost && sentence === `Done in ${figures.now.said.leadTook}, ${figures.now.said.leadCost}` && sums.length === 1 && Math.abs(sums[0] - lead.cost) <= 0.005 + 1e-9,
        )
      },
    },

    {
      name: 'd-story',
      async run(page, ctx) {
        const { expect, shot, log } = ctx
        if (!(await appIsUp(page, expect, '(d)'))) return
        await switchView(page, ctx, 'Shift+Digit2', 'story')
        await runReady(page, 30_000)
        const written = await read(page, 'steps', SCENARIO)
        const stops = []
        let said = null
        for (let stop = 1; stop <= 12; stop++) {
          await press(page, 'Quote', 200)
          // The stop and its caption are waited for (four seconds at most), then the camera's rest: a hop
          // glides for most of a second and the camera goes after it. Then the page is read, whatever it shows.
          const before = said
          await until(
            page,
            async () => ({ state: await read(page, 'state'), stage: await read(page, 'stage') }),
            (now) => now.state?.run?.beat === stop - 1 && !!now.stage?.caption && now.stage.caption.text !== before,
            { limit: 4000 },
          )
          const pose = await restingPose(page)
          // The last stop wears its end plate once the step has arrived (9.5), nine tenths of a second of
          // watching after the key. The camera has only the first half second of that, when it moves at all
          // (6.7), so its rest does not say that the step has arrived: on a graphics card the stage was read a
          // seventh of a second before the plate came. So the plate is waited for as well (four seconds at
          // most), as the plate of (f) is.
          if (stop === 12) {
            await until(
              page,
              () => read(page, 'stage'),
              (now) => !!now && now.plates.some((plate) => plate.on === 'shape' && same(plate.title ?? '', 'Done')),
              { limit: 4000 },
            )
          }
          const state = await read(page, 'state')
          const stage = await read(page, 'stage')
          const bar = await read(page, 'bar')
          // With the camera at rest: is its hold on, and where do the shapes of this step stand on the stage (6.7).
          const hold = await read(page, 'hold')
          said = stage?.caption?.text ?? null
          stops.push({ stop, beat: state?.run?.beat ?? null, beats: state?.run?.beats ?? null, readout: bar?.readout ?? null, caption: said, plates: stage?.plates ?? [], pose, hold })
          if (stop === 9) await shot('stop-9')
        }
        const places = stops.map((one) => (one.beat === null ? '?' : one.beat + 1))
        expect(
          { expectation: "(d) ' twelve times: twelve stops, the first press starting over at stop 1", expected: 'stops 1 to 12 of 12, one for each press' },
          `the stops were ${places.join(', ')} of ${stops[11].beats ?? '?'}; the bar said ${some([...new Set(stops.map((one) => one.readout ?? 'nothing'))], 3)}`,
          // The bar's own words where it shows them: at 1280 px it may fold them away, and then the store alone says.
          stops.every((one, index) => one.beat === index && (one.readout === null || one.readout.startsWith(`Step ${index + 1} of 12`))) && stops[11].beats === 12,
        )
        const silent = stops.filter((one) => !one.caption).map((one) => one.stop)
        const alike = stops.filter((one, index) => index > 0 && one.caption !== null && one.caption === stops[index - 1].caption).map((one) => one.stop)
        const notWritten = written ? stops.filter((one, index) => one.caption !== null && written[index] && one.caption !== written[index].caption).map((one) => one.stop) : []
        expect(
          { expectation: '(d) told in twelve stops with captions', expected: "a caption at every stop, each that step's own" },
          silent.length > 0
            ? `no caption at stop${silent.length === 1 ? '' : 's'} ${silent.join(', ')}`
            : alike.length > 0
              ? `stop${alike.length === 1 ? '' : 's'} ${alike.join(', ')} said what the stop before said`
              : notWritten.length > 0
                ? `stop${notWritten.length === 1 ? '' : 's'} ${notWritten.join(', ')} did not say what the scenario writes for that step`
                : `twelve captions, each its step's${written ? '' : ' (the scenario could not be read to compare)'}`,
          silent.length === 0 && alike.length === 0 && notWritten.length === 0 && (written?.length ?? 0) === 12,
        )
        for (const stop of [1, 9, 12]) {
          const said = stops[stop - 1].caption
          expect({ expectation: `(d) the caption of stop ${stop}`, expected: `"${CAPTIONS[stop]}"` }, said === null ? 'no caption' : `"${said}"`, said === CAPTIONS[stop])
        }
        // The name tag is a plate on the work itself (9.5), not on a shape: it goes where the work goes.
        const untagged = stops.filter((one) => !one.plates.some((plate) => plate.on === 'work' && `${plate.title ?? ''} ${plate.text}`.includes(LEAD))).map((one) => one.stop)
        expect(
          { expectation: `(d) the same piece of work, "${LEAD}", with a name tag`, expected: `at every stop a plate on the piece of work that names "${LEAD}"` },
          untagged.length === 0
            ? `a plate on the work names it at all twelve stops`
            : `no such plate at stop${untagged.length === 1 ? '' : 's'} ${untagged.join(', ')}; at stop ${untagged[0]} the plates were ${say(stops[untagged[0] - 1].plates.map((plate) => `${`${plate.title ?? ''} ${plate.text}`.trim()} (on ${plate.on === 'work' ? 'the work' : plate.at})`))}`,
          untagged.length === 0,
        )
        const cases = await read(page, 'cases')
        const state = await read(page, 'state')
        expect(
          { expectation: '(d) the same piece of work as in (c)', expected: `one piece of work, the lead of (c)${kept.lead ? ` ("${kept.lead.name}")` : ''}, named "${LEAD}", in the part 'lead'` },
          cases ? `${cases.count} in the run, the lead "${cases.lead?.name ?? 'none'}", ${kept.lead && cases.lead && cases.lead.case === kept.lead.case && cases.lead.name === kept.lead.name ? 'the one of (c)' : 'not the one of (c)'}, the part '${state?.run?.part}'` : 'no run on the stage',
          !!cases && cases.count === 1 && cases.lead?.name === LEAD && state?.run?.part === 'lead' && !!kept.lead && cases.lead.case === kept.lead.case && cases.lead.name === kept.lead.name,
        )
        // "The camera follows it across the layers" is read as 6.7 has it: at
        // every stop the camera's hold is on, and no shape of the step in hand stands outside the part of the
        // stage that Story's card and the bars leave free. Not "the camera moves at every step": with the whole
        // platform in view it has little to do. How often it stood differently is a line of the log.
        const unread = stops.filter((one) => !one.hold || one.hold.step === null).map((one) => one.stop)
        const letGo = stops.filter((one) => one.hold && !one.hold.held).map((one) => one.stop)
        expect(
          { expectation: "(d) the camera follows it across the layers: the camera's hold is on at every stop", expected: 'the hold on at all twelve stops (6.7: only a pan, an orbit or a zoom by the person lets go, and the walk makes none)' },
          unread.length === stops.length ? 'the hold could not be read (the run store, the scene and its camera)' : letGo.length === 0 ? `on at ${stops.filter((one) => one.hold?.held).length} of 12 stops` : `off at stop${letGo.length === 1 ? '' : 's'} ${letGo.join(', ')}`,
          stops.some((one) => !one.hold) ? 'not yet' : letGo.length === 0,
        )
        // Outside: a shape whose picture reaches more than 2 px beyond the free part, or that the scene does not draw.
        const reach = (shape) => !shape.drawn || shape.beyond > 2
        const outside = stops.filter((one) => one.hold?.step?.some(reach))
        const bare = stops.filter((one) => one.hold?.step && one.hold.step.length === 0).map((one) => one.stop)
        const free = stops.find((one) => one.hold)?.hold ?? null
        const layers = new Set(stops.flatMap((one) => (one.hold?.step ?? []).map((shape) => shape.layer)))
        expect(
          {
            expectation: '(d) the camera follows it across the layers: every shape of the step in hand stands in the free part of the stage',
            expected: "at each of the twelve stops the step's shapes, as the scene draws them, inside the part of the stage that Story's card and the bars leave free",
          },
          unread.length > 0
            ? `the shapes of the step in hand could not be read at stop${unread.length === 1 ? '' : 's'} ${unread.join(', ')}`
            : outside.length > 0
              ? `outside it at stop${outside.length === 1 ? '' : 's'} ${outside.map((one) => one.stop).join(', ')}: ${some(
                  outside.flatMap((one) => one.hold.step.filter(reach).map((shape) => `${shape.label} at stop ${one.stop} (${shape.drawn ? `${shape.beyond} px beyond it${shape.under > 2 ? `, ${shape.under} px under the card` : ''}` : 'not drawn'})`)),
                  4,
                )}; the free part is ${free.free.w} x ${free.free.h} px from ${free.free.x}, ${free.free.y}`
              : bare.length > 0
                ? `the step in hand touches no shape at stop${bare.length === 1 ? '' : 's'} ${bare.join(', ')}`
                : `${stops.reduce((sum, one) => sum + one.hold.step.length, 0)} shapes over the twelve stops, on ${layers.size} layers, each inside the free part (${free.free.w} x ${free.free.h} px from ${free.free.x}, ${free.free.y} of a stage of ${free.stage.w} x ${free.stage.h}${free.card ? `; Story's card is ${free.card.w} px wide` : '; no card of the view on the stage'})`,
          unread.length > 0 ? 'not yet' : outside.length === 0 && bare.length === 0 && !!free?.card,
        )
        const poses = [...new Set(stops.map((one) => JSON.stringify(one.pose)))]
        const heights = [...new Set(stops.map((one) => (one.pose ? one.pose.target[1] : null)))]
        const moves = stops.filter((one, index) => index > 0 && JSON.stringify(one.pose) !== JSON.stringify(stops[index - 1].pose)).map((one) => one.stop)
        log(`The camera stood at ${poses.length} different pose${poses.length === 1 ? '' : 's'} over the twelve stops, looking at ${heights.length} height${heights.length === 1 ? '' : 's'}${moves.length > 0 ? `; it moved on the way to stop${moves.length === 1 ? '' : 's'} ${moves.join(', ')}` : '; it never moved'}.`)
        const covered = stops.filter((one) => (one.hold?.underCard ?? []).length > 0)
        log(
          covered.length === 0
            ? "No shape of the drawing lay under Story's card at any stop."
            : `Shapes of the drawing that are not of the step in hand lay under Story's card at stop${covered.length === 1 ? '' : 's'} ${covered.map((one) => `${one.stop} (${some(one.hold.underCard, 4)})`).join('; ')}.`,
        )
        // The end plate of the last stop says the lead's time and sum as the strip does (9.5; check 10 has its words).
        const figures = await read(page, 'figures')
        const lead = figures?.now?.lead ?? null
        const ending = stops[11].plates.filter((plate) => plate.on === 'shape' && same(plate.title ?? '', 'Done'))
        const people = lead ? (lead.touches === 1 ? 'one person, once' : lead.touches === 0 ? 'no person touched it' : null) : null
        const endSays = lead && figures.now.said.leadTook && figures.now.said.leadCost ? `${figures.now.said.leadTook}, ${figures.now.said.leadCost}${people ? `, ${people}` : ''}` : null
        expect(
          { expectation: "(d) the end plate says the lead's time and sum, as the strip does", expected: endSays === null ? 'a plate "Done" at the last stop with the time and the sum of the lead, from the engine' : `one plate "Done" at the last stop, on ${lead.at}, that ${people ? 'says' : 'begins'} "${endSays}"` },
          ending.length === 0 ? `no plate "Done" on a shape at stop 12; the plates were ${say(stops[11].plates.map((plate) => `${`${plate.title ?? ''} ${plate.text}`.trim()} (on ${plate.on === 'work' ? 'the work' : plate.at})`))}` : `${ending.length === 1 ? 'one plate' : `${ending.length} plates`} "Done" on ${ending[0].at}: "${ending[0].text}"`,
          endSays === null ? 'not yet' : ending.length === 1 && ending[0].at === lead.at && (people ? ending[0].text === endSays : ending[0].text.startsWith(endSays)),
        )
        const strip = await until(
          page,
          () => read(page, 'strip'),
          (now) => kept.sentence !== null && now?.headline === kept.sentence,
          { limit: 4000 },
        )
        expect(
          { expectation: '(d) at the end the strip says the same sentence as in (c)', expected: kept.sentence === null ? 'the sentence of (c), which was not there to keep' : `"${kept.sentence}", character for character` },
          strip?.headline === null || !strip ? 'no run chip on the page' : `"${strip.headline}"`,
          !strip || strip.headline === null ? 'not yet' : kept.sentence !== null && kept.sentence !== '' && strip.headline === kept.sentence,
        )
        // And it is the engine's figure still: the lead as it is told, worked out again from the drawing as it is.
        holdToEngine(expect, log, '(d)', figures, strip?.headline ?? null, 'lead')
        log(`The picker says "${strip?.scenario ?? 'nothing'}".`)
      },
    },

    {
      name: 'e-simulate',
      async run(page, ctx) {
        const { expect, log } = ctx
        if (!(await appIsUp(page, expect, '(e)'))) return
        const before = await read(page, 'strip')
        await switchView(page, ctx, 'Shift+Digit3', 'simulate')
        await runReady(page, 90_000)
        await settle(page, 600)
        const strip = await read(page, 'strip')
        expect(
          { expectation: "(e) the scenario's name in the strip has not changed", expected: `the picker still says "${SCENARIO}"` },
          strip?.scenario === null || !strip ? 'no scenario picker on the page' : `"${strip.scenario}" (in Story: "${before?.scenario ?? 'nothing'}")`,
          !strip || strip.scenario === null ? 'not yet' : strip.scenario.includes(SCENARIO) && strip.scenario === before?.scenario,
        )
        let card = await until(
          page,
          () => read(page, 'card'),
          (now) => !!now && now.rows.length > 0,
          { limit: 8000 },
        )
        expect({ expectation: '(e) the card says "40 at once"', expected: 'a line "40 at once"' }, card ? `the card: ${say(card.lines.slice(0, 6))}` : 'no stage card on the page', !card ? 'not yet' : card.lines.some((line) => line.includes('40 at once')))
        const verdict = card?.verdictFirst ?? null
        expect(
          { expectation: '(e) a verdict in one sentence', expected: 'one sentence in the place of the verdict' },
          !card ? 'no stage card on the page' : verdict === null ? 'the card has no place for a verdict' : `"${say(card.verdict)}"`,
          !card || verdict === null ? 'not yet' : verdict.length > 0 && card.verdict.length === 1 && !/[.!?]\s+\S/.test(verdict),
        )
        const waits = card?.rows.find((row) => same(row.label, 'Waits most')) ?? null
        expect(
          { expectation: '(e) the row "Waits most" says "Inbox, for Reviewer"', expected: '"Inbox, for Reviewer"' },
          !card ? 'no stage card on the page' : waits ? `"${waits.text}"` : `no row "Waits most" (the rows: ${some(card.rows.map((row) => row.label))})`,
          !card || !waits ? 'not yet' : waits.text.includes('Inbox, for Reviewer'),
        )

        // The second pass (14.2): the strip, the verdict and the rows say the engine's figures, as it is now.
        const figures = await read(page, 'figures')
        const now = figures?.now ?? null
        kept.loadTotals = totalsOf(now)
        const loadStrip = now?.headline
          ? await until(
              page,
              () => read(page, 'strip'),
              (said) => said?.headline === now.headline,
              { limit: 6000 },
            )
          : strip
        holdToEngine(expect, log, '(e)', figures, loadStrip?.headline ?? null, 'load')
        const sent = card ? (card.lines.map((line) => /^(\d[\d,]*) at once\b/.exec(line)).find(Boolean) ?? null) : null
        expect(
          { expectation: '(e) "40 at once" is what the engine sends', expected: now ? `${now.started} pieces of work started in the run the engine works out now, and ${now.cases} in its list of work` : "the engine's count of the work it sends" },
          !card ? 'no stage card on the page' : sent ? `the card says "${sent[0]}"` : 'the card has no line "… at once"',
          !card || !now ? 'not yet' : !!sent && Number(sent[1].replace(/,/g, '')) === now.started && now.started === now.cases && now.started > 1,
        )
        holdCardToEngine(expect, '(e)', card, now)
        const rowOf = (rows, name) => rows.find((row) => same(row.label, name)) ?? null
        const rowsBefore = card?.rows ?? []

        await press(page, 'Shift+KeyY', 300)
        let state = await until(
          page,
          () => read(page, 'state'),
          (now) => now?.selected.length === 1 && now.selected[0].label === 'Reviewer',
          { limit: 4000 },
        )
        expect(
          { expectation: '(e) Shift+Y selects Reviewer, the shape to change', expected: 'Reviewer selected, and nothing else' },
          state?.selected.length ? `selected: ${state.selected.map((one) => one.label).join(', ')}` : 'nothing selected',
          state?.selected.length === 1 && state.selected[0].label === 'Reviewer' && state.selectedEdges === 0,
        )
        expect(
          {
            expectation: "(e) the shape Shift+Y selects is the one to change in the engine's run",
            expected: now?.toChange ? `${now.toChange}: whoever serves the line work waits in longest (${now.bottleneck}), as Simulate reads the run the engine works out now` : "the shape Simulate says to change for the engine's run (window.__app.factory.simulate.shapeToChange)",
          },
          state?.selected.length ? `selected: ${state.selected.map((one) => one.label).join(', ')}` : 'nothing selected',
          !now || !now.toChange ? 'not yet' : state?.selected.length === 1 && state.selected[0].label === now.toChange && now.toChange !== now.bottleneck,
        )

        await press(page, 'Shift+KeyQ', 300)
        const focus = await until(
          page,
          () => read(page, 'focus'),
          (now) => !!now && now.field === true && now.inCard === true,
          { limit: 4000 },
        )
        expect(
          { expectation: '(e) Shift+Q puts the cursor in "At once"', expected: 'the keyboard in the card\'s field "At once"' },
          !focus || focus.on === null ? 'the keyboard is in no field' : `the keyboard is in ${focus.field ? 'the field' : `a ${focus.on}`} "${focus.name}"${focus.inCard ? ' of the card' : ', which is not in the card'}`,
          !!focus && focus.field === true && focus.inCard === true && /^at once\b/i.test(focus.name ?? ''),
        )

        await press(page, 'ArrowUp', 400)
        const after = await until(
          page,
          () => read(page, 'strip'),
          (now) => !!now?.whole?.includes('What if: Reviewer: 2 at once'),
          { limit: 6000 },
        )
        expect(
          { expectation: '(e) after ↑ the strip says "What if: Reviewer: 2 at once"', expected: '"What if: Reviewer: 2 at once" in the strip' },
          after?.chip === null || !after ? 'no run chip on the page' : `the chip says "${after.chip}"`,
          !after || after.chip === null ? 'not yet' : !!after.whole?.includes('What if: Reviewer: 2 at once'),
        )
        await runReady(page, 90_000)
        await settle(page, 600)
        state = await read(page, 'state')
        expect({ expectation: '(e) a what-if is on the stage', expected: 'the run on the stage is of a what-if' }, state?.run?.whatIf ? `the what-if ${state.run.whatIf}` : 'no what-if on the stage', !!state?.run?.whatIf)
        // The what-if's run is worked out a moment after the key and the run it is compared with after that:
        // the rows are waited for until each has its "was" (twenty seconds at most), then read as they are.
        card = await until(
          page,
          () => read(page, 'card'),
          (now) => !!now && now.rows.length > 0 && now.rows.every((row) => /\bwas\b/.test(row.text)),
          { limit: 20_000 },
        )
        const without = (card?.rows ?? []).filter((row) => !/\bwas\b/.test(row.text))
        expect(
          { expectation: '(e) every row of the card has "was"', expected: '"was" in each row' },
          !card ? 'no stage card on the page' : card.rows.length === 0 ? 'the card has no rows' : without.length === 0 ? `${card.rows.length} rows, each with "was"` : `without it: ${some(without.map((row) => `"${row.text}"`), 4)}`,
          !card || card.rows.length === 0 ? 'not yet' : without.length === 0,
        )

        // The second pass (14.2), with the what-if: the strip's sentence is the engine's for the run with it, and
        // every "was" is the figure of the run without it: what the row itself said before the key, and what
        // the engine gives now for the factory as it is drawn.
        const withIf = await read(page, 'figures')
        const ifStrip = withIf?.now?.headline
          ? await until(
              page,
              () => read(page, 'strip'),
              (said) => said?.headline === withIf.now.headline,
              { limit: 6000 },
            )
          : await read(page, 'strip')
        holdToEngine(expect, log, '(e) with the what-if,', withIf, ifStrip?.headline ?? null, 'load')
        // The card is of the what-if's run now: its verdict and its rows' own figures (what stands before "was")
        // are held to that run as the engine works it out, as they were to the run as drawn before the key. The
        // card is the one read above, once every row had its "was".
        holdCardToEngine(expect, '(e) with the what-if,', card, withIf?.now ?? null)
        // Under the verdict the card says what the what-if changed (10.3, 10.5): one sentence of the two runs.
        const under = card?.verdict ? card.verdict.slice(1) : null
        const ifNow = withIf?.now ?? null
        const wantUnder = ifNow ? [ifNow.verdict?.more ?? null, ifNow.changed ?? null].filter((line) => line !== null && line !== '') : []
        expect(
          {
            expectation: "(e) with the what-if, the card says what changed as the engine's two runs differ",
            expected:
              ifNow && typeof ifNow.changed === 'string'
                ? `under the verdict, ${wantUnder.map((line) => `"${line}"`).join(' and ')}: what Simulate says of the run with the what-if against the run as drawn, both worked out by the engine now`
                : 'under the verdict, what Simulate says the what-if changed (window.__app.factory.simulate.whatChanged), of the two runs the engine works out now',
          },
          !card ? 'no stage card on the page' : under === null ? 'the card has no place for a verdict' : under.length === 0 ? `nothing under the verdict${ifNow && ifNow.changed === null ? ', and the engine\'s two runs give no sentence of what changed' : ''}` : `under the verdict: ${under.map((line) => `"${line}"`).join(', ')}`,
          !card || under === null || !ifNow || ifNow.changed === undefined ? 'not yet' : typeof ifNow.changed === 'string' && ifNow.changed !== '' && JSON.stringify(under) === JSON.stringify(wantUnder.map(flat)),
        )
        const changes = withIf?.changes ?? null
        expect(
          { expectation: '(e) the what-if on the stage is "Reviewer: 2 at once" in the scenario the engine runs', expected: 'a what-if of that name with one change: at Reviewer, one number, 2' },
          !withIf ? 'the engine could not be asked in the page' : changes === null ? `the scenario in hand holds no what-if for the run on the stage${withIf.whatIf ? ` ("${withIf.whatIf}")` : ''}` : `"${withIf.whatIf}": ${changes.length === 0 ? 'no change' : changes.map((change) => `at ${change.at}, ${change.set.join(', ')}`).join('; ')}`,
          !withIf ? 'not yet' : withIf.whatIf === 'Reviewer: 2 at once' && changes !== null && changes.length === 1 && changes[0].at === 'Reviewer' && changes[0].values.length === 1 && changes[0].values[0] === 2,
        )
        const drawn = withIf?.drawn ?? null
        // What stands after "was" in a row, without the mark for better or worse that may follow it.
        const wasOf = (text) => {
          const found = /\bwas\s+(.*)$/.exec(text)
          return found ? found[1].replace(/[^\p{L}\p{N}%)]+$/u, '').trim() : null
        }
        const engineWas = drawn ? { done: drawn.said.done, 'lead time': drawn.said.typical, 'waits most': drawn.said.line } : {}
        const wrong = []
        let held = 0
        for (const row of card?.rows ?? []) {
          const was = wasOf(row.text)
          if (was === null || was === '') continue
          const earlier = rowOf(rowsBefore, row.label)
          // "Lead time" says the slow time as its "was", and says so, where the typical times read the same:
          // that one is held to the engine alone, since the folded card does not show it.
          const slow = same(row.label, 'Lead time') && /\bslow$/.test(was)
          const given = slow ? (drawn?.said.slow ? `${drawn.said.slow} slow` : null) : (engineWas[flat(row.label).toLowerCase()] ?? null)
          if (!earlier) wrong.push(`"${row.label}" says "was ${was}", and the card had no such row before the what-if`)
          else if (!slow && !holds(earlier.text, was)) wrong.push(`"${row.label}" says "was ${was}", and before the what-if the row said "${earlier.text}"`)
          else if (given !== null && !holds(was, given)) wrong.push(`"${row.label}" says "was ${was}", and the engine gives "${given}" for the factory as it is drawn`)
          else held++
        }
        expect(
          {
            expectation: '(e) every "was" is the figure of the run without the what-if',
            expected: drawn ? `in each row, after "was", what that row said before the key and what the engine gives now for the factory as drawn: Done ${drawn.said.done}, Lead time ${drawn.said.typical}, Waits most ${drawn.said.line} in line` : 'in each row, after "was", the figure of the run without the what-if',
          },
          !card ? 'no stage card on the page' : wrong.length > 0 ? some(wrong, 3) : `${held} row${held === 1 ? '' : 's'}, each with the figure it showed before: ${some((card.rows ?? []).map((row) => `"${row.text}"`), 6)}`,
          !card || !drawn || card.rows.length === 0 ? 'not yet' : wrong.length === 0 && held === card.rows.length && held >= 3 && totalsOf(drawn) === kept.loadTotals,
        )
      },
    },

    {
      name: 'f-observe',
      async run(page, ctx) {
        const { expect, shot, log } = ctx
        if (!(await appIsUp(page, expect, '(f)'))) return
        await switchView(page, ctx, 'Shift+Digit4', 'observe')
        await runReady(page, 90_000)
        await settle(page, 600)
        const cases = await read(page, 'cases')
        let dock = await until(
          page,
          () => read(page, 'dock'),
          (now) => !!now && now.count === 40,
          { limit: 10_000 },
        )
        // What this browser keeps of the docks, and what the store holds for Observe's. A dock that is not on the
        // page because the store keeps it closed is built, and a person sees no row of it: no key of the walk
        // closes a dock, so every row of (f) that needs the dock fails then. It is "not yet" only while Observe
        // has no dock to show (the store keeps none for it, or says it is open and the view has put none there).
        const docks = await read(page, 'docks', 'observe')
        const closed = !dock && docks?.open === false
        const noDock = closed ? false : 'not yet'
        const absent = closed ? "no dock on the page: Observe's dock is closed" : 'no dock on the page'
        expect(
          { expectation: '(f) forty rows', expected: '40 pieces of work in the run and 40 rows in the dock' },
          `${cases ? cases.count : 'no'} pieces of work in the run; ${!dock ? absent : dock.count === null ? 'the dock counts no rows' : `the dock counts ${dock.count} rows (${dock.where ?? ''}${dock.says ? `, "${dock.says}"` : ''})`}`,
          !dock ? noDock : dock.count === null ? 'not yet' : cases?.count === 40 && dock.count === 40,
        )
        // The browser of (a) ran an earlier build of the app, which left a record of every dock closed:
        // this build does not read that record, and leaves it where it is. A build that reads
        // it takes "closed" for a person's choice, and Observe has no rows: that is a failure, said as one.
        const stored = docks?.kept ?? {}
        const own = Object.keys(stored).filter((name) => name !== 'superglass.dock')
        const dockSays = dock
          ? `shows ${dock.inPage} of its ${dock.count ?? 'uncounted'} rows`
          : docks?.open === false
            ? `is not on the page: Observe's dock is closed (useUI.dock.observe.open is false) and no key of the walk closes it. ${
                own.length > 0
                  ? `This build's own record says: ${own.map((name) => `${name} ${stored[name]}`).join('; ')}`
                  : stored['superglass.dock'] !== undefined
                    ? "This build took the first wave's record for a person's choice, which it must not read, unless Observe's dock does not start open (11.2)"
                    : "Nothing in the browser says so: Observe's dock does not start open (11.2)"
              }`
            : docks?.open === true
              ? "is not on the page, though the store says Observe's dock is open (useUI.dock.observe.open): Observe has put no dock there (FactoryViewParts.Dock)"
              : 'is not on the page, and the store keeps no dock for Observe (useUI.dock)'
        expect(
          { expectation: "(f) the dock has its rows in a browser that ran the first wave's app", expected: "the first wave's record of the docks (all four closed) still in the browser as it was left, not read: Observe's dock open, with its rows" },
          !docks
            ? "the browser's storage could not be read"
            : `the earlier record ${stored['superglass.dock'] === undefined ? 'is not in the browser' : stored['superglass.dock'] === FIRST_WAVE_KEYS['superglass.dock'] ? 'is as the first wave left it' : `was written over: ${stored['superglass.dock']}`}; this build keeps ${own.length > 0 ? own.join(', ') : 'no record of its own yet'}; the dock ${dockSays}`,
          !docks ? 'not yet' : !dock ? noDock : stored['superglass.dock'] === FIRST_WAVE_KEYS['superglass.dock'] && dock.inPage > 0 && dock.count === 40,
        )

        // The second pass (14.2): the forty are the engine's forty, as it is now, each with its own figures.
        const figures = await read(page, 'figures')
        const now = figures?.now ?? null
        const stripNow = now?.headline
          ? await until(
              page,
              () => read(page, 'strip'),
              (said) => said?.headline === now.headline,
              { limit: 6000 },
            )
          : await read(page, 'strip')
        holdToEngine(expect, log, '(f)', figures, stripNow?.headline ?? null, 'load')
        expect(
          { expectation: "(f) the forty are the engine's forty", expected: now ? `${now.cases} pieces of work in the run the engine works out now, ${now.done} of them done: the dock counts as many, and says so` : "the engine's count of the pieces of work in the run" },
          !dock ? absent : `the dock counts ${dock.count ?? 'no'} rows and says "${dock.says ?? 'nothing'}"`,
          !dock ? noDock : !now ? 'not yet' : dock.count === now.cases && now.cases === now.started && now.cases > 1 && holds(dock.says ?? '', now.said.started),
        )
        const work = new Map((now?.work ?? []).map((one) => [one.name, one]))
        /** The piece of work a row of the dock is about: the one whose name the row begins with. */
        const workOf = (text) => [...work.values()].filter((one) => text === one.name || text.startsWith(`${one.name} `)).sort((a, b) => b.name.length - a.name.length)[0] ?? null
        /** What a row says otherwise than the engine, in words; null when it says the engine's figures of its piece of work. */
        const rowOff = (text, withPlace) => {
          const one = workOf(text)
          if (!one) return `"${text}" names no piece of work of the engine's run`
          const rest = text.slice(one.name.length)
          const missing = [
            (one.fate === 'done' || one.fate === 'failed') && !holds(rest, one.fate) ? `"${one.fate}"` : null,
            withPlace && one.at && !rest.includes(one.at) ? `"${one.at}"` : null,
            one.took !== null && !holds(rest, one.took) ? `"${one.took}"` : null,
            one.cost !== null && !holds(rest, one.cost) ? `"${one.cost}"` : null,
          ].filter(Boolean)
          return missing.length === 0 ? null : `"${text}" is without ${missing.join(' and ')}, which the engine gives for ${one.name}`
        }
        const listed = dock?.rows ?? []
        const offRows = listed.map((text) => rowOff(text, true)).filter(Boolean)
        expect(
          {
            expectation: "(f) each row says the engine's figures of its piece of work",
            expected: now ? `every row of the dock that is in the page names one of the engine's ${now.cases} pieces of work, each another, and says how it ended, where, after how long and for how much, as the words module says the engine's figures of it` : "the engine's figures of each piece of work, in its row",
          },
          !dock ? absent : offRows.length > 0 ? some(offRows, 3) : `${listed.length} rows in the page, each the engine's: ${some(listed.map((text) => `"${text}"`), 3)}`,
          !dock ? noDock : !now || work.size === 0 ? 'not yet' : listed.length > 0 && offRows.length === 0 && new Set(listed.map((text) => workOf(text)?.name)).size === listed.length,
        )

        for (let n = 0; n < 3; n++) await press(page, 'ArrowDown', 200)
        const poseBefore = await restingPose(page)
        await press(page, 'Enter', 300)
        // The trace is waited for (six seconds at most): a piece of work followed, and the dock saying which.
        await until(
          page,
          async () => ({ cases: await read(page, 'cases'), dock: await read(page, 'dock'), stage: await read(page, 'stage') }),
          (now) => !!now.cases?.followed && /›/.test(now.dock?.where ?? '') && !!now.stage?.spotlight,
          { limit: 6000 },
        )
        const poseOpened = await restingPose(page)
        let stage = await read(page, 'stage')
        dock = await read(page, 'dock')
        const followed = (await read(page, 'cases'))?.followed ?? null
        expect(
          { expectation: '(f) then one trace', expected: 'the run follows one piece of work, and the dock says "All work › " and its name' },
          `${followed === null ? 'no piece of work is followed' : `"${followed}" is followed`}; the dock says "${dock?.where ?? 'nothing'}"`,
          !dock ? noDock : followed !== null && followed !== '' && /All work\s*›/.test(dock.where ?? '') && (dock.where ?? '').includes(followed),
        )
        const ownRow = dock?.rows?.[0] ?? null
        const followedWork = followed ? (work.get(followed) ?? null) : null
        expect(
          {
            expectation: "(f) the trace's own row says the engine's figures of that piece of work",
            expected: followedWork ? `the first row of the trace names "${followed}" and says "${followedWork.fate}", "${followedWork.took}" and "${followedWork.cost}", as the engine gives them now` : 'the figures the engine gives for the piece of work that is followed',
          },
          ownRow === null ? 'no row in the dock' : `"${ownRow}"`,
          !dock ? noDock : !now ? 'not yet' : !!followedWork && ownRow !== null && workOf(ownRow)?.name === followed && rowOff(ownRow, false) === null,
        )
        expect(
          { expectation: '(f) its path lit', expected: 'a spotlight on the shapes it visited' },
          stage?.spotlight ? `${stage.spotlight.nodes.length} shapes and ${stage.spotlight.edges.length} connectors lit: ${some(stage.spotlight.labels, 5)}` : 'nothing lit',
          !!stage?.spotlight && stage.spotlight.nodes.length > 1,
        )
        const framedEarly = (stage?.plates ?? []).filter((plate) => plate.node !== null)
        expect(
          { expectation: '(f) opening the trace frames nothing', expected: 'no plate on a shape, the camera where it was' },
          `${framedEarly.length === 0 ? 'no plate on a shape' : `a plate on ${some(framedEarly.map((plate) => plate.at), 3)}`}; the camera ${JSON.stringify(poseBefore) === JSON.stringify(poseOpened) ? 'where it was' : 'moved'}`,
          framedEarly.length === 0 && poseBefore !== null && JSON.stringify(poseBefore) === JSON.stringify(poseOpened),
        )

        await press(page, 'ArrowDown', 300)
        await press(page, 'Enter', 300)
        // The plate on the picked row's shape is waited for (six seconds at most), then the camera's rest.
        await until(
          page,
          () => read(page, 'stage'),
          (now) => !!now && now.plates.some((plate) => plate.node !== null),
          { limit: 6000 },
        )
        const poseFramed = await restingPose(page)
        stage = await read(page, 'stage')
        dock = await read(page, 'dock')
        const plates = (stage?.plates ?? []).filter((plate) => plate.node !== null)
        const picked = dock?.picked ?? null
        const named = plates.find((plate) => plate.at !== '' && `${picked?.says ?? ''} ${picked?.text ?? ''}`.includes(plate.at)) ?? null
        expect(
          { expectation: "(f) the picked row's shape carries a plate", expected: 'one plate, on the shape of the row that is picked' },
          `${picked ? `the picked row: "${picked.says || picked.text}"` : 'no row is picked'}; ${plates.length === 0 ? 'no plate on a shape' : `a plate on ${some(plates.map((plate) => `${plate.at} ("${plate.title ?? plate.text}")`), 3)}`}`,
          !dock ? noDock : !!picked && plates.length === 1 && named !== null,
        )
        // The plate says of the visit what its row says: how long, and how it ended.
        const plateSays = named ? flat(named.text).split(/,\s*/).filter((part) => part !== '') : []
        expect(
          { expectation: "(f) the plate says the picked row's figures", expected: 'on the plate, how long and how it ended, as the picked row of the trace says them' },
          named ? `the plate on ${named.at} says "${named.text}"; its row says "${picked?.text ?? ''}"` : 'no plate on the shape of a picked row',
          !dock ? noDock : !!named && !!picked && plateSays.length >= 2 && plateSays.every((part) => holds(picked.text, part)),
        )
        // The second pass (14.2): the picked row is the engine's as well. The plate is held to the row above, and
        // here the row to the visit as Observe's pure half reads it from the run the engine works out now: its
        // sentence, how long it took and what it cost.
        const visit = picked?.id ? await read(page, 'traceRow', picked.id) : null
        const visitSays = visit?.found ? [visit.took, visit.cost].filter((figure) => figure !== null && figure !== '') : []
        expect(
          {
            expectation: "(f) the picked row says the engine's figures of that visit",
            expected: visit?.found
              ? `the row's sentence "${visit.says}" and, in its cells, ${visitSays.map((figure) => `"${figure}"`).join(' and ')}: the visit of ${visit.work ?? 'the piece of work in hand'}${visit.at ? ` at ${visit.at}` : ''}, ${Math.round(visit.seconds).toLocaleString('en-US')} s long, in the run the engine works out now`
              : "the picked row's sentence and its cells, as Observe says that visit of the run the engine works out now (window.__app.factory.observe: traceOf, findRow, sayRow, cells)",
          },
          !picked
            ? 'no row is picked'
            : `the picked row says "${picked.says}"; its cells: "${picked.text}"${visit?.error ? `; the engine's run could not be read: ${visit.error}` : visit && !visit.found ? `; the trace of ${visit.work ?? 'the piece of work in hand'} in the engine's run (${visit.rows} rows) has no row "${picked.id}"` : ''}`,
          !dock ? noDock : !picked ? false : !visit ? 'not yet' : visit.found === true && visit.says !== '' && flat(picked.says) === visit.says && visitSays.length > 0 && visitSays.every((figure) => holds(picked.text, figure)),
        )
        const shapes = (await read(page, 'shapes')) ?? []
        // Framed: the camera has gone to look at that shape. Columns of the reference are 240 apart, so within
        // 120 of its middle the camera looks at this shape and at no other.
        const framed = named ? (shapes.find((shape) => shape.id === named.node) ?? null) : null
        const apart = framed && poseFramed ? Math.round(Math.hypot(poseFramed.target[0] - framed.x, poseFramed.target[2] - framed.z)) : null
        expect(
          { expectation: "(f) the picked row's shape is framed", expected: 'the camera has moved, and looks at the shape that carries the plate' },
          `the camera ${JSON.stringify(poseOpened) === JSON.stringify(poseFramed) ? 'did not move' : 'moved'}${framed ? `; it looks ${apart} from the middle of ${framed.label}` : '; no shape carries the plate of a picked row'}`,
          !dock ? noDock : poseFramed !== null && JSON.stringify(poseOpened) !== JSON.stringify(poseFramed) && apart !== null && apart <= 120,
        )
        const moved = (kept.places ?? []).filter((was) => {
          const now = shapes.find((shape) => shape.id === was.id)
          return !now || now.x !== was.x || now.z !== was.z
        })
        const reviewer = shapes.find((shape) => shape.label === 'Reviewer')
        expect(
          { expectation: '(f) nothing moved', expected: 'Reviewer and every other shape where they stood in (b)' },
          kept.places === null ? 'the places of (b) were not kept' : moved.length === 0 ? `${shapes.length} shapes, each where it stood; Reviewer at ${reviewer ? `${reviewer.x}, ${reviewer.z}` : 'nowhere'}` : `moved: ${some(moved.map((was) => was.label), 5)}`,
          kept.places !== null && kept.places.length > 0 && moved.length === 0 && !!reviewer,
        )

        // 9 until the legend names each of the three lenses, in this order: thirteen presses at most each. At
        // every press the legend must say another lens; at each of the three, other shapes are ringed than at
        // the one before and the legend has other lines. A press that leaves every shape as it was (two lenses
        // that need a run, with the playhead where nothing has happened yet) is said in the log, not failed.
        const showing = (looks) => JSON.stringify((looks ?? []).map((look) => [look.tint, look.badge, look.dim]))
        let looks = await read(page, 'looks')
        let legend = await read(page, 'legend')
        let last = { rings: JSON.stringify(ringsOf(looks)), lines: JSON.stringify(legend?.lines ?? null) }
        let title = legend?.title ?? null
        let shown = showing(looks)
        for (const lens of ['Memory and context', 'People', 'What leaves a record']) {
          let presses = 0
          const titles = []
          let stuck = 0
          const unmoved = []
          while (presses < LENS_COUNT + 1) {
            await press(page, 'Digit9', 200)
            presses++
            // The legend's new title is waited for (three seconds at most); one that stays is read as it is.
            const was = title
            legend = await until(
              page,
              () => read(page, 'legend'),
              (now) => (now?.title ?? null) !== was,
              { limit: 3000 },
            )
            looks = await read(page, 'looks')
            titles.push(legend?.title ?? 'no legend')
            if ((legend?.title ?? null) === title) stuck++
            if (showing(looks) === shown) unmoved.push(`${title ?? 'no legend'} to ${legend?.title ?? 'no legend'}`)
            title = legend?.title ?? null
            shown = showing(looks)
            if (legend && same(legend.title, `Shapes show: ${lens}`)) break
          }
          const reached = !!legend && same(legend.title, `Shapes show: ${lens}`)
          expect(
            { expectation: `(f) 9 until the legend says "${lens}"`, expected: `"Shapes show: ${lens}" within thirteen presses, the legend changing at each press` },
            !legend
              ? `no legend on the page after ${presses} presses (the lens in the store: ${(await read(page, 'state'))?.lens ?? 'unknown'})`
              : `after ${presses} press${presses === 1 ? '' : 'es'}: ${some(titles, 13)}${stuck > 0 ? `; ${stuck} press${stuck === 1 ? '' : 'es'} left the legend as it was` : ''}`,
            !legend ? 'not yet' : reached && stuck === 0,
          )
          if (unmoved.length > 0) log(`On the way to "${lens}" the shapes showed the same before and after ${unmoved.length === 1 ? 'one press' : `${unmoved.length} presses`} of 9: ${unmoved.join('; ')}.`)
          const rings = ringsOf(looks)
          const now = { rings: JSON.stringify(rings), lines: JSON.stringify(legend?.lines ?? null) }
          expect(
            { expectation: `(f) "${lens}" lights other shapes, and the legend changes with it`, expected: 'shapes ringed, other ones than the time before, and other lines in the legend' },
            `${rings.length} shapes ringed${rings.length > 0 ? ` (${some(rings.map((ring) => ring.label), 5)})` : ''}, ${now.rings === last.rings ? 'the same as' : 'other than'} the time before; the legend's lines ${legend ? (now.lines === last.lines ? 'are the same as the time before' : `are ${say(legend.lines.slice(0, 4))}`) : 'are not on the page'}`,
            !legend ? 'not yet' : reached && rings.length > 0 && now.rings !== last.rings && now.lines !== last.lines && legend.lines.length > 0,
          )
          last = now
          if (lens === 'People') await shot('people')
        }
      },
    },

    {
      name: 'g-export',
      async run(page, { expect }) {
        if (!(await appIsUp(page, expect, '(g)'))) return
        await press(page, 'ControlOrMeta+KeyE', 600)
        const others = ['The story', 'The results', 'The factory as text']
        const dialog = await until(
          page,
          () => read(page, 'export', ['The trace', ...others]),
          (now) => now?.open === true,
          { limit: 8000 },
        )
        expect(
          { expectation: '(g) Mod+E: "What to export"', expected: 'a dialog that says "What to export"' },
          dialog?.open ? 'a dialog that says "What to export"' : `no such dialog (the dialog in the store: ${dialog?.dialog ?? 'none'}${dialog?.dialogs?.length ? `; on the page: "${dialog.dialogs[0]}"` : ''})`,
          dialog?.open === true ? true : dialog?.dialog ? 'not yet' : false,
        )
        const choices = dialog?.open ? dialog.choices : null
        expect(
          { expectation: '(g) with The trace chosen', expected: '"The trace" is the choice that is on' },
          !choices ? 'no "What to export" to read' : choices['The trace'] === null ? 'no choice "The trace"' : choices['The trace'] ? '"The trace" is chosen' : '"The trace" is there and not chosen',
          !choices || choices['The trace'] === null ? 'not yet' : choices['The trace'] === true,
        )
        const missing = choices ? others.filter((name) => choices[name] === null) : others
        const alsoOn = choices ? others.filter((name) => choices[name] === true) : []
        expect(
          { expectation: '(g) and The story, The results and The factory as text beside it', expected: 'those three choices, none of them chosen' },
          !choices ? 'no "What to export" to read' : missing.length > 0 ? `not there: ${missing.join(', ')}` : alsoOn.length > 0 ? `chosen as well: ${alsoOn.join(', ')}` : 'all three are there, none chosen',
          !choices || missing.length === others.length ? 'not yet' : missing.length === 0 && alsoOn.length === 0,
        )
      },
    },

    {
      // Check 1 ends at (g). Check 25 names one switch that check 1 does not make, "no lit path of Observe in
      // Build", so the walk makes it, by the keyboard: Esc closes the dialog, 9 until the path of the piece of
      // work in hand is lit again, Shift+1. (A lens with groups lights its groups and not the path, 11.6, and
      // (f) ended on such a lens, "What leaves a record": two presses on, "Waiting" has none.)
      name: 'h-back-to-build',
      async run(page, ctx) {
        const { expect, log } = ctx
        if (!(await appIsUp(page, expect, '(h)'))) return
        await press(page, 'Escape', 300)
        const closed = await until(
          page,
          () => read(page, 'export', []),
          (now) => now?.open === false && !now.dialog,
          { limit: 4000 },
        )
        expect(
          { expectation: '(h) Esc closes the export dialog', expected: 'no dialog on the page' },
          !closed ? 'the page could not be read' : closed.open ? 'the dialog "What to export" is still open' : closed.dialog ? `the dialog "${closed.dialog}" is open` : 'no dialog on the page',
          !!closed && closed.open === false && !closed.dialog,
        )
        let before = await read(page, 'stage')
        let legend = await read(page, 'legend')
        let presses = 0
        while (!before?.spotlight && presses < LENS_COUNT) {
          const was = legend?.title ?? null
          await press(page, 'Digit9', 200)
          presses++
          legend = await until(
            page,
            () => read(page, 'legend'),
            (now) => (now?.title ?? null) !== was,
            { limit: 3000 },
          )
          before = await until(
            page,
            () => read(page, 'stage'),
            (now) => !!now?.spotlight,
            { limit: 1500 },
          )
        }
        expect(
          { expectation: "(h) 9 until Observe's path is lit again", expected: 'the path of the piece of work in hand, lit, under a lens that lights no groups of its own: what the switch must leave nothing of' },
          before?.spotlight
            ? `after ${presses} press${presses === 1 ? '' : 'es'} of 9 ("${legend?.title ?? 'no legend'}"): ${before.spotlight.nodes.length} shapes and ${before.spotlight.edges.length} connectors lit, ${before.plates.length} plate${before.plates.length === 1 ? '' : 's'} on the stage`
            : `nothing is lit after ${presses} presses of 9, under any lens`,
          !!before?.spotlight && before.spotlight.nodes.length > 1,
        )
        await switchView(page, ctx, 'Shift+Digit1', 'build')
        const strip = await read(page, 'strip')
        log(`Back in Build the strip says "${strip?.chip ?? 'nothing'}"${kept.sentence ? `; in (c) it said "${kept.sentence}"` : ''}.`)
      },
    },
  ]
}

/** The three forms of the strip's line after the lead's headline (ai-factory-toc.md, T2.6; `chipWords` of src/factory/words/headline.ts). */
const LEAD_WAITED = /^It waited \S.* of its \S[^,]*(, longest for \S.*)?\.$/
const STREAM_WAITS = /^With all the work \d[\d,]* waits? at \S.*\.$/
const NOTHING_HELD = 'Nothing held this piece of work up.'
const STREAM_BUTTONS = ['Play all the work from the start', 'Keep work arriving for the whole run']

/**
 * What stands in the strip's chip beside the headline of a run of the lead, held to the chapter's T2.6: nothing
 * before the headline; after it at most one line (how much of its time the lead waited; or, where nothing held
 * it, what the whole stream does there or that nothing held it, and then the one button that plays the stream)
 * and nothing after that. `strip` is the reader's 'strip'. Returns { ok, said, form }: `form` is 'none' (the
 * headline alone), 'waited', 'stream' or 'nothing'; null where the chip is not that.
 */
function lineOfWaits(strip) {
  if (!strip || !strip.headline) return { ok: false, said: 'no chip to read', form: null }
  const { headline, waits, stream, before, after, chip } = strip
  const parts = [headline, waits, stream].filter((part) => part !== null && part !== undefined && part !== '')
  const alone = flat(chip) === flat(parts.join(' ')) && !before && !after
  const form = !waits ? (stream ? null : 'none') : LEAD_WAITED.test(waits) ? 'waited' : STREAM_WAITS.test(waits) ? 'stream' : waits === NOTHING_HELD ? 'nothing' : null
  // The button stands only after a line that says nothing held the lead, and reads one of its two labels.
  const button = !stream ? true : (form === 'stream' || form === 'nothing') && STREAM_BUTTONS.includes(stream)
  const said = !waits ? (stream ? `the button "${stream}" with no line before it` : 'nothing') : `"${waits}"${stream ? ` and the button "${stream}"` : ''}`
  return { ok: alone && form !== null && button, said: alone ? said : `${said}, and more than that${before ? ` (before it "${before}")` : ''}${after ? ` (after it "${after}")` : ''}`, form }
}

/** The sums of money in a sentence, as numbers: "$0.79" is 0.79, "$35.29" 35.29, "$1,200" 1200. */
function moneyIn(text) {
  return [...String(text ?? '').matchAll(/\$(\d[\d,]*(?:\.\d+)?)/g)].map((found) => Number(found[1].replace(/,/g, '')))
}

/** True when a line holds these words as words of their own: "24" is in "24 in line", not in "240 in line" or "1.24". */
function holds(line, words) {
  const text = flat(line)
  const wanted = flat(words)
  if (wanted === '') return false
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
    const before = at === 0 ? '' : text[at - 1]
    const after = text[at + wanted.length] ?? ''
    const next = text[at + wanted.length + 1] ?? ''
    // A digit, or a point or comma between digits, on either side makes it part of another number.
    if (/[\d$]/.test(before) || (/[.,]/.test(before) && /\d/.test(text[at - 2] ?? ''))) continue
    if (/\d/.test(after) || (/[.,]/.test(after) && /\d/.test(next))) continue
    return true
  }
  return false
}

/** The figures two readings of one run must agree in, as one string. */
const totalsOf = (told) => (told ? JSON.stringify([told.started, told.done, told.failed, told.dropped, told.open, told.escaped, told.cost, told.costPerDone, told.typical, told.slow, told.ended, told.cases, told.items, told.spans, told.bottleneck, told.line]) : null)

/** The figures of a run in a few words, for the log. */
const figuresSaid = (told) =>
  `${told.done} of ${told.started} done, ${told.failed} failed, ${told.open} open, ${Math.round(told.ended).toLocaleString('en-US')} s long, $${Number(told.cost).toFixed(4)}${told.typical === null ? '' : `, ${Math.round(told.typical).toLocaleString('en-US')} s typical`}${told.bottleneck ? `, the longest waiting at ${told.bottleneck} (${told.line} in line)` : ''}`

/**
 * The second pass of 14.2 for a sentence of the strip: it is what the engine gives now. `figures` is the page's
 * answer to 'figures': the record on the stage, and the same run worked out again by the engine from the drawing
 * as it is at this moment, said by the words module. Two expectations: the record on the stage is that run,
 * figure for figure; and the page's sentence is the engine's, character for character. No number is written in
 * the walk: a rate that changes in an example changes both sides.
 */
function holdToEngine(expect, log, step, figures, sentence, part) {
  const what = part === 'lead' ? 'the lead' : 'the load'
  if (!figures || figures.error || !figures.now || !figures.store) {
    const why = !figures ? 'the engine could not be asked in the page (window.__app.factory: engine.simulate, factoryGraph, openScenario)' : figures.error ? `the engine could not work the run out again: ${figures.error}` : 'the engine gave no run'
    expect({ expectation: `${step} the run on the stage is what the engine gives now`, expected: `${what}, worked out again by the engine from the drawing as it is: the same figures` }, why, figures?.error ? false : 'not yet')
    expect({ expectation: `${step} the strip's sentence is the engine's, now`, expected: 'the sentence the words module says of that run' }, why, figures?.error ? false : 'not yet')
    return false
  }
  const { store, now } = figures
  const same = totalsOf(store) === totalsOf(now)
  expect(
    {
      expectation: `${step} the run on the stage is what the engine gives now`,
      expected: `${what} of "${figures.scenario}"${figures.whatIf ? ` with the what-if "${figures.whatIf}"` : ''}, worked out again by the engine (version ${figures.engine}, luck ${figures.luck}) from the drawing as it is: the same figures, in the part '${part}'`,
    },
    `on the stage: ${figuresSaid(store)}; worked out again: ${same ? 'the same, figure for figure' : figuresSaid(now)}; the record's part is '${figures.part}'`,
    same && figures.part === part && now.started > 0,
  )
  expect(
    {
      expectation: `${step} the strip's sentence is the engine's, now`,
      expected: now.headline === null ? 'the sentence the words module says of that run (window.__app.factory.words.runHeadline)' : `"${now.headline}", as the words module says the run the engine works out now`,
    },
    sentence === null || sentence === undefined ? 'no run chip on the page' : `"${sentence}"`,
    now.headline === null || sentence === null || sentence === undefined ? 'not yet' : now.headline !== '' && sentence === now.headline,
  )
  log?.(`The engine (version ${figures.engine}, luck ${figures.luck}) gives ${what}${figures.whatIf ? ` with "${figures.whatIf}"` : ''}: ${figuresSaid(now)}.`)
  return same && sentence === now.headline
}

/**
 * The second pass of 14.2 for Simulate's card: its verdict and its rows say the figures of the run the engine
 * works out now. `card` is the page's answer to 'card' and `told` the `now` of its answer to 'figures'. Two
 * expectations, asked of the card of the factory as drawn and asked again with a what-if on the stage: there
 * the run is the what-if's, and a row's own figure is what stands before its "was" (what stands after it is
 * the other run's, and is held to that one where the rows are read).
 */
function holdCardToEngine(expect, step, card, told) {
  const verdict = card?.verdictFirst ?? null
  expect(
    {
      expectation: `${step} the verdict is the engine's, now`,
      expected: told?.verdict
        ? `"${told.verdict.say}"${told.verdict.kind === 'allDone' ? `, with "${told.said.ended}" for the ${Math.round(told.ended).toLocaleString('en-US')} s the run lasts` : ''}`
        : 'the verdict Simulate says of the run the engine works out now (window.__app.factory.simulate.verdict)',
    },
    !card ? 'no stage card on the page' : verdict === null ? 'the card has no place for a verdict' : `"${verdict}"`,
    !card || verdict === null || !told?.verdict ? 'not yet' : verdict === told.verdict.say && (told.verdict.kind !== 'allDone' || holds(verdict, told.said.ended)),
  )
  const rows = card?.rows ?? []
  /** A row by its name, with its own half: the row's words as far as its "was". */
  const rowOf = (name) => {
    const row = rows.find((one) => same(one.label, name)) ?? null
    if (!row) return null
    const own = flat(row.text.split(/\bwas\s/)[0])
    return { ...row, own, figure: own.startsWith(flat(row.label)) ? own.slice(flat(row.label).length).trim() : own }
  }
  // What each row must hold, from the engine: how many were done of how many, the typical lead time, and
  // where work waited longest with the longest line there.
  const wanted = told
    ? [
        ['Done', `${told.said.done} of ${told.said.started}`],
        ['Lead time', told.said.typical === null ? null : `${told.said.typical} typical`],
        ['Waits most', told.bottleneck === null || told.said.line === null ? null : `${told.said.line} in line`],
      ].filter(([, figure]) => figure !== null)
    : []
  const off = wanted.filter(([name, figure]) => !(rowOf(name) && holds(rowOf(name).own, figure)))
  const waits = rowOf('Waits most')
  const place = !!waits && !!told?.bottleneck && waits.own.includes(told.bottleneck)
  const said = `the rows: ${some(rows.map((row) => `"${row.text}"`), 6)}`
  // Which row says another figure than the engine's, in words: the row's own half beside what the engine gives.
  const offSaid = [
    ...off.map(([name, figure]) => (rowOf(name) ? `"${name}" says "${rowOf(name).figure}", and the engine gives "${figure}"` : `no row "${name}"`)),
    ...(off.length === 0 && wanted.length === 3 && !place ? [`"Waits most" does not name ${told?.bottleneck ?? 'a shape'}`] : []),
  ]
  expect(
    {
      expectation: `${step} the card's rows say the engine's figures`,
      expected: told ? `${wanted.map(([name, figure]) => `${name} "${figure}"`).join(', ')}; the row "Waits most" names ${told.bottleneck ?? 'no shape'}, where the engine's run waited longest` : "the engine's figures in the rows Done, Lead time and Waits most",
    },
    !card ? 'no stage card on the page' : offSaid.length > 0 && told && told.said.done !== null ? `${offSaid.join('; ')}; ${said}` : said,
    !card || !told || told.said.done === null ? 'not yet' : wanted.length === 3 && off.length === 0 && place,
  )
}

/** The shapes that carry a ring of the lens, with its colour. */
function ringsOf(looks) {
  return (looks ?? []).filter((look) => look.tint !== null).map((look) => ({ id: look.id, label: look.label, tint: look.tint }))
}

/** Check 1 as a list of steps, (a) to (g), with check 25 at each switch of view, and (h), the switch back to Build. */
export const steps = checkOneSteps()

/* ---------------------------------------------------------------------- the runner */

const MARKS = { pass: '✓', fail: '✗', 'not yet': '…' }
const firstWord = (name) => name.split('-')[0]

/** The steps of checks 26 to 28, when the second script is there. They start on a page of their own opening. */
async function loadViewSteps(log) {
  try {
    const views = await import('./walk-factory-views.mjs')
    if (!Array.isArray(views.viewSteps)) {
      log('scripts/walk-factory-views.mjs exports no list `viewSteps`: checks 26 to 28 are not walked.')
      return { list: [], open: null }
    }
    return { list: views.viewSteps, open: typeof views.openForViews === 'function' ? views.openForViews : null }
  } catch (error) {
    const missing = error?.code === 'ERR_MODULE_NOT_FOUND' || /Cannot find module|Failed to resolve|does not exist/i.test(String(error?.message))
    log(missing ? 'scripts/walk-factory-views.mjs is not there yet: checks 26 to 28 are not walked.' : `scripts/walk-factory-views.mjs could not be loaded (${flat(error?.message)}): checks 26 to 28 are not walked.`)
    return { list: [], open: null }
  }
}

/**
 * The steps of the walk of Bottleneck, when the third script is there: one sequence, whose first step opens its
 * example in a browser it has emptied. `base` is the address of the app, as `walk` was given it.
 */
async function loadBottleneckSteps(log, base) {
  try {
    const third = await import('./walk-bottleneck.mjs')
    if (typeof third.bottleneckWalk !== 'function') {
      log('scripts/walk-bottleneck.mjs exports no function `bottleneckWalk`: the view Bottleneck is not walked.')
      return []
    }
    return third.bottleneckWalk(base)
  } catch (error) {
    const missing = error?.code === 'ERR_MODULE_NOT_FOUND' || /Cannot find module|Failed to resolve|does not exist/i.test(String(error?.message))
    log(missing ? 'scripts/walk-bottleneck.mjs is not there yet: the view Bottleneck is not walked.' : `scripts/walk-bottleneck.mjs could not be loaded (${flat(error?.message)}): the view Bottleneck is not walked.`)
    return []
  }
}

/**
 * The app a walk is done on (`startApp` of scripts/lib/harness.mjs). A walk is one visit of one person, some ten
 * minutes long, so its page must keep the app it opened with while other people save files: no live reload.
 * While a wave of engineers shares the machine that is the wave's one app server (tmp/.wave-app: it serves the
 * tree as it stands and pushes nothing to its pages); otherwise a dev server of the walk's own on a free port,
 * which does not watch the source at all. Not the server `npm run e2e` starts, which reloads its pages.
 * Returns { url, close }.
 */
export async function startWalkApp() {
  // A dependency cache of its own, so that an app of the walk's own can start beside other private apps.
  variableDefault(process.env, 'AGENT', 'walk')
  const { startApp } = await import('./lib/harness.mjs')
  return startApp()
}

/**
 * Walks the app on `page`, in one theme. `shots`: the folder for the pictures of this theme (null: none are
 * kept). `log`: where each line goes. `only`: the names (or first words) of the steps to report; 'views' is
 * every step of checks 26 to 28, 'bottleneck' every step of the walk of Bottleneck. Check 1 is one sequence, so
 * it is walked as far as the last of its steps that is asked for and the steps before are done without being
 * reported; the walk of Bottleneck likewise. `base`: the address of the app
 * ('http://127.0.0.1:5311'); without it the walk opens '/' of the page's context (its `baseURL`).
 *
 * Returns { theme, steps: [{ name, picture, pictures, pageErrors, notes, seconds }], rows: [{ theme, step,
 * expectation, result, expected, seen }], counts: { pass, fail, notYet }, ok }.
 */
export async function walk(page, { theme = 'dark', shots = null, log = () => {}, only = null, base = '' } = {}) {
  // Where the app is: the context's own `baseURL` when none is given, so that '/' is the app.
  const where = String(base ?? '').replace(/\/+$/, '')
  const rows = []
  const done = []
  const errors = []
  const onError = (error) => errors.push(`pageerror: ${flat(String(error?.message ?? error).split('\n')[0])}`)
  const onConsole = (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${flat(message.text().split('\n')[0])}`)
  }
  page.on('pageerror', onError)
  page.on('console', onConsole)
  if (shots) fs.mkdirSync(shots, { recursive: true })
  // Every step holds the advanced UI, also the ones that empty the browser first: such a page is a first run, which
  // would start in the simple UI.
  const { keepAdvancedUI } = await import('./lib/harness.mjs')
  await keepAdvancedUI(page)

  const wanted = only && only.length > 0 ? only.map((word) => word.trim().toLowerCase()).filter(Boolean) : null
  // By its name, its first word, its first two ('bottleneck-c') or the number of its check.
  const asked = (step) => !wanted || wanted.includes(step.name) || wanted.includes(firstWord(step.name)) || wanted.includes(step.name.split('-').slice(0, 2).join('-')) || (step.check !== undefined && wanted.includes(String(step.check)))
  const own = checkOneSteps(newMemory(where))
  const lastAsked = own.reduce((last, step, index) => (asked(step) ? index : last), -1)
  const views = !wanted || wanted.includes('views') || wanted.some((word) => !own.some((step) => step.name === word || firstWord(step.name) === word)) ? await loadViewSteps(log) : { list: [], open: null }
  const viewsAsked = views.list.filter((step) => !wanted || wanted.includes('views') || asked(step))
  // The walk of Bottleneck: loaded when all is walked, when it is asked for, or when a word names no step so far.
  const named = (word) => word === 'views' || [...own, ...views.list].some((step) => step.name === word || firstWord(step.name) === word || String(step.check) === word)
  const third = !wanted || wanted.some((word) => !named(word)) ? await loadBottleneckSteps(log, where) : []
  const lastThird = third.reduce((last, step, index) => (asked(step) ? index : last), -1)

  if (wanted && lastAsked < 0 && viewsAsked.length === 0 && lastThird < 0) log(`No step of the walk is named ${wanted.join(' or ')}: the steps are ${[...own, ...views.list, ...third].map((step) => step.name).join(', ')}.`)

  let number = 0
  const runStep = async (step, reported) => {
    number++
    const began = Date.now()
    const from = errors.length
    const stepRows = []
    const notes = []
    const pictures = []
    const prefix = `${String(number).padStart(2, '0')}-${step.name}`
    const expect = (clause, seen, ok, wanted = null) => {
      const expectation = typeof clause === 'string' ? clause : String(clause?.expectation ?? clause)
      const expected = wanted !== null && wanted !== undefined ? say(wanted) : typeof clause === 'string' ? clause : String(clause?.expected ?? expectation)
      const result = ok === 'not yet' ? 'not yet' : ok === true ? 'pass' : 'fail'
      const row = { theme, step: step.name, expectation, result, expected, seen: say(seen) }
      stepRows.push(row)
      if (reported) log(`  ${MARKS[result]} ${expectation}${result === 'pass' ? '' : `\n      expected: ${expected}\n      seen:     ${row.seen}${result === 'not yet' ? '  (not yet)' : ''}`}`)
      return result === 'pass'
    }
    const shot = async (label) => {
      if (!shots || !reported) return null
      const file = path.join(shots, `${prefix}${label ? `-${String(label).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}` : ''}.png`)
      try {
        await page.screenshot({ path: file, timeout: 20_000 })
        pictures.push(file)
        return file
      } catch (error) {
        notes.push(`The picture ${path.basename(file)} could not be taken: ${flat(error?.message)}`)
        return null
      }
    }
    const note = (text) => {
      notes.push(String(text))
      if (reported) log(`  · ${text}`)
    }
    if (reported) log(`${theme} ${prefix}`)
    try {
      // A step that does not end is ended: every wait in the walk has a limit, and so has the step itself.
      let timer
      const limit = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('the step was not over after eight minutes')), 480_000)
      })
      try {
        await Promise.race([step.run(page, { theme, expect, shot, log: note }), limit])
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      expect({ expectation: `${step.name}: the step runs to its end`, expected: 'no exception in the step' }, flat(String(error?.message ?? error).split('\n')[0]), false)
    }
    const picture = await shot()
    const pageErrors = errors.slice(from)
    expect({ expectation: `${step.name}: no error in the page`, expected: 'no uncaught error and no console.error' }, pageErrors.length === 0 ? 'none' : `${pageErrors.length}: ${some(pageErrors, 3)}`, pageErrors.length === 0)
    if (!reported) return
    rows.push(...stepRows)
    done.push({ theme, name: step.name, picture, pictures, pageErrors, notes, seconds: Math.round((Date.now() - began) / 100) / 10 })
  }

  for (const [index, step] of own.entries()) {
    if (index > lastAsked) break
    await runStep(step, asked(step))
  }
  if (viewsAsked.length > 0) {
    // Checks 26 to 28 start on the reference as an example, in a browser that remembers nothing of check 1 but
    // the choice of the advanced UI, which is kept anew before the page loads.
    try {
      if (views.open) await views.open(page, theme)
      else {
        if (/^https?:/.test(page.url())) {
          await page.evaluate(() => {
            window.localStorage.clear()
            window.sessionStorage.clear()
          })
        }
        await open(page, `${where}/?sample=${REFERENCE_ID}&theme=${theme}`)
      }
    } catch (error) {
      log(`The page for checks 26 to 28 could not be opened: ${flat(error?.message)}`)
    }
    for (const step of viewsAsked) await runStep(step, true)
  }
  // The walk of Bottleneck is one sequence too: as far as the last of its steps that is asked for.
  for (const [index, step] of third.entries()) {
    if (index > lastThird) break
    await runStep(step, asked(step))
  }

  page.off('pageerror', onError)
  page.off('console', onConsole)
  const counts = { pass: 0, fail: 0, notYet: 0 }
  for (const row of rows) counts[row.result === 'not yet' ? 'notYet' : row.result]++
  return { theme, steps: done, rows, counts, ok: rows.length > 0 && counts.fail === 0 && counts.notYet === 0 }
}

/** One line for the end of a pass, and for a test's message. */
export function sayCounts(result) {
  const { pass, fail, notYet } = result.counts
  return `${result.theme}: ${result.rows.length} expectations in ${result.steps.length} steps: ${pass} passed, ${fail} failed, ${notYet} not yet`
}

/* ------------------------------------------------------------------------- the CLI */

async function main() {
  const args = process.argv.slice(2)
  let out = 'tmp/walk'
  let themes = WALK_THEMES
  let only = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = args[++i]
    else if (args[i] === '--theme') themes = [args[++i]].filter((theme) => WALK_THEMES.includes(theme))
    else if (args[i] === '--only') only = String(args[++i] ?? '').split(',')
    else {
      console.error(`Unknown option ${args[i]}. Usage: node scripts/walk-factory.mjs [--theme dark|light] [--only a,b,…] [--out tmp/walk]`)
      process.exit(2)
    }
  }
  if (themes.length === 0) {
    console.error('--theme takes dark or light.')
    process.exit(2)
  }
  const outDir = path.resolve(ROOT, out)
  fs.mkdirSync(outDir, { recursive: true })

  // The walk's own lines, apart from what the dev server prints of the page's errors (that goes to stderr).
  const logFile = path.join(outDir, 'walk.log')
  fs.writeFileSync(logFile, '')
  const print = (line) => {
    console.log(line)
    fs.appendFileSync(logFile, `${line}\n`)
  }

  const results = []
  /** Writes walk.json from the passes that are over: after each theme, so that a walk that is cut short leaves what it saw. */
  const save = () => {
    const rows = results.flatMap((result) => result.rows)
    const stepsDone = results.flatMap((result) => result.steps)
    const counts = { pass: 0, fail: 0, notYet: 0 }
    for (const result of results) for (const key of Object.keys(counts)) counts[key] += result.counts[key]
    const ok = results.length === themes.length && results.every((result) => result.ok)
    const errorsOf = (row) => stepsDone.find((step) => step.theme === row.theme && step.name === row.step)?.pageErrors.slice(0, 20) ?? []
    fs.writeFileSync(
      path.join(outDir, 'walk.json'),
      `${JSON.stringify(
        {
          when: new Date().toISOString(),
          viewport: WALK_VIEWPORT,
          themes,
          walked: results.map((result) => result.theme),
          only,
          ok,
          counts,
          expectations: rows.map((row) => ({ ...row, pageErrors: errorsOf(row) })),
          steps: stepsDone.map((step) => ({
            ...step,
            pageErrors: step.pageErrors.slice(0, 20),
            pageErrorCount: step.pageErrors.length,
            picture: step.picture && path.relative(ROOT, step.picture),
            pictures: step.pictures.map((file) => path.relative(ROOT, file)),
          })),
        },
        null,
        2,
      )}\n`,
    )
    return { rows, counts, ok }
  }

  const { chromium } = await import('@playwright/test')
  const { CHROMIUM_ARGS, keepFlagsOff } = await import('./lib/harness.mjs')
  // A browser is a turn on a machine that many engineers share (scripts/lib/slots.mjs): the walk waits for
  // its turn like every other script that drives the app. On a machine of one's own this answers at once.
  const { takeSlot } = await import('./lib/slots.mjs')
  const release = await takeSlot('browser', 'the walk')
  let app = null
  let browser = null
  try {
    app = await startWalkApp()
    browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
    for (const theme of themes) {
      // A browser of its own for each theme: what one pass leaves in storage is not there for the next.
      const context = await browser.newContext({ baseURL: app.url, viewport: WALK_VIEWPORT, deviceScaleFactor: 1, acceptDownloads: true })
      await keepFlagsOff(context)
      const page = await context.newPage()
      try {
        const result = await walk(page, { theme, shots: path.join(outDir, theme), log: print, only })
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
