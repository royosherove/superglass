import { loadavg } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { ArchDocument, Color, ID, Scenario } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { FactoryLens, FactoryView } from '../store/uiStore'
import { adviseFactory } from './advice'
import { batchWithInbox, doorway, lineWithReviewer } from './engine/testcases'
import type { CaseSpec } from './engine/testcases'
import { factoryDoc, scenario } from './engine/testkit'
import { lensBadgeOn, readLens } from './lenses'
import { factoryGraph, playhead, registerAdvice, runBeats, runReader, useRun } from './runStore'
import { advancePlayback, connectorLook, hideRun, liveStir, playbackIsAnimating, runHidden, stagePicture, stationLook } from './stage'
import { formatMoney, formatTokens, linkTags, setupLine } from './words'
import { BACKGROUNDS } from '../model/defaults'
import { dimLevel } from './dim'
/** What steps back keeps of its opacity on these tests' drawings, which have a new document's background: its level (dim.ts), where it was a fixed quarter before. */
const STEPPED_BACK = dimLevel(BACKGROUNDS[0].color)

/**
 * The stage contract on records the product's own engine makes (docs/design/ai-factory-spec.md, 15.3), with the
 * real lenses, the real words and the real advice behind it: what a lens puts on the stage (2.7, 6.1), the
 * numbers line, the tags and the marks (6.3), what the lenses that need a run print, and a live event (2.10).
 * `stage.test.ts` holds the same contract line by line on a stand-in whose record can be checked by hand.
 *
 * The fixtures are the ones every view tests on (`engine/testcases.ts`): "a line with a reviewer", "a batch with
 * a call into an inbox" and "a doorway".
 */

const FRAME = 1 / 60
const run = () => useRun.getState()
const ui = () => useUI.getState()

function watch(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) advancePlayback(FRAME, true)
}

/** A fixture as a document, with one scenario of one piece of work; `change` edits it before it is opened. */
function show(spec: CaseSpec, change?: (doc: ArchDocument) => void, scenarios: Scenario[] = [scenario({ id: 's_one', name: 'One' })]): ArchDocument {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  doc.factory = { scenarios, kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  change?.(doc)
  useDoc.getState().setDocument(doc)
  watch(0.5)
  return useDoc.getState().doc
}

function open(view: FactoryView, lens?: FactoryLens): void {
  ui().setFactoryView(view)
  if (lens) ui().setLens(lens)
  watch(0.5)
}

function lens(id: FactoryLens): void {
  ui().setLens(id)
  watch(0.5)
}

/** Plays the lead to its end, in steps. */
function toTheEnd(): void {
  run().ensure()
  watch(0.2)
  run().seekBeat(runBeats().length - 1)
  watch(2)
}

const dock = (isOpen: boolean): void => useUI.setState({ dock: { ...ui().dock, build: { ...ui().dock.build, open: isOpen } } })
const ids = (): ID[] => Object.keys(useDoc.getState().doc.nodes)
const edgeIds = (): ID[] => Object.keys(useDoc.getState().doc.edges)

let takeAdviceOut: (() => void) | null = null

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    scenarioId: null,
    toasts: [],
    lens: { build: 'none', story: 'none', simulate: 'none', observe: 'none', bottleneck: 'none', movie: 'none', phases: 'none' },
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    presenting: false,
    exporting: false,
    shownNodeIds: null,
    shownBy: null,
  })
  dock(false)
  // As Build hands it over when the app starts (src/ui/factory/build/index.ts).
  takeAdviceOut = registerAdvice(adviseFactory)
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true, cameraHeld: false, lensGroups: null, spotlight: null })
})

afterEach(() => {
  hideRun(false)
  takeAdviceOut?.()
  takeAdviceOut = null
  vi.useRealTimers()
})

