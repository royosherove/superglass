// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

// The flow reads its routes through the real router: straight ones stand in, so that this is about the flow alone.
vi.mock('../../geometry/routing', async (original) => {
  const { straightRoutes } = await import('../../sim/testkit')
  return { ...(await original<typeof import('../../geometry/routing')>()), getRoutes: straightRoutes }
})

import { advanceFlow, flowEngine, useSim } from '../../sim/simStore'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { setBreakpoints, useRunDebug } from '../../store/runDebug'
import { messageLife, useUI } from '../../store/uiStore'
import { flowAtStop } from './flowAtStop'
import { breakpointsSaidNow, installBreakStops } from './onStop'

/**
 * A breakpoint in Basic's data flow (the brief's rule 10), on the flow's own clock: a flow of three shapes,
 * `advanceFlow` called frame by frame as the scene calls it.
 *
 * Client → Route → Database, 240 units (one second at the default speed) a connector; a packet dwells a tenth
 * of a second in Route and is delivered at Database.
 */
function flowDoc() {
  return docOf(
    [
      { id: 'a', x: 0, label: 'Client', sim: { rate: 4 } },
      { id: 'b', x: 240, label: 'Route', sim: { delay: 0.1 } },
      { id: 'c', x: 480, label: 'Database' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )
}

const FRAME = 1 / 60
const doc = () => useDoc.getState().doc
const sim = () => useSim.getState()
const flowStopped = () => useRunDebug.getState().flowStopped
const clock = (): number => flowEngine.stats.time
const sentence = (): string | undefined => useUI.getState().toasts.map((toast) => toast.message).find((message) => /^Paused at /.test(message))
/** What is up of "a breakpoint will not pause the data flow". */
const warnings = (): string[] => useUI.getState().toasts.map((toast) => toast.message).filter((message) => /will not pause the data flow/.test(message))

/** Frames until the flow pauses by itself; answers how many it took, or fails when it never does. */
function playToStop(most = 60 * 10): number {
  let frames = 0
  while (sim().playing && frames < most) {
    advanceFlow(FRAME)
    frames++
  }
  expect(sim().playing, 'the flow paused by itself').toBe(false)
  return frames
}

beforeAll(() => installBreakStops())

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'basic', presenting: false, exporting: false, toasts: [] })
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, flowStopped: null })
  useDoc.getState().setDocument(flowDoc())
  sim().stop()
  // The frame driver at rest, as after a frame in which nothing moved.
  advanceFlow(FRAME)
})

afterEach(() => {
  sim().stop()
  vi.useRealTimers()
})

