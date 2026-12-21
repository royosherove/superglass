import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** What the lens reads, when a row says so: the lenses are tested where they live. */
const lensFake = vi.hoisted(() => ({ reading: null as { lens: string } | null }))
vi.mock('./lenses', () => ({
  LENSES: [],
  readLens: (lens: string) => (lensFake.reading && lensFake.reading.lens === lens ? lensFake.reading : null),
  lensBadge: () => null,
  lensBadgeOn: () => null,
}))

import { DEFAULT_FACTORY_DOC } from '../model/factory'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { DIM_MOST, dimLevel } from './dim'
import { factoryDoc, scenario } from './engine/testkit'
import { useRun } from './runStore'
import { advancePlayback, connectorLook, hideRun, stagePicture, stationLook } from './stage'

/**
 * In front of a room, a run that goes in time (Simulate, Observe, Bottleneck) has no step to mark: with the
 * spotlight on, the shapes at work and the connectors that carry work stand whole and the rest steps back a
 * little, where no card, no spotlight of a view and no lens lights anything. Held here on a record the engine
 * makes of a made drawing, frame by frame of the playback's own clock.
 *
 * The drawing: one piece of work leaves the well at 0 s, the mill works on it for 40 s, then the kiln for 40 s,
 * then it goes to the shed; the yard stands apart. At 41 s the kiln works and the connector to it carries.
 */

const FRAME = 1 / 60
const SHAPES = ['well', 'mill', 'kiln', 'shed', 'yard']
const CONNECTORS = ['wm', 'mk', 'ks']
/** The share a shape at rest keeps in front of a room: the one number of the step back there. */
const REST = DIM_MOST
/** The largest change of a shape's emphasis between two frames of a sixtieth of a second, where a change is eased. */
const STEP = 0.04
const run = () => useRun.getState()
const emphasis = (id: string): number => stationLook(id).emphasis
/** A look that carries no mark: the field is absent, not 0. */
const unmarked = (look: object): boolean => !('lit' in look)

/** Frames as the scene draws them: the clock goes on, then the picture of the frame is asked for. */
function watch(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) {
    advancePlayback(FRAME, true)
    stagePicture()
  }
}

function drawing(): void {
  const doc = factoryDoc(
    [
      { id: 'well', role: 'source', by: 'system', makes: 'task' },
      { id: 'mill', by: 'agent', workers: 1, takes: 40 },
      { id: 'kiln', by: 'agent', workers: 1, takes: 40 },
      { id: 'shed', by: 'system' },
      { id: 'yard', by: 'system' },
    ],
    [
      { id: 'wm', from: 'well', to: 'mill' },
      { id: 'mk', from: 'mill', to: 'kiln' },
      { id: 'ks', from: 'kiln', to: 'shed' },
    ],
  )
  doc.factory = { scenarios: [scenario({ id: 's_made', name: 'Made', starts: [{ at: { node: 'well' }, when: 0, count: 1 }] })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  useDoc.getState().setDocument(doc)
  watch(0.5)
}

/** The made drawing on the stage with its run in time, at a moment, at rest. */
function inTime(time: number): void {
  drawing()
  useUI.getState().setFactoryView('simulate')
  run().setPart('load')
  run().setMotion('time')
  run().ensure()
  watch(0.5)
  run().seek(time)
  watch(0.3)
}

function present(on: boolean): void {
  useUI.setState({ presenting: on })
  watch(0.2 + FRAME)
}

/** Every frame of a change: the emphasis of a shape, read once a frame for as long as said. */
function frames(id: string, seconds: number): number[] {
  const read = [emphasis(id)]
  for (let i = 0; i < Math.round(seconds / FRAME); i++) {
    advancePlayback(FRAME, true)
    read.push(emphasis(id))
  }
  return read
}

/** Each number lies between the one before and the one the change goes to, and no step is larger than `STEP`. */
function expectEased(read: number[], from: number, to: number): void {
  expect(read[0]).toBe(from)
  expect(read[read.length - 1]).toBe(to)
  for (let i = 1; i < read.length; i++) {
    expect(Math.abs(read[i] - read[i - 1]), `frame ${i}`).toBeLessThanOrEqual(STEP)
    expect((read[i] - read[i - 1]) * Math.sign(to - from), `frame ${i}`).toBeGreaterThanOrEqual(0)
  }
  expect(read.some((value) => value > Math.min(from, to) && value < Math.max(from, to))).toBe(true)
}

beforeEach(() => {
  vi.useFakeTimers()
  lensFake.reading = null
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    scenarioId: null,
    toasts: [],
    lens: { build: 'none', story: 'none', simulate: 'none', observe: 'none', bottleneck: 'none', movie: 'none', phases: 'none' },
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    hoveredEdgeId: null,
    presenting: false,
    exporting: false,
    roomLight: true,
    shownNodeIds: null,
    shownBy: null,
    waits: true,
    waitCard: null,
  })
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: false, cameraHeld: false, lensGroups: null, spotlight: null, caption: null })
  run().follow(null)
})