describe('the numbers line (6.3), in the words of the words module', () => {
  it('Numbers: every shape says what `setupLine` says of it, plain in tone, with a run and without one', () => {
    show(lineWithReviewer())
    open('build', 'setup')
    const graph = factoryGraph()
    const said = (): Array<string | null> => ids().map((id) => stationLook(id).badge?.text ?? null)
    const words = ids().map((id) => setupLine(graph.stations.get(id)!)?.text ?? null)
    expect(said()).toEqual(words)
    // The four shapes that do something have a line; the end has nothing to say.
    expect(words.map((text) => text !== null && text !== '')).toEqual([true, true, true, true, false])
    for (const id of ids()) expect(stationLook(id).badge?.tone ?? 'plain').toBe('plain')
    // The fixture stores every number on its shapes: each line is the person's own.
    expect(ids().map((id) => stationLook(id).badge?.set)).toEqual([true, true, true, true, undefined])
    toTheEnd()
    expect(stagePicture()).not.toBeNull()
    expect(said()).toEqual(words)
    // The same in every view that has the lens on.
    open('observe', 'setup')
    expect(said()).toEqual(words)
  })

  it('Nothing: in Build a line only where a number in it is stored on the shape, or the shape is selected or pointed at', () => {
    // The agent keeps none of its numbers: what it runs on is the usual for an agent.
    show(lineWithReviewer(), (doc) => {
      doc.nodes.agent.factory = { by: 'agent' }
    })
    open('build', 'none')
    const usual = setupLine(factoryGraph().stations.get('agent')!)
    expect(usual?.text).toBeTruthy()
    expect(ids().filter((id) => stationLook(id).badge !== null)).toEqual(['tickets', 'model', 'reviewer'])
    for (const id of ['tickets', 'model', 'reviewer']) expect(stationLook(id).badge?.set).toBe(true)
    ui().select({ nodeIds: ['agent'] })
    expect(stationLook('agent').badge).toEqual({ text: usual?.text, tone: 'plain', fill: null })
    ui().select({ nodeIds: [] })
    expect(stationLook('agent').badge).toBeNull()
    ui().setHovered({ nodeId: 'agent' })
    expect(stationLook('agent').badge?.text).toBe(usual?.text)
    ui().setHovered({ nodeId: null })
    expect(stationLook('agent').badge).toBeNull()
    // A number of the person's own, and one undo.
    useDoc.getState().updateNode('agent', { factory: { workers: 2 } })
    expect(stationLook('agent').badge).toMatchObject({ set: true, tone: 'plain' })
    expect(stationLook('agent').badge?.text).toBe(setupLine(factoryGraph().stations.get('agent')!)?.text)
    expect(stationLook('agent').badge?.text).toContain('2 at once')
    useDoc.getState().undo()
    expect(stationLook('agent').badge).toBeNull()
    // In the other views Nothing shows nothing.
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view, 'none')
      expect(ids().filter((id) => stationLook(id).badge !== null)).toEqual([])
    }
  })
})

describe('tags on connectors (6.3), in the words of the words module', () => {
  it('in Build whatever the lens, in the other views with Numbers: what `linkTags` says, two at most', () => {
    show(lineWithReviewer())
    const graph = factoryGraph()
    const words = edgeIds().map((id) => linkTags(graph.links.get(id)!, graph).slice(0, 2).map((tag) => ({ text: tag.text, tone: tag.tone, fill: null })))
    const tags = (): unknown[] => edgeIds().map((id) => [...connectorLook(id).tags])
    // Nothing was set on the first connector; the call is made three times and says so.
    expect(words[0]).toEqual([])
    expect(words[1].map((tag) => tag.text)).toContain('×3')
    expect(words.every((list) => list.length <= 2)).toBe(true)
    for (const one of ['none', 'setup', 'by', 'people'] as const) {
      open('build', one)
      expect(tags()).toEqual(words)
    }
    toTheEnd()
    expect(tags()).toEqual(words)
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view, 'none')
      expect(tags()).toEqual([[], [], [], []])
      lens('setup')
      expect(tags()).toEqual(words)
      lens('waiting')
      expect(tags()).toEqual([[], [], [], []])
      lens('none')
    }
    // A connector with nothing set has the one empty list, look after look.
    expect(connectorLook('toAgent').tags).toBe(connectorLook('toMerged').tags)
  })
})

