// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { copySelection, installClipboard } from '../commands/clipboard'
import { registerAllCommands } from '../commands/defs'
import { press, select } from '../commands/defs/testkit'
import type { FakeCamera } from '../commands/defs/testkit'
import { inputHeld, installHotkeys } from '../commands/registry'
import { createNode } from '../model/defaults'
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

  it('asks before each move where it is given someone to ask, and stops where the stage stands at a no', async () => {
    await showWay(['c', 'x'])
    const askedAt: string[][] = []
    const whileInside = (): boolean => {
      askedAt.push(way())
      return way().length > 0
    }
    expect(await showWay(['a', 'x'], whileInside)).toBe(false)
    expect(askedAt).toEqual([['c', 'x'], []])
    expect(way()).toEqual([])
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

describe('a walk holds the input from its first move to its last', () => {
  let uninstall: Array<() => void> = []
  beforeAll(() => {
    registerAllCommands()
    uninstall = [installHotkeys(window), installClipboard()]
  })
  afterAll(() => uninstall.forEach((stop) => stop()))

  /** The paste that a browser sends for its keys, with `text` on the clipboard. */
  function paste(text: string): void {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text, files: [], items: [] } })
    document.body.dispatchEvent(event)
  }

  /** The shapes of the drawing, in every diagram of it together, and the steps that Undo has. */
  function written(): { shapes: number; steps: number } {
    const { doc, past } = useDoc.getState()
    const inside = Object.values(doc.diagrams ?? {}).reduce((count, diagram) => count + Object.keys(diagram.nodes).length, 0)
    return { shapes: Object.keys(doc.nodes).length + inside, steps: past.length }
  }

  /**
   * Walks from the diagram that `c` opens to the one inside `x`, in through `a`: out to the top, in, and in again.
   * `meanwhile` is done at each of the two rests on the way. Answers where the stage rested.
   */
  async function walkDoing(meanwhile: () => void): Promise<string[][]> {
    await showWay(['c'])
    const rests: string[][] = []
    let asked = 0
    const atEachRest = (): boolean => {
      if (asked++ === 0) return true
      rests.push(way())
      meanwhile()
      return true
    }
    expect(await showWay(['a', 'x'], atEachRest)).toBe(true)
    return rests
  }

  it('by the gate of one move, at every rest on the way, and lets go in every ending', async () => {
    const held: boolean[] = []
    expect(await walkDoing(() => held.push(inputHeld()))).toEqual([[], ['a']])
    expect([held, inputHeld()]).toEqual([[true, true], false])
    // The hand says no at the top: the stage stays there, and the keys are the person's again.
    expect(await showWay(['c'], () => way().length > 0)).toBe(false)
    expect([way(), inputHeld()]).toEqual([[], false])
    // A step that cannot be taken.
    expect(await showWay(['b'])).toBe(false)
    expect(inputHeld()).toBe(false)
  })

  it('a paste, Duplicate, Delete, Enter and a letter at a rest write nothing to the diagram that the stage passes; the same paste afterwards lands where the stage came to', async () => {
    await showWay(['c'])
    select(['x'])
    const copied = copySelection() ?? ''
    // The same walk with nothing pressed on the way: what the drawing holds, as counted where the walk ends.
    await walkDoing(() => {})
    const before = written()
    const rests = await walkDoing(() => {
      // Whatever a press of the pointer could have lit there.
      select(Object.keys(useDoc.getState().doc.nodes))
      paste(copied)
      for (const chord of ['Mod+D', 'Delete', 'Enter', 'K']) press(chord)
    })
    expect(rests).toEqual([[], ['a']])
    expect([way(), written(), useUI.getState().editing, useUI.getState().dialog]).toEqual([['a', 'x'], before, null, null])
    paste(copied)
    expect([written(), Object.keys(useDoc.getState().doc.nodes)]).toEqual([{ shapes: before.shapes + 1, steps: before.steps + 1 }, [expect.any(String)]])
  })

  it('what the workspace sends meanwhile is not of the hand: it is laid at a rest, in the diagram that it names', async () => {
    const rests = await walkDoing(() => {
      if (way().length > 0) return
      // At the top, as the page lays a version that it heard: one more shape in the diagram inside `x`.
      const { doc } = useDoc.getState()
      const deep = doc.diagrams!.deep
      const heard = createNode({ id: 'heard', layerId: deep.groundLayerId, x: 0, z: 0, label: 'Heard' })
      useDoc.setState((state) => ({ doc: { ...doc, diagrams: { ...doc.diagrams, deep: { ...deep, nodes: { ...deep.nodes, heard } } } }, revision: state.revision + 1 }))
    })
    expect(rests).toEqual([[], ['a']])
    expect([way(), Object.keys(useDoc.getState().doc.nodes)]).toEqual([['a', 'x'], ['heard']])
  })
})
