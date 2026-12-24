// @vitest-environment jsdom
import { useFrame } from '@react-three/fiber'
import { act } from 'react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { viewDrawn } from '../interaction/viewAtHand'
import { TURN_RESTS_MS } from '../miniature/measures'
import { MARCH_SLOW_FRAME_MS, MARCH_TRY_MS, marchedMs, marchStands, marchStepsTaken } from './march'
import { MarchDriver } from './MarchDriver'
import { madeStage } from './marchTestkit'
import type { MadeStage } from './marchTestkit'

/**
 * The driver of the march and the person at the page: what it hears on the window, which steps it hands on as
 * counted, and that a drawing in place of another begins anew. The clock and the timer are the row's own.
 */

const SLOW = MARCH_SLOW_FRAME_MS + 1
const TOUCHES = ['keydown', 'pointerdown', 'pointermove', 'wheel']

/** A kiln, a rack and the belt between them; the belt is dashed and says the word unless `still`. */
function yard(id: string, still = false): ArchDocument {
  const doc = createDocument('yard')
  doc.id = id
  const layer = doc.layers[0].id
  doc.nodes.kiln = createNode({ id: 'kiln', x: 0, z: 0, layerId: layer })
  doc.nodes.rack = createNode({ id: 'rack', x: 500, z: 0, layerId: layer })
  const belt = createEdge({ id: 'belt', source: 'kiln', target: 'rack' })
  doc.edges.belt = { ...belt, style: { ...belt.style, dash: 'dashed', ...(still ? {} : { animate: 'march' }) } }
  return doc
}