describe('what a lens puts on the stage (2.7, 6.1), read by the lenses module', () => {
  /**
   * The colour of the first group of the reading that lists each shape, whether the shape is in a group at all,
   * and whether the lens steps the rest back: it has a focus and found something in this drawing.
   */
  function expected(id: FactoryLens): { tint: Record<ID, Color | null>; grouped: Set<ID>; focus: boolean } {
    const reading = readLens(id, useDoc.getState().doc, factoryGraph(), runReader(), '')
    const tint: Record<ID, Color | null> = {}
    const grouped = new Set<ID>()
    for (const node of ids()) tint[node] = null
    for (const group of reading?.groups ?? []) {
      for (const node of group.nodes) {
        if (!grouped.has(node)) tint[node] = group.color
        grouped.add(node)
      }
    }
    const found = (reading?.groups ?? []).some((group) => group.nodes.length > 0 || group.edges.length > 0)
    return { tint, grouped, focus: reading?.focus === true && found }
  }

  it('each of the five lenses that read the drawing: the ring of the first group that lists a shape; one with a focus steps the rest back', () => {
    show(batchWithInbox())
    // Only the lens decides what is lit here: the step in hand is not lit for itself.
    useRun.setState({ lightBeats: false })
    for (const withRun of [false, true]) {
      if (withRun) toTheEnd()
      for (const view of ['build', 'observe'] as const) {
        for (const id of ['by', 'memory', 'unattended', 'record', 'people'] as const) {
          open(view, id)
          const want = expected(id)
          const what = `${id} in ${view}, ${withRun ? 'with a run' : 'no run'}`
          expect(Object.fromEntries(ids().map((node) => [node, stationLook(node).tint])), what).toEqual(want.tint)
          for (const node of ids()) expect(stationLook(node).emphasis, `${what}: ${node}`).toBe(want.focus && !want.grouped.has(node) ? STEPPED_BACK : 1)
        }
      }
    }
    // The fixture has no store and keeps no record: those two lenses find nothing, and leave the drawing lit.
    for (const id of ['memory', 'record'] as const) {
      open('build', id)
      expect(expected(id).grouped.size).toBe(0)
      expect(ids().filter((node) => stationLook(node).emphasis !== 1)).toEqual([])
      expect(edgeIds().filter((edge) => connectorLook(edge).emphasis !== 1)).toEqual([])
    }
    // What the fixture is: a person, the inbox they are asked at, and the step that asks.
    open('build', 'people')
    // Where people are asked is orange, not the selection's amber.
    expect(ids().map((node) => stationLook(node).tint)).toEqual([null, null, '#1fc8b8', '#ff8a3d', '#ff7eb6', null])
    lens('by')
    expect(ids().map((node) => stationLook(node).tint)).toEqual(['#8a94a6', '#45b6ff', '#8f7df2', '#8a94a6', '#ff7eb6', '#8a94a6'])
  })

  it('a group lit alone steps the others back, and all are lit again when none is named', () => {
    show(batchWithInbox())
    open('build', 'people')
    run().setLensGroups(['asked'])
    watch(0.5)
    expect(ids().filter((node) => stationLook(node).emphasis === 1)).toEqual(['inbox'])
    // The rings stay: the lens still says what each shape is.
    expect(stationLook('reviewer').tint).toBe('#ff7eb6')
    run().setLensGroups(['asked', 'people'])
    watch(0.5)
    expect(ids().filter((node) => stationLook(node).emphasis === 1)).toEqual(['inbox', 'reviewer'])
    run().setLensGroups(null)
    watch(0.5)
    expect(ids().filter((node) => stationLook(node).emphasis === 1)).toEqual(['step', 'inbox', 'reviewer'])
    // A view's spotlight comes before the lens.
    run().setSpotlight({ nodes: ['mails'], edges: [] })
    watch(0.5)
    expect(ids().filter((node) => stationLook(node).emphasis === 1)).toEqual(['mails'])
    run().setSpotlight(null)
    // And the step in hand comes after it: lit under a lens that singles nothing out, not under one that does.
    toTheEnd()
    lens('by')
    const last = runBeats()[run().beat]
    expect(ids().filter((node) => stationLook(node).emphasis === 1)).toEqual(ids().filter((node) => last.nodes.includes(node)))
    expect(last.nodes.length).toBeLessThan(ids().length)
    lens('people')
    expect(ids().filter((node) => stationLook(node).emphasis === 1)).toEqual(['step', 'inbox', 'reviewer'])
  })

  it('People prints what the run says of the place a person is asked at; nothing before the first ask, and nothing with no run', () => {
    show(batchWithInbox())
    open('observe', 'people')
    expect(ids().filter((node) => stationLook(node).badge !== null)).toEqual([])
    run().ensure()
    watch(0.2)
    run().seekBeat(0)
    watch(1.5)
    expect(stationLook('inbox').badge).toBeNull()
    toTheEnd()
    const graph = factoryGraph()
    const badge = stationLook('inbox').badge
    expect(badge).toEqual(lensBadgeOn(graph, 'people', graph.stations.get('inbox')!, runReader(), playhead().time))
    expect(badge).toMatchObject({ tone: 'plain', fill: null })
    expect(badge?.text).toBeTruthy()
    expect(ids().filter((node) => stationLook(node).badge !== null)).toEqual(['inbox'])
  })

  it('in Basic, and in a picture without the run, nothing of a lens is on the stage', () => {
    show(batchWithInbox())
    open('build', 'people')
    expect(stationLook('reviewer').tint).toBe('#ff7eb6')
    hideRun(true)
    expect(runHidden()).toBe(true)
    for (const node of ids()) expect(stationLook(node)).toEqual({ pulse: 0, emphasis: 1, now: null, badge: null, tint: null, mark: null })
    hideRun(false)
    ui().setAppMode('basic')
    for (const node of ids()) expect(stationLook(node)).toEqual({ pulse: 0, emphasis: 1, now: null, badge: null, tint: null, mark: null })
    for (const edge of edgeIds()) expect(connectorLook(edge)).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    ui().setAppMode('factory')
    expect(stationLook('reviewer').tint).toBe('#ff7eb6')
  })
})

