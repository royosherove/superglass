// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toasts } from '../../commands/defs/testkit'
import { createEdge } from '../../model/defaults'
import { trailOf } from '../../model/diagrams'
import { programBegins } from '../../remote/byProgram'
import { openDiagramOf } from '../../scene/diagramTransition'
import { CLICK_SLOP } from '../../scene/overlay/rightClick'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { atRest, places, visitByHand } from '../visited/testkit'
import { goOutside } from './goOutside'
import { registerInsideGraph } from './graphDoor'
import { doc, goBack as back, goIn, IN, insidePage, OUT, selected, way } from './outsideTestkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
// A story's own selection is told by one question (src/commands/storySelection.ts): a case answers it for the selection it names.
const story = vi.hoisted(() => ({ made: null as object | null }))
vi.mock('../../commands/storySelection', async (original) => {
  const real = await original<typeof import('../../commands/storySelection')>()
  const { useUI: ui } = await import('../../store/uiStore')
  return { ...real, selectionIsTheStorys: () => (story.made === null ? real.selectionIsTheStorys() : ui.getState().selection === story.made) }
})

/* The door out of a diagram inside a shape: where it lands, the place "Go back" returns to, where nothing goes, the second press. What it says is ./goOutsideSays.test.ts's. */

beforeEach(insidePage)

describe('the going', () => {
  it('leaves the diagram and stands at the shape outside, selected alone; nothing is written and Undo has no new step', async () => {
    await goIn('c')
    const before = doc()
    const steps = useDoc.getState().past.length
    expect(goOutside(IN)).toBe(true)
    await atRest()
    expect([way(), selected()]).toEqual([[], ['b']])
    expect(useDoc.getState().past.length).toBe(steps)
    expect(doc().nodes).toBe(trailOf(before)[0].nodes)
    expect(doc().edges).toBe(trailOf(before)[0].edges)
    expect(doc().diagrams?.g.nodes).toEqual(before.nodes)
  })

  it('stops at a shape outside that itself holds a diagram: one press is one level', async () => {
    useDoc.getState().apply((draft) => {
      draft.edges.ca = createEdge({ id: 'ca', source: 'c', target: 'a' })
    })
    await goIn('a')
    expect(goOutside({ edgeId: 'ca', end: 'target' })).toBe(true)
    await atRest()
    expect([way(), selected()]).toEqual([[], ['c']])
  })
})

