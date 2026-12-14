import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from './ops'

/**
 * What the answer of `updateConnector` says where the operation itself left a connector from an agent to a
 * person or a channel that a run reads as a call: the sentence of `connect`, after its own head.
 */

const SHAPES = [
  { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
  { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' },
  { op: 'addShape', id: 'next', concept: 'agent', label: 'Next desk' },
]

const SAID =
  'In a run it is a call, not a hand-off: "Front desk" is worked by an agent and "Owner" hands work on to no other shape, so the work stays at "Front desk"; "factory": { "role": "flow" } makes it a hand-off instead.'

const UPDATED = { op: 'updateConnector', id: 'e1', say: `Updated e1 ("Front desk" to "Owner"). ${SAID}` }

/** The drawing with one connector `e1` made by `connect`, then one operation on it: the answer of that operation. */
function after(connect: object, update: object) {
  const before = createFromOps('Rows', [...SHAPES, { op: 'connect', id: 'e1', ...connect }]).doc
  return applyOps(before, [{ op: 'updateConnector', connector: 'e1', ...update }]).results[0]
}

describe('updateConnector says what the connector is where the operation made it a call from an agent to a person', () => {
  it('by moving an end', () => {
    expect(after({ from: 'desk', to: 'next' }, { to: 'owner' })).toEqual(UPDATED)
    expect(after({ from: 'next', to: 'owner', factory: { role: 'flow' } }, { from: 'desk', factory: null })).toEqual(UPDATED)
  })

  it('by taking the stored role off, with "factory": null or with its "role": null', () => {
    expect(after({ from: 'desk', to: 'owner', factory: { role: 'flow' } }, { factory: null })).toEqual(UPDATED)
    expect(after({ from: 'desk', to: 'owner', factory: { role: 'flow' } }, { factory: { role: null } })).toEqual(UPDATED)
  })

  it('by switching its data flow on', () => {
    expect(after({ from: 'desk', to: 'owner', flow: { enabled: false } }, { flow: { enabled: true } })).toEqual(UPDATED)
  })

  it('once in a batch that makes the connector and then moves its end: on the answer of the last of the two', () => {
    const { results } = createFromOps('Rows', [...SHAPES, { op: 'connect', id: 'e1', from: 'desk', to: 'next' }, { op: 'updateConnector', connector: 'e1', to: 'owner' }])
    expect(results.slice(3)).toEqual([{ op: 'connect', id: 'e1' }, UPDATED])
  })
})

describe('updateConnector is answered as it was', () => {
  it('where it changes a label, a look, a side or a number of such a connector', () => {
    for (const update of [{ label: 'asks' }, { style: { color: '#336699' } }, { fromSide: 'e' }, { factory: { times: 2 } }]) {
      expect(after({ from: 'desk', to: 'owner' }, update), JSON.stringify(update)).toEqual({ op: 'updateConnector', id: 'e1' })
    }
  })

  it('where it stores a role, or leaves a hand-off', () => {
    expect(after({ from: 'desk', to: 'owner' }, { factory: { role: 'call' } })).toEqual({ op: 'updateConnector', id: 'e1' })
    expect(after({ from: 'desk', to: 'owner' }, { to: 'next' })).toEqual({ op: 'updateConnector', id: 'e1' })
  })

  it('for a person who works in Basic', () => {
    const before = createFromOps('Rows', [...SHAPES, { op: 'connect', id: 'e1', from: 'desk', to: 'next' }]).doc
    expect(applyOps(before, [{ op: 'updateConnector', connector: 'e1', to: 'owner' }], { interface: 'basic' }).results[0]).toEqual({ op: 'updateConnector', id: 'e1' })
  })

  it('where it turns the connector round: the turn says what the connector is now, and the role is said once', () => {
    const turned = after({ from: 'owner', to: 'desk' }, { reverse: true })
    expect(turned.say).toContain('It is now a call')
    expect(turned.say).not.toContain('In a run it is')
  })
})
