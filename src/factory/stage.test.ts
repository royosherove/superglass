import { loadavg } from 'node:os'
import type { RootStore } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works out a record that can be checked by hand.
vi.mock('./engine', async () => (await import('./testkit')).fakeEngine)

/** What the lens reads and prints, when a test says so: the lenses are tested where they live. */
const lensFake = vi.hoisted(() => ({
  reading: null as { lens: string } | null,
  badge: null as null | ((lens: string, station: { nodeId: string }, run: unknown, until: number) => unknown),
  reads: 0,
}))
vi.mock('./lenses', () => ({
  LENSES: [],
  readLens: (lens: string) => {
    lensFake.reads++
    return lensFake.reading && lensFake.reading.lens === lens ? lensFake.reading : null
  },
  lensBadge: (lens: string, station: { nodeId: string }, run: unknown, until: number) => (lensFake.badge ? lensFake.badge(lens, station, run, until) : null),
  lensBadgeOn: (_graph: unknown, lens: string, station: { nodeId: string }, run: unknown, until: number) => (lensFake.badge ? lensFake.badge(lens, station, run, until) : null),
}))

/** The tags of each connector, when a test says so. */
const said = vi.hoisted(() => ({ tags: new Map<string, Array<{ text: string; tone: 'plain' | 'good' | 'warn' | 'bad' }>>() }))
// The words are tested where they live; here a line whose words and properties can be checked by hand.
vi.mock('./words/setup', async (original) => {
  const actual = await original<typeof import('./words/setup')>()
  const { formatSpan, outcomeWords } = await import('./words/format')
  const { formatShare } = await import('./words/names')
  return {
    ...actual,
    setupLine: (station: { role: string; every: number; workers: number; takes: number; outcomes: Record<string, number> }) => {
      if (station.role === 'none') return null
      const parts: string[] = []
      const fields: string[] = []
      if (station.role === 'source') {
        parts.push(station.every > 0 ? `every ${formatSpan(station.every)}` : 'sends when asked')
        fields.push('every')
      } else {
        if (station.workers > 0) {
          parts.push(`${station.workers} at once`)
          fields.push('workers')
        }
        if (station.takes > 0) {
          parts.push(formatSpan(station.takes))
          fields.push('takes')
        }
        // A shape nobody gave a number still has a line: the usual for what it is.
        if (parts.length === 0) {
          parts.push('as usual')
          fields.push('takes')
        }
      }
      const outcomes = Object.entries(station.outcomes ?? {})
      const total = outcomes.reduce((sum, [, share]) => sum + share, 0)
      if (outcomes.length > 0 && total > 0) {
        parts.push(`${outcomeWords(outcomes[0][0])} ${formatShare(outcomes[0][1] / total)}`)
        fields.push('outcomes')
      }
      return parts.length > 0 ? { text: parts.join(', '), fields } : null
    },
    linkTags: (link: { edgeId: string }) => said.tags.get(link.edgeId) ?? [],
  }
})

import { getRoutes } from '../geometry/routing'
import { contrast, inkFor, mix } from '../model/colors'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import { setTextBoxes, stageBars } from '../scene/factory/stageText'
import { FULL_TAN } from '../scene/stage/constants'
import { noteFraming, noteWheelTurn } from '../scene/stage/framings'
import type { CameraApi } from '../scene/bridge'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { FactoryLens } from '../store/uiStore'
import { quickestOf } from '../testing/time'
import type { Finding } from './advice/types'
import { playbackInternals } from './playback'
import { BEAT_REST, playhead, registerAdvice, useRun } from './runStore'
import { advancePlayback, connectorLook, hideRun, liveStir, pictureRevision, playbackIsAnimating, runHidden, runIsMoving, stagePicture, stationLook } from './stage'
import { fake } from './testkit'
import { BACKGROUNDS } from '../model/defaults'
import { dimLevel } from './dim'
/** What steps back keeps of its opacity on these tests' drawings, which have a new document's background: its level (dim.ts), where it was a fixed quarter before. */
const STEPPED_BACK = dimLevel(BACKGROUNDS[0].color)

const FRAME = 1 / 60

/** Trigger → Agent (100 s, 2 at once) → CI (200 s) → Review (300 s, patient for 400 s): hops at 0, 100 and 300 s, done at 600 s. */
function line(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
      { id: 'd', x: 720, label: 'Review' },
      { id: 'note', x: 0, z: 300, label: 'A note', kind: 'note' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.nodes.a.factory = { role: 'source', every: 1800 }
  doc.nodes.b.factory = { takes: 100, workers: 2 }
  doc.nodes.c.factory = { takes: 200, outcomes: { passed: 0.8, failed: 0.2 } }
  doc.nodes.d.factory = { takes: 300, patience: 400 }
  doc.nodes.note.factory = { role: 'none' }
  doc.edges.cd.factory = { role: 'call' }
  return doc
}

function watch(seconds: number): void {
  const frames = Math.round(seconds / FRAME)
  for (let i = 0; i < frames; i++) advancePlayback(FRAME, true)
}

function show(overlay: FactoryLens): void {
  useUI.getState().setLens(overlay)
}

const run = () => useRun.getState()
const NEUTRAL = { pulse: 0, emphasis: 1, now: null, badge: null, tint: null, mark: null }

/** Another view, as the switcher opens it. */
function open(view: 'build' | 'story' | 'simulate' | 'observe'): void {
  useUI.getState().setFactoryView(view)
  // The stand-in's beats are counted the same way in every view: these tests step through them.
  useRun.getState().setMotion('beats')
}

/** What advice has to say, as the advice module hands it to the runtime. */
function finding(level: Finding['level'], node: string, more: Partial<Finding> = {}): Finding {
  return { id: `${level}:${node}`, code: 'unreached', level, at: { node }, all: [{ node }], title: 'No way on', say: 'Nothing leaves here.', involves: { nodes: [], edges: [] }, fixes: [], intendedAt: null, ...more }
}

let takeAdviceOut: (() => void) | null = null
function advise(findings: Finding[]): void {
  takeAdviceOut?.()
  takeAdviceOut = registerAdvice(() => findings)
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.reset()
  lensFake.reading = null
  lensFake.badge = null
  said.tags.clear()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    viewMode: '2d',
    projection: 'perspective',
    scenarioId: null,
    toasts: [],
    lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' },
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    presenting: false,
    exporting: false,
    shownNodeIds: null,
    shownBy: null,
  })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true, cameraHeld: false, lensGroups: null })
  watch(1)
  fake.reset()
})

afterEach(() => {
  takeAdviceOut?.()
  takeAdviceOut = null
  vi.useRealTimers()
  vi.unstubAllGlobals()
  bridge.camera = null
  bridge.store = null
  // No bars or cards of the interface are left floating over the stage: what was read of the page is forgotten.
  stageBars(true)
  useUI.setState({ gesture: null })
})