describe('the place “Go back” returns to, taken before the diagram is left', () => {
  it('`from`, the caller’s shape, before anything else', async () => {
    await goIn('c')
    await visitByHand(['x'])
    expect(goOutside(IN, 'y')).toBe(true)
    await atRest()
    expect(places()).toEqual({ list: ['c/x', 'c/y', 'b'], at: 2 })
    await back()
    expect([way(), selected()]).toEqual([['c'], ['y']])
  })

  it('a selection a person made is the present place already: nothing is added', async () => {
    await goIn('c')
    await visitByHand(['y'])
    goOutside(IN)
    await atRest()
    expect(places()).toEqual({ list: ['c/y', 'b'], at: 1 })
    await back()
    expect([way(), selected()]).toEqual([['c'], ['y']])
  })

  it('a selection a story made was never a visit: it is added', async () => {
    await goIn('c')
    useUI.setState({ selection: { nodeIds: ['y'], edgeIds: [] } })
    story.made = useUI.getState().selection
    await atRest()
    expect([selected(), places().list]).toEqual([['y'], []])
    goOutside(IN)
    await atRest()
    story.made = null
    expect(places()).toEqual({ list: ['c/y', 'b'], at: 1 })
    await back()
    expect([way(), selected()]).toEqual([['c'], ['y']])
  })

  it('a selection a program made was never a visit: it is added', async () => {
    await goIn('c')
    const over = programBegins()
    useUI.getState().select({ nodeIds: ['y'], edgeIds: [] })
    over()
    await atRest()
    expect(places().list).toEqual([])
    goOutside(IN)
    await atRest()
    expect(places()).toEqual({ list: ['c/y', 'b'], at: 1 })
    await back()
    expect([way(), selected()]).toEqual([['c'], ['y']])
  })

  it('a selection Undo left was never a visit: it is added', async () => {
    await goIn('c')
    useDoc.getState().apply((draft) => {
      draft.nodes.y.label = 'Judge'
    })
    const stop = useDoc.subscribe(() => useUI.getState().select({ nodeIds: ['y'], edgeIds: [] }))
    useDoc.getState().undo()
    stop()
    await atRest()
    expect([selected(), places().list]).toEqual([['y'], []])
    goOutside(IN)
    await atRest()
    expect(places()).toEqual({ list: ['c/y', 'b'], at: 1 })
  })

  it('nothing in hand: the shape the end says', async () => {
    useDoc.getState().apply((draft) => {
      draft.edges.bc.target.inside = 'y'
    })
    await goIn('c')
    goOutside(IN)
    await atRest()
    expect(places()).toEqual({ list: ['c/y', 'b'], at: 1 })
  })

  it('nothing in hand and nothing said: the shape the app chooses, for a way in and for a way out', async () => {
    await goIn('c')
    goOutside(IN)
    await atRest()
    // Work that arrives is sent to Guardrail.
    expect(places()).toEqual({ list: ['c/x', 'b'], at: 1 })
    await back()
    expect([way(), selected()]).toEqual([['c'], ['x']])

    insidePage()
    await goIn('a')
    goOutside(OUT)
    await atRest()
    // Work ends at Evaluator.
    expect(places()).toEqual({ list: ['a/y', 'b'], at: 1 })
  })

  it('nothing in hand, nothing said and nothing chosen (the runtime is not there): the shape nearest the rim arrow', async () => {
    registerInsideGraph(null)
    await goIn('a')
    // The way out to Route stands east of the inside: Evaluator is the nearer.
    goOutside(OUT)
    await atRest()
    expect(places()).toEqual({ list: ['a/y', 'b'], at: 1 })
  })

  it('`from` on a locked layer is passed over, and the next that can be lit is taken', async () => {
    await goIn('c')
    useDoc.getState().apply((draft) => {
      const upper = { ...draft.layers[0], id: 'upper', name: 'Upper', order: 1, locked: true }
      draft.layers.push(upper)
      draft.nodes.y.layerId = 'upper'
    })
    goOutside(IN, 'y')
    await atRest()
    expect(places()).toEqual({ list: ['c/x', 'b'], at: 1 })
  })

  it('no shape of the inside can be lit: nothing is added, the going is made, and the message says that “Go back” will not return', async () => {
    await goIn('c')
    useDoc.getState().apply((draft) => {
      for (const layer of draft.layers) layer.locked = true
    })
    expect(goOutside(IN)).toBe(true)
    await atRest()
    expect([way(), selected(), places()]).toEqual([[], ['b'], { list: ['b'], at: 0 }])
    expect(toasts()).toEqual(['At Route. Go back will not return inside: nothing there can be lit.'])
  })
})

describe('where nothing goes', () => {
  it('no diagram inside is open', () => {
    expect(goOutside(IN)).toBe(false)
    expect([places().list, toasts()]).toEqual([[], []])
  })

  it('the connector is gone, or the shape outside: it says so', async () => {
    await goIn('c')
    expect(goOutside({ edgeId: 'nowhere', end: 'target' })).toBe(false)
    expect(toasts()).toEqual(['That shape is gone.'])
    expect([way(), places().list]).toEqual([['c'], []])
  })

  it('another change of diagram runs', async () => {
    await goIn('c')
    const leaving = openDiagramOf('x', { create: true })
    expect(goOutside(IN)).toBe(false)
    await leaving
    await atRest()
    expect(places().list).toEqual([])
  })

  it.each(['presenting', 'exporting'] as const)('while %s', async (state) => {
    await goIn('c')
    useUI.setState({ [state]: true })
    expect(goOutside(IN)).toBe(false)
    await atRest()
    expect([way(), places().list, toasts()]).toEqual([['c'], [], []])
  })
})

describe('a second press at the place of the press that went', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reaches nothing for as long as a double click takes; elsewhere it is a press', async () => {
    await goIn('c')
    // The page's clock stands still: an event's time is read from it.
    vi.useFakeTimers({ toFake: ['Date'] })
    const at = { clientX: 400, clientY: 300 }
    goOutside(IN, undefined, { ...at, timeStamp: Date.now(), target: document.body })
    const heard = (right: number): boolean => {
      const hears = vi.fn()
      document.addEventListener('pointerdown', hears)
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: at.clientX + right, clientY: at.clientY, detail: 1 }))
      document.removeEventListener('pointerdown', hears)
      return hears.mock.calls.length > 0
    }
    expect(heard(0)).toBe(false)
    expect(heard(CLICK_SLOP + 1)).toBe(true)
    await atRest()
    expect([way(), selected()]).toEqual([[], ['b']])
  })
})
