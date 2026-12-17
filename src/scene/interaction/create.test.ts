// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { homeLoopsOf } from '../../model/homeLoop'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { withManyHomeLoops } from '../../model/testing/homeLoops'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { shapesNamed } from '../../api/testing/large'
import { addBoxAt, addConnectedCopy, addConnectedPick, addCopyWithLoop, copyADropAdds, placeShape, previewNode } from './create'

const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const store = () => useDoc.getState()
/** The connector that ends at the given shape. */
const connectorInto = (id: string) => Object.values(store().doc.edges).find((edge) => edge.target.nodeId === id)!
/** Pulls a copy of the ticket out of its lower dot, to a free place under it. */
const pullCopy = () => addConnectedCopy('n_ticket', 's', { x: store().doc.nodes.n_ticket.position.x, z: 480 })!
/** Lays a cylinder that was picked in a list at that place, for a connector pulled out of the same dot. */
const pullPick = () => addConnectedPick('n_ticket', 's', { x: store().doc.nodes.n_ticket.position.x, z: 480 }, { kind: 'cylinder' })!

describe('the copy pulled out of a shape’s dot', () => {
  beforeEach(() => {
    resetApp(phasesFixture())
  })
  // The phase in hand is the store's and no drawing's: a new drawing does not put it down.
  afterEach(() => store().setPhaseForNew(null))

  it('takes the look of its source, and no property that this build does not know', () => {
    // Laid past the types on the style itself, as a file of a newer build lays it.
    store().apply((draft) => {
      Object.assign(draft.nodes.n_ticket.style, { gloss: 0.4 })
    })
    const copy = pullCopy()
    expect(store().doc.nodes[copy].style).not.toHaveProperty('gloss')
    expect(store().doc.nodes[copy].style.fill).toBe(store().doc.nodes.n_ticket.style.fill)
    expect(store().doc.nodes.n_ticket.style).toHaveProperty('gloss', 0.4)
  })

  it('comes in with the phase in hand, and so does its connector', () => {
    store().setPhaseForNew(PILOT)
    const copy = pullCopy()
    expect(store().doc.nodes[copy].phase).toBe(PILOT)
    expect(connectorInto(copy).phase).toBe(PILOT)
  })

  it('is there from the first phase with no phase in hand, and with the first in hand', () => {
    for (const inHand of [null, TODAY]) {
      store().setPhaseForNew(inHand)
      const copy = pullCopy()
      expect(store().doc.nodes[copy]).not.toHaveProperty('phase')
      expect(connectorInto(copy)).not.toHaveProperty('phase')
    }
  })
})

describe('a shape picked for a connector pulled out of a shape’s dot', () => {
  beforeEach(() => {
    resetApp(phasesFixture())
  })
  afterEach(() => store().setPhaseForNew(null))

  it('is the shape that was picked and no copy of its source, on the source’s layer, joined from the dot’s side', () => {
    const ticket = store().doc.nodes.n_ticket
    const pick = pullPick()
    expect(store().doc.nodes[pick]).toMatchObject({ kind: 'cylinder', layerId: ticket.layerId, position: { x: ticket.position.x, z: 480 } })
    expect(store().doc.nodes[pick].kind).not.toBe(ticket.kind)
    expect(connectorInto(pick).source).toMatchObject({ nodeId: 'n_ticket', side: 's' })
  })

  it('comes in with the phase in hand, and so does its connector', () => {
    store().setPhaseForNew(PILOT)
    const pick = pullPick()
    expect(store().doc.nodes[pick].phase).toBe(PILOT)
    expect(connectorInto(pick).phase).toBe(PILOT)
  })

  it('is one undo step with its connector', () => {
    const before = { shapes: Object.keys(store().doc.nodes).length, connectors: Object.keys(store().doc.edges).length }
    pullPick()
    store().undo()
    expect({ shapes: Object.keys(store().doc.nodes).length, connectors: Object.keys(store().doc.edges).length }).toEqual(before)
  })
})

describe('in a drawing that says 20 for the text on its shapes', () => {
  beforeEach(() => {
    resetApp(phasesFixture())
    store().setShapeTextSize(20)
  })

  it('a shape picked for a connector pulled out of a dot comes at 20', () => {
    const pick = pullPick()
    expect(store().doc.nodes[pick].style.fontSize).toBe(20)
  })

  it('the shape that the ghost shows, and that room is found for, has its text at the size at which it lands: a box at 20', () => {
    expect(previewNode({ kind: 'box' }).style.fontSize).toBe(20)
  })

  it('the plain box that follows a picture pulled out of its dot comes at 20', () => {
    const { layerId, position } = store().doc.nodes.n_ticket
    const picture = store().addNode({ kind: 'image', layerId, x: position.x, z: 900, imageSrc: 'data:image/png;base64,AA' })
    const follower = addConnectedCopy(picture, 's', { x: position.x, z: 1200 })!
    const box = store().doc.nodes[follower]
    expect([box.kind, box.style.fontSize]).toEqual(['roundedBox', 20])
  })
})