describe('the driver and the person at the page', () => {
  let stage: MadeStage
  let timers: Map<number, { run: () => void; ms: number }>
  /** The clock that the driver reads, and what each frame of the stage takes of it. */
  const clock = { at: 0, takes: 0 }

  function Takes() {
    useFrame(() => {
      clock.at += clock.takes
    })
    return null
  }

  function open(doc: ArchDocument, scene: ReactNode = <MarchDriver />): void {
    act(() => useDoc.getState().setDocument(doc))
    stage = madeStage('demand')
    stage.draw(scene)
  }

  /** The time of the one timer comes: how long it was set for. */
  function due(): number {
    expect(timers.size).toBe(1)
    const [[timer, { run, ms }]] = [...timers]
    timers.delete(timer)
    act(run)
    return ms
  }

  const said = () => marchStands(stage.state().frameloop, useDoc.getState().doc)

  beforeEach(() => {
    useUI.setState({ appMode: 'basic', exporting: false, presenting: false })
    clock.at = 7000
    clock.takes = 0
    timers = new Map()
    let made = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock.at)
    vi.spyOn(window, 'setTimeout').mockImplementation(((run: () => void, ms: number) => {
      timers.set(++made, { run, ms })
      return made
    }) as unknown as typeof window.setTimeout)
    vi.spyOn(window, 'clearTimeout').mockImplementation((timer) => void timers.delete(timer as number))
  })

  afterEach(() => {
    stage.end()
    vi.restoreAllMocks()
    viewDrawn(false)
    useUI.setState({ appMode: 'factory', presenting: false })
  })

  it('adds no listener to the window or the document, asks no frame and runs no timer where no connector says the word', () => {
    act(() => useDoc.getState().setDocument(yard('y1', true)))
    stage = madeStage('demand')
    const added = [vi.spyOn(window, 'addEventListener'), vi.spyOn(document, 'addEventListener')]
    stage.draw(<MarchDriver />)
    for (let turn = 0; turn < 20; turn++) stage.frame()
    expect([added[0].mock.calls.length, added[1].mock.calls.length, stage.asked(), timers.size]).toEqual([0, 0, 0, 0])
  })

  it('hears a key, a press, a move and a turn of the wheel on the window while a line says the word, and leaves no listener and no timer when it goes', () => {
    act(() => useDoc.getState().setDocument(yard('y1')))
    stage = madeStage('demand')
    const added = vi.spyOn(window, 'addEventListener')
    const taken = vi.spyOn(window, 'removeEventListener')
    stage.draw(<MarchDriver />)
    expect(added.mock.calls.map(([kind]) => kind).sort()).toEqual(TOUCHES)
    for (const [, , how] of added.mock.calls) expect(how).toEqual({ capture: true, passive: true })
    stage.frame()
    expect([taken.mock.calls.length, timers.size]).toEqual([0, 1])
    act(() => useDoc.getState().setDocument(yard('y1', true)))
    expect(taken.mock.calls.map(([kind, hears, how]) => [kind, hears, how]).sort()).toEqual(added.mock.calls.map(([kind, hears, how]) => [kind, hears, how]).sort())
    expect(timers.size).toBe(0)
  })

  it.each(TOUCHES)('rests a minute after the driver came, and moves on at a %s with one frame asked and the sum where it was', (kind) => {
    open(yard('y1'))
    stage.frame()
    clock.at += TURN_RESTS_MS
    due()
    const [asked, sum] = [stage.asked(), marchedMs()]
    for (let turn = 0; turn < 100; turn++) {
      clock.at += 1000
      stage.frame()
    }
    expect([said(), stage.asked(), timers.size, marchedMs()]).toEqual(['resting', asked, 0, sum])
    act(() => void window.dispatchEvent(new Event(kind)))
    expect([said(), stage.asked(), timers.size, marchedMs()]).toEqual([null, asked + 1, 0, sum])
    // A thousand more while the lines move: no frame beyond the paced steps and no timer.
    stage.frame()
    const set = vi.mocked(window.setTimeout).mock.calls.length
    for (let touch = 0; touch < 1000; touch++) window.dispatchEvent(new Event(kind))
    expect([stage.asked(), timers.size, vi.mocked(window.setTimeout).mock.calls.length]).toEqual([asked + 1, 1, set])
  })

  it('does not rest while the stage is presented, moves on where presenting begins at rest, and rests a minute after it ended', () => {
    open(yard('y1'))
    act(() => useUI.setState({ presenting: true }))
    stage.frame()
    clock.at += 10 * TURN_RESTS_MS
    const asked = stage.asked()
    due()
    expect([said(), stage.asked()]).toEqual([null, asked + 1])
    act(() => useUI.setState({ presenting: false }))
    stage.frame()
    clock.at += TURN_RESTS_MS - 1
    due()
    expect([said(), stage.asked()]).toEqual([null, asked + 2])
    stage.frame()
    clock.at += 1
    due()
    expect([said(), stage.asked(), timers.size]).toEqual(['resting', asked + 2, 0])
    act(() => useUI.setState({ presenting: true }))
    expect([said(), stage.asked()]).toEqual([null, asked + 3])
  })

  /** What makes the frame of a step heavy with work of its own, laid before the step. */
  const HEAVY: Record<string, () => void> = {
    'the drawing changed': () => act(() => useDoc.getState().setDocument({ ...useDoc.getState().doc })),
    'the view moved': () => {
      const { camera } = stage.state()
      camera.position.x += 3
      camera.updateMatrixWorld()
    },
    'the person zoomed': () => viewDrawn(true),
  }

  it.each(Object.keys(HEAVY))('moves at every one of fifty slow steps before which %s, and stands at the second slow step after', (name) => {
    open(
      yard('y1'),
      <>
        <MarchDriver />
        <Takes />
      </>,
    )
    clock.takes = SLOW
    for (let step = 0; step < 50; step++) {
      HEAVY[name]()
      stage.frame()
      expect(due()).toBeLessThan(MARCH_TRY_MS)
    }
    viewDrawn(false)
    expect(said()).toBeNull()
    stage.frame()
    due()
    stage.frame()
    expect([said(), timers.size, [...timers.values()][0].ms]).toEqual(['slow', 1, MARCH_TRY_MS])
  })

  it('does not count the first step, which has none before it', () => {
    open(
      yard('y1'),
      <>
        <MarchDriver />
        <Takes />
      </>,
    )
    clock.takes = SLOW
    stage.frame()
    due()
    stage.frame()
    due()
    expect(said()).toBeNull()
    stage.frame()
    expect(said()).toBe('slow')
  })

  it('moves at the first step of another drawing in place of one that stood, and stands on while the same drawing changes', () => {
    open(
      yard('y1'),
      <>
        <MarchDriver />
        <Takes />
      </>,
    )
    clock.takes = SLOW
    for (let step = 0; step < 2; step++) {
      stage.frame()
      due()
    }
    stage.frame()
    const asked = stage.asked()
    act(() => useDoc.getState().setDocument({ ...useDoc.getState().doc }))
    stage.frame()
    expect([said(), stage.asked(), [...timers.values()].map((timer) => timer.ms)]).toEqual(['slow', asked, [MARCH_TRY_MS]])
    act(() => useDoc.getState().setDocument(yard('y2')))
    expect([said(), stage.asked(), timers.size]).toEqual([null, asked + 1, 0])
    const steps = marchStepsTaken()
    stage.frame()
    expect([marchStepsTaken(), [...timers.values()][0].ms < MARCH_TRY_MS]).toEqual([steps + 1, true])
  })

  it('takes no step, asks no frame and sets no timer while the stage is stepped by hand for a picture, and moves on after it', () => {
    open(
      yard('y1'),
      <>
        <MarchDriver />
        <Takes />
      </>,
    )
    stage.frame()
    const before = [stage.asked(), marchedMs(), marchStepsTaken(), vi.mocked(window.setTimeout).mock.calls.length]
    act(() => {
      stage.state().setFrameloop('never')
      useUI.setState({ exporting: true })
    })
    clock.takes = SLOW * 10
    for (let shot = 0; shot < 30; shot++) stage.frame()
    expect([stage.asked(), marchedMs(), marchStepsTaken(), vi.mocked(window.setTimeout).mock.calls.length, timers.size]).toEqual([...before, 0])
    expect(said()).toBe('picture')
    clock.takes = 0
    act(() => {
      stage.state().setFrameloop('demand')
      useUI.setState({ exporting: false })
    })
    expect([said(), stage.asked()]).toEqual([null, before[0] + 1])
  })
})
