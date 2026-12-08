// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { addConnectedCopy, addConnectedPick } from './create'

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