describe('a breakpoint in Basic’s data flow', () => {
  it('pauses the flow in the frame in which a packet arrives at the shape, and says so', () => {
    setBreakpoints(doc(), ['b'], true)
    sim().play()
    playToStop()
    // The step that carried the packet there is the last one played: the shape reads the clock as it stands.
    expect(flowEngine.arrivedAt('b')).toBe(clock())
    expect(flowStopped()).toEqual({ shape: 'b', time: clock() })
    expect(flowAtStop()).toBe(true)
    // The packet is in the shape: it dwells there.
    expect(flowEngine.dwelling().get('b')).toBe(1)
    expect(sentence()).toBe('Paused at Route: a packet arrived.')
  })

  it('never lets a frame pass an arrival: one frame earlier no packet had arrived there', () => {
    setBreakpoints(doc(), ['b'], true)
    sim().play()
    const frames = playToStop()
    const stoppedAt = clock()
    sim().stop()
    setBreakpoints(doc(), ['b'], false)
    advanceFlow(FRAME)
    sim().play()
    for (let frame = 0; frame < frames - 1; frame++) advanceFlow(FRAME)
    expect(flowEngine.arrivedAt('b')).toBeUndefined()
    advanceFlow(FRAME)
    expect(flowEngine.arrivedAt('b')).toBe(clock())
    expect(clock()).toBeCloseTo(stoppedAt, 9)
    // With no breakpoint the flow plays on.
    expect(sim().playing).toBe(true)
  })

  it('keeps the sentence for as long as the flow stands there, and takes it down when the flow goes on', () => {
    setBreakpoints(doc(), ['b'], true)
    sim().play()
    playToStop()
    const said = sentence() ?? ''
    vi.advanceTimersByTime(4 * messageLife(said))
    expect(sentence()).toBe(said)
    sim().play()
    expect(flowAtStop()).toBe(false)
    expect(sentence()).toBeUndefined()
    vi.advanceTimersByTime(60_000)
    expect(sentence()).toBeUndefined()
  })

  it('going on does not stop again for the packet that is there, and stops at the next packet that arrives', () => {
    setBreakpoints(doc(), ['b'], true)
    sim().play()
    playToStop()
    const first = clock()
    sim().play()
    advanceFlow(FRAME)
    expect(sim().playing).toBe(true)
    playToStop()
    expect(clock()).toBeGreaterThan(first)
    expect(flowStopped()).toEqual({ shape: 'b', time: clock() })
    expect(sentence()).toBe('Paused at Route: a packet arrived.')
  })

  it('pauses at the last shape of a flow too, where the packet is delivered and gone', () => {
    setBreakpoints(doc(), ['c'], true)
    sim().play()
    playToStop()
    expect(flowStopped()?.shape).toBe('c')
    expect(flowEngine.dwelling().get('c')).toBeUndefined()
    expect(sentence()).toBe('Paused at Database: a packet arrived.')
  })

  it('no longer stands at the stop once the flow is stopped and reset: the sentence goes', () => {
    setBreakpoints(doc(), ['b'], true)
    sim().play()
    playToStop()
    sim().stop()
    expect(flowAtStop()).toBe(false)
    expect(sentence()).toBeUndefined()
  })

  it('pauses before a room as anywhere: a prepared breakpoint holds while presenting', () => {
    setBreakpoints(doc(), ['b'], true)
    useUI.setState({ presenting: true })
    sim().play()
    playToStop()
    expect(flowStopped()?.shape).toBe('b')
    expect(sentence()).toBe('Paused at Route: a packet arrived.')
  })

  it('pauses for nothing while a picture or a film is made, and for nothing with none set', () => {
    sim().play()
    for (let frame = 0; frame < 60 * 3; frame++) advanceFlow(FRAME)
    expect(sim().playing).toBe(true)
    expect(flowStopped()).toBeNull()
    sim().stop()
    setBreakpoints(doc(), ['b'], true)
    useUI.setState({ exporting: true })
    sim().play()
    for (let frame = 0; frame < 60 * 3; frame++) advanceFlow(FRAME, true)
    expect(sim().playing).toBe(true)
    expect(flowStopped()).toBeNull()
  })

  it('says once, as the flow starts to play, that a breakpoint where the flow begins will not pause it: no packet arrives there', () => {
    setBreakpoints(doc(), ['a'], true)
    sim().play()
    expect(warnings()).toEqual(['A breakpoint on Client will not pause the data flow: no packet arrives there.'])
    for (let frame = 0; frame < 60 * 3; frame++) advanceFlow(FRAME)
    expect(sim().playing).toBe(true)
    // Said once for this drawing and these breakpoints: not again when it has gone and Play is pressed again.
    sim().pause()
    useUI.setState({ toasts: [] })
    sim().play()
    expect(warnings()).toEqual([])
  })

  it('says it of a shape of a diagram that is not open, and nothing of a breakpoint a packet arrives at', () => {
    setBreakpoints(doc(), ['b'], true)
    sim().play()
    expect(warnings()).toEqual([])
    sim().stop()
    // Inside Route is a diagram with one shape, which has a breakpoint; the flow plays the main diagram.
    const inner = docOf([{ id: 'deep', x: 0, label: 'Parser' }])
    useDoc.getState().apply((drawing) => {
      drawing.nodes.b.explodesTo = 'in'
      drawing.diagrams = { in: { id: 'in', name: 'Inside Route', nodes: inner.nodes, edges: {}, layers: inner.layers, groundLayerId: inner.groundLayerId, views: [] } }
    })
    setBreakpoints({ ...doc(), nodes: inner.nodes, openDiagramId: 'in' }, ['deep'], true)
    sim().play()
    expect(warnings()).toEqual(['A breakpoint on Parser will not pause the data flow: it is in a diagram that is not open.'])
  })

  it('hears the flow only while a breakpoint is kept: with none set it has no listener of the breakpoints', () => {
    const heard = vi.spyOn(useSim, 'subscribe')
    setBreakpoints(doc(), ['a'], true)
    setBreakpoints(doc(), ['b'], true)
    expect(heard).toHaveBeenCalledTimes(1)
    setBreakpoints(doc(), ['a', 'b'], false)
    sim().play()
    expect(warnings()).toEqual([])
    heard.mockRestore()
  })

  it('says a shape with no name so, and a name of two lines on one', () => {
    useDoc.getState().updateNode('b', { label: '' })
    setBreakpoints(doc(), ['b'], true)
    sim().play()
    playToStop()
    expect(sentence()).toBe('Paused at a shape with no name: a packet arrived.')
    useDoc.getState().updateNode('c', { label: 'Orders\ndatabase' })
    setBreakpoints(doc(), ['b'], false)
    setBreakpoints(doc(), ['c'], true)
    sim().play()
    playToStop()
    expect(sentence()).toBe('Paused at Orders database: a packet arrived.')
  })

  it('names the shape as the stage draws it: by the name of the phase in hand, and by the other name once another phase is', () => {
    const phase = (id: string | null): void => useUI.getState().holdPhase(id === null ? null : { phase: id, shapes: ['a', 'b', 'c'], gone: [] })
    onTestFinished(() => phase(null))
    useDoc.getState().apply((drawing) => {
      drawing.phases = [{ id: 'p1', name: 'First' }, { id: 'p2', name: 'Later' }]
      drawing.nodes.a.later = [{ from: 'p2', label: 'Phone' }]
      drawing.nodes.b.later = [{ from: 'p2', label: 'Way in' }]
    })
    phase('p2')
    setBreakpoints(doc(), ['a', 'b'], true)
    sim().play()
    expect(warnings()).toEqual(['A breakpoint on Phone will not pause the data flow: no packet arrives there.'])
    playToStop()
    expect(sentence()).toBe('Paused at Way in: a packet arrived.')
    expect(breakpointsSaidNow(false).stop?.words).toBe('Paused at Route: a packet arrived.')
    phase('p1')
    expect(sentence()).toBe('Paused at Route: a packet arrived.')
    phase('p2')
    expect(sentence()).toBe('Paused at Way in: a packet arrived.')
  })
})
