// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FakeCamera } from '../commands/defs/testkit'
import { newSubDiagram, trailOf } from '../model/diagrams'
import type { CameraPose } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { drawingWithADiagramInside, freshPage } from '../ui/visited/testkit'
import { showWay } from './diagramWay'
import { openDiagramOf } from './diagramTransition'

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const way = () => trailOf(useDoc.getState().doc).map((frame) => frame.viaNodeId)

/** How many travels began: each lowers the veil once. */
function countTravels(): () => number {
  let travels = 0
  const stop = useUI.subscribe((state, prev) => {
    if (state.diagramTransition !== null && prev.diagramTransition === null) travels++
  })
  return () => {
    stop()
    return travels
  }
}

let camera: FakeCamera

/** What the camera was asked that frames a diagram: a view put back, or a fit. */
const framings = () => camera.calls.filter(([name]) => name === 'setPose' || name === 'fit')

beforeEach(() => {
  camera = freshPage()
  // Two levels: `x`, inside the diagram that `a` and `c` open, opens a diagram of its own.
  const doc = drawingWithADiagramInside()
  doc.diagrams!.deep = newSubDiagram('Inside Guardrail', 'deep')
  doc.diagrams!.g.nodes.x.explodesTo = 'deep'
  useDoc.getState().setDocument(doc)
})

describe('the diagram at the end of a way of shapes comes onto the stage', () => {
  it('in through each shape of the way, the way the person took', async () => {
    expect(await showWay(['c', 'x'])).toBe(true)
    expect(way()).toEqual(['c', 'x'])
  })

  it('out in ONE move, however many levels', async () => {
    await showWay(['c', 'x'])
    const travels = countTravels()
    expect(await showWay([])).toBe(true)
    expect([way(), travels()]).toEqual([[], 1])
  })

  it('out only as far as the two ways differ, then in: through `a` where the stage was in through `c`', async () => {
    await showWay(['c', 'x'])
    expect(await showWay(['a'])).toBe(true)
    expect(way()).toEqual(['a'])
    const travels = countTravels()
    expect(await showWay(['a', 'x'])).toBe(true)
    expect([way(), travels()]).toEqual([['a', 'x'], 1])
  })

  it('opens the LAST diagram of the way in the view it was left in, the ones on the way with everything in frame', async () => {
    await showWay(['c', 'x'])
    const framed = camera.getPose()
    const left: CameraPose = { ...framed, position: [7, 200, 300] }
    camera.getPose = () => left
    await showWay([])
    // Each opening frames its diagram whole: the camera then stands elsewhere than in the view that was left.
    camera.getPose = () => framed
    camera.calls.length = 0
    await showWay(['c', 'x'])
    expect(framings()).toEqual([
      ['fit', 'all', { animate: false }],
      ['fit', 'all', { animate: false }],
      ['setPose', left, { animate: false }],
    ])
  })

  it('a diagram come into through another shape was never left by that way: everything in frame', async () => {
    await showWay(['c'])
    await showWay([])
    camera.calls.length = 0
    await showWay(['a'])
    expect(framings()).toEqual([['fit', 'all', { animate: false }]])
  })

  it('moves nothing where the way is the open one', async () => {
    await showWay(['a'])
    const travels = countTravels()
    expect(await showWay(['a'])).toBe(true)
    expect(travels()).toBe(0)
  })

  it('makes no diagram for a shape that has none, and answers false', async () => {
    const before = Object.keys(useDoc.getState().doc.diagrams ?? {})
    expect(await showWay(['b'])).toBe(false)
    expect([way(), Object.keys(useDoc.getState().doc.diagrams ?? {}), useDoc.getState().past.length]).toEqual([[], before, 0])
  })

  it("answers false while another hand's travel has the stage", async () => {
    const theirs = openDiagramOf('a', { create: false })
    expect(await showWay(['c'])).toBe(false)
    await theirs
    expect(way()).toEqual(['a'])
  })
})
