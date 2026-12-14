import { describe, expect, it } from 'vitest'
import type { ConnectorNoted } from './connectorRead'
import { sayAsRead } from './connectorRead'
import type { OpResult } from './ops'
import { applyOps, createFromOps } from './ops'

/**
 * A batch that draws many connectors from an agent to a person or a channel, each read as a call, says what
 * such a connector is in a run whole for its first five, in the order of their answers, and in one short
 * sentence for each later one: that it is a call too, the connector on whose answer the reason and the field
 * stand, and how many such connectors the batch left. The short sentence names no shape.
 */

const DESK = { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' }
const NEXT = { op: 'addShape', id: 'next', concept: 'agent', label: 'Next desk' }
const person = (place: number, label = `Person ${place}`) => ({ op: 'addShape', id: `p${place}`, concept: 'person', label })
const ask = (place: number) => ({ op: 'connect', id: `e${place}`, from: 'desk', to: `p${place}` })
const places = (count: number): number[] => Array.from({ length: count }, (_, place) => place)

const whole = (asked: string): string =>
  `In a run it is a call, not a hand-off: "Front desk" is worked by an agent and ${asked} hands work on to no other shape, so the work stays at "Front desk"; "factory": { "role": "flow" } makes it a hand-off instead.`
const connected = (place: number) => ({ op: 'connect', id: `e${place}`, say: `Connected "Front desk" to "Person ${place}" (e${place}). ${whole(`"Person ${place}"`)}` })
const short = (id: string, first: string, count: number): string => `Connector ${id} is a call in a run too, not a hand-off, for the reason said of ${first}: one of ${count} such connectors in this batch.`

/** The desk and so many people, with nothing between them. */
const drawingOf = (people: number, more: readonly object[] = []) => createFromOps('Rows', [DESK, ...places(people).map((place) => person(place)), ...more]).doc

describe('a batch that draws such connectors', () => {
  it('says the sentence whole for each of five, as a batch of one does', () => {
    expect(applyOps(drawingOf(5), places(5).map(ask)).results).toEqual(places(5).map(connected))
  })

  it('says it whole for the first five of six and short for the sixth', () => {
    expect(applyOps(drawingOf(6), places(6).map(ask)).results).toEqual([...places(5).map(connected), { op: 'connect', id: 'e5', say: short('e5', 'e0', 6) }])
  })

  it('counts connect and updateConnector together, in the order of their answers', () => {
    const before = drawingOf(6, [NEXT, ...[3, 4, 5].map((place) => ({ op: 'connect', id: `m${place}`, from: 'desk', to: 'next' }))])
    const moved = (place: number) => ({ op: 'updateConnector', connector: `m${place}`, to: `p${place}` })
    const { results } = applyOps(before, [ask(0), moved(3), ask(1), moved(4), ask(2), moved(5)])
    expect(results.slice(0, 5).map((result) => result.say?.endsWith(' makes it a hand-off instead.'))).toEqual([true, true, true, true, true])
    expect(results[1].say).toBe(`Updated m3 ("Front desk" to "Person 3"). ${whole('"Person 3"')}`)
    expect(results[5]).toEqual({ op: 'updateConnector', id: 'm5', say: short('m5', 'e0', 6) })
  })

  it('counts a connector that two operations of the batch noted where the answer of the last of them stands', () => {
    const before = drawingOf(6, [NEXT])
    const { results } = applyOps(before, [{ op: 'connect', id: 'late', from: 'desk', to: 'next' }, ...[1, 2, 3, 4, 5].map(ask), { op: 'updateConnector', connector: 'late', to: 'p0' }])
    expect(results).toEqual([{ op: 'connect', id: 'late' }, ...[1, 2, 3, 4, 5].map(connected), { op: 'updateConnector', id: 'late', say: short('late', 'e1', 6) }])
  })

  it('counts no connector that the batch removed again or made a hand-off', () => {
    const batch = [...places(8).map(ask), { op: 'removeConnector', connector: 'e1' }, { op: 'updateConnector', connector: 'e2', factory: { role: 'flow' } }]
    const { results } = applyOps(drawingOf(8), batch)
    expect(results.slice(0, 8)).toEqual([connected(0), { op: 'connect', id: 'e1' }, { op: 'connect', id: 'e2' }, ...[3, 4, 5, 6].map(connected), { op: 'connect', id: 'e7', say: short('e7', 'e0', 6) }])
  })

  it('sets the short sentence after the sentence that the operation said itself', () => {
    const doc = applyOps(drawingOf(6), places(6).map(ask)).doc
    const results: OpResult[] = places(6).map((place) => ({ op: 'connect', id: `e${place}`, ...(place === 5 ? { say: 'Its own sentence.' } : {}) }))
    const noted: ConnectorNoted[] = places(6).map((place) => ({ index: place, content: doc, edge: doc.edges[`e${place}`], head: 'A head.' }))
    sayAsRead(doc, results, noted)
    expect(results[4].say).toBe(`A head. ${whole('"Person 4"')}`)
    expect(results[5].say).toBe(`Its own sentence. ${short('e5', 'e0', 6)}`)
  })
})

describe('a batch of 400 such connectors to people whose names are 48 marks each', () => {
  /** A turn of the line's direction: a mark that a file keeps in a name and no person sees. */
  const TURN = String.fromCharCode(0x202e)
  const before = createFromOps('Rows', [DESK, ...places(400).map((place) => person(place, 'Person'))]).doc
  for (const node of Object.values(before.nodes)) node.label = TURN.repeat(48)
  const { results } = applyOps(before, places(400).map(ask))
  const later = results.slice(5).map((result) => result.say ?? '')

  it('says the short sentence of each after the fifth, with no unit of a name in it, in under 130 units', () => {
    expect(later).toEqual(places(395).map((place) => short(`e${place + 5}`, 'e0', 400)))
    expect(later.filter((say) => say.includes(TURN) || say.includes('202e') || say.length >= 130)).toEqual([])
  })

  it('answers in under a tenth of what 400 whole sentences take', () => {
    expect(JSON.stringify(results).length * 10).toBeLessThan(JSON.stringify(results[0]).length * 400)
  })
})
