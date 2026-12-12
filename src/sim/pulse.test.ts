import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return { getRoutes: straightRoutes }
})

// The run's side of the two functions is the factory runtime's to test (factory/stage.test.ts). Here it is
// stood in for, so that what is asked of it, and when, can be seen.
const stage = vi.hoisted(() => ({
  pulses: new Map<string, number>(),
  animating: false,
  asked: [] as string[],
}))
vi.mock('../factory/stage', () => ({
  stationLook: (id: string) => {
    stage.asked.push(id)
    return { pulse: stage.pulses.get(id) ?? 0, emphasis: 1, now: null, badge: null }
  },
  playbackIsAnimating: () => stage.animating,
}))

import { useRun } from '../factory/runStore'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { flowIsAnimating, nodePulse, somethingPlays, speedInUse } from './pulse'
import { advanceFlow, flowEngine, useSim } from './simStore'
import { docOf } from './testkit'

/**
 * The two functions the scene asks every frame (docs/design/ai-factory-core.md, 5.2): a shape's pulse, and
 * whether anything is moving. Each interface answers from its own source.
 */

const FRAME = 1 / 60

function frames(seconds: number): void {
  const n = Math.round(seconds / FRAME)
  for (let i = 0; i < n; i++) advanceFlow(FRAME)
}

/** Lets the data flow run until a packet has just reached Route, so that it is flashing. */
function untilRouteFlashes(): number {
  useSim.getState().play()
  frames(1.05)
  const pulse = flowEngine.pulse('b')
  expect(pulse).toBeGreaterThan(0)
  return pulse
}

beforeEach(() => {
  stage.pulses.clear()
  stage.animating = false
  useUI.getState().setAppMode('basic')
  useDoc.getState().setDocument(
    docOf(
      [
        { id: 'a', x: 0, label: 'Client', sim: { rate: 4 } },
        { id: 'b', x: 240, label: 'Route', sim: { delay: 0.1 } },
        { id: 'c', x: 480, label: 'Database' },
      ],
      [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'bc', source: 'b', target: 'c' },
      ],
    ),
  )
  useSim.getState().stop()
  advanceFlow(FRAME)
  stage.asked.length = 0
})

describe('nodePulse', () => {
  it('is the data flow’s own pulse in Basic, whatever the run says', () => {
    const pulse = untilRouteFlashes()
    stage.pulses.set('b', 0.25)
    stage.pulses.set('c', 0.9)
    expect(nodePulse('b')).toBe(pulse)
    expect(nodePulse('c')).toBe(0)
    // The run is not even asked.
    expect(stage.asked).toEqual([])
  })

  it('is the pulse of the run on the stage in AI factory, whatever the data flow holds', () => {
    const pulse = untilRouteFlashes()
    useUI.getState().setAppMode('factory')
    stage.pulses.set('c', 0.9)
    expect(nodePulse('c')).toBe(0.9)
    // Route was flashing with a packet when Basic was left: that pulse is kept, and is not what shows now.
    expect(flowEngine.pulse('b')).toBe(pulse)
    expect(nodePulse('b')).toBe(0)
    expect(stage.asked).toEqual(['c', 'b'])
  })
})

describe('flowIsAnimating', () => {
  it('is the data flow’s in Basic: playing, a packet on its own way, a pulse fading', () => {
    expect(flowIsAnimating()).toBe(false)
    useSim.getState().play()
    expect(flowIsAnimating()).toBe(true)
    frames(1.05)
    useSim.getState().pause()
    // Paused with packets frozen on the connectors: only the pulse of the shape just reached is still fading.
    expect(flowEngine.packets.length).toBeGreaterThan(0)
    expect(flowIsAnimating()).toBe(true)
    frames(0.6)
    expect(flowIsAnimating()).toBe(false)
    useSim.getState().burst()
    expect(flowIsAnimating()).toBe(true)
  })

  it('is the playback’s in AI factory', () => {
    useUI.getState().setAppMode('factory')
    expect(flowIsAnimating()).toBe(false)
    stage.animating = true
    expect(flowIsAnimating()).toBe(true)
    stage.animating = false
    expect(flowIsAnimating()).toBe(false)
  })

  it('never keeps the scene drawing for the data flow in AI factory', () => {
    untilRouteFlashes()
    useSim.getState().pause()
    useSim.getState().burst()
    expect(flowIsAnimating()).toBe(true)
    useUI.getState().setAppMode('factory')
    // A pulse mid-fade and a packet that travels on its own: both wait, unstepped, for Basic.
    expect(flowEngine.active).toBe(true)
    expect(flowIsAnimating()).toBe(false)
    // Not even when something sets the flow playing behind the interface's back.
    useSim.setState({ playing: true })
    expect(flowIsAnimating()).toBe(false)
    useSim.setState({ playing: false })
  })

  it('is true whenever the playback says so', () => {
    // The playback answers false by itself while Basic is up; should it ever say true, the scene draws.
    stage.animating = true
    expect(flowIsAnimating()).toBe(true)
  })
})

describe('somethingPlays', () => {
  it('is the data flow’s in Basic: true from Play to Pause, and not for a packet that moves on its own', () => {
    expect(somethingPlays()).toBe(false)
    useSim.getState().play()
    expect(somethingPlays()).toBe(true)
    frames(1.05)
    useSim.getState().pause()
    expect(somethingPlays()).toBe(false)
    // A burst sent while paused travels on its own: the scene keeps drawing, and the flow does not play.
    useSim.getState().burst()
    expect(flowIsAnimating()).toBe(true)
    expect(somethingPlays()).toBe(false)
    // Whatever a run says behind Basic's back.
    useRun.setState({ playing: true })
    expect(somethingPlays()).toBe(false)
    useRun.setState({ playing: false })
  })

  it('is the run’s in AI factory, whatever the data flow says', () => {
    useUI.getState().setAppMode('factory')
    expect(somethingPlays()).toBe(false)
    useSim.setState({ playing: true })
    expect(somethingPlays()).toBe(false)
    useSim.setState({ playing: false })
    useRun.setState({ playing: true })
    expect(somethingPlays()).toBe(true)
    // A step that glides or a pulse that fades while the run is paused keeps the scene drawing, and nothing plays.
    useRun.setState({ playing: false })
    stage.animating = true
    expect(flowIsAnimating()).toBe(true)
    expect(somethingPlays()).toBe(false)
  })
})

describe('speedInUse', () => {
  it('is the speed the diagram keeps for its data flow in Basic, and the run’s in AI factory', () => {
    const { doc } = useDoc.getState()
    useDoc.getState().setDocument({ ...doc, settings: { ...doc.settings, sim: { ...doc.settings.sim, speed: 2 } } })
    const run = useRun.getState().speed
    useRun.setState({ speed: 8 })
    expect(speedInUse()).toBe(2)
    useUI.getState().setAppMode('factory')
    expect(speedInUse()).toBe(8)
    useRun.setState({ speed: run })
  })
})
