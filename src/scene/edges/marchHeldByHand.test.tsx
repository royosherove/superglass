// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeStyle } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { motionIsHeld, switchMotionHeld, useMotionHeld } from '../../store/motionHeld'
import { useUI } from '../../store/uiStore'
import { TURN_RESTS_MS } from '../miniature/measures'
import { MARCH_SLOW_FRAME_MS, MARCH_TRY_MS, marchedMs, marchStands, marchStepsTaken } from './march'
import { MarchDriver } from './MarchDriver'
import { madeStage, madeSteps } from './marchTestkit'
import type { MadeStage } from './marchTestkit'

/**
 * What the switch of the page that holds what moves (../../store/motionHeld.ts) does to the march: held, no
 * frame is asked, no timer runs and the sum stands; started again, the lines move on from where they stood,
 * unless another reason of the moment holds them. Every row by counts, on a clock and timers of its own.
 */

const SLOW = MARCH_SLOW_FRAME_MS + 1
const FEW = { edges: { hose: {} } }
const said = () => marchStands('demand', FEW)

/** A pump, a tank and the hose between them, its style as `given` changes it; the drawing is named so that two differ. */
function plant(name: string, given: Partial<EdgeStyle>): ArchDocument {
  const doc = createDocument(name)
  const layer = doc.layers[0].id
  doc.nodes.pump = createNode({ id: 'pump', x: 0, z: 0, layerId: layer })
  doc.nodes.tank = createNode({ id: 'tank', x: 500, z: 0, layerId: layer })
  const hose = createEdge({ id: 'hose', source: 'pump', target: 'tank' })
  doc.edges.hose = { ...hose, style: { ...hose.style, ...given } }
  return doc
}

const TRAVELS = { dash: 'dashed', animate: 'march' } as const
const BREATHES = { dash: 'solid', glow: 0.7, animate: 'pulse' } as const

beforeEach(() => {
  useUI.setState({ appMode: 'basic', exporting: false })
})

afterEach(() => {
  useMotionHeld.setState({ held: false })
  useSim.setState({ playing: false })
  useUI.setState({ appMode: 'factory' })
})

describe('the driver on the stage while the person holds what moves', () => {
  let stage: MadeStage
  let timers: Map<number, () => void>
  let clock: number

  /** The drawing is open and the driver mounted on a stage whose frames are asked for. */
  function open(doc: ArchDocument): void {
    act(() => useDoc.getState().setDocument(doc))
    stage = madeStage('demand')
    stage.draw(<MarchDriver />)
  }

  /** One frame of the stage, forty milliseconds after the one before, and then the time of the timer it set, if it set one. */
  function turn(): void {
    clock += 40
    stage.frame()
    for (const [timer, run] of [...timers]) {
      timers.delete(timer)
      run()
    }
  }

  beforeEach(() => {
    timers = new Map()
    clock = 1000
    let made = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    vi.spyOn(window, 'setTimeout').mockImplementation(((run: () => void) => {
      timers.set(++made, run)
      return made
    }) as unknown as typeof window.setTimeout)
    vi.spyOn(window, 'clearTimeout').mockImplementation((timer) => void timers.delete(timer as number))
  })

  afterEach(() => {
    stage.end()
    vi.restoreAllMocks()
  })

  it.each([
    ['a dashed line that travels', TRAVELS],
    ['a glowing line that pulses', BREATHES],
  ])('asks a frame a step for %s on a page whose switch was never turned', (_, style) => {
    open(plant('Pump house', style))
    expect([motionIsHeld(), stage.asked()]).toEqual([false, 1])
    const before = marchedMs()
    for (let step = 1; step <= 10; step++) {
      turn()
      expect(stage.asked()).toBe(1 + step)
    }
    expect(marchedMs() - before).toBe(9 * 40)
  })

  it('asks no frame and leaves no timer over a hundred turns, and the sum stands', () => {
    open(plant('Pump house', TRAVELS))
    turn()
    turn()
    act(() => void switchMotionHeld())
    const [asked, sum, taken] = [stage.asked(), marchedMs(), marchStepsTaken()]
    for (let step = 0; step < 100; step++) turn()
    expect([stage.asked(), timers.size, marchedMs(), marchStepsTaken()]).toEqual([asked, 0, sum, taken])
  })

  it('asks one frame at once when the person starts them, and the sum goes on from where it stood', () => {
    open(plant('Pump house', TRAVELS))
    turn()
    turn()
    act(() => void switchMotionHeld())
    for (let step = 0; step < 5; step++) turn()
    const [asked, sum] = [stage.asked(), marchedMs()]
    // Ten minutes later the person presses a key and starts them.
    clock += 600_000
    act(() => {
      window.dispatchEvent(new Event('keydown'))
      switchMotionHeld()
    })
    expect([stage.asked(), marchedMs()]).toEqual([asked + 1, sum])
    turn()
    expect(marchedMs()).toBe(sum)
    turn()
    expect(marchedMs()).toBe(sum + 40)
  })

  it('stays held when another drawing stands in place of the one that stood', () => {
    open(plant('Pump house', TRAVELS))
    turn()
    act(() => void switchMotionHeld())
    turn()
    const [asked, sum] = [stage.asked(), marchedMs()]
    act(() => useDoc.getState().setDocument(plant('Boiler room', TRAVELS)))
    for (let step = 0; step < 20; step++) turn()
    expect([motionIsHeld(), said(), stage.asked(), timers.size, marchedMs()]).toEqual([true, 'held', asked, 0, sum])
  })

  it('leaves the drawing the same object, with the same text and the same steps of Undo', () => {
    open(plant('Pump house', TRAVELS))
    const drawing = useDoc.getState().doc
    const [text, steps] = [serializeDocument(drawing), useDoc.getState().past.length]
    for (let press = 0; press < 2; press++) {
      act(() => void switchMotionHeld())
      turn()
      expect(useDoc.getState().doc).toBe(drawing)
      expect([serializeDocument(useDoc.getState().doc), useDoc.getState().past.length]).toEqual([text, steps])
    }
  })
})