afterEach(() => {
  hideRun(false)
  if (run().playing) run().pause()
  useUI.setState({ roomLight: true, presenting: false, exporting: false })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('in front of a room: someone presents a run that goes in time', () => {
  it('the shape at work and the connector that carries stand whole, with the ring of work and no mark; the rest steps back a little', () => {
    inTime(41)
    present(true)
    expect(stationLook('kiln')).toMatchObject({ emphasis: 1, working: { strength: 1 } })
    expect(connectorLook('mk')).toMatchObject({ emphasis: 1, glow: 1 })
    for (const id of SHAPES.filter((id) => id !== 'kiln')) expect(emphasis(id), id).toBe(REST)
    for (const id of CONNECTORS.filter((id) => id !== 'mk')) expect(connectorLook(id).emphasis, id).toBe(REST)
    for (const id of SHAPES) expect(unmarked(stationLook(id)), id).toBe(true)
    for (const id of CONNECTORS) expect(unmarked(connectorLook(id)), id).toBe(true)
  })

  it('with the spotlight off the whole drawing stands and nothing is marked, whatever a view lights', () => {
    inTime(41)
    useUI.setState({ roomLight: false })
    run().setSpotlight({ nodes: ['mill'], edges: ['wm'] })
    present(true)
    for (const id of SHAPES) expect(stationLook(id), id).toMatchObject({ emphasis: 1 })
    for (const id of CONNECTORS) expect(connectorLook(id).emphasis, id).toBe(1)
    for (const id of SHAPES) expect(unmarked(stationLook(id)), id).toBe(true)
    for (const id of CONNECTORS) expect(unmarked(connectorLook(id)), id).toBe(true)
  })

  it('with no shape at work nothing steps back: where only a connector carries, and with no run on the stage', () => {
    inTime(85)
    present(true)
    expect(connectorLook('ks').glow).toBe(1)
    for (const id of SHAPES) expect(emphasis(id), id).toBe(1)
    for (const id of CONNECTORS) expect(connectorLook(id).emphasis, id).toBe(1)
    drawing()
    expect(run().run).toBeNull()
    watch(0.2 + FRAME)
    for (const id of SHAPES) expect(emphasis(id), id).toBe(1)
  })

  it('a spotlight of a view, then a lens, is what stands out, marked, before the work: the order of what is lit is not changed', () => {
    inTime(41)
    present(true)
    run().setSpotlight({ nodes: ['mill'], edges: ['wm'] })
    watch(0.2 + FRAME)
    expect(stationLook('mill')).toMatchObject({ emphasis: 1, lit: 1 })
    expect(connectorLook('wm')).toMatchObject({ emphasis: 1, lit: 1 })
    // The shape at work keeps its ring of work and steps back with the rest.
    expect(stationLook('kiln')).toMatchObject({ emphasis: REST, working: { strength: 1 } })
    expect(unmarked(stationLook('kiln'))).toBe(true)
    lensFake.reading = { lens: 'memory', groups: [{ id: 'stores', name: 'Stores', color: '#7fd6e8', nodes: ['yard'], edges: [], count: 1 }], focus: true, says: [], found: [] } as { lens: string }
    useUI.getState().setLens('memory')
    watch(0.2 + FRAME)
    // The spotlight of the view lies over the lens.
    expect(stationLook('mill')).toMatchObject({ emphasis: 1, lit: 1 })
    expect(emphasis('yard')).toBe(REST)
    run().setSpotlight(null)
    watch(0.2 + FRAME)
    expect(stationLook('yard')).toMatchObject({ emphasis: 1, lit: 1 })
    expect(emphasis('kiln')).toBe(REST)
    expect(emphasis('mill')).toBe(REST)
    useUI.getState().setLens('none')
    watch(0.2 + FRAME)
    // With neither, the work speaks again.
    expect(emphasis('kiln')).toBe(1)
    expect(emphasis('yard')).toBe(REST)
    expect(unmarked(stationLook('yard'))).toBe(true)
  })

  describe('never in a jump', () => {
    it('the spotlight turned while a shape works: the rest comes and goes in a fifth of a second, the shape at work stands', () => {
      inTime(41)
      present(true)
      useUI.setState({ roomLight: false })
      expectEased(frames('mill', 0.2 + FRAME), REST, 1)
      useUI.setState({ roomLight: true })
      expectEased(frames('mill', 0.2 + FRAME), 1, REST)
      expect(emphasis('kiln')).toBe(1)
    })

    it('presenting begun and ended while a shape works', () => {
      inTime(41)
      useUI.setState({ presenting: true })
      expectEased(frames('mill', 0.2 + FRAME), 1, REST)
      useUI.setState({ presenting: false })
      expectEased(frames('mill', 0.2 + FRAME), REST, 1)
    })

    it('work that ends at a shape while the clock plays: the shape steps back evenly through the moment in which its ring fades', () => {
      inTime(39.5)
      present(true)
      expect(emphasis('mill')).toBe(1)
      expect(emphasis('kiln')).toBe(REST)
      run().play()
      const read = frames('mill', 1.2)
      // Its work ends 0.28 s into the watching.
      const first = read.findIndex((value) => value < 1)
      expect(first).toBeGreaterThan(0.25 / FRAME)
      expect(first).toBeLessThan(0.35 / FRAME)
      expectEased(read.slice(first - 1), 1, REST)
      // The ring after the work fades through 0.6 s, and the shape goes with it.
      const fading = read.filter((value) => value < 1 && value > REST).length
      expect(fading).toBeGreaterThanOrEqual(34)
      expect(fading).toBeLessThanOrEqual(36)
      // The shape that the work came to stands whole from the picture that shows it at work.
      expect(emphasis('kiln')).toBe(1)
    })

    it('with less motion asked for, the spotlight turned changes the rest in one frame', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      inTime(41)
      present(true)
      useUI.setState({ roomLight: false })
      expect(frames('mill', FRAME)).toEqual([REST, 1])
    })
  })

  describe('never', () => {
    it('in a picture that is taken, from its first frame: the drawing without a room', () => {
      inTime(41)
      present(true)
      expect(emphasis('mill')).toBe(REST)
      useUI.setState({ exporting: true })
      for (const id of SHAPES) expect(emphasis(id), id).toBe(1)
      useUI.setState({ exporting: false })
      run().setSpotlight({ nodes: ['mill'], edges: [] })
      watch(0.2 + FRAME)
      expect(stationLook('mill').lit).toBe(1)
      useUI.setState({ exporting: true })
      const { background, dimLevel: said } = useDoc.getState().doc.settings
      expect(emphasis('kiln')).toBe(dimLevel(background, said))
      for (const id of SHAPES) expect(unmarked(stationLook(id)), id).toBe(true)
    })

    it('outside presenting, and in Basic: every number is what it is without a room', () => {
      inTime(41)
      watch(0.2 + FRAME)
      for (const id of SHAPES) expect(emphasis(id), id).toBe(1)
      for (const id of CONNECTORS) expect(connectorLook(id).emphasis, id).toBe(1)
      useUI.setState({ appMode: 'basic', presenting: true })
      for (const id of SHAPES) expect(stationLook(id), id).toEqual({ pulse: 0, emphasis: 1, now: null, badge: null, tint: null, mark: null })
      for (const id of CONNECTORS) expect(connectorLook(id).emphasis, id).toBe(1)
    })
  })
})