describe('with no run, and in Basic', () => {
  it('every shape and connector gets the neutral answer before any run', () => {
    // The lenses that need a run print nothing without one, and neither do the three that only ring shapes.
    for (const overlay of ['waiting', 'load', 'cost', 'time', 'outcomes', 'by', 'unattended', 'record', 'memory', 'people'] as const) {
      show(overlay)
      for (const id of ['a', 'b', 'c', 'd', 'note', 'no such shape']) expect(stationLook(id)).toEqual(NEUTRAL)
      // One look for all of them: nothing is made for a shape that has nothing to say.
      expect(stationLook('a')).toBe(stationLook('d'))
    }
    // Nothing, outside Build, is nothing.
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view)
      show('none')
      for (const id of ['a', 'b', 'c', 'd', 'note', 'no such shape']) expect(stationLook(id)).toEqual(NEUTRAL)
    }
    open('build')
    show('waiting')
    expect(connectorLook('ab')).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(connectorLook('cd')).toEqual({ emphasis: 1, role: 'call', glow: 0, now: null, tint: null, tags: [] })
    expect(connectorLook('no such connector')).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(stagePicture()).toBeNull()
    expect(playbackIsAnimating()).toBe(false)
  })

  it('before any run a shape still says its numbers as set, when that is what shapes show', () => {
    // Build opens with the set-up overlay: a new diagram shows its numbers before the first Play.
    // Each of these numbers is stored on its shape, so each badge says it is the person's own (`set`).
    expect(stationLook('a')).toEqual({ pulse: 0, emphasis: 1, now: null, badge: { text: 'every 30 min', tone: 'plain', fill: null, set: true }, tint: null, mark: null })
    expect(stationLook('b').badge).toEqual({ text: '2 at once, 1.7 min', tone: 'plain', fill: null, set: true })
    expect(stationLook('c').badge).toEqual({ text: '3.3 min, passed 80%', tone: 'plain', fill: null, set: true })
    expect(stationLook('note')).toEqual(NEUTRAL)
    expect(stationLook('no such shape')).toEqual(NEUTRAL)
    // Remembered until something changes: asking every frame costs a look-up.
    expect(stationLook('b')).toBe(stationLook('b'))
    const read = fake.calls.readFactory
    for (let i = 0; i < 1000; i++) stationLook('b')
    expect(fake.calls.readFactory).toBe(read)
    useDoc.getState().updateNode('b', { factory: { workers: 6 } })
    expect(stationLook('b').badge?.text).toBe('6 at once, 1.7 min')
    // What is wrong with a shape is its mark: the line stays plain, and is never the finding's title.
    useDoc.getState().updateNode('b', { factory: { facts: { broken: 'yes' } } })
    expect(stationLook('b').badge).toEqual({ text: '6 at once, 1.7 min', tone: 'plain', fill: null, set: true })
    expect(stationLook('b').mark).toBe('bad')
    expect(run().run).toBeNull()
    expect(stagePicture()).toBeNull()
    expect(playbackIsAnimating()).toBe(false)
    // Not in Basic.
    useUI.getState().setAppMode('basic')
    expect(stationLook('b')).toEqual(NEUTRAL)
  })

  it.each(['#05070c', '#000000', '#0f2440', '#1b1e24', '#f3f5f9', '#ffffff'])('on %s what steps back can still be read: the drawing’s ink at 4.5 to 1 against the background', (background) => {
    useDoc.getState().updateSettings({ background })
    open('story')
    show('none')
    run().setSpotlight({ nodes: ['a', 'b'], edges: ['ab'] })
    watch(0.3)
    // What the scene draws: the ink over the background at the look's emphasis.
    const drawn = (emphasis: number) => contrast(mix(background, inkFor(background), emphasis), background)
    expect(drawn(stationLook('c').emphasis)).toBeGreaterThanOrEqual(4.5)
    expect(drawn(connectorLook('bc').emphasis)).toBeGreaterThanOrEqual(4.5)
    expect(stationLook('c').emphasis).toBe(dimLevel(background))
    expect(stationLook('c').emphasis).toBeLessThan(1)
    expect(stationLook('b').emphasis).toBe(1)
  })

  it('the level is ONE light: the stage comes to rest while something is lit; a new background with nothing lit starts no ease, with a step lit it settles', () => {
    open('story')
    show('none')
    watch(0.5)
    useDoc.getState().updateSettings({ background: '#f3f5f9' })
    expect(playbackIsAnimating()).toBe(false)
    run().setSpotlight({ nodes: ['a'], edges: [] })
    watch(0.5)
    expect(playbackIsAnimating()).toBe(false)
    expect(stationLook('c').emphasis).toBe(0.67)
    useDoc.getState().updateSettings({ background: '#05070c' })
    expect(playbackIsAnimating()).toBe(true)
    watch(0.5)
    expect(playbackIsAnimating()).toBe(false)
    expect(stationLook('c').emphasis).toBe(0.47)
  })

  it('a level the drawing says wins over its background; with nothing said again the background is read', () => {
    useDoc.getState().updateSettings({ dimLevel: 0.8 })
    open('story')
    show('none')
    run().setSpotlight({ nodes: ['a', 'b'], edges: ['ab'] })
    watch(0.3)
    expect([stationLook('c').emphasis, connectorLook('bc').emphasis, stationLook('b').emphasis]).toEqual([0.8, 0.8, 1])
    useDoc.getState().updateSettings({ dimLevel: undefined })
    watch(0.3)
    expect(stationLook('c').emphasis).toBe(STEPPED_BACK)
  })

  it('a spotlight steps everything else back with no run on the stage, eased as with one', () => {
    // A view lights shapes before anybody has pressed Play. (Not in Build here: there Nothing still prints the
    // numbers a person set, which is looked at further down.)
    open('story')
    show('none')
    watch(0.5)
    expect(playbackIsAnimating()).toBe(false)
    run().setSpotlight({ nodes: ['a', 'b'], edges: ['ab'] })
    expect(run().run).toBeNull()
    expect(playbackIsAnimating()).toBe(true)
    watch(0.1)
    expect(stationLook('c').emphasis).toBeGreaterThan(STEPPED_BACK)
    expect(stationLook('c').emphasis).toBeLessThan(1)
    expect(connectorLook('bc').emphasis).toBeGreaterThan(STEPPED_BACK)
    expect(connectorLook('bc').emphasis).toBeLessThan(1)
    expect(playbackIsAnimating()).toBe(true)
    watch(0.2)
    expect(stationLook('a')).toEqual(NEUTRAL)
    expect(stationLook('b').emphasis).toBe(1)
    expect(stationLook('c')).toEqual({ pulse: 0, emphasis: STEPPED_BACK, now: null, badge: null, tint: null, mark: null })
    expect(stationLook('note').emphasis).toBe(STEPPED_BACK)
    expect(connectorLook('ab')).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(connectorLook('bc')).toEqual({ emphasis: STEPPED_BACK, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(connectorLook('cd')).toEqual({ emphasis: STEPPED_BACK, role: 'call', glow: 0, now: null, tint: null, tags: [] })
    // Settled: the scene may rest, and the same look is handed out for as long as nothing changes.
    expect(playbackIsAnimating()).toBe(false)
    expect(stationLook('c')).toBe(stationLook('c'))
    expect(connectorLook('bc')).toBe(connectorLook('bc'))
    // Still no run, no picture and nothing worked out.
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(stagePicture()).toBeNull()
    expect(fake.calls.startSimulation).toBe(0)
    // The numbers as set are still said, on a shape that has stepped back too.
    show('setup')
    expect(stationLook('c')).toEqual({ pulse: 0, emphasis: STEPPED_BACK, now: null, badge: { text: '3.3 min, passed 80%', tone: 'plain', fill: null, set: true }, tint: null, mark: null })
    expect(stationLook('b')).toEqual({ pulse: 0, emphasis: 1, now: null, badge: { text: '2 at once, 1.7 min', tone: 'plain', fill: null, set: true }, tint: null, mark: null })
    // Letting go eases everything back.
    run().setSpotlight(null)
    expect(playbackIsAnimating()).toBe(true)
    watch(0.3)
    expect(stationLook('c').emphasis).toBe(1)
    expect(connectorLook('bc').emphasis).toBe(1)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('callouts are kept with no run on the stage, owner by owner', () => {
    run().setCallouts('build', [{ id: 'finding', at: { node: 'c' }, title: 'No way on', text: 'Nothing takes a failed build on', tone: 'bad' }])
    run().setCallouts('story', [{ id: 'note', at: { edge: 'ab' }, text: 'The request' }])
    expect(run().run).toBeNull()
    expect(run().callouts.map((callout) => callout.id)).toEqual(['finding', 'note'])
    run().setCallouts('build', [])
    expect(run().callouts.map((callout) => callout.id)).toEqual(['note'])
    expect(run().status).toBe('none')
  })

  it('another document on the stage starts with nothing stepped back: what was lit is not eased out of', () => {
    run().setSpotlight({ nodes: ['a'], edges: [] })
    watch(0.3)
    expect(stationLook('c').emphasis).toBe(STEPPED_BACK)
    useDoc.getState().setDocument(line())
    expect(run().spotlight).toBeNull()
    expect(stationLook('c').emphasis).toBe(1)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('in Basic a spotlight with no run steps nothing back', () => {
    run().setSpotlight({ nodes: ['a'], edges: [] })
    watch(0.3)
    useUI.getState().setAppMode('basic')
    expect(stationLook('c')).toEqual(NEUTRAL)
    expect(connectorLook('bc')).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(playbackIsAnimating()).toBe(false)
  })

  it('in Basic nothing of a run shows, also while one is on the stage', () => {
    run().seekBeat(1)
    run().setSpotlight({ nodes: ['a'], edges: [] })
    watch(0.5)
    expect(stationLook('b').emphasis).toBe(STEPPED_BACK)
    useUI.getState().setAppMode('basic')
    const before = fake.calls.readFactory
    for (const id of ['a', 'b', 'c', 'd', 'note']) expect(stationLook(id)).toEqual(NEUTRAL)
    for (const id of ['ab', 'bc', 'cd']) expect(connectorLook(id)).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(stagePicture()).toBeNull()
    expect(playbackIsAnimating()).toBe(false)
    // Basic never reads the factory: an edit there asks the engine nothing.
    useDoc.getState().updateNode('b', { factory: { takes: 5 } })
    stationLook('b')
    connectorLook('ab')
    expect(fake.calls.readFactory).toBe(before)
  })

  it('answers when the engine cannot read the document', () => {
    fake.broken = true
    useDoc.getState().updateNode('b', { label: 'Another name' })
    expect(stationLook('b')).toEqual(NEUTRAL)
    expect(connectorLook('ab')).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
  })
})

describe('the picture', () => {
  it('is worked out once for a frame, however many shapes ask', () => {
    run().seekBeat(1)
    const first = stagePicture()
    for (let i = 0; i < 100; i++) for (const id of ['a', 'b', 'c', 'd']) stationLook(id)
    for (let i = 0; i < 100; i++) for (const id of ['ab', 'bc', 'cd']) connectorLook(id)
    expect(stagePicture()).toBe(first)
    expect(fake.calls.frameAt).toBe(1)
    expect(stationLook('c')).toBe(stationLook('c'))
  })

  it('is the playhead in the diagram on the stage', () => {
    run().seekBeat(1)
    expect(stagePicture()?.time).toBe(100)
    expect(stationLook('c').now?.working).toBe(1)
    expect(stationLook('b').now?.finished).toBe(1)
    expect(stationLook('note').now).toBeNull()
    expect(connectorLook('bc').now?.passed).toBe(1)
    expect(connectorLook('cd').now?.passed).toBe(0)
  })

  it('has a revision that changes when the picture may have, and not otherwise', () => {
    run().seekBeat(0)
    // Until what is lit has eased in, every frame is a new picture; then a frame changes nothing.
    watch(0.5)
    const at = pictureRevision()
    expect(pictureRevision()).toBe(at)
    advancePlayback(FRAME, true)
    expect(pictureRevision()).toBe(at)
    useDoc.getState().updateNode('b', { position: { x: 260, z: 0 } })
    expect(pictureRevision()).not.toBe(at)
    const moved = pictureRevision()
    run().stepForward()
    const stepped = pictureRevision()
    expect(stepped).not.toBe(moved)
    advancePlayback(FRAME, true)
    expect(pictureRevision()).not.toBe(stepped)
    show('load')
    expect(pictureRevision()).not.toBe(stepped)
  })

  it('ten thousand looks cost next to nothing', () => {
    run().seekBeat(1)
    show('cost')
    // The fake timers of `beforeEach` stop the clock a test reads: the looks are timed on the real one.
    vi.useRealTimers()
    const started = performance.now()
    for (let i = 0; i < 2500; i++) {
      stationLook('a')
      stationLook('c')
      connectorLook('ab')
      connectorLook('cd')
    }
    const took = performance.now() - started
    vi.useFakeTimers()
    expect(took).toBeGreaterThan(0)
    expect(took).toBeLessThan(50)
    expect(fake.calls.frameAt).toBe(1)
  })
})

describe('a picture without the run', () => {
  afterEach(() => hideRun(false))

  it('hides everything of the run from the stage contract and nothing from the store', () => {
    show('setup')
    run().seekBeat(1)
    run().setSpotlight({ nodes: ['a'], edges: [] })
    watch(0.3)
    expect(stagePicture()).not.toBeNull()
    expect(stationLook('c').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('b').badge).not.toBeNull()
    const record = run().run
    const revision = pictureRevision()
    hideRun(true)
    expect(pictureRevision()).not.toBe(revision)
    expect(stagePicture()).toBeNull()
    for (const id of ['a', 'b', 'c', 'd', 'note']) expect(stationLook(id)).toEqual(NEUTRAL)
    expect(connectorLook('ab')).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(connectorLook('cd')).toEqual({ emphasis: 1, role: 'call', glow: 0, now: null, tint: null, tags: [] })
    // The store and the playhead are as they were.
    expect(run().run).toBe(record)
    expect(run()).toMatchObject({ status: 'ready', beat: 1, spotlight: { nodes: ['a'], edges: [] } })
    hideRun(false)
    expect(stagePicture()).not.toBeNull()
    expect(stationLook('c').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('b').badge?.text).toBe('2 at once, 1.7 min')
    expect(connectorLook('bc').now).not.toBeNull()
  })

  it('says that the run is hidden, with a run on the stage and with none (the legend plate goes with it)', () => {
    expect(runHidden()).toBe(false)
    hideRun(true)
    expect(runHidden()).toBe(true)
    hideRun(false)
    expect(runHidden()).toBe(false)
    // With no run on the stage and a lens that rings shapes: the picture is null either way, and the rings go.
    useDoc.getState().setDocument(line())
    lensFake.reading = { lens: 'by', groups: [{ id: 'agent', name: 'Agents', color: '#8f7df2', nodes: ['b'], edges: [], count: 1 }], focus: false, says: [], found: [] } as { lens: string }
    show('by')
    watch(0.3)
    expect(run().run).toBeNull()
    expect(stagePicture()).toBeNull()
    expect(stationLook('b').tint).toBe('#8f7df2')
    hideRun(true)
    expect(runHidden()).toBe(true)
    expect(stagePicture()).toBeNull()
    expect(stationLook('b')).toEqual(NEUTRAL)
    hideRun(false)
    expect(stationLook('b').tint).toBe('#8f7df2')
  })
})

describe('what is lit', () => {
  it('a spotlight steps everything else back to 25%, eased over 200 ms', () => {
    run().seekBeat(-1)
    watch(0.5)
    expect(stationLook('b').emphasis).toBe(1)
    run().setSpotlight({ nodes: ['a', 'b'], edges: ['ab'] })
    expect(stationLook('c').emphasis).toBe(1)
    expect(playbackIsAnimating()).toBe(true)
    watch(0.1)
    expect(stationLook('c').emphasis).toBeGreaterThan(STEPPED_BACK)
    expect(stationLook('c').emphasis).toBeLessThan(1)
    expect(stationLook('a').emphasis).toBe(1)
    watch(0.1 + FRAME)
    expect(stationLook('c').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('note').emphasis).toBe(STEPPED_BACK)
    expect(connectorLook('bc').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('a').emphasis).toBe(1)
    expect(connectorLook('ab').emphasis).toBe(1)
    expect(playbackIsAnimating()).toBe(false)
    run().setSpotlight(null)
    watch(0.2 + FRAME)
    expect(stationLook('c').emphasis).toBe(1)
  })

  it('with less motion asked for nothing eases: what is lit changes in one frame, with a run and without one', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    run().seekBeat(-1)
    watch(0.5)
    run().setSpotlight({ nodes: ['a', 'b'], edges: ['ab'] })
    // The scene is asked for a frame, and that frame shows the change whole.
    expect(playbackIsAnimating()).toBe(true)
    advancePlayback(FRAME, true)
    expect(stationLook('c').emphasis).toBe(STEPPED_BACK)
    expect(connectorLook('bc').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('a').emphasis).toBe(1)
    expect(playbackIsAnimating()).toBe(false)
    run().setSpotlight(null)
    advancePlayback(FRAME, true)
    expect(stationLook('c').emphasis).toBe(1)
    // A lens that steps the rest back, with no run on the stage.
    useDoc.getState().setDocument(line())
    watch(0.5)
    lensFake.reading = { lens: 'memory', groups: [{ id: 'stores', name: 'Stores', color: '#7fd6e8', nodes: ['c'], edges: [], count: 1 }], focus: true, says: [], found: [] } as { lens: string }
    show('memory')
    advancePlayback(FRAME, true)
    expect(run().run).toBeNull()
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('c').emphasis).toBe(1)
  })

  it('in beats the beat in hand is lit, when that is asked for and no view has a spotlight', () => {
    run().seekBeat(1)
    watch(0.5)
    expect(stationLook('b').emphasis).toBe(1)
    expect(stationLook('c').emphasis).toBe(1)
    expect(connectorLook('bc').emphasis).toBe(1)
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    expect(connectorLook('ab').emphasis).toBe(STEPPED_BACK)
    run().setLightBeats(false)
    watch(0.5)
    expect(stationLook('a').emphasis).toBe(1)
    run().setLightBeats(true)
    run().setMotion('time')
    watch(0.5)
    expect(stationLook('a').emphasis).toBe(1)
  })

  it('nothing is lit before the first beat', () => {
    run().seekBeat(-1)
    watch(0.5)
    for (const id of ['a', 'b', 'c', 'd']) expect(stationLook(id).emphasis).toBe(1)
  })
})

describe('in front of a room: someone presents a run that goes in steps (2.8)', () => {
  const SHAPES = ['a', 'b', 'c', 'd', 'note']
  const CONNECTORS = ['ab', 'bc', 'cd']
  /** A look that carries no mark: the field is absent, not 0. */
  const unmarked = (look: object): boolean => !('lit' in look)
  /** The second step in hand, at rest: it lights Agent, CI and the connector between them. */
  const atStep = (): void => {
    run().seekBeat(1)
    watch(0.5)
  }
  /** Drawn as usual and not marked. */
  const whole = (id: string): boolean => stationLook(id).emphasis === 1 && unmarked(stationLook(id))
  const present = (on: boolean): void => {
    useUI.setState({ presenting: on })
    watch(0.2 + FRAME)
  }

  beforeEach(() => useUI.setState({ roomLight: true }))
  afterEach(() => useUI.setState({ roomLight: true, presenting: false, exporting: false }))

  it('outside presenting the rest stands at a quarter and no look is marked', () => {
    atStep()
    for (const id of ['a', 'd', 'note']) expect(stationLook(id).emphasis).toBe(STEPPED_BACK)
    for (const id of SHAPES) expect(unmarked(stationLook(id)), id).toBe(true)
    for (const id of CONNECTORS) expect(unmarked(connectorLook(id)), id).toBe(true)
  })

  it('with the spotlight on, what the step touches is marked whole and the rest steps back a little', () => {
    atStep()
    present(true)
    for (const id of ['b', 'c']) expect(stationLook(id)).toMatchObject({ emphasis: 1, lit: 1 })
    expect(connectorLook('bc')).toMatchObject({ emphasis: 1, lit: 1 })
    for (const id of ['a', 'd', 'note']) {
      expect(stationLook(id).emphasis, id).toBe(0.7)
      expect(unmarked(stationLook(id)), id).toBe(true)
    }
    for (const id of ['ab', 'cd']) {
      expect(connectorLook(id).emphasis, id).toBe(0.7)
      expect(unmarked(connectorLook(id)), id).toBe(true)
    }
    expect(playbackIsAnimating()).toBe(false)
  })

  it('with it off the whole drawing stands: nothing is marked and nothing steps back, whoever lit what', () => {
    atStep()
    useUI.setState({ roomLight: false })
    present(true)
    for (const id of SHAPES) expect(whole(id), id).toBe(true)
    for (const id of CONNECTORS) expect(connectorLook(id).emphasis, id).toBe(1)
    for (const id of CONNECTORS) expect(unmarked(connectorLook(id)), id).toBe(true)
    // A view's spotlight is no exception.
    run().setSpotlight({ nodes: ['a'], edges: ['ab'] })
    watch(0.2 + FRAME)
    for (const id of SHAPES) expect(whole(id), id).toBe(true)
  })

  it('comes and goes in a fifth of a second of watching, the mark as the rest steps back', () => {
    atStep()
    useUI.setState({ presenting: true })
    // The look before a frame has gone by is the one it comes from.
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    expect(unmarked(stationLook('b'))).toBe(true)
    expect(playbackIsAnimating()).toBe(true)
    watch(0.1)
    expect(stationLook('a').emphasis).toBeGreaterThan(STEPPED_BACK)
    expect(stationLook('a').emphasis).toBeLessThan(0.7)
    expect(stationLook('b').lit).toBeGreaterThan(0)
    expect(stationLook('b').lit).toBeLessThan(1)
    expect(connectorLook('bc').lit).toBe(stationLook('b').lit)
    watch(0.1 + FRAME)
    expect(stationLook('a').emphasis).toBe(0.7)
    expect(stationLook('b').lit).toBe(1)
    expect(playbackIsAnimating()).toBe(false)
    useUI.setState({ presenting: false })
    watch(0.1)
    expect(stationLook('a').emphasis).toBeLessThan(0.7)
    expect(stationLook('b').lit).toBeLessThan(1)
    watch(0.1 + FRAME)
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    expect(unmarked(stationLook('b'))).toBe(true)
  })

  it('turned while a step is lit it never jumps: each frame lies between the look before and the look after', () => {
    atStep()
    present(true)
    useUI.setState({ roomLight: false })
    let rest = stationLook('a').emphasis
    let mark = stationLook('b').lit ?? 0
    expect([rest, mark]).toEqual([0.7, 1])
    for (let frame = 0; frame < 13; frame++) {
      advancePlayback(FRAME, true)
      const next = stationLook('a').emphasis
      const ring = stationLook('b').lit ?? 0
      expect(next).toBeGreaterThanOrEqual(rest)
      expect(ring).toBeLessThanOrEqual(mark)
      // One frame is a twelfth of the way: no more than a step of it is taken at once.
      expect(next - rest).toBeLessThan(0.06)
      expect(mark - ring).toBeLessThan(0.2)
      rest = next
      mark = ring
    }
    expect([rest, mark]).toEqual([1, 0])
    // Turned back in the middle of the way, it goes on from where it had come.
    useUI.setState({ roomLight: true })
    watch(0.1)
    const half = stationLook('a').emphasis
    useUI.setState({ roomLight: false })
    expect(stationLook('a').emphasis).toBe(half)
    advancePlayback(FRAME, true)
    expect(Math.abs(stationLook('a').emphasis - half)).toBeLessThan(0.06)
  })

  it('turned while the stage is at rest it asks the scene for a frame: no other frame would begin the ease', () => {
    atStep()
    present(true)
    expect(playbackIsAnimating()).toBe(false)
    const invalidate = vi.fn()
    bridge.store = { getState: () => ({ invalidate }) } as unknown as RootStore
    useUI.setState({ roomLight: false })
    expect(invalidate).toHaveBeenCalled()
  })

  it('with less motion asked for it is there in one frame', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    atStep()
    useUI.setState({ presenting: true })
    advancePlayback(FRAME, true)
    expect(stationLook('a').emphasis).toBe(0.7)
    expect(stationLook('b').lit).toBe(1)
    useUI.setState({ roomLight: false })
    advancePlayback(FRAME, true)
    expect(stationLook('a').emphasis).toBe(1)
    expect(unmarked(stationLook('b'))).toBe(true)
  })

  it('lights the step where a view turned the step’s light off, writes nothing to that switch, and passes under no share on the way', () => {
    run().setLightBeats(false)
    atStep()
    for (const id of SHAPES) expect(stationLook(id).emphasis, id).toBe(1)
    useUI.setState({ presenting: true })
    let rest = 1
    for (let frame = 0; frame < 13; frame++) {
      advancePlayback(FRAME, true)
      const next = stationLook('a').emphasis
      expect(next).toBeLessThanOrEqual(rest)
      expect(next).toBeGreaterThanOrEqual(0.7)
      rest = next
    }
    expect(rest).toBe(0.7)
    expect(stationLook('b')).toMatchObject({ emphasis: 1, lit: 1 })
    expect(run().lightBeats).toBe(false)
    // The spotlight off: the step lights nothing, as before presenting.
    useUI.setState({ roomLight: false })
    watch(0.2 + FRAME)
    for (const id of SHAPES) expect(whole(id), id).toBe(true)
    useUI.setState({ roomLight: true })
    present(false)
    for (const id of SHAPES) expect(whole(id), id).toBe(true)
    expect(run().lightBeats).toBe(false)
  })

  it('marks what a view’s spotlight lights, and what a lens lights, before the step: the order of what is lit is not changed', () => {
    atStep()
    present(true)
    run().setSpotlight({ nodes: ['a'], edges: ['ab'] })
    watch(0.2 + FRAME)
    expect(stationLook('a')).toMatchObject({ emphasis: 1, lit: 1 })
    expect(connectorLook('ab')).toMatchObject({ emphasis: 1, lit: 1 })
    expect(stationLook('b').emphasis).toBe(0.7)
    expect(unmarked(stationLook('b'))).toBe(true)
    run().setSpotlight(null)
    lensFake.reading = { lens: 'memory', groups: [{ id: 'stores', name: 'Stores', color: '#7fd6e8', nodes: ['d'], edges: [], count: 1 }], focus: true, says: [], found: [] } as { lens: string }
    show('memory')
    watch(0.2 + FRAME)
    // The lens's own ring and the mark of the room on one shape.
    expect(stationLook('d')).toMatchObject({ emphasis: 1, lit: 1, tint: '#7fd6e8' })
    expect(stationLook('b').emphasis).toBe(0.7)
    expect(unmarked(stationLook('b'))).toBe(true)
  })

  it('never in a capture, from its first frame: the look is what the stage shows without a room', () => {
    atStep()
    present(true)
    useUI.setState({ exporting: true })
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    for (const id of SHAPES) expect(unmarked(stationLook(id)), id).toBe(true)
    for (const id of CONNECTORS) expect(unmarked(connectorLook(id)), id).toBe(true)
    expect(playbackIsAnimating()).toBe(false)
    // The capture over, the room's look eases back.
    useUI.setState({ exporting: false })
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    watch(0.2 + FRAME)
    expect(stationLook('a').emphasis).toBe(0.7)
    expect(stationLook('b').lit).toBe(1)
    // Where the view had turned the step's light off (Build), a capture shows the whole drawing, at once too.
    run().setLightBeats(false)
    watch(0.2 + FRAME)
    expect(stationLook('b').lit).toBe(1)
    useUI.setState({ exporting: true })
    for (const id of SHAPES) expect(whole(id), id).toBe(true)
  })

  it('never in a run that goes in time, and never in Basic: every number is what it is without a room', () => {
    atStep()
    present(true)
    run().setMotion('time')
    run().setSpotlight({ nodes: ['a'], edges: ['ab'] })
    watch(0.2 + FRAME)
    expect(stationLook('b').emphasis).toBe(STEPPED_BACK)
    for (const id of SHAPES) expect(unmarked(stationLook(id)), id).toBe(true)
    expect(unmarked(connectorLook('ab'))).toBe(true)
    run().setSpotlight(null)
    run().setMotion('beats')
    watch(0.2 + FRAME)
    expect(stationLook('b').lit).toBe(1)
    useUI.setState({ appMode: 'basic' })
    for (const id of SHAPES) expect(stationLook(id)).toEqual(NEUTRAL)
    for (const id of CONNECTORS) expect(unmarked(connectorLook(id)), id).toBe(true)
  })

  it('in Basic the playback itself answers as without a room, asked past the stage’s own gate', () => {
    useUI.setState({ appMode: 'basic', presenting: true })
    // Basic's clock stands still, so a light that eased in there would never be seen to arrive: it is asked of a
    // document that has just come onto the stage, which takes its light at once.
    useDoc.getState().setDocument(line())
    run().setSpotlight({ nodes: ['a'], edges: ['ab'] })
    expect([playbackInternals.lit('a', false), playbackInternals.lit('ab', true)]).toEqual([0, 0])
    expect([playbackInternals.emphasis('b', false), playbackInternals.emphasis('bc', true)]).toEqual([0.25, 0.25])
  })

  it('in Basic a level the drawing says is the person’s word and holds there too', () => {
    useUI.setState({ appMode: 'basic', presenting: true })
    const doc = line()
    useDoc.getState().setDocument({ ...doc, settings: { ...doc.settings, dimLevel: 0.5 } })
    run().setSpotlight({ nodes: ['a'], edges: ['ab'] })
    expect([playbackInternals.emphasis('b', false), playbackInternals.emphasis('bc', true)]).toEqual([0.5, 0.5])
  })

  it('before the first step nothing is lit and the drawing stands whole', () => {
    run().seekBeat(-1)
    watch(0.5)
    present(true)
    for (const id of SHAPES) expect(whole(id), id).toBe(true)
    for (const id of CONNECTORS) expect(connectorLook(id).emphasis, id).toBe(1)
  })
})

describe('pulses', () => {
  it('a shape pulses the instant the clock carries work to it, and the pulse fades in half a second of watching', () => {
    run().setMotion('time')
    run().seek(95)
    stagePicture()
    expect(stationLook('c').pulse).toBe(0)
    run().play()
    // 600 s in 45 s of watching: 5 s of the run take 0.375 s.
    for (let i = 0; i < 24; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(stationLook('c').pulse).toBeGreaterThan(0.8)
    expect(connectorLook('bc').glow).toBe(1)
    run().pause()
    expect(playbackIsAnimating()).toBe(true)
    for (let i = 0; i < 15; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(stationLook('c').pulse).toBeGreaterThan(0)
    expect(stationLook('c').pulse).toBeLessThan(0.6)
    for (let i = 0; i < 40; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(stationLook('c').pulse).toBe(0)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('a seek pulses nothing', () => {
    run().setMotion('time')
    run().seek(50)
    stagePicture()
    run().seek(350)
    stagePicture()
    for (const id of ['a', 'b', 'c', 'd']) expect(stationLook(id).pulse).toBe(0)
  })

  /** That many seconds of watching as the scene draws them: the clock, then the picture, a frame at a time. */
  function draw(seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
  }

  /** Frames as the scene draws them: the clock, then the picture, until the beat in hand has glided in. */
  function glideIn(): Array<{ progress: number; b: number; c: number; glow: number }> {
    const seen: Array<{ progress: number; b: number; c: number; glow: number }> = []
    for (let i = 0; i < 200; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
      const { cursor } = playhead()
      const progress = cursor.at === 'beat' ? cursor.progress : 1
      seen.push({ progress, b: stationLook('b').pulse, c: stationLook('c').pulse, glow: connectorLook('bc').glow })
      if (progress >= 1) break
    }
    return seen
  }

  it('in beats a step pulses the shape the work leaves as its glide begins and the shape it reaches as the glide ends', () => {
    run().stepForward()
    glideIn()
    draw(2)
    // Agent hands the work to CI.
    run().stepForward()
    // A look before the next frame is drawn starts nothing, and takes nothing from the frames that follow.
    stagePicture()
    expect(stationLook('b').pulse).toBe(0)
    const seen = glideIn()
    // The visit at the agent ends as the work sets off…
    expect(seen[0].b).toBe(1)
    expect(seen[0].c).toBe(0)
    // …the connector glows for as long as it carries the work…
    expect(seen.slice(0, -1).every((frame) => frame.glow === 1)).toBe(true)
    // …the agent's pulse is gone in half a second, well before the work arrives…
    expect(seen.find((frame) => frame.progress > 0.6)?.b).toBe(0)
    expect(seen.slice(0, -1).every((frame) => frame.c === 0)).toBe(true)
    // …and CI pulses the instant the work is drawn arriving.
    const arrival = seen[seen.length - 1]
    expect(arrival.progress).toBe(1)
    expect(arrival.c).toBe(1)
    expect(playbackIsAnimating()).toBe(true)
    // The pulse eases out in half a second of watching, and the connector's glow settles instead of going out.
    for (let i = 0; i < 12; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(stationLook('c').pulse).toBeGreaterThan(0.2)
    expect(stationLook('c').pulse).toBeLessThan(0.5)
    expect(connectorLook('bc').glow).toBeGreaterThan(0.4)
    expect(connectorLook('bc').glow).toBeLessThan(1)
    for (let i = 0; i < 48; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(stationLook('c').pulse).toBe(0)
    expect(connectorLook('bc').glow).toBe(0)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('a slideshow pulses the same way, the first beat too, and not where nothing is seen moving', () => {
    run().play()
    const first: Array<{ a: number; b: number; d: number }> = []
    for (let i = 0; i < 200; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
      first.push({ a: stationLook('a').pulse, b: stationLook('b').pulse, d: stationLook('d').pulse })
      const { cursor } = playhead()
      if (cursor.at === 'beat' && cursor.progress >= 1) break
    }
    // The trigger as the work leaves it, the agent as the work arrives; nothing anywhere else.
    expect(first[0].a).toBe(1)
    expect(first[0].b).toBe(0)
    expect(first[first.length - 1].b).toBe(1)
    expect(first.every((frame) => frame.d === 0)).toBe(true)
    // It rests on the beat, then goes on by itself: the agent pulses as the work leaves, CI as it arrives.
    for (let i = 0; i < Math.round(BEAT_REST / FRAME) - 1; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(run().beat).toBe(0)
    const second = glideIn()
    expect(run().beat).toBe(1)
    expect(second[0].b).toBe(1)
    expect(second[0].c).toBe(0)
    expect(second[second.length - 1].c).toBe(1)
  })

  it('a step back, a seek and a step that is cut short pulse nothing', () => {
    run().stepForward()
    watch(3)
    run().stepForward()
    for (let i = 0; i < 40; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    // Part-way through the glide the story goes back: the work never arrived at CI.
    run().stepBack()
    for (let i = 0; i < 40; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(stationLook('c').pulse).toBe(0)
    watch(2)
    run().seekBeat(2)
    stagePicture()
    for (const id of ['a', 'b', 'c', 'd']) expect(stationLook(id).pulse).toBe(0)
    for (const id of ['ab', 'bc', 'cd']) expect(connectorLook(id).glow).toBe(0)
  })
})

describe('what shapes show', () => {
  it('nothing, with the lens off, outside Build', () => {
    run().seekBeat(1)
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view)
      show('none')
      for (const id of ['a', 'b', 'c', 'd', 'note']) expect(stationLook(id).badge).toBeNull()
    }
  })

  it('numbers: the numbers as set on every shape, plain in tone; what is to fix is the mark', () => {
    run().seekBeat(1)
    show('setup')
    expect(stationLook('a').badge).toEqual({ text: 'every 30 min', tone: 'plain', fill: null, set: true })
    expect(stationLook('b').badge).toEqual({ text: '2 at once, 1.7 min', tone: 'plain', fill: null, set: true })
    expect(stationLook('c').badge).toEqual({ text: '3.3 min, passed 80%', tone: 'plain', fill: null, set: true })
    expect(stationLook('note').badge).toBeNull()
    expect(stationLook('b').mark).toBeNull()
    useDoc.getState().updateNode('b', { factory: { facts: { broken: 'yes' } } })
    expect(stationLook('b').badge).toEqual({ text: '2 at once, 1.7 min', tone: 'plain', fill: null, set: true })
    expect(stationLook('b').mark).toBe('bad')
    // The same in every view.
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view)
      show('setup')
      expect(stationLook('c').badge).toEqual({ text: '3.3 min, passed 80%', tone: 'plain', fill: null, set: true })
    }
  })

  it('set-up: a usual number is not the person\'s own, and one they set is', () => {
    show('setup')
    // The trigger stores how often it sends. Without that, what it says is the usual for a source.
    useDoc.getState().updateNode('a', { factory: { every: undefined } })
    expect(stationLook('a').badge).toEqual({ text: 'sends when asked', tone: 'plain', fill: null })
    useDoc.getState().updateNode('a', { factory: { every: 600 } })
    expect(stationLook('a').badge).toEqual({ text: 'every 10 min', tone: 'plain', fill: null, set: true })
    // One number of the person's own is enough: the agent's time is stored, how many work there at once is not.
    useDoc.getState().updateNode('b', { factory: { workers: undefined } })
    expect(stationLook('b').badge).toEqual({ text: '1.7 min', tone: 'plain', fill: null, set: true })
    // The same with a run on the stage.
    run().seekBeat(1)
    expect(stationLook('a').badge?.set).toBe(true)
    useDoc.getState().updateNode('a', { factory: { every: undefined } })
    expect(stationLook('a').badge).toEqual({ text: 'sends when asked', tone: 'plain', fill: null })
  })

  it('waiting: the line and how long the first has waited, red past the patience of the shape', () => {
    /** A new picture of the same moment. */
    const again = () => {
      run().seekBeat(1)
      run().seekBeat(2)
    }
    show('waiting')
    again()
    expect(stationLook('d').badge).toBeNull()
    fake.lines.set('d', { waiting: 12, oldest: 90 })
    again()
    expect(stationLook('d').badge).toEqual({ text: '12 waiting, 1.5 min', tone: 'plain', fill: null })
    // Review is patient for 400 s: a warning from 80% of that, red from all of it.
    fake.lines.set('d', { waiting: 12, oldest: 330 })
    again()
    expect(stationLook('d').badge?.tone).toBe('warn')
    fake.lines.set('d', { waiting: 3, oldest: 400 })
    again()
    expect(stationLook('d').badge).toEqual({ text: '3 waiting, 6.7 min', tone: 'bad', fill: null })
    // A shape that holds so many shows how full it is.
    useDoc.getState().updateNode('d', { factory: { holds: 12 } })
    vi.advanceTimersByTime(250)
    again()
    expect(stationLook('d').badge?.fill).toBe(0.25)
  })

  it('how busy: the share of the workers in use, as words and as a ring', () => {
    run().seekBeat(0)
    show('load')
    expect(stationLook('b').badge).toEqual({ text: '50% busy', tone: 'plain', fill: 0.5 })
    // A shape with no limit says how many it is working on, with no ring.
    run().seekBeat(1)
    expect(stationLook('c').badge).toEqual({ text: '1 working', tone: 'plain', fill: null })
    expect(stationLook('b').badge).toEqual({ text: '0% busy', tone: 'plain', fill: 0 })
    expect(stationLook('d').badge).toBeNull()
  })

  it('cost: the money and the tokens spent there so far, and its share of the bill', () => {
    run().setMotion('time')
    run().seek(350)
    show('cost')
    expect(stationLook('b').badge).toEqual({ text: '$1, 1,000 tokens', tone: 'plain', fill: 1 / 3 })
    expect(stationLook('a').badge).toBeNull()
    run().seek(50)
    expect(stationLook('b').badge).toEqual({ text: '$1, 1,000 tokens', tone: 'plain', fill: 1 })
    expect(stationLook('c').badge).toBeNull()
  })

  it('time: where the time went, of all work or of the followed piece of work', () => {
    run().setMotion('time')
    run().seek(600)
    show('time')
    // The bar comes in parts: the share of the time spent working there, then the share spent waiting, hatched.
    const parts = (working: number, waiting: number) => [
      { share: working, tone: 'plain' },
      { share: waiting, tone: 'plain', hatched: true },
    ]
    expect(stationLook('b').badge).toEqual({ text: '1.7 min', tone: 'plain', fill: 100 / 600, parts: parts(100 / 600, 0) })
    expect(stationLook('d').badge).toEqual({ text: '5 min', tone: 'plain', fill: 0.5, parts: parts(0.5, 0) })
    expect(stationLook('a').badge).toBeNull()
    run().seek(200)
    run().follow(1)
    expect(stationLook('b').badge).toEqual({ text: '1.7 min', tone: 'plain', fill: 0.5, parts: parts(0.5, 0) })
    expect(stationLook('c').badge).toEqual({ text: '1.7 min', tone: 'plain', fill: 0.5, parts: parts(0.5, 0) })
    expect(stationLook('d').badge).toBeNull()
  })

  it('outcomes: how visits ended there, the leading one and its share', () => {
    run().setMotion('time')
    run().seek(350)
    show('outcomes')
    // The words say the outcome that led; the bar has a part for each way visits ended there.
    expect(stationLook('c').badge).toEqual({ text: 'done 100%', tone: 'good', fill: 1, parts: [{ share: 1, tone: 'good' }] })
    expect(stationLook('d').badge).toBeNull()
  })

  it('each view has its own overlay', () => {
    run().seekBeat(0)
    useUI.setState({ lens: { build: 'load', story: 'none', simulate: 'cost', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' } })
    expect(stationLook('b').badge?.text).toBe('50% busy')
    useUI.getState().setFactoryView('story')
    expect(stationLook('b').badge).toBeNull()
  })

  it('asks the reader for totals a few times a second, not every frame', () => {
    run().setMotion('time')
    show('cost')
    run().play()
    for (let i = 0; i < 60; i++) {
      advancePlayback(FRAME, true)
      for (const id of ['a', 'b', 'c', 'd']) stationLook(id)
    }
    // Four shapes, four times in a second of watching, and once more when it began.
    expect(fake.calls.station).toBeLessThanOrEqual(4 * 5)
    expect(fake.calls.frameAt).toBe(60)
  })
})

describe('keeping followed work in view', () => {
  /** A camera that goes where it is told, straight above its target. */
  function camera(): { pose: CameraPose; moves: number; zoom: number } {
    const state = { pose: { position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } as CameraPose, moves: 0, zoom: 100 }
    bridge.camera = {
      getPose: () => state.pose,
      setPose: async (pose: CameraPose) => {
        state.pose = pose
        state.moves++
      },
      getZoomPercent: () => state.zoom,
    } as unknown as CameraApi
    return state
  }

  it('the camera goes to the piece of work that is followed, its angle and its zoom kept', () => {
    const cam = camera()
    run().setMotion('time')
    // A moment after the hop from the agent to CI: the work is still seen on that connector.
    run().seek(101)
    watch(1)
    expect(cam.moves).toBe(0)
    run().follow(1)
    watch(2)
    expect(cam.moves).toBeGreaterThan(0)
    expect(cam.pose.target[0]).toBeGreaterThan(240)
    expect(cam.pose.target[0]).toBeLessThan(480)
    expect(cam.pose.position[0]).toBeCloseTo(cam.pose.target[0], 6)
    expect(cam.pose.position[1] - cam.pose.target[1]).toBeCloseTo(1000, 6)
    expect(cam.pose.zoom).toBe(1)
  })

  it('lets go when the person pans, orbits or zooms, until something is followed again', () => {
    const cam = camera()
    run().setMotion('time')
    run().seek(101)
    run().follow(1)
    watch(2)
    const held = cam.moves
    useUI.getState().setGesture('pan')
    watch(0.1)
    useUI.getState().setGesture(null)
    run().seek(301)
    watch(2)
    expect(cam.moves).toBe(held)
    run().follow(1)
    watch(2)
    expect(cam.moves).toBeGreaterThan(held)
    expect(cam.pose.target[0]).toBeGreaterThan(480)
    const again = cam.moves
    cam.zoom = 140
    run().seek(101)
    watch(2)
    expect(cam.moves).toBe(again)
  })

  it('work taken in hand without the camera is followed and the camera stays; holding it brings the camera, a pan lets it go', () => {
    const cam = camera()
    run().setMotion('time')
    run().seek(101)
    run().follow(1, { camera: false })
    watch(2)
    // In hand: its tile is marked, its time is what the badge says. The camera has not moved.
    expect(run().followCase).toBe(1)
    expect(stagePicture()?.moving.some((item) => item.followed) || stagePicture()?.resting.some((item) => item.followed)).toBe(true)
    expect(cam.moves).toBe(0)
    run().seek(301)
    watch(2)
    expect(cam.moves).toBe(0)
    // Key 8: hold the camera on it.
    run().holdCamera()
    expect(run().cameraHeld).toBe(true)
    watch(2)
    expect(cam.moves).toBeGreaterThan(0)
    expect(cam.pose.target[0]).toBeGreaterThan(480)
    // A second press lets the camera go; the work stays in hand.
    run().holdCamera()
    const released = cam.moves
    run().seek(101)
    watch(2)
    expect(cam.moves).toBe(released)
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: false })
    // Held again, the person pans: the store says the camera is no longer held.
    run().holdCamera(true)
    watch(2)
    expect(cam.moves).toBeGreaterThan(released)
    useUI.getState().setGesture('pan')
    watch(0.1)
    useUI.getState().setGesture(null)
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: false })
    const after = cam.moves
    run().seek(301)
    watch(2)
    expect(cam.moves).toBe(after)
    // And a zoom does the same.
    run().follow(1)
    watch(2)
    expect(run().cameraHeld).toBe(true)
    cam.zoom = 140
    watch(0.1)
    expect(run().cameraHeld).toBe(false)
  })

  it('3D or the flat view asked for is no pan, orbit or zoom of the person\'s: the hold stays, the camera is the rig\'s until it rests, then the work is followed again', () => {
    const cam = camera()
    run().setMotion('time')
    run().seek(101)
    run().follow(1)
    watch(2)
    const held = cam.moves
    expect(held).toBeGreaterThan(0)
    /** The rig on its way to another view: the eye turns about what it looks at for some frames, and the read-out goes with it. */
    const turn = (frames: number, by: number, moves: number): void => {
      for (let i = 0; i < frames; i++) {
        const [, y, z] = cam.pose.position.map((value, at) => value - cam.pose.target[at])
        cam.pose = { ...cam.pose, position: [cam.pose.position[0], cam.pose.target[1] + y * Math.cos(by) - z * Math.sin(by), cam.pose.target[2] + y * Math.sin(by) + z * Math.cos(by)] }
        cam.zoom += 0.7
        advancePlayback(FRAME, true)
        expect(run().cameraHeld).toBe(true)
        // The rig is handed no pose half way: that would end its change where it is.
        expect(cam.moves).toBe(moves)
        // Not seen at rest yet: one frame more is asked for.
        expect(playbackIsAnimating()).toBe(true)
      }
    }
    // Key 3. The work moves on while the camera turns: the hold would fetch it, and waits.
    useUI.setState({ viewMode: '3d' })
    run().seek(301)
    // Out of the flat view the rig sets off so slowly that the first frames find the camera exactly where it was:
    // its change is not over, and nothing is handed to it.
    for (let i = 0; i < 3; i++) {
      advancePlayback(FRAME, true)
      expect(run().cameraHeld).toBe(true)
      expect(cam.moves).toBe(held)
      expect(playbackIsAnimating()).toBe(true)
    }
    turn(36, Math.PI / 4 / 36, held)
    watch(2)
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBeGreaterThan(held)
    expect(cam.pose.target[0]).toBeGreaterThan(480)
    // The angle is the one the rig came to rest at: 45° down.
    expect(cam.pose.position[1] - cam.pose.target[1]).toBeCloseTo(1000 * Math.SQRT1_2, 6)
    expect(cam.pose.position[2] - cam.pose.target[2]).toBeCloseTo(1000 * Math.SQRT1_2, 6)
    expect(playbackIsAnimating()).toBe(false)
    // Key 2, and the lens taken off: the same.
    const in3d = cam.moves
    useUI.setState({ viewMode: '2d' })
    run().seek(101)
    turn(36, -Math.PI / 4 / 36, in3d)
    watch(2)
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBeGreaterThan(in3d)
    expect(cam.pose.target[0]).toBeLessThan(480)
    const flat = cam.moves
    useUI.setState({ projection: 'orthographic' })
    turn(12, 0, flat)
    watch(1)
    expect(run().cameraHeld).toBe(true)
    // From there a zoom is the person's, as ever.
    cam.zoom += 40
    watch(0.1)
    expect(run().cameraHeld).toBe(false)
  })

  it('a drag in hand while the view changes is still the person\'s pan: the camera is let go', () => {
    camera()
    run().setMotion('time')
    run().seek(101)
    run().follow(1)
    watch(2)
    useUI.setState({ viewMode: '3d' })
    useUI.getState().setGesture('pan')
    watch(0.1)
    useUI.getState().setGesture(null)
    expect(run().cameraHeld).toBe(false)
  })

  it('leaves the camera alone in Basic and while an export is rendering', () => {
    const cam = camera()
    run().setMotion('time')
    run().seek(101)
    run().follow(1)
    useUI.setState({ exporting: true })
    watch(1)
    expect(cam.moves).toBe(0)
    useUI.setState({ exporting: false, appMode: 'basic' })
    watch(1)
    expect(cam.moves).toBe(0)
  })
})

describe('quiet at rest (6.3): the numbers line with the lens Nothing', () => {
  beforeEach(() => {
    // The agent keeps the numbers it was given; CI and Review say the usual ones for what they are.
    useDoc.getState().updateNode('c', { factory: { takes: undefined, outcomes: undefined } })
    useDoc.getState().updateNode('d', { factory: { takes: undefined, patience: undefined } })
    show('none')
  })

  it('in Build a shape shows its line when a number in it is the person\'s own, and no other shape does', () => {
    expect(stationLook('b').badge).toEqual({ text: '2 at once, 1.7 min', tone: 'plain', fill: null, set: true })
    expect(stationLook('a').badge?.set).toBe(true)
    expect(stationLook('c').badge).toBeNull()
    expect(stationLook('d').badge).toBeNull()
    expect(stationLook('note').badge).toBeNull()
    // Set a number: the line comes. Undo: it goes.
    useDoc.getState().updateNode('d', { factory: { workers: 2 } })
    expect(stationLook('d').badge).toMatchObject({ tone: 'plain', set: true })
    expect(stationLook('d').badge?.text).toContain('2 at once')
    useDoc.getState().undo()
    expect(stationLook('d').badge).toBeNull()
    // With a run on the stage too.
    run().seekBeat(1)
    expect(stationLook('b').badge?.set).toBe(true)
    expect(stationLook('c').badge).toBeNull()
  })

  it('a shape that is selected or pointed at shows its usual numbers, muted, for as long as it is', () => {
    expect(stationLook('c').badge).toBeNull()
    useUI.getState().select({ nodeIds: ['c'] })
    // CI stores no number: its line says the usual, and is not called the person's own.
    const line = stationLook('c').badge
    expect(line).toEqual({ text: 'as usual', tone: 'plain', fill: null })
    expect(stationLook('d').badge).toBeNull()
    useUI.getState().clearSelection()
    expect(stationLook('c').badge).toBeNull()
    useUI.getState().setHovered({ nodeId: 'c' })
    expect(stationLook('c').badge).toEqual(line)
    expect(stationLook('d').badge).toBeNull()
    useUI.getState().setHovered({ nodeId: null })
    expect(stationLook('c').badge).toBeNull()
    // Selecting and pointing are the editor's: not in a picture for an audience. A number of the person's own stays.
    useUI.getState().select({ nodeIds: ['c'] })
    useUI.setState({ presenting: true })
    expect(stationLook('c').badge).toBeNull()
    expect(stationLook('b').badge?.set).toBe(true)
    useUI.setState({ presenting: false, exporting: true })
    expect(stationLook('c').badge).toBeNull()
    useUI.setState({ exporting: false })
    expect(stationLook('c').badge).toEqual(line)
  })

  it('in the other views Nothing shows nothing, selected or not', () => {
    useUI.getState().select({ nodeIds: ['b', 'c'] })
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view)
      show('none')
      for (const id of ['a', 'b', 'c', 'd']) expect(stationLook(id).badge).toBeNull()
    }
  })
})

describe('what a lens puts on the stage (2.7, 6.1)', () => {
  /** A reading as the lenses give one: stores, and the shapes that read them. */
  function memory(focus = true): void {
    lensFake.reading = {
      lens: 'memory',
      groups: [
        { id: 'stores', name: 'Stores 1', color: '#7fd6e8', nodes: ['c'], edges: [], count: 1 },
        { id: 'readers', name: 'Read by 2 shapes', color: null, nodes: ['b', 'c'], edges: ['bc'], count: 2 },
        { id: 'writers', name: 'Written by 1 shape', color: '#3d6dff', nodes: ['d'], edges: ['cd'], count: 1 },
      ],
      focus,
      says: [],
      found: [],
    } as { lens: string }
  }

  it('a shape and a connector take the colour of the first group that lists them, with no run and with one', () => {
    memory()
    show('memory')
    watch(0.5)
    const looks = (): void => {
      expect(stationLook('c').tint).toBe('#7fd6e8')
      // Listed first by a group with no ring: no ring.
      expect(stationLook('b').tint).toBeNull()
      expect(stationLook('d').tint).toBe('#3d6dff')
      expect(stationLook('a').tint).toBeNull()
      expect(connectorLook('cd').tint).toBe('#3d6dff')
      expect(connectorLook('bc').tint).toBeNull()
      expect(connectorLook('ab').tint).toBeNull()
    }
    looks()
    expect(run().run).toBeNull()
    run().seekBeat(1)
    watch(0.5)
    looks()
    // Another lens has other groups, or none.
    show('by')
    expect(stationLook('c').tint).toBeNull()
    expect(connectorLook('cd').tint).toBeNull()
    // Not in Basic, and not in a picture without the run.
    show('memory')
    expect(stationLook('c').tint).toBe('#7fd6e8')
    hideRun(true)
    expect(stationLook('c')).toEqual(NEUTRAL)
    hideRun(false)
    useUI.getState().setAppMode('basic')
    expect(stationLook('c')).toEqual(NEUTRAL)
    expect(connectorLook('cd').tint).toBeNull()
  })

  it('the reading is asked for once for a lens, a document and a run, however many shapes ask', () => {
    memory()
    show('memory')
    watch(0.5)
    const reads = lensFake.reads
    for (let i = 0; i < 500; i++) for (const id of ['a', 'b', 'c', 'd']) stationLook(id)
    for (let i = 0; i < 500; i++) for (const id of ['ab', 'bc', 'cd']) connectorLook(id)
    watch(0.5)
    expect(lensFake.reads).toBe(reads)
  })

  it('a lens with a focus steps everything outside its groups back, eased, with no run on the stage', () => {
    memory()
    show('memory')
    expect(run().run).toBeNull()
    expect(playbackIsAnimating()).toBe(true)
    watch(0.3)
    expect(playbackIsAnimating()).toBe(false)
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('note').emphasis).toBe(STEPPED_BACK)
    expect(connectorLook('ab').emphasis).toBe(STEPPED_BACK)
    for (const id of ['b', 'c', 'd']) expect(stationLook(id).emphasis).toBe(1)
    for (const id of ['bc', 'cd']) expect(connectorLook(id).emphasis).toBe(1)
    // The same look for as long as nothing changes.
    expect(stationLook('a')).toBe(stationLook('a'))
    expect(connectorLook('ab')).toBe(connectorLook('ab'))
  })

  it('a lens that finds nothing in this drawing leaves the drawing lit, focus or not', () => {
    // Memory and context on a factory with no store: three groups, none with a shape or a connector in it.
    lensFake.reading = {
      lens: 'memory',
      groups: [
        { id: 'stores', name: 'Stores', color: '#7fd6e8', nodes: [], edges: [], count: 0 },
        { id: 'reads', name: 'Read by 0 shapes', color: '#7fd6e8', nodes: [], edges: [], count: 0 },
        { id: 'writes', name: 'Written by 0 shapes', color: '#3d6dff', nodes: [], edges: [], count: 0 },
      ],
      focus: true,
      says: ['This factory has no store of memory or context.'],
      found: [],
    } as { lens: string }
    show('memory')
    watch(0.3)
    for (const id of ['a', 'b', 'c', 'd', 'note']) expect(stationLook(id)).toMatchObject({ emphasis: 1, tint: null })
    for (const id of ['ab', 'bc', 'cd']) expect(connectorLook(id).emphasis).toBe(1)
    // A group of it lit alone lights nothing either: there is nothing of the lens to single out.
    run().setLensGroups(['stores'])
    watch(0.3)
    for (const id of ['a', 'b', 'c', 'd', 'note']) expect(stationLook(id).emphasis).toBe(1)
    run().setLensGroups(null)
    // With a run on the stage the step in hand is lit, as under a lens that singles nothing out.
    run().seekBeat(1)
    watch(0.3)
    expect(stationLook('b').emphasis).toBe(1)
    expect(stationLook('d').emphasis).toBe(STEPPED_BACK)
  })

  it('a lens without a focus rings its groups and steps nothing back', () => {
    memory(false)
    show('memory')
    watch(0.3)
    for (const id of ['a', 'b', 'c', 'd', 'note']) expect(stationLook(id).emphasis).toBe(1)
    expect(stationLook('c').tint).toBe('#7fd6e8')
  })

  it('what is lit, first match: a view\'s spotlight, then the lens (the groups lit alone, else all of them), then the beat', () => {
    memory()
    show('memory')
    run().seekBeat(0)
    watch(0.5)
    // The beat in hand touches a and b; the lens wins over it.
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('d').emphasis).toBe(1)
    // One group lit alone.
    run().setLensGroups(['writers'])
    watch(0.5)
    expect(stationLook('d').emphasis).toBe(1)
    expect(connectorLook('cd').emphasis).toBe(1)
    expect(stationLook('c').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('b').emphasis).toBe(STEPPED_BACK)
    // The rings stay: a group that is not lit is still that group.
    expect(stationLook('c').tint).toBe('#7fd6e8')
    // Two groups.
    run().setLensGroups(['writers', 'stores'])
    watch(0.5)
    expect(stationLook('c').emphasis).toBe(1)
    expect(stationLook('b').emphasis).toBe(STEPPED_BACK)
    // A view's spotlight wins over the lens.
    run().setSpotlight({ nodes: ['a'], edges: [] })
    watch(0.5)
    expect(stationLook('a').emphasis).toBe(1)
    expect(stationLook('d').emphasis).toBe(STEPPED_BACK)
    run().setSpotlight(null)
    run().setLensGroups(null)
    watch(0.5)
    expect(stationLook('d').emphasis).toBe(1)
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    // A lens that singles nothing out leaves the beat lit.
    show('by')
    watch(0.5)
    expect(stationLook('a').emphasis).toBe(1)
    expect(stationLook('b').emphasis).toBe(1)
    expect(stationLook('d').emphasis).toBe(STEPPED_BACK)
  })

  it('memory and people print the lens\'s own line, with a run and without; the lenses that only ring print nothing', () => {
    const asked: Array<{ lens: string; node: string; run: boolean; until: number }> = []
    lensFake.badge = (lens, station, reader, until) => {
      asked.push({ lens, node: station.nodeId, run: reader !== null, until })
      return station.nodeId === 'c' ? { text: reader ? '3 reads, 1 write' : 'a store', tone: 'plain', fill: null } : null
    }
    show('memory')
    expect(stationLook('c').badge).toEqual({ text: 'a store', tone: 'plain', fill: null })
    expect(stationLook('b').badge).toBeNull()
    expect(asked.every((ask) => ask.lens === 'memory' && !ask.run)).toBe(true)
    run().setMotion('time')
    run().seek(350)
    expect(stationLook('c').badge).toEqual({ text: '3 reads, 1 write', tone: 'plain', fill: null })
    expect(asked.at(-1)).toEqual({ lens: 'memory', node: 'c', run: true, until: 350 })
    show('people')
    stationLook('c')
    expect(asked.at(-1)?.lens).toBe('people')
    // Asked a few times a second, not every frame.
    const before = asked.length
    for (let i = 0; i < 200; i++) stationLook('c')
    expect(asked.length).toBe(before)
    for (const lens of ['by', 'unattended', 'record'] as const) {
      show(lens)
      for (const id of ['a', 'b', 'c', 'd']) expect(stationLook(id).badge).toBeNull()
    }
    expect(asked.length).toBe(before)
    // A record in light detail holds no call: what the lens counts would be short, so it is given no run to count from.
    show('memory')
    const record = run().run
    expect(record).not.toBeNull()
    useRun.setState({ run: { ...record!, detail: 'light' } })
    watch(0.3)
    stationLook('c')
    expect(asked.at(-1)).toMatchObject({ lens: 'memory', node: 'c', run: false })
    expect(stationLook('c').badge).toEqual({ text: 'a store', tone: 'plain', fill: null })
    useRun.setState({ run: record })
  })
})

describe('marks (6.3)', () => {
  it('red where something will not run: always, in every view, with a line of numbers or without one', () => {
    advise([finding('error', 'c'), finding('hint', 'a')])
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      open(view)
      for (const lens of ['none', 'setup', 'by', 'waiting'] as const) {
        show(lens)
        expect(stationLook('c').mark).toBe('bad')
        // Ideas never mark the stage.
        expect(stationLook('a').mark).toBeNull()
        expect(stationLook('b').mark).toBeNull()
      }
    }
    // A shape that says no numbers is marked all the same.
    advise([finding('error', 'note')])
    show('none')
    expect(stationLook('note')).toEqual({ pulse: 0, emphasis: 1, now: null, badge: null, tint: null, mark: 'bad' })
    // With a run on the stage too.
    run().seekBeat(1)
    expect(stationLook('note').mark).toBe('bad')
  })

  it('amber where something is worth fixing: only while Build is open with its dock open', () => {
    advise([finding('warning', 'b')])
    const dock = (isOpen: boolean): void => useUI.setState({ dock: { ...useUI.getState().dock, build: { ...useUI.getState().dock.build, open: isOpen } } })
    open('build')
    dock(false)
    expect(stationLook('b').mark).toBeNull()
    dock(true)
    expect(stationLook('b').mark).toBe('warn')
    // Another view, Build's dock still open where Build left it: no amber.
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view)
      expect(stationLook('b').mark).toBeNull()
    }
    open('build')
    expect(stationLook('b').mark).toBe('warn')
    dock(false)
    expect(stationLook('b').mark).toBeNull()
  })

  it('every shape a finding names is marked, and the worse of two findings wins', () => {
    useUI.setState({ dock: { ...useUI.getState().dock, build: { ...useUI.getState().dock.build, open: true } } })
    advise([
      finding('warning', 'a', { all: [{ node: 'a' }, { node: 'b' }, { node: 'c' }] }),
      finding('error', 'c'),
      // In another diagram, and at a connector: no shape of the diagram on the stage.
      finding('error', 'd', { at: { node: 'd', diagram: 'inside' }, all: [{ node: 'd', diagram: 'inside' }] }),
      finding('error', 'ab', { at: { edge: 'ab' }, all: [{ edge: 'ab' }] }),
      finding('error', 'story', { at: { scenario: 's', step: 's1' }, all: [] }),
    ])
    expect(stationLook('a').mark).toBe('warn')
    expect(stationLook('b').mark).toBe('warn')
    expect(stationLook('c').mark).toBe('bad')
    expect(stationLook('d').mark).toBeNull()
    useUI.setState({ dock: { ...useUI.getState().dock, build: { ...useUI.getState().dock.build, open: false } } })
    expect(stationLook('a').mark).toBeNull()
    expect(stationLook('c').mark).toBe('bad')
  })

  it('marks are for the editor: none while presenting or exporting, and none in Basic', () => {
    advise([finding('error', 'c')])
    expect(stationLook('c').mark).toBe('bad')
    useUI.setState({ presenting: true })
    expect(stationLook('c').mark).toBeNull()
    useUI.setState({ presenting: false, exporting: true })
    expect(stationLook('c').mark).toBeNull()
    useUI.setState({ exporting: false })
    expect(stationLook('c').mark).toBe('bad')
    useUI.getState().setAppMode('basic')
    expect(stationLook('c')).toEqual(NEUTRAL)
  })
})

describe('tags on connectors (6.3)', () => {
  beforeEach(() => {
    said.tags.set('bc', [{ text: 'failed', tone: 'bad' }, { text: '30%', tone: 'plain' }, { text: 'parks', tone: 'plain' }])
    said.tags.set('cd', [{ text: '×8', tone: 'plain' }])
    // The tags are read with the document: another document, other tags.
    useDoc.getState().updateNode('b', { label: 'The agent' })
  })

  it('in Build whatever the lens: what was set on the connector, two at most, in that order', () => {
    for (const lens of ['none', 'setup', 'by', 'waiting'] as const) {
      show(lens)
      expect(connectorLook('bc').tags).toEqual([{ text: 'failed', tone: 'bad', fill: null }, { text: '30%', tone: 'plain', fill: null }])
      expect(connectorLook('cd').tags).toEqual([{ text: '×8', tone: 'plain', fill: null }])
      expect(connectorLook('ab').tags).toEqual([])
    }
    // With a run on the stage too, and the same list every frame.
    run().seekBeat(1)
    const tags = connectorLook('bc').tags
    expect(tags).toHaveLength(2)
    watch(0.1)
    expect(connectorLook('bc').tags).toBe(tags)
  })

  it('in the other views only with the lens Numbers; a connector with none has the one empty list', () => {
    for (const view of ['story', 'simulate', 'observe'] as const) {
      open(view)
      show('none')
      expect(connectorLook('bc').tags).toEqual([])
      expect(connectorLook('bc').tags).toBe(connectorLook('ab').tags)
      show('setup')
      expect(connectorLook('bc').tags).toHaveLength(2)
      expect(connectorLook('ab').tags).toEqual([])
    }
    // Never in Basic, and never in a picture without the run.
    open('build')
    hideRun(true)
    expect(connectorLook('bc').tags).toEqual([])
    hideRun(false)
    useUI.getState().setAppMode('basic')
    expect(connectorLook('bc').tags).toEqual([])
  })
})

describe('a live event from outside (2.10, 6.1)', () => {
  /** Frames as the scene draws them. */
  function draw(seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
  }

  it('the shape pulses and the connector glows with no run on the stage, and the scene draws until they have faded', () => {
    show('none')
    open('story')
    draw(0.5)
    expect(run().run).toBeNull()
    expect(playbackIsAnimating()).toBe(false)
    const revision = pictureRevision()
    liveStir({ node: 'b' })
    liveStir({ edge: 'ab' })
    expect(pictureRevision()).not.toBe(revision)
    expect(stationLook('b').pulse).toBe(1)
    expect(connectorLook('ab').glow).toBe(1)
    expect(stationLook('c').pulse).toBe(0)
    expect(connectorLook('bc').glow).toBe(0)
    expect(playbackIsAnimating()).toBe(true)
    draw(0.25)
    expect(stationLook('b').pulse).toBeGreaterThan(0)
    expect(stationLook('b').pulse).toBeLessThan(0.5)
    expect(connectorLook('ab').glow).toBeGreaterThan(0)
    expect(connectorLook('ab').glow).toBeLessThan(1)
    draw(0.7)
    expect(stationLook('b')).toEqual(NEUTRAL)
    expect(connectorLook('ab').glow).toBe(0)
    expect(playbackIsAnimating()).toBe(false)
    // No work is drawn, and nothing is worked out.
    expect(stagePicture()).toBeNull()
    expect(run().status).toBe('none')
  })

  it('with a run on the stage too, and nothing in Basic', () => {
    run().seekBeat(2)
    draw(2)
    expect(stationLook('a').pulse).toBe(0)
    liveStir({ node: 'a' })
    liveStir({ edge: 'ab' })
    expect(stationLook('a').pulse).toBe(1)
    expect(connectorLook('ab').glow).toBe(1)
    const moving = stagePicture()?.moving.length
    draw(1)
    expect(stationLook('a').pulse).toBe(0)
    expect(stagePicture()?.moving.length).toBe(moving)
    expect(() => liveStir({ node: 'no such shape' })).not.toThrow()
    draw(1)
    useUI.getState().setAppMode('basic')
    const revision = pictureRevision()
    liveStir({ node: 'a' })
    expect(pictureRevision()).toBe(revision)
    useUI.getState().setAppMode('factory')
    expect(stationLook('a').pulse).toBe(0)
  })
})

describe('what a look costs', () => {
  /**
   * The quickest of sixty rounds, in milliseconds. A slow round is not the code's: the first ones run before the
   * engine has compiled the loop, and on a busy machine another process has the core (src/testing/time.ts). Timed
   * on the real clock: the fake timers of `beforeEach` stop the one a test reads, and a loop timed on that takes
   * no time at all.
   */
  function quickestRound(round: () => unknown): number {
    vi.useRealTimers()
    const ms = quickestOf(60, round)
    vi.useFakeTimers()
    return ms
  }

  const tenThousandLooks = (): void => {
    for (let i = 0; i < 2500; i++) {
      stationLook('a')
      stationLook('c')
      connectorLook('ab')
      connectorLook('cd')
    }
  }

  const IDS = ['a', 'c', 'ab', 'cd']
  const remembered = new Map(IDS.map((id) => [id, id]))

  /** The least that ten thousand remembered answers cost: as many reads of a map, by the same four ids. */
  const tenThousandReads = (): number => {
    let read = 0
    for (let i = 0; i < 2500; i++) for (const id of IDS) if (remembered.get(id) !== undefined) read += 1
    return read
  }

  /** Ten thousand looks and, beside them, the reads they are held against: each the quickest round, in milliseconds. */
  const timed = (): { looks: number; floor: number } => ({ floor: quickestRound(tenThousandReads), looks: quickestRound(tenThousandLooks) })

  it('ten thousand looks take under a millisecond: at rest, under a lens, and with a run on the stage', () => {
    lensFake.reading = { lens: 'memory', groups: [{ id: 'stores', name: 'Stores', color: '#7fd6e8', nodes: ['c'], edges: ['cd'], count: 1 }], focus: true, says: [], found: [] } as { lens: string }
    said.tags.set('cd', [{ text: 'writes', tone: 'plain' }])
    advise([finding('error', 'c')])
    useUI.getState().select({ nodeIds: ['a'] })
    const took: Record<string, { looks: number; floor: number }> = {}
    show('none')
    watch(0.5)
    took.rest = timed()
    show('memory')
    watch(0.5)
    took.lens = timed()
    const reads = fake.calls.readFactory
    run().seekBeat(1)
    show('cost')
    watch(0.5)
    stationLook('a')
    const frames = fake.calls.frameAt
    took.run = timed()
    expect(fake.calls.frameAt).toBe(frames)
    expect(fake.calls.readFactory).toBe(reads)
    // The brief's bound is a millisecond, on a core that has nothing else to do. A core that shares its work is
    // slower, and by how much changes from one moment to the next: so the looks are held against as many reads
    // of a map, timed beside them in this run. A look is a remembered answer and costs about thirteen such
    // reads; forty are held, three times that. A look that is made anew each time it is asked costs a hundred
    // and fifty and more. A failure says what the load was.
    const load = loadavg()[0].toFixed(0)
    for (const [what, { looks, floor }] of Object.entries(took)) {
      expect(looks / floor, `${what}: ${looks.toFixed(3)} ms for the looks, ${floor.toFixed(3)} ms for the reads, at a load of ${load}`).toBeLessThan(40)
    }
  })
})

describe('the camera holds the step in view (6.7)', () => {
  const WIDTH = 1280
  const HEIGHT = 720

  /**
   * A scene camera that goes where the rig's stand-in puts it: a real camera, so that what it sees can be
   * measured. `flat`: straight down, north up, one pixel a unit at zoom 1. `lens`: from the south, 45° down.
   * `parallel`: 3D without the lens: from the south, 45° down, one pixel a unit across at zoom 1.
   */
  function scene(kind: 'flat' | 'lens' | 'parallel', target: [number, number, number], near = 1): { pose: CameraPose; moves: number; percent: number; eye: THREE.Camera; size: { width: number; height: number } } {
    const eye = kind === 'lens' ? new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 100_000) : new THREE.OrthographicCamera(-WIDTH / 2, WIDTH / 2, HEIGHT / 2, -HEIGHT / 2, 0.1, 100_000)
    const far = 1000 / near
    const start: CameraPose =
      kind === 'flat'
        ? { position: [target[0], target[1] + 1000, target[2]], target, projection: 'orthographic', zoom: near }
        : kind === 'parallel'
          ? { position: [target[0], target[1] + 1000, target[2] + 1000], target, projection: 'orthographic', zoom: near }
          : { position: [target[0], target[1] + far, target[2] + far], target, projection: 'perspective', zoom: 1 }
    const reachOf = (pose: CameraPose): number => Math.hypot(pose.position[0] - pose.target[0], pose.position[1] - pose.target[1], pose.position[2] - pose.target[2])
    const state = { pose: start, moves: 0, percent: 100, eye: eye as THREE.Camera, size: { width: WIDTH, height: HEIGHT } }
    const place = (pose: CameraPose): void => {
      state.pose = pose
      eye.position.set(pose.position[0], pose.position[1], pose.position[2])
      if (kind === 'flat') eye.up.set(0, 0, -1)
      eye.lookAt(pose.target[0], pose.target[1], pose.target[2])
      if (kind !== 'lens') eye.zoom = pose.zoom
      eye.updateProjectionMatrix()
      eye.updateMatrixWorld(true)
      // Through a lens the rig's read-out goes by how far the eye is from the point it turns about (scene/stage/math.ts).
      state.percent = kind !== 'lens' ? (pose.zoom / near) * 100 : (state.size.height / (2 * reachOf(pose) * FULL_TAN)) * 100
    }
    place(start)
    bridge.camera = {
      getPose: () => state.pose,
      setPose: async (pose: CameraPose) => {
        place(pose)
        state.moves++
      },
      getZoomPercent: () => state.percent,
    } as unknown as CameraApi
    bridge.store = {
      getState: () => ({
        gl: { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, right: state.size.width, bottom: state.size.height, width: state.size.width, height: state.size.height }) } },
        camera: eye,
        size: state.size,
        invalidate: () => {},
      }),
    } as unknown as RootStore
    return state
  }

  /** Where the shapes of a beat are in the view, in pixels: the box of their footprints. */
  function seen(eye: THREE.Camera, ids: string[]): { left: number; right: number; top: number; bottom: number; x: number; y: number } {
    const { doc } = useDoc.getState()
    let left = Infinity
    let right = -Infinity
    let top = Infinity
    let bottom = -Infinity
    for (const id of ids) {
      const node = doc.nodes[id]
      for (const dx of [-0.5, 0.5]) {
        for (const dz of [-0.5, 0.5]) {
          const at = new THREE.Vector3(node.position.x + dx * node.size.width, 0, node.position.z + dz * node.size.depth).project(eye)
          const x = ((at.x + 1) / 2) * WIDTH
          const y = ((1 - at.y) / 2) * HEIGHT
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
        }
      }
    }
    return { left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2 }
  }

  const offset = (pose: CameraPose): number[] => pose.position.map((value, i) => value - pose.target[i])

  it('a step inside the inner four fifths of the view: the camera stays', () => {
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(1.5)
    run().stepForward()
    watch(1.5)
    expect(run().beat).toBe(1)
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBe(0)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('a step out of view: the camera pans until the step is in the middle, at the person\'s angle and zoom', () => {
    const cam = scene('flat', [3000, 0, 900])
    run().holdCamera(true)
    watch(0.5)
    expect(cam.moves).toBe(0)
    run().stepForward()
    // The move takes the first half second of the glide, in seconds of watching.
    watch(0.25)
    expect(cam.moves).toBeGreaterThan(0)
    expect(cam.pose.target[0]).toBeLessThan(3000)
    expect(cam.pose.target[0]).toBeGreaterThan(200)
    expect(playbackIsAnimating()).toBe(true)
    watch(0.3)
    const arrived = cam.moves
    const at = seen(cam.eye, ['a', 'b'])
    // The names lie under the shapes, so the box is a little taller than the footprints: its middle is the view's.
    expect(Math.abs(at.x - WIDTH / 2)).toBeLessThan(2)
    expect(Math.abs(at.y - HEIGHT / 2)).toBeLessThan(40)
    expect(cam.pose.zoom).toBe(1)
    expect(cam.percent).toBe(100)
    expect(offset(cam.pose)).toEqual([0, 1000, 0])
    expect(run().cameraHeld).toBe(true)
    // It has arrived: nothing more until another beat begins.
    watch(1.5)
    expect(cam.moves).toBe(arrived)
    // The next step is beside this one, inside the four fifths: the camera stays.
    run().stepForward()
    watch(1.5)
    expect(cam.moves).toBe(arrived)
  })

  it('a step larger than four fifths of the view: the camera backs off just far enough, and never closes in', () => {
    const cam = scene('flat', [120, 0, 0], 4)
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    const at = seen(cam.eye, ['a', 'b'])
    expect(cam.pose.zoom).toBeLessThan(4)
    expect(cam.percent).toBeLessThan(100)
    // Just far enough: the box (the names under the shapes with it) fills four fifths of the view one way.
    expect(at.right - at.left).toBeLessThanOrEqual(WIDTH * 0.8 + 1)
    expect(at.bottom - at.top).toBeLessThanOrEqual(HEIGHT * 0.8 + 1)
    expect(Math.max((at.right - at.left) / (WIDTH * 0.8), (at.bottom - at.top) / (HEIGHT * 0.8))).toBeGreaterThan(0.7)
    expect(at.left).toBeGreaterThanOrEqual(WIDTH * 0.1 - 1)
    expect(at.right).toBeLessThanOrEqual(WIDTH * 0.9 + 1)
    // A small step afterwards does not bring the camera closer again.
    const zoom = cam.pose.zoom
    run().stepForward()
    watch(1.5)
    run().stepForward()
    watch(1.5)
    expect(cam.pose.zoom).toBeLessThanOrEqual(zoom)
  })

  it('through a lens, from an angle: the pan keeps the angle and the distance, the backing off keeps the angle', () => {
    const cam = scene('lens', [4000, 0, 2000])
    const began = cam.percent
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    const at = seen(cam.eye, ['a', 'b'])
    expect(at.left).toBeGreaterThanOrEqual(WIDTH * 0.1 - 2)
    expect(at.right).toBeLessThanOrEqual(WIDTH * 0.9 + 2)
    expect(at.top).toBeGreaterThanOrEqual(HEIGHT * 0.1 - 2)
    expect(at.bottom).toBeLessThanOrEqual(HEIGHT * 0.9 + 2)
    const [x, y, z] = offset(cam.pose)
    expect(x).toBeCloseTo(0, 6)
    expect(y).toBeCloseTo(1000, 6)
    expect(z).toBeCloseTo(1000, 6)
    expect(cam.percent).toBeCloseTo(began, 6)

    // From close by the step does not fit: the camera backs off along its own line of sight.
    const near = scene('lens', [120, 0, 0], 8)
    const closeBy = near.percent
    run().holdCamera(false)
    run().holdCamera(true)
    run().stepBack()
    watch(0.1)
    run().stepForward()
    watch(1)
    const close = seen(near.eye, ['a', 'b'])
    expect(near.percent).toBeLessThan(closeBy)
    expect(close.right - close.left).toBeLessThanOrEqual(WIDTH * 0.8 + 2)
    const [bx, by, bz] = offset(near.pose)
    expect(bx).toBeCloseTo(0, 6)
    expect(by / bz).toBeCloseTo(1, 6)
    expect(by).toBeGreaterThan(125)
  })

  it('a step beside the eye, almost level with it, looks many times its size from there: the camera pans first and backs off only as far as the step needs', () => {
    // From close by, 45° down, with the step under and just in front of the camera: its far corners are a few
    // units in front of the eye, where a lens draws them enormous.
    const cam = scene('lens', [120, 0, -165], 8)
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    expect(cam.moves).toBeGreaterThan(0)
    expect(run().cameraHeld).toBe(true)
    const at = seen(cam.eye, ['a', 'b'])
    // In view, and just far enough: the box (the names under the shapes with it) fills four fifths of the view one way.
    expect(at.left).toBeGreaterThanOrEqual(WIDTH * 0.1 - 2)
    expect(at.right).toBeLessThanOrEqual(WIDTH * 0.9 + 2)
    expect(at.top).toBeGreaterThanOrEqual(HEIGHT * 0.1 - 2)
    expect(at.bottom).toBeLessThanOrEqual(HEIGHT * 0.9 + 2)
    expect(Math.max((at.right - at.left) / (WIDTH * 0.8), (at.bottom - at.top) / (HEIGHT * 0.8))).toBeGreaterThan(0.7)
    // The same angle throughout.
    const [x, y, z] = offset(cam.pose)
    expect(x).toBeCloseTo(0, 6)
    expect(y / z).toBeCloseTo(1, 6)

    // A step far off to one side, from far away: a pan and nothing else, however the box looked from where the camera stood.
    const wide = scene('lens', [-6000, 0, 3000])
    const fromAfar = wide.percent
    run().holdCamera(false)
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    expect(wide.percent).toBeCloseTo(fromAfar, 6)
    const far = seen(wide.eye, ['b', 'c'])
    expect(Math.abs(far.x - WIDTH / 2)).toBeLessThan(WIDTH * 0.05)
    expect(far.left).toBeGreaterThanOrEqual(WIDTH * 0.1 - 2)
    expect(far.right).toBeLessThanOrEqual(WIDTH * 0.9 + 2)
  })

  it('the rig slides the point the camera turns about along its line of sight: the picture is the same, and the hold goes on', () => {
    const cam = scene('lens', [4000, 0, 2000])
    run().holdCamera(true)
    run().stepForward()
    watch(0.2)
    const moved = cam.moves
    expect(moved).toBeGreaterThan(0)
    // In the middle of the move the rig pulls the focus back to the heights the diagram has: the eye stays where
    // it is and looks the same way, the point it looks at is nearer.
    const slide = (pose: CameraPose, by: number): CameraPose => ({ ...pose, target: [pose.target[0], pose.target[1] + 300 * by, pose.target[2] + 300 * by] })
    cam.pose = slide(cam.pose, 1)
    watch(0.1)
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBeGreaterThan(moved)
    watch(1)
    // At rest too.
    cam.pose = slide(cam.pose, -0.5)
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    const at = seen(cam.eye, ['a', 'b'])
    expect(at.left).toBeGreaterThanOrEqual(WIDTH * 0.1 - 2)
    expect(at.right).toBeLessThanOrEqual(WIDTH * 0.9 + 2)
    // The eye going along its line of sight, in the middle of a move, is a zoom through a lens: the person's.
    const far = scene('lens', [-5000, 0, 2500])
    run().holdCamera(false)
    run().holdCamera(true)
    run().stepForward()
    watch(0.2)
    expect(far.moves).toBeGreaterThan(0)
    const eye = far.pose
    far.pose = { ...eye, position: [eye.position[0], eye.position[1] + 50, eye.position[2] + 50] }
    watch(0.1)
    expect(run().cameraHeld).toBe(false)
  })

  it('through a lens the zoom\'s read-out never goes up: a pan leaves it as it was, also after the rig slid the point the camera turns about', () => {
    const cam = scene('lens', [4000, 0, 2000])
    // The rig pulled the focus nearer along the line of sight a while ago, and left the read-out alone.
    const said = cam.percent
    cam.pose = { ...cam.pose, target: [cam.pose.target[0], cam.pose.target[1] + 400, cam.pose.target[2] + 400] }
    const eye = [...cam.pose.position]
    run().holdCamera(true)
    run().stepForward()
    let most = 0
    for (let i = 0; i < 60; i++) {
      advancePlayback(FRAME, true)
      most = Math.max(most, cam.percent)
    }
    expect(cam.moves).toBeGreaterThan(0)
    expect(most).toBeLessThanOrEqual(said + 1e-6)
    expect(cam.percent).toBeCloseTo(said, 6)
    // The eye went across its line of sight (45° down, towards the north) and not along it: no nearer than it was.
    expect(cam.pose.position[1] - eye[1] + (cam.pose.position[2] - eye[2])).toBeCloseTo(0, 6)
    const at = seen(cam.eye, ['a', 'b'])
    expect(at.left).toBeGreaterThanOrEqual(WIDTH * 0.1 - 2)
    expect(at.right).toBeLessThanOrEqual(WIDTH * 0.9 + 2)
    expect(run().cameraHeld).toBe(true)
  })

  it('a camera that stops at the farthest it goes has not been taken back: the hold goes on', () => {
    const cam = scene('flat', [120, 0, 0], 4)
    // The rig's own limit: it backs off no farther than this.
    const api = bridge.camera as CameraApi
    const setPose = api.setPose
    api.setPose = (pose, opts) => setPose({ ...pose, zoom: Math.max(pose.zoom, 3.5) }, opts)
    run().holdCamera(true)
    run().stepForward()
    watch(1.5)
    expect(cam.pose.zoom).toBe(3.5)
    expect(run().cameraHeld).toBe(true)
    // The next step is still brought into view.
    const moves = cam.moves
    cam.pose = { ...cam.pose }
    run().stepForward()
    watch(1.5)
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBeGreaterThanOrEqual(moves)
  })

  it('only when a beat begins: not when the hold goes on, and not on a change of view', () => {
    const cam = scene('flat', [3000, 0, 900])
    run().stepForward()
    watch(1.5)
    // The step is out of view and the camera was not held: it is not fetched when the hold goes on.
    run().holdCamera(true)
    watch(1)
    expect(cam.moves).toBe(0)
    open('story')
    watch(1)
    open('build')
    watch(1)
    expect(cam.moves).toBe(0)
    expect(run().cameraHeld).toBe(true)
    run().stepForward()
    watch(1)
    expect(cam.moves).toBeGreaterThan(0)
    expect(Math.abs(seen(cam.eye, ['b', 'c']).x - WIDTH / 2)).toBeLessThan(2)
  })

  it('a pan, an orbit or a zoom by the person lets go at once, in the middle of a move too', () => {
    const cam = scene('flat', [3000, 0, 900])
    run().holdCamera(true)
    run().stepForward()
    watch(0.2)
    const moved = cam.moves
    expect(moved).toBeGreaterThan(0)
    // Two fingers on a trackpad: the camera is not where the stage left it.
    cam.pose = { ...cam.pose, target: [cam.pose.target[0] + 40, 0, cam.pose.target[2]], position: [cam.pose.position[0] + 40, 1000, cam.pose.position[2]] }
    watch(0.5)
    expect(run().cameraHeld).toBe(false)
    expect(cam.moves).toBe(moved)
    // Once the step has glided in and its pulse has faded the scene rests: the camera's move is over.
    watch(2)
    expect(playbackIsAnimating()).toBe(false)
    expect(cam.moves).toBe(moved)
    // Held again: the next beat is fetched; a drag lets go.
    run().holdCamera(true)
    run().stepForward()
    watch(0.1)
    useUI.getState().setGesture('orbit')
    watch(0.1)
    useUI.getState().setGesture(null)
    expect(run().cameraHeld).toBe(false)
    // And a zoom while the camera rests.
    run().holdCamera(true)
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    cam.percent = 140
    watch(0.1)
    expect(run().cameraHeld).toBe(false)
  })

  it('while the camera rests between two steps too: a pan with no drag in hand (two fingers on a trackpad, the arrow keys) lets go at once', () => {
    /** The person pans: the eye and the point it looks at go together, no drag is in hand, the read-out says what it said. */
    const pan = (pose: CameraPose, dx: number): CameraPose => ({ ...pose, target: [pose.target[0] + dx, pose.target[1], pose.target[2]], position: [pose.position[0] + dx, pose.position[1], pose.position[2]] })
    // The step is inside the four fifths: the camera has never been moved by the stage.
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(2)
    expect(cam.moves).toBe(0)
    expect(run().cameraHeld).toBe(true)
    expect(playbackIsAnimating()).toBe(false)
    cam.pose = pan(cam.pose, 5000)
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(false)
    // The next step is out of view from where the person went: the camera is theirs, and stays.
    run().stepForward()
    watch(2)
    expect(cam.moves).toBe(0)
    expect(cam.pose.target[0]).toBe(5360)

    // After a move of the stage's own has arrived, the same.
    const far = scene('flat', [3000, 0, 900])
    run().holdCamera(true)
    run().stepForward()
    watch(2)
    const arrived = far.moves
    expect(arrived).toBeGreaterThan(0)
    expect(run().cameraHeld).toBe(true)
    far.pose = pan(far.pose, -40)
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(false)
    watch(1)
    expect(far.moves).toBe(arrived)
  })

  it('a framing the camera rig begins by itself is the stage’s doing, as a resize is: the hold goes on from there', () => {
    const pan = (pose: CameraPose, dx: number): CameraPose => ({ ...pose, target: [pose.target[0] + dx, pose.target[1], pose.target[2]], position: [pose.position[0] + dx, pose.position[1], pose.position[2]] })
    // Story holds the camera from the moment it opens; the step is inside the four fifths and the camera rests.
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(2)
    expect(run().cameraHeld).toBe(true)
    expect(playbackIsAnimating()).toBe(false)
    // The view's card comes and the rig frames the drawing beside it: it says so before it moves the camera.
    noteFraming()
    cam.pose = pan(cam.pose, 160)
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(true)
    // The scene keeps drawing until a frame finds the camera at rest; the hold is on, and has moved nothing.
    expect(playbackIsAnimating()).toBe(true)
    watch(0.5)
    expect(playbackIsAnimating()).toBe(false)
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBe(0)
    expect(cam.pose.target[0]).toBe(520)
    // A framing with a glide: the camera goes on moving for some frames, and each is taken as it comes.
    noteFraming()
    for (let i = 0; i < 6; i++) {
      cam.pose = pan(cam.pose, 20)
      advancePlayback(FRAME, true)
      expect(run().cameraHeld).toBe(true)
    }
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    expect(playbackIsAnimating()).toBe(false)
    // From there a move that comes with no new count is the person's, as ever.
    cam.pose = pan(cam.pose, 160)
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(false)
  })

  it('a framing of the rig’s in the middle of a move to a step: the step is looked at again from where the framing put the camera', () => {
    const far = scene('flat', [3000, 0, 900])
    run().holdCamera(true)
    run().stepForward()
    // The move to the step has begun and is not over.
    watch(0.2)
    const during = far.moves
    expect(during).toBeGreaterThan(0)
    expect(playbackIsAnimating()).toBe(true)
    // The rig frames: the camera is put where the step is inside the four fifths already.
    noteFraming()
    far.pose = { ...far.pose, target: [360, 0, 0], position: [360, 1000, 0] }
    const eye = far.eye as THREE.OrthographicCamera
    eye.position.set(360, 1000, 0)
    eye.lookAt(360, 0, 0)
    eye.updateMatrixWorld(true)
    watch(2)
    expect(run().cameraHeld).toBe(true)
    // Nothing of the old move is carried on: the camera stays where the framing put it.
    expect(far.moves).toBe(during)
    expect(far.pose.target[0]).toBe(360)
  })

  it('at rest a zoom too small for the read-out to tell, a slow pan and an orbit from the keyboard let go as well', () => {
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(2)
    expect(run().cameraHeld).toBe(true)
    // Under half a point of the read-out: 100 to 100.4.
    cam.pose = { ...cam.pose, zoom: cam.pose.zoom * 1.004 }
    cam.percent = 100.4
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(false)

    // A pan that goes by too little in one frame to be told adds up: it is held against where the camera rested.
    run().holdCamera(true)
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    for (let i = 0; i < 8 && run().cameraHeld; i++) {
      cam.pose = { ...cam.pose, target: [cam.pose.target[0] + 0.04, 0, cam.pose.target[2]], position: [cam.pose.position[0] + 0.04, 1000, cam.pose.position[2]] }
      advancePlayback(FRAME, true)
    }
    expect(run().cameraHeld).toBe(false)

    // Through a lens, a turn about the point the camera looks at: the arrow keys with Alt, a preset, the view cube.
    const lens = scene('lens', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(2)
    expect(run().cameraHeld).toBe(true)
    const [tx, , tz] = lens.pose.target
    const turn = (10 * Math.PI) / 180
    const dx = lens.pose.position[0] - tx
    const dz = lens.pose.position[2] - tz
    lens.pose = { ...lens.pose, position: [tx + dx * Math.cos(turn) + dz * Math.sin(turn), lens.pose.position[1], tz - dx * Math.sin(turn) + dz * Math.cos(turn)] }
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(false)
  })

  it('a hold asked while the camera is still easing out of a move of the person\'s goes on from where it comes to rest; the scene draws until it has', () => {
    const cam = scene('flat', [360, 0, 0])
    run().stepForward()
    watch(1.5)
    // A drag has just ended and the camera still eases towards where it was left, less each frame; key 8 is pressed.
    run().holdCamera(true)
    let by = 30
    for (let i = 0; i < 20; i++) {
      cam.pose = { ...cam.pose, target: [cam.pose.target[0] + by, 0, cam.pose.target[2]], position: [cam.pose.position[0] + by, 1000, cam.pose.position[2]] }
      by *= 0.6
      advancePlayback(FRAME, true)
      expect(run().cameraHeld).toBe(true)
      // Not seen at rest yet: one frame more is asked for.
      expect(playbackIsAnimating()).toBe(true)
    }
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(true)
    watch(1)
    expect(playbackIsAnimating()).toBe(false)
    // From here on a pan is a new move of the person's.
    cam.pose = { ...cam.pose, target: [cam.pose.target[0] + 30, 0, cam.pose.target[2]], position: [cam.pose.position[0] + 30, 1000, cam.pose.position[2]] }
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(false)
  })

  it('a camera the exporter moved is not the person\'s either: after the capture the hold goes on from where it was put back', () => {
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(2)
    useUI.setState({ exporting: true })
    // The capture frames its picture its own way, at another zoom.
    void (bridge.camera as CameraApi).setPose({ ...cam.pose, target: [2000, 0, 500], position: [2000, 1000, 500], zoom: 0.5 })
    expect(cam.percent).toBe(50)
    watch(0.5)
    useUI.setState({ exporting: false })
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    // The next step is out of view from there: the camera fetches it.
    const put = cam.moves
    run().stepForward()
    watch(2)
    expect(cam.moves).toBeGreaterThan(put)
    expect(run().cameraHeld).toBe(true)
    expect(Math.abs(seen(cam.eye, ['b', 'c']).x - WIDTH / 2)).toBeLessThan(2)
    // The same after a while in Basic, where the camera is nobody's but the person's: back in AI factory the hold
    // goes on from where they left it.
    watch(1)
    useUI.getState().setAppMode('basic')
    void (bridge.camera as CameraApi).setPose({ ...cam.pose, target: [-900, 0, 300], position: [-900, 1000, 300], zoom: 2 })
    watch(0.5)
    useUI.getState().setAppMode('factory')
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    expect(cam.pose.target[0]).toBe(-900)
  })

  it('3D asked for with the camera held on the step: the hold goes on; a beat that begins on the way waits for the camera to rest and is followed in the other view', () => {
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(2)
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBe(0)
    /** The rig on its way to 3D: the eye comes down towards the south for some frames, and the read-out goes with it. */
    const turn = (frames: number): void => {
      for (let i = 0; i < frames; i++) {
        cam.pose = { ...cam.pose, position: [cam.pose.position[0], cam.pose.position[1] - 10, cam.pose.position[2] + 30] }
        cam.percent += 1.5
        advancePlayback(FRAME, true)
        expect(run().cameraHeld).toBe(true)
        // The rig is handed no pose half way: that would end its change where it is.
        expect(cam.moves).toBe(0)
        expect(playbackIsAnimating()).toBe(true)
      }
    }
    // Key 3.
    useUI.setState({ viewMode: '3d' })
    turn(12)
    // The next step begins while the camera is still turning.
    run().stepForward()
    turn(12)
    // The rig has arrived: through the lens now, from an angle, and far from the step.
    const lens = scene('lens', [4000, 0, 2000])
    watch(2)
    expect(run().cameraHeld).toBe(true)
    expect(lens.moves).toBeGreaterThan(0)
    const at = seen(lens.eye, ['b', 'c'])
    expect(at.left).toBeGreaterThanOrEqual(WIDTH * 0.1 - 2)
    expect(at.right).toBeLessThanOrEqual(WIDTH * 0.9 + 2)
    expect(at.top).toBeGreaterThanOrEqual(HEIGHT * 0.1 - 2)
    expect(at.bottom).toBeLessThanOrEqual(HEIGHT * 0.9 + 2)
    // The angle is the rig's: the hold has panned and not turned.
    const [x, y, z] = offset(lens.pose)
    expect(x).toBeCloseTo(0, 6)
    expect(y / z).toBeCloseTo(1, 6)
    expect(playbackIsAnimating()).toBe(false)
    // A pan after it is the person's, as ever.
    lens.pose = { ...lens.pose, target: [lens.pose.target[0] + 60, lens.pose.target[1], lens.pose.target[2]], position: [lens.pose.position[0] + 60, lens.pose.position[1], lens.pose.position[2]] }
    advancePlayback(FRAME, true)
    expect(run().cameraHeld).toBe(false)
  })

  it('the flat view asked for in the middle of a move to a step: nothing of the old move is carried on, and the step is looked at again when the camera rests', () => {
    const far = scene('lens', [4000, 0, 2000])
    useUI.setState({ viewMode: '3d' })
    run().holdCamera(true)
    watch(0.1)
    run().stepForward()
    // The move to the step has begun and is not over.
    watch(0.2)
    const during = far.moves
    expect(during).toBeGreaterThan(0)
    // Key 2: the rig takes the camera, for as long as its change lasts.
    useUI.setState({ viewMode: '2d' })
    for (let i = 0; i < 20; i++) {
      far.pose = { ...far.pose, position: [far.pose.position[0], far.pose.position[1] + 15, far.pose.position[2] - 25] }
      far.percent += 1
      advancePlayback(FRAME, true)
      expect(far.moves).toBe(during)
    }
    expect(run().cameraHeld).toBe(true)
    // It has arrived straight above a place the step is not in view from.
    const flat = scene('flat', [3000, 0, 900])
    watch(2)
    expect(run().cameraHeld).toBe(true)
    expect(flat.moves).toBeGreaterThan(0)
    expect(Math.abs(seen(flat.eye, ['a', 'b']).x - WIDTH / 2)).toBeLessThan(2)
    expect(offset(flat.pose)).toEqual([0, 1000, 0])
  })

  it('a stage that changes size is not the person taking the camera back: the hold goes on, and a move in flight is worked out again', () => {
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(1.5)
    expect(cam.moves).toBe(0)
    // Presenting hides the interface: the stage grows, the rig frames the drawing anew and the read-out grows with it.
    cam.size = { width: 1760, height: 990 }
    cam.percent = 137.5
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    // The same read-out a moment later is nobody's zoom; another one, at the same size, is the person's.
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    cam.percent = 160
    watch(0.1)
    expect(run().cameraHeld).toBe(false)

    // In the middle of a move: the camera is not where the stage left it, because the stage changed size.
    const far = scene('flat', [3000, 0, 900])
    run().holdCamera(true)
    watch(0.1)
    run().stepForward()
    watch(0.2)
    expect(far.moves).toBeGreaterThan(0)
    far.size = { width: 900, height: 720 }
    far.pose = { ...far.pose, target: [far.pose.target[0] + 40, 0, far.pose.target[2]], position: [far.pose.position[0] + 40, 1000, far.pose.position[2]] }
    far.eye.position.set(far.pose.position[0], far.pose.position[1], far.pose.position[2])
    far.eye.updateMatrixWorld(true)
    watch(1)
    expect(run().cameraHeld).toBe(true)
    // The step is in the middle of the stage as it is now.
    expect(Math.abs(seen(far.eye, ['b', 'c']).x * (900 / WIDTH) - 450)).toBeLessThan(2)
  })

  it('a hold taken afresh wins over a zoom that was still easing out when it was asked for; the next zoom is the person\'s', () => {
    const cam = scene('flat', [360, 0, 0])
    run().stepForward()
    watch(1.5)
    // A wheel turn eases out over a few frames; key 8 is pressed while it does.
    cam.percent = 120
    run().holdCamera(true)
    for (let i = 0; i < 12; i++) {
      cam.percent += 3
      advancePlayback(FRAME, true)
    }
    expect(run().cameraHeld).toBe(true)
    // It has come to rest; the hold goes on.
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    // Another turn of the wheel is a move of the person's.
    cam.percent += 3
    watch(0.1)
    expect(run().cameraHeld).toBe(false)
  })

  it('a stage that went into a shape or came out of one has put the camera where it wanted: the hold goes on from there', () => {
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    useUI.setState({ diagramTransition: 'entering' })
    watch(0.3)
    // The diagram inside is framed: the read-out says another zoom.
    cam.percent = 240
    watch(0.3)
    useUI.setState({ diagramTransition: null })
    watch(0.5)
    expect(run().cameraHeld).toBe(true)
    cam.percent = 300
    watch(0.1)
    expect(run().cameraHeld).toBe(false)
  })

  it('with less motion asked for the camera cuts; and it is the exporter\'s while an export renders', () => {
    const cam = scene('flat', [3000, 0, 900])
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    run().holdCamera(true)
    run().stepForward()
    advancePlayback(FRAME, true)
    expect(cam.moves).toBe(1)
    expect(Math.abs(seen(cam.eye, ['a', 'b']).x - WIDTH / 2)).toBeLessThan(2)
    vi.unstubAllGlobals()
    const still = scene('flat', [3000, 0, 900])
    run().holdCamera(false)
    run().holdCamera(true)
    useUI.setState({ exporting: true })
    run().stepForward()
    watch(1)
    expect(still.moves).toBe(0)
    useUI.setState({ exporting: false })
    useUI.getState().setAppMode('basic')
    run().stepForward()
    watch(1)
    expect(still.moves).toBe(0)
  })

  /* ------------- "the view" is the part of the stage the cards leave free */

  /** The open view's card: it hangs from the top of the stage along the left edge, and takes its width (332 px). */
  const CARD = { x: 12, y: 12, width: 320, height: 300 }
  /** The playback bar along the foot of the stage: it takes its height (50 px). */
  const BAR = { x: 12, y: 670, width: 640, height: 38 }
  /** What the two leave free of a stage of 1280 x 720 (`freePart`), its inner four fifths and its middle. */
  const FREE = { x: 332, y: 0, width: 948, height: 670 }
  const INNER = { left: FREE.x + FREE.width * 0.1, right: FREE.x + FREE.width * 0.9, top: FREE.y + FREE.height * 0.1, bottom: FREE.y + FREE.height * 0.9 }
  const MIDDLE = { x: FREE.x + FREE.width / 2, y: FREE.y + FREE.height / 2 }

  /**
   * What floats over the stage, as the page has it: the boxes of the bars and cards of the interface, in pixels
   * from the stage's top left-hand corner. The playback asks the page through `stageBars`. Call it with a scene
   * on the stage: there is nothing to measure without one.
   */
  function floating(boxes: ReadonlyArray<{ x: number; y: number; width: number; height: number }>): void {
    vi.stubGlobal('document', {
      querySelectorAll: () => boxes.map((box) => ({ getBoundingClientRect: () => ({ left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height, width: box.width, height: box.height }) })),
    })
    vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
    // Read now: what the page said a moment ago is kept for a quarter of a second.
    stageBars(true)
  }

  /** The camera as it stands: where the eye is, where it looks, its zoom and what the read-out says. */
  const stands = (cam: { pose: CameraPose; percent: number }): number[] => [...cam.pose.position, ...cam.pose.target, cam.pose.zoom, cam.percent]

  /** The first step begun afresh from five places: it is in view; a pan and a backing off, flat and through the lens. */
  function firstStepFromFivePlaces(): number[][] {
    const places: Array<['flat' | 'lens', [number, number, number], number]> = [
      ['flat', [360, 0, 0], 1],
      ['flat', [3000, 0, 900], 1],
      ['flat', [120, 0, 0], 4],
      ['lens', [4000, 0, 2000], 1],
      ['lens', [120, 0, 0], 8],
    ]
    return places.map(([kind, target, near]) => {
      const cam = scene(kind, target, near)
      run().holdCamera(false)
      run().holdCamera(true)
      run().stepBack()
      watch(0.1)
      run().stepForward()
      watch(1)
      return stands(cam)
    })
  }

  it('with nothing floating over the stage the plan is the one made against the whole view, to the number', () => {
    const bare = firstStepFromFivePlaces()
    // The numbers the tree gave before the free part was read (the middle and the four fifths of the whole view),
    // digit for digit: where the eye is, where it looks, its zoom, the read-out.
    expect(bare).toEqual([
      [360, 1000, 0, 360, 0, 0, 1, 100],
      [120, 1000.0000000000002, 2.2737367544323206e-13, 120, 2.2737367544323206e-13, 2.2737367544323206e-13, 1, 100],
      [120, 1562.5, 2.1893598045608087e-13, 120, 0, 2.1893598045608087e-13, 2.56, 64],
      [120, 2007.0000000000007, 1993, 120, 1007.0000000000008, 993.0000000000001, 1, 80.73562290937329],
      [120, 252.77785233000566, 241.70847291010378, 120, 5.534689709951039, -5.53468970995084, 1, 326.5433998409166],
    ])
    // Bars and cards that take no room change nothing: a toolbar over a selection, the legend in its corner at the foot.
    scene('flat', [0, 0, 0])
    floating([
      { x: 500, y: 300, width: 220, height: 38 },
      { x: 12, y: 500, width: 240, height: 170 },
    ])
    expect(firstStepFromFivePlaces()).toEqual(bare)
    // Nor do the bars along the foot and the top with no card on the stage: a fit keeps their room on every stage
    // and frames there as on a bare one, and the hold keeps its tenth of the view.
    floating([BAR, { x: 12, y: 12, width: 420, height: 38 }])
    expect(firstStepFromFivePlaces()).toEqual(bare)
    // Nor does a card where nothing floats for the camera: with the interface hidden, while presenting.
    floating([CARD, BAR])
    useUI.setState({ showUI: false })
    expect(firstStepFromFivePlaces()).toEqual(bare)
    useUI.setState({ showUI: true, presenting: true })
    expect(firstStepFromFivePlaces()).toEqual(bare)
    useUI.setState({ presenting: false })
    // And with the card there for the camera the plan is another one.
    expect(firstStepFromFivePlaces()).not.toEqual(bare)
  })

  it('the followed work with nothing floating over the stage: the camera goes to it as it always did, to the number', () => {
    const cam = scene('lens', [0, 0, 0])
    run().setMotion('time')
    // A moment after the hop from the agent to CI: the work is seen on that connector.
    run().seek(101)
    run().follow(1)
    watch(2)
    // The numbers the tree gave before the free part was read, digit for digit.
    expect(stands(cam)).toEqual([329.5038650663173, 1011.9819587296846, 1000, 329.5038650663173, 11.98195872968427, 0, 1, 80.73562290937326])
    expect(cam.moves).toBeGreaterThan(0)
    // Bars and cards that take no room change nothing here either.
    const again = scene('lens', [0, 0, 0])
    floating([
      { x: 500, y: 300, width: 220, height: 38 },
      { x: 12, y: 500, width: 240, height: 170 },
    ])
    run().holdCamera(false)
    run().holdCamera(true)
    watch(2)
    expect(stands(again)).toEqual(stands(cam))
    // Nor do the bars along the foot with no card on the stage.
    const barsOnly = scene('lens', [0, 0, 0])
    floating([BAR])
    run().holdCamera(false)
    run().holdCamera(true)
    watch(2)
    expect(stands(barsOnly)).toEqual(stands(cam))
  })

  it('a card along the left edge and the bars along the foot: a step is kept inside the part of the stage they leave free', () => {
    // Inside the inner four fifths of the whole view, where the camera used to stay: but its first shape lies under the card.
    const cam = scene('flat', [360, 0, 0])
    floating([CARD, BAR])
    expect(seen(cam.eye, ['a', 'b']).left).toBeLessThan(CARD.x + CARD.width)
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    expect(cam.moves).toBeGreaterThan(0)
    const at = seen(cam.eye, ['a', 'b'])
    // A pan, at the person's angle and zoom, until the box's centre is the middle of the free part.
    expect(Math.abs(at.x - MIDDLE.x)).toBeLessThan(2)
    expect(Math.abs(at.y - MIDDLE.y)).toBeLessThan(40)
    expect(cam.pose.zoom).toBe(1)
    expect(cam.percent).toBe(100)
    expect(offset(cam.pose)).toEqual([0, 1000, 0])
    expect(run().cameraHeld).toBe(true)
    // Inside its inner four fifths: clear of the card and of the bars.
    expect(at.left).toBeGreaterThanOrEqual(INNER.left - 1)
    expect(at.right).toBeLessThanOrEqual(INNER.right + 1)
    expect(at.top).toBeGreaterThanOrEqual(INNER.top - 1)
    expect(at.bottom).toBeLessThanOrEqual(INNER.bottom + 1)
    // It has arrived: nothing more until another beat begins.
    const arrived = cam.moves
    watch(1.5)
    expect(cam.moves).toBe(arrived)
    expect(playbackIsAnimating()).toBe(false)
    // The next step is brought to the same middle.
    run().stepForward()
    watch(1)
    expect(cam.moves).toBeGreaterThan(arrived)
    expect(Math.abs(seen(cam.eye, ['b', 'c']).x - MIDDLE.x)).toBeLessThan(2)
    expect(run().cameraHeld).toBe(true)
  })

  it('a step inside the inner four fifths of the free part: the camera stays', () => {
    const cam = scene('flat', [-66, 0, 0])
    floating([CARD, BAR])
    const at = seen(cam.eye, ['a', 'b'])
    expect(at.left).toBeGreaterThanOrEqual(INNER.left)
    expect(at.right).toBeLessThanOrEqual(INNER.right)
    run().holdCamera(true)
    run().stepForward()
    watch(1.5)
    expect(cam.moves).toBe(0)
    expect(run().cameraHeld).toBe(true)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('a step that fits four fifths of the whole view and not of the free part: the camera backs off just far enough for the part', () => {
    const cam = scene('flat', [120, 0, 0], 2.2)
    floating([CARD, BAR])
    const was = seen(cam.eye, ['a', 'b'])
    // In the middle of the whole view and inside its four fifths: the camera used to stay.
    expect(was.left).toBeGreaterThanOrEqual(WIDTH * 0.1)
    expect(was.right).toBeLessThanOrEqual(WIDTH * 0.9)
    expect(was.right - was.left).toBeGreaterThan(FREE.width * 0.8)
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    const at = seen(cam.eye, ['a', 'b'])
    expect(cam.pose.zoom).toBeLessThan(2.2)
    expect(cam.percent).toBeLessThan(100)
    // Just far enough: the box fills four fifths of the free part across, in its middle.
    expect(at.right - at.left).toBeLessThanOrEqual(FREE.width * 0.8 + 1)
    expect(at.right - at.left).toBeGreaterThan(FREE.width * 0.8 * 0.9)
    expect(Math.abs(at.x - MIDDLE.x)).toBeLessThan(2)
    expect(at.left).toBeGreaterThanOrEqual(INNER.left - 1)
    expect(at.right).toBeLessThanOrEqual(INNER.right + 1)
    // Still straight above: the camera has not turned.
    expect(offset(cam.pose)[0]).toBe(0)
    expect(offset(cam.pose)[2]).toBe(0)
    expect(run().cameraHeld).toBe(true)
  })

  it('through the lens, from an angle: the step is brought into the free part with the angle and the distance kept; from close by the camera backs off for the part', () => {
    const cam = scene('lens', [4000, 0, 2000])
    floating([CARD, BAR])
    const began = cam.percent
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    const at = seen(cam.eye, ['a', 'b'])
    expect(at.left).toBeGreaterThanOrEqual(INNER.left - 2)
    expect(at.right).toBeLessThanOrEqual(INNER.right + 2)
    expect(at.top).toBeGreaterThanOrEqual(INNER.top - 2)
    expect(at.bottom).toBeLessThanOrEqual(INNER.bottom + 2)
    expect(Math.abs(at.x - MIDDLE.x)).toBeLessThan(8)
    expect(Math.abs(at.y - MIDDLE.y)).toBeLessThan(40)
    const [x, y, z] = offset(cam.pose)
    expect(x).toBeCloseTo(0, 6)
    expect(y).toBeCloseTo(1000, 6)
    expect(z).toBeCloseTo(1000, 6)
    expect(cam.percent).toBeCloseTo(began, 6)
    expect(run().cameraHeld).toBe(true)

    // From close by the step does not fit the part: the camera backs off along its own line of sight.
    const near = scene('lens', [120, 0, 0], 8)
    const closeBy = near.percent
    run().holdCamera(false)
    run().holdCamera(true)
    run().stepBack()
    watch(0.1)
    run().stepForward()
    watch(1)
    const close = seen(near.eye, ['a', 'b'])
    expect(near.percent).toBeLessThan(closeBy)
    expect(close.right - close.left).toBeLessThanOrEqual(FREE.width * 0.8 + 2)
    expect(close.left).toBeGreaterThanOrEqual(INNER.left - 2)
    expect(close.right).toBeLessThanOrEqual(INNER.right + 2)
    expect(close.top).toBeGreaterThanOrEqual(INNER.top - 2)
    expect(close.bottom).toBeLessThanOrEqual(INNER.bottom + 2)
    expect(Math.max((close.right - close.left) / (FREE.width * 0.8), (close.bottom - close.top) / (FREE.height * 0.8))).toBeGreaterThan(0.7)
    const [bx, by, bz] = offset(near.pose)
    expect(bx).toBeCloseTo(0, 6)
    expect(by / bz).toBeCloseTo(1, 6)
    expect(run().cameraHeld).toBe(true)
  })

  it('in 3D without the lens: from an angle the step is brought to the middle of the free part, the zoom kept', () => {
    const cam = scene('parallel', [3000, 0, 900])
    floating([CARD, BAR])
    run().holdCamera(true)
    run().stepForward()
    watch(1)
    expect(cam.moves).toBeGreaterThan(0)
    const at = seen(cam.eye, ['a', 'b'])
    expect(Math.abs(at.x - MIDDLE.x)).toBeLessThan(2)
    expect(Math.abs(at.y - MIDDLE.y)).toBeLessThan(40)
    expect(at.left).toBeGreaterThanOrEqual(INNER.left - 1)
    expect(at.right).toBeLessThanOrEqual(INNER.right + 1)
    expect(at.top).toBeGreaterThanOrEqual(INNER.top - 1)
    expect(at.bottom).toBeLessThanOrEqual(INNER.bottom + 1)
    expect(cam.pose.zoom).toBe(1)
    const [x, y, z] = offset(cam.pose)
    expect(x).toBeCloseTo(0, 6)
    expect(y).toBeCloseTo(1000, 6)
    expect(z).toBeCloseTo(1000, 6)
    expect(run().cameraHeld).toBe(true)
  })

  it('a card that comes while a step is in hand moves nothing by itself; the next beat is planned against the part that is free then', () => {
    const cam = scene('flat', [360, 0, 0])
    run().holdCamera(true)
    run().stepForward()
    watch(1.5)
    // Inside the four fifths of the whole view: the camera stays.
    expect(cam.moves).toBe(0)
    // A wide card comes over the first shape (another view's card; the rig's own framing is the rig's business).
    const wide = { x: 12, y: 12, width: 420, height: 300 }
    floating([wide])
    expect(seen(cam.eye, ['a', 'b']).left).toBeLessThan(wide.x + wide.width)
    watch(1.5)
    expect(cam.moves).toBe(0)
    expect(run().cameraHeld).toBe(true)
    // The next step, in the middle of the whole view: against the part the card leaves free it is not inside the four fifths.
    const before = seen(cam.eye, ['b', 'c'])
    expect(before.left).toBeGreaterThanOrEqual(WIDTH * 0.1)
    expect(before.right).toBeLessThanOrEqual(WIDTH * 0.9)
    run().stepForward()
    watch(1)
    expect(cam.moves).toBeGreaterThan(0)
    const left = wide.x + wide.width
    expect(Math.abs(seen(cam.eye, ['b', 'c']).x - (left + (WIDTH - left) / 2))).toBeLessThan(2)
    expect(seen(cam.eye, ['b', 'c']).left).toBeGreaterThanOrEqual(left + (WIDTH - left) * 0.1 - 1)
    // The card goes: the step after is in the middle of the whole view again when it has to be fetched.
    floating([])
    cam.pose = { ...cam.pose }
    run().stepForward()
    watch(1)
    expect(run().cameraHeld).toBe(true)
    expect(Math.abs(seen(cam.eye, ['c', 'd']).x - WIDTH / 2)).toBeLessThan(2)
  })

  it('the flat view asked for with a card on the stage: the step is looked at again when the camera rests, against the free part', () => {
    const far = scene('lens', [4000, 0, 2000])
    floating([CARD, BAR])
    useUI.setState({ viewMode: '3d' })
    run().holdCamera(true)
    watch(0.1)
    run().stepForward()
    watch(0.2)
    const during = far.moves
    expect(during).toBeGreaterThan(0)
    // Key 2: the rig takes the camera, for as long as its change lasts.
    useUI.setState({ viewMode: '2d' })
    for (let i = 0; i < 20; i++) {
      far.pose = { ...far.pose, position: [far.pose.position[0], far.pose.position[1] + 15, far.pose.position[2] - 25] }
      far.percent += 1
      advancePlayback(FRAME, true)
      expect(far.moves).toBe(during)
    }
    expect(run().cameraHeld).toBe(true)
    // It has arrived straight above a place the step is not in view from.
    const flat = scene('flat', [3000, 0, 900])
    watch(2)
    expect(run().cameraHeld).toBe(true)
    expect(flat.moves).toBeGreaterThan(0)
    const at = seen(flat.eye, ['a', 'b'])
    expect(Math.abs(at.x - MIDDLE.x)).toBeLessThan(2)
    expect(at.left).toBeGreaterThanOrEqual(INNER.left - 1)
    expect(offset(flat.pose)).toEqual([0, 1000, 0])
  })

  /** Where the followed work is in the diagram: on the connector it is seen moving along. */
  function workPoint(): THREE.Vector3 {
    const moving = stagePicture()?.moving.find((item) => item.followed)
    const route = moving ? getRoutes(useDoc.getState().doc).get(moving.edgeId) : undefined
    if (!moving || !route) throw new Error('The followed work is not in the picture.')
    const point = route.pointAt(moving.t)
    return new THREE.Vector3(point.x, point.y, point.z)
  }

  /** Where the followed work is seen, in pixels of the view. */
  function workSeen(eye: THREE.Camera): { x: number; y: number } {
    const at = workPoint().project(eye)
    return { x: ((at.x + 1) / 2) * WIDTH, y: ((1 - at.y) / 2) * HEIGHT }
  }

  it('in time the followed piece of work is kept in the middle of the free part: flat, through the lens and in 3D without it', () => {
    const cam = scene('flat', [0, 0, 0])
    floating([CARD, BAR])
    run().setMotion('time')
    // A moment after the hop from the agent to CI: the work is seen on that connector.
    run().seek(101)
    run().follow(1)
    watch(3)
    expect(workPoint().x).toBeGreaterThan(240)
    expect(workPoint().x).toBeLessThan(480)
    expect(cam.moves).toBeGreaterThan(0)
    expect(Math.abs(workSeen(cam.eye).x - MIDDLE.x)).toBeLessThan(1)
    expect(Math.abs(workSeen(cam.eye).y - MIDDLE.y)).toBeLessThan(1)
    // The angle and the zoom are the person's.
    expect(cam.pose.position[0]).toBeCloseTo(cam.pose.target[0], 6)
    expect(cam.pose.position[1] - cam.pose.target[1]).toBeCloseTo(1000, 6)
    expect(cam.pose.position[2]).toBeCloseTo(cam.pose.target[2], 6)
    expect(cam.pose.zoom).toBe(1)
    expect(run().cameraHeld).toBe(true)
    // At rest there: the camera is handed nothing more.
    const rested = cam.moves
    watch(1)
    expect(cam.moves).toBe(rested)

    for (const kind of ['lens', 'parallel'] as const) {
      const tilted = scene(kind, [0, 0, 0])
      const began = tilted.percent
      run().holdCamera(false)
      run().holdCamera(true)
      watch(3)
      expect(tilted.moves).toBeGreaterThan(0)
      expect(Math.abs(workSeen(tilted.eye).x - MIDDLE.x)).toBeLessThan(1)
      expect(Math.abs(workSeen(tilted.eye).y - MIDDLE.y)).toBeLessThan(1)
      const [x, y, z] = offset(tilted.pose)
      expect(x).toBeCloseTo(0, 6)
      expect(y).toBeCloseTo(1000, 6)
      expect(z).toBeCloseTo(1000, 6)
      expect(tilted.percent).toBeCloseTo(began, 6)
      // The point the camera turns about is at the work's own height (to the half unit the camera rests within),
      // where the rig keeps it: nothing slides it from there.
      expect(Math.abs(tilted.pose.target[1] - workPoint().y)).toBeLessThan(0.5)
      expect(run().cameraHeld).toBe(true)
    }
  })

  it('a card that is a hair wider for the words it holds does not move the camera off the followed work; a card that grew does', () => {
    const cam = scene('flat', [0, 0, 0])
    floating([CARD, BAR])
    run().setMotion('time')
    run().seek(101)
    run().follow(1)
    watch(3)
    const rested = cam.moves
    expect(Math.abs(workSeen(cam.eye).x - MIDDLE.x)).toBeLessThan(1)
    // A digit more in the card, a scroll bar: 6 px. The drawing does not twitch with it (the rig's own 8 px).
    floating([{ ...CARD, width: CARD.width + 6 }, BAR])
    watch(1)
    expect(cam.moves).toBe(rested)
    // Another view's card, 60 px wider: the work goes to the middle of what that one leaves free.
    floating([{ ...CARD, width: CARD.width + 60 }, BAR])
    watch(3)
    expect(cam.moves).toBeGreaterThan(rested)
    expect(Math.abs(workSeen(cam.eye).x - (MIDDLE.x + 30))).toBeLessThan(1)
    expect(run().cameraHeld).toBe(true)
    // The card goes (the interface is hidden): the middle of the whole view, as ever.
    useUI.setState({ showUI: false })
    watch(3)
    expect(Math.abs(workSeen(cam.eye).x - WIDTH / 2)).toBeLessThan(1)
    expect(Math.abs(workSeen(cam.eye).y - HEIGHT / 2)).toBeLessThan(1)
    expect(run().cameraHeld).toBe(true)
  })

  /**
   * The camera as the rig has it when the person turns the wheel. The rig takes the zoom in hand and says so
   * (`noteWheelTurn`), and makes it in its own frame callback, which runs after the playback's
   * (scene/stage/CameraRig.tsx, scene/factory/RunDriver.tsx): until then the camera stands where it stood,
   * and a pose the rig is handed meanwhile ends the zoom (`sent` of scene/stage/Rig.ts).
   */
  function rigWithWheel(cam: ReturnType<typeof scene>) {
    const api = bridge.camera as CameraApi
    const setPose = api.setPose
    const rig = { inHand: 0, ended: 0, made: 0 }
    api.setPose = (pose, opts) => {
      if (rig.inHand !== 0) rig.ended++
      rig.inHand = 0
      return setPose(pose, opts)
    }
    return {
      rig,
      /** The person turns the wheel over the stage by a notch (or pinches). */
      wheel: (): void => {
        rig.inHand++
        noteWheelTurn()
      },
      /** One frame as the scene runs it: the playback first, then the rig, which makes the zoom it has in hand. */
      frame: (): void => {
        advancePlayback(FRAME, true)
        if (rig.inHand === 0) return
        cam.pose = { ...cam.pose, zoom: cam.pose.zoom * 1.2 ** rig.inHand }
        cam.percent *= 1.2 ** rig.inHand
        rig.made += rig.inHand
        rig.inHand = 0
      },
    }
  }

  it('a turn of the wheel while the camera goes after work that plays: the hold lets go before it hands the camera another pose, and the zoom is made', () => {
    const cam = scene('flat', [0, 0, 0])
    const { rig, wheel, frame } = rigWithWheel(cam)
    run().setMotion('time')
    run().seek(101)
    run().follow(1)
    // The camera is on its way to the work: it is handed a pose in every frame.
    for (let i = 0; i < 6; i++) frame()
    const moved = cam.moves
    expect(moved).toBe(6)
    expect(run().cameraHeld).toBe(true)
    wheel()
    frame()
    // The zoom was the person's: the hold is off at once, no pose ended the zoom, and the rig made it.
    expect(run().cameraHeld).toBe(false)
    expect(cam.moves).toBe(moved)
    expect(rig).toEqual({ inHand: 0, ended: 0, made: 1 })
    expect(cam.pose.zoom).toBeCloseTo(1.2, 9)
    // The camera is the person's from here on, and every further notch is made; the work stays in hand.
    wheel()
    for (let i = 0; i < 60; i++) frame()
    expect(cam.moves).toBe(moved)
    expect(rig).toEqual({ inHand: 0, ended: 0, made: 2 })
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: false })
    // Held again, the camera goes after the work again; the next notch lets go again.
    run().holdCamera(true)
    for (let i = 0; i < 6; i++) frame()
    expect(run().cameraHeld).toBe(true)
    const again = cam.moves
    expect(again).toBeGreaterThan(moved)
    wheel()
    frame()
    expect(run().cameraHeld).toBe(false)
    expect(cam.moves).toBe(again)
    expect(rig).toEqual({ inHand: 0, ended: 0, made: 3 })
  })

  it('a turn of the wheel in the middle of the move to a step: the hold lets go where the camera is, and the zoom is made', () => {
    const cam = scene('flat', [3000, 0, 900])
    const { rig, wheel, frame } = rigWithWheel(cam)
    run().holdCamera(true)
    run().stepForward()
    // A fifth of a second into the half second of the move: the camera is handed a pose in every frame.
    for (let i = 0; i < 12; i++) frame()
    const moved = cam.moves
    expect(moved).toBeGreaterThan(0)
    const stood = cam.pose.target[0]
    wheel()
    frame()
    expect(run().cameraHeld).toBe(false)
    expect(cam.moves).toBe(moved)
    expect(rig).toEqual({ inHand: 0, ended: 0, made: 1 })
    expect(cam.pose.target[0]).toBe(stood)
    expect(cam.pose.zoom).toBeCloseTo(1.2, 9)
    for (let i = 0; i < 60; i++) frame()
    expect(cam.moves).toBe(moved)
  })

  it('a wheel turned before the hold was asked for, or one that spins on while the camera comes to rest from before, is not the person taking the camera back', () => {
    const cam = scene('flat', [0, 0, 0])
    const { rig, wheel, frame } = rigWithWheel(cam)
    run().setMotion('time')
    run().seek(101)
    run().follow(1)
    for (let i = 0; i < 6; i++) frame()
    // The person lets go with the key, turns the wheel and asks for the hold again before the next frame: a
    // move made before they asked, and the hold wins, as over a zoom that is still easing out.
    run().holdCamera(false)
    frame()
    wheel()
    run().holdCamera(true)
    const before = cam.moves
    frame()
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toBe(before + 1)
    expect(rig).toEqual({ inHand: 0, ended: 1, made: 0 })
    // The same while the camera is held: the wheel, then the work asked for again in the same frame.
    wheel()
    run().follow(1)
    frame()
    expect(run().cameraHeld).toBe(true)
    expect(rig).toEqual({ inHand: 0, ended: 2, made: 0 })

    // In steps, with the step in view and nothing to hand the camera: a wheel that was spinning when the hold
    // was asked for spins on. Its zooms are taken as they come until a frame finds the camera at rest.
    const still = scene('flat', [360, 0, 0])
    const spun = rigWithWheel(still)
    run().setMotion('beats')
    run().holdCamera(false)
    spun.frame()
    spun.wheel()
    run().holdCamera(true)
    spun.frame()
    spun.wheel()
    spun.frame()
    spun.frame()
    expect(run().cameraHeld).toBe(true)
    expect(still.moves).toBe(0)
    expect(spun.rig).toEqual({ inHand: 0, ended: 0, made: 2 })
    // At rest: the next notch is the person's.
    spun.frame()
    spun.wheel()
    spun.frame()
    expect(run().cameraHeld).toBe(false)
    expect(spun.rig).toEqual({ inHand: 0, ended: 0, made: 3 })
  })

  /* ------------- the room ends above the caption that is told */

  describe('while a caption is told: the step and the names under it stand clear of the caption’s card', () => {
    /** How far the name of a lit shape stands out from its shape on a stage 1280 px wide (`litNameClear`). */
    const LIT_NAME = 15.5833
    /** The tallest caption on a stage 720 px high, three lines and a title: for an audience, and as usual. */
    const TALLEST = { audience: 134.58816, usual: 100.94112 }
    /** The look's card at the step "Asks a model", presenting at 1280 x 720: a title and two lines, 6% above the foot. */
    const LOOKS_CARD = { x: 371.5, y: 570.4, width: 537, height: 106.4 }
    /** Where the room of a step ends while someone presents there: the top of the tallest caption, less a lit name's step. */
    const ENDS = HEIGHT - HEIGHT * 0.06 - TALLEST.audience - LIT_NAME
    /** The view's own tenth at the top, where the room begins. */
    const BEGINS = HEIGHT * 0.1

    // The interface is on unless a case says otherwise: a case further up leaves it hidden.
    beforeEach(() => useUI.setState({ showUI: true }))
    afterEach(() => {
      setTextBoxes('caption', [])
      run().setCaption(null)
    })

    /** The first step, begun afresh with the camera at `target`, and where its two shapes then stand in the view. */
    function firstStepFrom(kind: 'flat' | 'lens', target: [number, number, number]) {
      const cam = scene(kind, target)
      run().holdCamera(false)
      run().holdCamera(true)
      run().stepBack()
      watch(0.1)
      run().stepForward()
      watch(1)
      return { cam, at: seen(cam.eye, ['a', 'b']) }
    }

    /** The same, seen flat at 100 per cent, with the step's box in the middle across and its lower edge at row `bottom`. */
    function firstStepEndingAt(bottom: number) {
      const { depth } = useDoc.getState().doc.nodes.a.size
      return firstStepFrom('flat', [120, 0, depth / 2 + HEIGHT / 2 - bottom])
    }

    it('the look’s own numbers, presenting at 1280 x 720: a step that ends at row 575.4 is lifted until it ends above the tallest caption by a lit name’s step', () => {
      useUI.setState({ presenting: true })
      // With no caption on the stage the camera stays: the step is inside the inner four fifths of the view.
      expect(firstStepEndingAt(575.4).cam.moves).toBe(0)
      // The look's card: its top at row 570.4, on the rows 560.6 to 575.4 of the name under the step's shape.
      setTextBoxes('caption', [LOOKS_CARD])
      const { cam, at } = firstStepEndingAt(575.4)
      expect(cam.moves).toBeGreaterThan(0)
      // A pan and no more: at the person's zoom and angle.
      expect(cam.pose.zoom).toBe(1)
      expect(cam.percent).toBe(100)
      expect(offset(cam.pose)).toEqual([0, 1000, 0])
      // Into the middle of the room that is left: from the view's tenth at the top to where the room ends.
      expect(at.x).toBeCloseTo(WIDTH / 2, 0)
      expect(at.y).toBeCloseTo((BEGINS + ENDS) / 2, 0)
      expect(at.bottom).toBeLessThanOrEqual(ENDS)
      // The name as it stands lit, 9.7 px lower (the look: rows 570.3 to 585.1), is whole above the look's card.
      expect(at.bottom + 9.7).toBeLessThan(LOOKS_CARD.y)
      expect(run().cameraHeld).toBe(true)
      // It has arrived: nothing more until another beat begins.
      const arrived = cam.moves
      watch(1.5)
      expect(cam.moves).toBe(arrived)
    })

    it('the hold’s tenth at the foot counts toward the caption’s room, the two are not added: a step that ends above the room stays', () => {
      useUI.setState({ presenting: true })
      setTextBoxes('caption', [LOOKS_CARD])
      // Row 520 is above where the room ends (526.6), and inside the tenth a view that ended there would keep free.
      expect(ENDS).toBeCloseTo(526.63, 1)
      expect(firstStepEndingAt(520).cam.moves).toBe(0)
      // A step that ends past it is fetched.
      expect(firstStepEndingAt(528).cam.moves).toBeGreaterThan(0)
    })

    it('with the interface on the caption stands where the scene drew it last, above the bars: the room ends above the tallest caption there', () => {
      // Story's card of words at 1280 x 720: a title and two lines, 12 px above the playback bar, which reaches 50 px up.
      setTextBoxes('caption', [{ x: 400, y: HEIGHT - 62 - 73.9, width: 480, height: 73.9 }])
      const ends = HEIGHT - 62 - TALLEST.usual - LIT_NAME
      expect(firstStepEndingAt(540).cam.moves).toBe(0)
      const { cam, at } = firstStepEndingAt(600)
      expect(cam.moves).toBeGreaterThan(0)
      expect(at.bottom).toBeLessThanOrEqual(ends)
      expect(at.y).toBeCloseTo((BEGINS + ends) / 2, 0)
      // A caption that says it is for an audience is a third larger, and so is its room.
      run().setCaption({ text: 'The agent asks a model.', size: 'large' })
      const large = firstStepEndingAt(540)
      expect(large.cam.moves).toBeGreaterThan(0)
      expect(large.at.bottom).toBeLessThanOrEqual(HEIGHT - 62 - TALLEST.audience - LIT_NAME)
    })

    it('before the scene has drawn a caption there is none to keep clear of: the hold is as it was', () => {
      run().setCaption({ title: 'Asks a model', text: 'The agent asks a model.' })
      expect(firstStepEndingAt(600).cam.moves).toBe(0)
      useUI.setState({ presenting: true })
      expect(firstStepEndingAt(600).cam.moves).toBe(0)
    })

    it('a step taller than the room that is left: the camera backs off just far enough, and no further', () => {
      // The second shape 400 units south of the first: the step is 400 units and a shape's depth tall.
      const tall = line()
      tall.nodes.b.position = { ...tall.nodes.b.position, x: 0, z: 400 }
      useDoc.getState().setDocument(tall)
      watch(1)
      const { depth } = tall.nodes.a.size
      /** Seen flat at 100 per cent, the step's top at row 100: inside the inner four fifths of the whole view. */
      const from: [number, number, number] = [0, 0, HEIGHT / 2 - 100 - depth / 2]
      useUI.setState({ presenting: true })
      expect(firstStepFrom('flat', from).cam.moves).toBe(0)
      setTextBoxes('caption', [LOOKS_CARD])
      const { cam, at } = firstStepFrom('flat', from)
      expect(cam.moves).toBeGreaterThan(0)
      // It fills the room from the view's tenth at the top to where the room ends.
      expect(at.top).toBeCloseTo(BEGINS, 0)
      expect(at.bottom).toBeCloseTo(ENDS, 0)
      expect(cam.pose.zoom).toBeCloseTo((ENDS - BEGINS) / (400 + depth), 3)
      expect(cam.percent).toBeCloseTo(((ENDS - BEGINS) / (400 + depth)) * 100, 1)
    })

    it('never takes more than half of the room: where the caption stands high the step matters more than its words', () => {
      // A card under the caption reaches high: it stands 460 px above the foot, and its room would end at row 143.
      setTextBoxes('caption', [{ x: 400, y: 200, width: 480, height: 60 }])
      // Half of the inner four fifths is kept: rows 72 to 360.
      expect(firstStepEndingAt(350).cam.moves).toBe(0)
      const { cam, at } = firstStepEndingAt(400)
      expect(cam.moves).toBeGreaterThan(0)
      expect(at.bottom).toBeLessThanOrEqual(HEIGHT / 2)
      expect(at.y).toBeCloseTo((BEGINS + HEIGHT / 2) / 2, 0)
    })

    it('through the lens, from an angle: the step is brought above the caption’s room with the angle and the distance kept', () => {
      useUI.setState({ presenting: true })
      // The step low in the view, inside its inner four fifths: with no caption the camera stays.
      const low: [number, number, number] = [120, 0, -420]
      const before = firstStepFrom('lens', low)
      expect(before.cam.moves).toBe(0)
      expect(before.at.bottom).toBeGreaterThan(ENDS)
      setTextBoxes('caption', [LOOKS_CARD])
      const { cam, at } = firstStepFrom('lens', low)
      expect(cam.moves).toBeGreaterThan(0)
      expect(at.bottom).toBeLessThanOrEqual(ENDS + 0.5)
      expect(Math.abs(at.x - WIDTH / 2)).toBeLessThan(2)
      // The same angle from as far off: a pan.
      const [x, y, z] = offset(cam.pose)
      expect(x).toBeCloseTo(0, 6)
      expect(y).toBeCloseTo(1000, 6)
      expect(z).toBeCloseTo(1000, 6)
      expect(cam.percent).toBeCloseTo(before.cam.percent, 6)
    })
  })
})

describe('whether the run itself moves', () => {
  it('is true while a step of the run glides and while the run plays, and false when the step has come to rest and the run is paused', () => {
    run().seekBeat(0)
    watch(3)
    expect(runIsMoving()).toBe(false)

    run().stepForward()
    expect(runIsMoving()).toBe(true)
    watch(3)
    expect(runIsMoving()).toBe(false)

    run().play()
    expect(runIsMoving()).toBe(true)
    run().pause()
    watch(3)
    expect(runIsMoving()).toBe(false)
  })

  it('is false while what is lit eases, though the scene keeps rendering for it', () => {
    run().seekBeat(-1)
    watch(0.5)
    run().setSpotlight({ nodes: ['a', 'b'], edges: ['ab'] })

    expect(playbackIsAnimating()).toBe(true)
    expect(runIsMoving()).toBe(false)
  })

  it('is false while the glow of a live event fades, with no run on the stage', () => {
    show('none')
    open('story')
    watch(0.5)
    liveStir({ node: 'b' })

    expect(run().run).toBeNull()
    expect(playbackIsAnimating()).toBe(true)
    expect(runIsMoving()).toBe(false)
  })

  it('is false in Basic, whatever the run does', () => {
    run().play()
    useUI.getState().setAppMode('basic')

    expect(runIsMoving()).toBe(false)
  })
})