describe('the steps of the march under the switch of the person', () => {
  /** Steps that move as the reasons of the moment say, told of each turn of the switch as the driver tells them. */
  function steps(says: Parameters<typeof madeSteps>[0] = {}) {
    const kit = madeSteps(says)
    Object.defineProperty(kit.stage, 'moves', { get: () => said() === null })
    kit.steps.heard()
    kit.steps.touched()
    const touched = kit.stage.at
    /** The person stops what moves and starts it again. */
    const stopAndStart = () => {
      for (let press = 0; press < 2; press++) {
        switchMotionHeld()
        kit.steps.heard()
      }
    }
    return { ...kit, touched, stopAndStart }
  }

  it('says its reason behind less motion and a picture, whatever the switch', () => {
    switchMotionHeld()
    expect([said(), marchStands('never', FEW)]).toEqual(['held', 'picture'])
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    try {
      expect(said()).toBe('less motion')
    } finally {
      vi.unstubAllGlobals()
    }
    switchMotionHeld()
    expect(said()).toBeNull()
  })

  it('asks nothing at the start while Play plays, and one frame when Play stops', () => {
    const kit = steps()
    kit.frame()
    useSim.setState({ playing: true })
    kit.steps.heard()
    kit.due()
    const asked = kit.stage.asked
    kit.stopAndStart()
    expect([kit.stage.asked, said()]).toEqual([asked, 'plays'])
    useSim.setState({ playing: false })
    kit.steps.heard()
    expect([kit.stage.asked, said()]).toEqual([asked + 1, null])
  })

  it('asks nothing at the start while the lines rest, and one frame at the next touch', () => {
    const kit = steps()
    kit.frame()
    kit.due(kit.touched + TURN_RESTS_MS)
    const asked = kit.stage.asked
    expect(said()).toBe('resting')
    kit.stopAndStart()
    expect([kit.stage.asked, said(), kit.stage.timers.size]).toEqual([asked, 'resting', 0])
    kit.steps.touched()
    expect([kit.stage.asked, said()]).toEqual([asked + 1, null])
  })

  it('asks nothing at the start while the lines stand as slow, and one frame when their wait runs out', () => {
    const kit = steps({ presents: () => true })
    kit.frame(SLOW)
    kit.due()
    kit.frame(SLOW)
    const [asked, made] = [kit.stage.asked, kit.stage.made]
    expect(said()).toBe('slow')
    kit.stopAndStart()
    expect([kit.stage.asked, kit.stage.made, said(), kit.stage.timers.size]).toEqual([asked, made, 'slow', 1])
    expect(kit.due()).toBe(MARCH_TRY_MS)
    expect([kit.stage.asked, said()]).toEqual([asked + 1, null])
  })

  it('asks nothing when the wait of slow lines runs out while they are held, and one frame at the start', () => {
    const kit = steps({ presents: () => true })
    kit.frame(SLOW)
    kit.due()
    kit.frame(SLOW)
    switchMotionHeld()
    kit.steps.heard()
    const asked = kit.stage.asked
    kit.due()
    expect([kit.stage.asked, said(), kit.stage.timers.size]).toEqual([asked, 'held', 0])
    switchMotionHeld()
    kit.steps.heard()
    expect([kit.stage.asked, said()]).toEqual([asked + 1, null])
  })

  it('is left as it was by a picture that is made meanwhile: thirty frames stepped by hand ask nothing and take no step', () => {
    const kit = steps()
    kit.frame()
    switchMotionHeld()
    kit.steps.heard()
    kit.due()
    const before = [kit.stage.asked, kit.stage.made, marchStepsTaken(), marchedMs()]
    for (let shot = 0; shot < 30; shot++) {
      kit.stage.at += 4000
      kit.frame(SLOW * 10)
    }
    kit.steps.heard()
    expect([kit.stage.asked, kit.stage.made, marchStepsTaken(), marchedMs()]).toEqual(before)
    expect([motionIsHeld(), said(), marchStands('never', FEW)]).toEqual([true, 'held', 'picture'])
    switchMotionHeld()
    kit.steps.heard()
    expect([kit.stage.asked, said()]).toEqual([before[0] + 1, null])
  })
})