describe('the copy that a loop pulled out of a shape’s dot is dropped for', () => {
  beforeEach(() => {
    resetApp(phasesFixture())
  })
  afterEach(() => store().setPhaseForNew(null))

  const ticket = () => store().doc.nodes.n_ticket
  const drop = () => ({ x: ticket().position.x, z: 480 })
  const loops = () => homeLoopsOf(store().doc).map(({ home, end }) => [home, end])
  const said = () => useUI.getState().toasts.map((toast) => toast.message)

  it('is a shape like its source at the drop, with a loop from the source to it and no connector: selected, its name open, the loop not picked', () => {
    const connectors = Object.keys(store().doc.edges).length
    useUI.setState({ tool: 'connect' })
    const copy = addCopyWithLoop('n_ticket', 's', drop())!
    const made = store().doc.nodes[copy]
    expect(made).toMatchObject({ kind: ticket().kind, concept: ticket().concept, layerId: ticket().layerId, size: ticket().size, style: ticket().style, position: drop() })
    expect(made.label).not.toBe(ticket().label)
    expect(loops()).toEqual([['n_ticket', copy]])
    expect(Object.keys(store().doc.edges)).toHaveLength(connectors)
    const ui = useUI.getState()
    expect(ui.selection).toEqual({ nodeIds: [copy], edgeIds: [] })
    expect(ui.editing).toEqual({ type: 'node', id: copy })
    expect(ui.activeLayerId).toBe(ticket().layerId)
    expect(ui.pickedHomeLoopId).toBeNull()
    expect(ui.tool).toBe('select')
    expect(said()).toEqual([])
  })

  it('is one step with its loop: one Undo takes both away and leaves the document as it was, Redo lays both again', () => {
    const before = store().doc
    const steps = store().past.length
    const copy = addCopyWithLoop('n_ticket', 's', drop())!
    expect(store().past).toHaveLength(steps + 1)
    store().undo()
    expect(store().doc).toEqual(before)
    store().redo()
    expect(store().doc.nodes[copy]).toBeDefined()
    expect(loops()).toEqual([['n_ticket', copy]])
  })

  it('comes in with the phase in hand, and with none where none is in hand', () => {
    const plain = addCopyWithLoop('n_ticket', 's', drop())!
    expect(store().doc.nodes[plain]).not.toHaveProperty('phase')
    store().setPhaseForNew(PILOT)
    const inPilot = addCopyWithLoop('n_ticket', 'n', { x: ticket().position.x, z: -480 })!
    expect(store().doc.nodes[inPilot].phase).toBe(PILOT)
  })

  it('stands on the grid of the document, and beside its source on the side of the dot where the drop would lay it on the source', () => {
    const { gridSize } = store().doc.settings
    const offGrid = addCopyWithLoop('n_ticket', 's', { x: ticket().position.x + gridSize * 0.4, z: 480 + gridSize * 0.4 })!
    expect(store().doc.nodes[offGrid].position).toEqual(drop())
    const onIt = addCopyWithLoop('n_ticket', 'w', { x: ticket().position.x + 3, z: ticket().position.z + 3 })!
    const beside = store().doc.nodes[onIt].position
    expect(beside.z).toBe(ticket().position.z)
    expect(ticket().position.x - beside.x).toBeGreaterThan(ticket().size.width)
  })

  it('the shape that a drop would add is the shape that the drop adds', () => {
    const { gridSize } = store().doc.settings
    useDoc.getState().updateNode('n_ticket', { rotation: 30, lift: 12 })
    const drops = [
      // Off the grid on bare stage, and so near that the shape lands at the tidy place beside its source.
      ['s', { x: ticket().position.x + gridSize * 0.4, z: 480 + gridSize * 0.4 }],
      ['w', { x: ticket().position.x + 3, z: ticket().position.z + 3 }],
    ] as const
    for (const [side, at] of drops) {
      const wouldAdd = copyADropAdds(ticket(), side, at)
      const added = addCopyWithLoop('n_ticket', side, at)
      expect([side, said()]).toEqual([side, []])
      const made = store().doc.nodes[added!]
      expect(made).toEqual({ ...wouldAdd, id: made.id })
      expect(made).toMatchObject({ kind: ticket().kind, size: ticket().size, rotation: 30, lift: 12, layerId: ticket().layerId })
    }
  })

  it('is not made where no more loops fit: one sentence says why, and the document, its steps and the selection stay', () => {
    store().setDocument(withManyHomeLoops(phasesFixture(), LIMITS.loops))
    useUI.getState().select({ nodeIds: ['n_build'] })
    const before = { doc: store().doc, steps: store().past.length, selection: useUI.getState().selection }
    expect(addCopyWithLoop('n_ticket', 's', drop())).toBeNull()
    expect({ doc: store().doc, steps: store().past.length, selection: useUI.getState().selection }).toEqual(before)
    expect(store().doc).toBe(before.doc)
    expect(useUI.getState().editing).toBeNull()
    expect(said()).toEqual([expect.stringMatching(/^No more loops fit: /)])
  })

  it('is not made on a layer that takes no new shape, which says why as it does for a connected copy', () => {
    store().updateLayer(ticket().layerId, { locked: true })
    const before = store().doc
    expect(addCopyWithLoop('n_ticket', 's', drop())).toBeNull()
    expect(store().doc).toBe(before)
    const whyTheLoop = said()
    expect(whyTheLoop).toHaveLength(1)
    useUI.setState({ toasts: [] })
    expect(addConnectedCopy('n_ticket', 's', drop())).toBeNull()
    expect(said()).toEqual(whyTheLoop)
  })
})

describe('a shape laid by the pointer on a drawing that holds as many shapes as its file may', () => {
  beforeEach(() => {
    resetApp(shapesNamed(LIMITS.nodes, 'a'))
    useUI.getState().setActiveLayer(store().doc.layers[0].id)
  })

  it('is not laid by a click with a tool: nothing is selected and no name is open', () => {
    expect(placeShape({ kind: 'box' }, { x: 0, z: 0 }, false)).toBeNull()

    expect(Object.keys(store().doc.nodes)).toHaveLength(LIMITS.nodes)
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(useUI.getState().editing).toBeNull()
  })

  it('is not laid by a double click on an empty place: nothing is selected and no name is open', () => {
    expect(addBoxAt({ x: 0, z: 0 })).toBeNull()

    expect(Object.keys(store().doc.nodes)).toHaveLength(LIMITS.nodes)
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(useUI.getState().editing).toBeNull()
  })
})