describe('the lenses that need a run, on the engine\'s record', () => {
  it('print nothing until a run is on the stage', () => {
    show(lineWithReviewer())
    for (const id of ['waiting', 'load', 'cost', 'time', 'outcomes'] as const) {
      open('simulate', id)
      expect(run().run).toBeNull()
      expect(ids().filter((node) => stationLook(node).badge !== null)).toEqual([])
    }
  })

  it('Cost: what the reader says was spent at each shape so far, and its share of the bill', () => {
    show(lineWithReviewer())
    toTheEnd()
    open('build', 'cost')
    const reader = runReader()!
    const until = playhead().time
    const bill = stagePicture()!.counts.cost
    expect(bill).toBeGreaterThan(0)
    for (const node of ids()) {
      const totals = reader.station(node, until)
      const badge = stationLook(node).badge
      if (!totals || (totals.cost <= 0 && totals.tokens <= 0)) {
        expect(badge, node).toBeNull()
        continue
      }
      expect(badge?.text, node).toBe(`${formatMoney(totals.cost)}, ${formatTokens(totals.tokens)}`)
      expect(badge?.fill, node).toBeCloseTo(totals.cost / bill, 9)
    }
    expect(stationLook('agent').badge).not.toBeNull()
    expect(stationLook('reviewer').badge).toBeNull()
  })

  it('Time: the shares of the time of all work add up to the whole; Outcomes: how the visits ended', () => {
    show(lineWithReviewer())
    toTheEnd()
    open('observe', 'time')
    const shares = ids().map((node) => stationLook(node).badge?.fill ?? 0)
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 9)
    for (const node of ids()) {
      const badge = stationLook(node).badge
      if (badge?.parts) expect(badge.parts.reduce((sum, part) => sum + part.share, 0)).toBeCloseTo(badge.fill ?? 0, 9)
    }
    lens('outcomes')
    expect(stationLook('reviewer').badge).toMatchObject({ text: 'approved 100%', tone: 'good', fill: 1 })
    lens('load')
    expect(stationLook('agent').badge?.text).toMatch(/% busy$/)
    expect(stationLook('tickets').badge).toBeNull()
  })

  it('Cost at a shape with a diagram inside is what was spent in there', () => {
    show(doorway())
    toTheEnd()
    open('build', 'cost')
    const reader = runReader()!
    const until = playhead().time
    const inside = ['first/build', 'first/test'].reduce((sum, id) => sum + (reader.station(id, until)?.cost ?? 0), 0)
    expect(inside).toBeGreaterThan(0)
    expect(stationLook('first').badge?.text).toBe(formatMoney(inside))
    // The numbers line of such a shape says where the work goes, and is nobody's number.
    lens('setup')
    const line = setupLine(factoryGraph().stations.get('first')!)
    expect(line).toMatchObject({ fields: [] })
    expect(stationLook('first').badge).toEqual({ text: line?.text, tone: 'plain', fill: null })
  })
})

