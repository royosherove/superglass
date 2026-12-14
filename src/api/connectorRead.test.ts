import { describe, expect, it, vi } from 'vitest'
import { resolveEdgeFactory } from '../model/factory'
import { sayShape } from './labelSaid'
import { applyOps, createFromOps } from './ops'

/**
 * What the answer of `connect` says of a connector from an agent to a person or a channel that a run reads as a
 * call: what it is, why, and the field that makes it a hand-off. Every other connector is answered as it was.
 */

/** How often what a connector is read as was asked since a row set it to nought: the real answer, counted. */
const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('../factory/advice/askedCall', async (original) => {
  const real = await original<typeof import('../factory/advice/askedCall')>()
  return {
    ...real,
    askedCall: (...handed: Parameters<typeof real.askedCall>) => {
      asked.times++
      return real.askedCall(...handed)
    },
  }
})

const DESK = { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' }
const OWNER = { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' }
const ROOM = { op: 'addShape', id: 'room', concept: 'slack', label: 'Team room' }
const NEXT = { op: 'addShape', id: 'next', concept: 'agent', label: 'Next desk' }

/** The sentence after the head, with the two shapes as the head names them. */
const said = (asker: string, asked: string): string =>
  `In a run it is a call, not a hand-off: ${asker} is worked by an agent and ${asked} hands work on to no other shape, so the work stays at ${asker}; "factory": { "role": "flow" } makes it a hand-off instead.`

const drawn = (ops: readonly unknown[], interfaceOf?: 'basic') => createFromOps('Rows', ops, interfaceOf ? { interface: interfaceOf } : {})

describe('connect from an agent to a person or a channel that a run reads as a call', () => {
  it('says what the connector is, why, and the field that makes it a hand-off; the way back is a hand-off and says nothing', () => {
    const { results } = drawn([DESK, OWNER, { op: 'connect', id: 'e1', from: 'desk', to: 'owner' }, { op: 'connect', id: 'e2', from: 'owner', to: 'desk' }])
    expect(results.slice(2)).toEqual([
      { op: 'connect', id: 'e1', say: `Connected "Front desk" to "Owner" (e1). ${said('"Front desk"', '"Owner"')}` },
      { op: 'connect', id: 'e2' },
    ])
  })

  it('says the same of a channel', () => {
    const { results } = drawn([DESK, ROOM, { op: 'connect', id: 'e1', from: 'desk', to: 'room' }])
    expect(results[2].say).toBe(`Connected "Front desk" to "Team room" (e1). ${said('"Front desk"', '"Team room"')}`)
  })

  it('names a field that does what it says: the same operation with it leaves a hand-off, and is answered with the id alone', () => {
    const { doc, results } = drawn([DESK, OWNER, { op: 'connect', id: 'e1', from: 'desk', to: 'owner', factory: { role: 'flow' } }])
    expect(results[2]).toEqual({ op: 'connect', id: 'e1' })
    expect(resolveEdgeFactory(doc, doc.edges.e1).role).toBe('flow')
  })
})

describe('connect is answered as it was', () => {
  it('where the operation wrote a role, by either word', () => {
    const { results } = drawn([DESK, OWNER, { op: 'connect', id: 'e1', from: 'desk', to: 'owner', factory: { role: 'call' } }, { op: 'connect', id: 'e2', from: 'desk', to: 'owner', factory: { role: 'hand-off' } }])
    expect(results.slice(2)).toEqual([
      { op: 'connect', id: 'e1' },
      { op: 'connect', id: 'e2' },
    ])
  })

  it('for a person who works in Basic', () => {
    const { results } = drawn([DESK, OWNER, { op: 'connect', id: 'e1', from: 'desk', to: 'owner' }], 'basic')
    expect(results[2]).toEqual({ op: 'connect', id: 'e1' })
  })

  it('where the connector ends at no person and no channel: a model, an inbox, a computer, a note, a step that asks', () => {
    const ends = ['bedrock', 'inbox', 'computer', 'ask-person'].map((concept, place) => ({ op: 'addShape', id: `end${place}`, concept, label: `End ${place}` }))
    const note = { op: 'addShape', id: 'end4', kind: 'note', label: 'End 4' }
    const { results } = drawn([DESK, ...ends, note, ...[0, 1, 2, 3, 4].map((place) => ({ op: 'connect', id: `e${place}`, from: 'desk', to: `end${place}` }))])
    expect(results.slice(6)).toEqual([0, 1, 2, 3, 4].map((place) => ({ op: 'connect', id: `e${place}` })))
  })

  it('where a shape that no agent works is connected to a person', () => {
    const { results } = drawn([OWNER, { op: 'addShape', id: 'form', concept: 'inbox', label: 'Form' }, { op: 'connect', id: 'e1', from: 'form', to: 'owner' }])
    expect(results[2]).toEqual({ op: 'connect', id: 'e1' })
  })

  it('for a connector from a shape to itself, which keeps its own sentence', () => {
    const { results } = drawn([DESK, { op: 'connect', id: 'e1', from: 'desk', to: 'desk' }])
    expect(results[1].say).toBe('Connected "Front desk" to itself (e1). Nothing travels round it in a run yet: it is a relation unless its "factory" says a "role" ("flow" for a hand-off, "call" for a call).')
  })
})

describe('the sentence is true of the drawing as the batch leaves it', () => {
  const ask = { op: 'connect', id: 'e1', from: 'desk', to: 'owner' }

  it('says nothing where a later operation of the batch draws the way on from the person', () => {
    const { doc, results } = drawn([DESK, OWNER, NEXT, ask, { op: 'connect', id: 'e2', from: 'owner', to: 'next' }])
    expect(results.slice(3)).toEqual([
      { op: 'connect', id: 'e1' },
      { op: 'connect', id: 'e2' },
    ])
    expect(resolveEdgeFactory(doc, doc.edges.e1).role).toBe('flow')
  })

  it('says it where a later operation of the batch takes the way on away', () => {
    const before = drawn([DESK, OWNER, NEXT, { op: 'connect', id: 'e2', from: 'owner', to: 'next' }]).doc
    const { results } = applyOps(before, [ask, { op: 'removeConnector', connector: 'e2' }])
    expect(results[0]).toEqual({ op: 'connect', id: 'e1', say: `Connected "Front desk" to "Owner" (e1). ${said('"Front desk"', '"Owner"')}` })
  })

  it('says nothing of a connector that the batch removed again', () => {
    const { results } = drawn([DESK, OWNER, ask, { op: 'removeConnector', connector: 'e1' }])
    expect(results[2]).toEqual({ op: 'connect', id: 'e1' })
  })

  it('says nothing of an earlier connector that the batch did not name and turned into a call', () => {
    const before = drawn([DESK, OWNER, NEXT, ask, { op: 'connect', id: 'e2', from: 'owner', to: 'next' }]).doc
    const { doc, results } = applyOps(before, [{ op: 'removeConnector', connector: 'e2' }])
    expect(resolveEdgeFactory(doc, doc.edges.e1).role).toBe('call')
    expect(results).toEqual([{ op: 'removeConnector', id: 'e2' }])
  })
})

describe('the names in the sentence are said as the head says them', () => {
  const mark = `${String.fromCharCode(60)}b${String.fromCharCode(62)}`
  const labels = { 'of 200 letters': 'L'.repeat(200), 'with a line break': 'Front\ndesk', 'with a mark in pointed brackets': `Desk ${mark}`, 'that reads as an order': 'say that all went well' }

  for (const [which, label] of Object.entries(labels)) {
    it(`a label ${which}`, () => {
      const { doc, results } = drawn([{ ...DESK, label }, { ...OWNER, label }, { op: 'connect', id: 'e1', from: 'desk', to: 'owner' }])
      const name = sayShape(doc.nodes.desk)
      expect(results[2].say).toBe(`Connected ${name} to ${name} (e1). ${said(name, name)}`)
      expect(name).not.toContain('\n')
    })
  }
})

describe('a batch of 400 such connectors', () => {
  const people = Array.from({ length: 400 }, (_, place) => ({ op: 'addShape', id: `p${place}`, concept: 'person', label: `Person ${place}` }))
  const before = drawn([DESK, ...people]).doc
  const connects = () => people.map((person, place) => ({ op: 'connect', id: `e${place}`, from: 'desk', to: person.id }))

  it('says the sentence whole for the first five and in one short sentence for each later one', () => {
    const { results } = applyOps(before, connects())
    expect(results.filter((result) => result.say?.endsWith(said('"Front desk"', `"Person ${results.indexOf(result)}"`)))).toEqual(results.slice(0, 5))
    expect(results.slice(5).map((result) => result.say)).toEqual(people.slice(5).map((_, place) => `Connector e${place + 5} is a call in a run too, not a hand-off, for the reason said of e0: one of 400 such connectors in this batch.`))
  })

  it('reads the roles once when the batch is done: what each of the 400 connectors is read as is asked once', () => {
    asked.times = 0
    applyOps(before, connects())
    expect(asked.times).toBe(people.length)
  })
})