describe('marks (6.3), from the advice module\'s own list', () => {
  /** The shapes of the diagram on the stage that the findings of a level name: the one each is at, and all it stands for. */
  function namedBy(level: 'error' | 'warning'): ID[] {
    const named = new Set<ID>()
    for (const finding of run().advice) {
      if (finding.level !== level) continue
      for (const ref of [finding.at, ...finding.all]) if ('node' in ref && (ref.diagram ?? null) === null) named.add(ref.node)
    }
    return ids().filter((node) => named.has(node))
  }
  const marked = (mark: 'bad' | 'warn'): ID[] => ids().filter((node) => stationLook(node).mark === mark)

  it('amber where advice finds something worth fixing: only in Build with its dock open; never while presenting or exporting', () => {
    // The fixture's own flaw: one answer in ten is "rejected", and the step has no way on for it.
    show(batchWithInbox())
    const worth = namedBy('warning')
    const wrong = namedBy('error')
    expect(worth).toContain('step')
    open('build')
    expect(marked('warn')).toEqual([])
    expect(marked('bad')).toEqual(wrong)
    dock(true)
    expect(marked('warn')).toEqual(worth.filter((node) => !wrong.includes(node)))
    expect(marked('bad')).toEqual(wrong)
    // The mark is not the line: with Numbers on the line stays plain.
    lens('setup')
    expect(stationLook('step').badge).toMatchObject({ tone: 'plain' })
    expect(stationLook('step').mark).toBe('warn')
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view)
      expect(marked('warn')).toEqual([])
      expect(marked('bad')).toEqual(wrong)
    }
    open('build')
    expect(stationLook('step').mark).toBe('warn')
    useUI.setState({ presenting: true })
    expect(ids().filter((node) => stationLook(node).mark !== null)).toEqual([])
    useUI.setState({ presenting: false, exporting: true })
    expect(ids().filter((node) => stationLook(node).mark !== null)).toEqual([])
    useUI.setState({ exporting: false })
    expect(stationLook('step').mark).toBe('warn')
  })

  it('red where something will not run: in every view, dock open or not', () => {
    // The advice module's own findings of the fixture, each as if it would not run: which codes are errors is the
    // engine's to say, and what a mark does with an error is what is held here.
    takeAdviceOut?.()
    takeAdviceOut = registerAdvice((doc, graph, scenario) => adviseFactory(doc, graph, scenario).map((finding) => ({ ...finding, level: 'error' as const })))
    show(batchWithInbox())
    const wrong = namedBy('error')
    expect(wrong).toContain('step')
    for (const isOpen of [false, true]) {
      dock(isOpen)
      for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
        open(view)
        expect(marked('bad'), `${view}, dock ${isOpen ? 'open' : 'closed'}`).toEqual(wrong)
        expect(marked('warn')).toEqual([])
      }
    }
    useUI.setState({ presenting: true })
    expect(ids().filter((node) => stationLook(node).mark !== null)).toEqual([])
    useUI.setState({ presenting: false })
    expect(marked('bad')).toEqual(wrong)
  })
})

describe('a live event from outside (2.10), beside a run of the engine', () => {
  it('the shape pulses and the connector glows; no work is drawn and the run is as it was', () => {
    show(lineWithReviewer())
    toTheEnd()
    open('build', 'none')
    watch(2)
    expect(playbackIsAnimating()).toBe(false)
    const record = run().run
    const picture = stagePicture()!
    const moving = picture.moving.length
    const resting = picture.resting.length
    liveStir({ node: 'model' })
    liveStir({ edge: 'askModel' })
    expect(stationLook('model').pulse).toBe(1)
    expect(connectorLook('askModel').glow).toBe(1)
    expect(playbackIsAnimating()).toBe(true)
    watch(1)
    expect(stationLook('model').pulse).toBe(0)
    expect(connectorLook('askModel').glow).toBe(0)
    expect(playbackIsAnimating()).toBe(false)
    expect(run().run).toBe(record)
    expect(stagePicture()!.moving.length).toBe(moving)
    expect(stagePicture()!.resting.length).toBe(resting)
  })
})

describe('what a look costs, with the real lens and a run of the engine behind it', () => {
  it('ten thousand looks take about a millisecond once the stage is at rest', () => {
    show(batchWithInbox())
    toTheEnd()
    dock(true)
    open('build', 'people')
    watch(1)
    // On the real clock: the fake timers of `beforeEach` stop the one a test reads. The fastest of some rounds (a
    // slow round is not the code's: the engine has not compiled the loop yet, or another process has the core):
    // they are run until one is under a millisecond, for half a second at the most.
    vi.useRealTimers()
    const until = performance.now() + 500
    let best = Infinity
    do {
      const started = performance.now()
      for (let i = 0; i < 2500; i++) {
        stationLook('step')
        stationLook('inbox')
        connectorLook('ask')
        connectorLook('toSent')
      }
      best = Math.min(best, performance.now() - started)
    } while (!(best < 1) && performance.now() < until)
    vi.useFakeTimers()
    expect(best, 'the clock stood still').toBeGreaterThan(0)
    expect(best, `${best.toFixed(3)} ms, at a load of ${loadavg()[0].toFixed(0)}`).toBeLessThan(2)
  })
})
