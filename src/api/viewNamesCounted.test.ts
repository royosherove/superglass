import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { resolveUiActions, UiActionError } from './view'

/**
 * How often the reader of view commands reads what is written on a shape or a layer: a fixed number of times
 * each, whatever the count of names, and anew at every call.
 */

/** Makes one text of a shape or a layer count each reading of it. */
function counting<Bearer extends object>(bearer: Bearer, key: keyof Bearer & string, readings: { count: number }): void {
  const text = bearer[key]
  Object.defineProperty(bearer, key, {
    enumerable: true,
    get: () => {
      readings.count++
      return text
    },
  })
}

/** Berths in a row, with the count of how often the label of any of them was read. */
function berths(count: number): { doc: ArchDocument; ids: ID[]; labels: string[]; read: () => number } {
  const doc = createDocument('Berths')
  const readings = { count: 0 }
  const labels = Array.from({ length: count }, (_, at) => `Berth ${at} North`)
  labels.forEach((label, at) => {
    const shape = createNode({ id: `berth${at}`, layerId: doc.groundLayerId, x: at * 200, z: 0, label })
    counting(shape, 'label', readings)
    doc.nodes[shape.id] = shape
  })
  return { doc, ids: Object.keys(doc.nodes), labels, read: () => readings.count }
}

/** So many names, taken in turn from a list. */
const inTurn = (count: number, from: readonly string[]): string[] => Array.from({ length: count }, (_, at) => from[at % from.length])

/** The shapes that two `select` actions of one call make of two lists of names. */
function selected(doc: ArchDocument, first: string[], second: string[]): ID[][] {
  return resolveUiActions(doc, [{ type: 'select', shapes: first }, { type: 'select', shapes: second }]).map((action) => ((action.type === 'select' && action.shapes) || []))
}

describe('the labels and the names of layers that the reader of view commands reads', () => {
  it('reads each of 2,000 labels once for 9,000 names as written in the two lists of one call', () => {
    const { doc, ids, labels, read } = berths(2000)
    const names = inTurn(9000, labels)
    expect(selected(doc, names.slice(0, 4500), names.slice(4500))).toEqual([ids, [...ids.slice(500), ...ids.slice(0, 500)]])
    expect(read()).toBe(2000)
  })

  it('reads each of 300 labels once for 3,000 names in another case and spacing', () => {
    const { doc, ids, labels, read } = berths(300)
    const names = inTurn(3000, labels).map((label) => ` ${label.toUpperCase().replace(/ /g, '  ')}`)
    expect(selected(doc, names, [])).toEqual([ids, []])
    expect(read()).toBe(300)
  })

  it('reads no label for 9,000 ids', () => {
    const { doc, ids, read } = berths(2000)
    const names = inTurn(9000, ids)
    expect(selected(doc, names.slice(0, 4500), names.slice(4500))).toEqual([ids, [...ids.slice(500), ...ids.slice(0, 500)]])
    expect(read()).toBe(0)
  })

  it('reads each of 200 names of layers once for 5,000 names in another case that name the last layer', () => {
    const doc = createDocument('Decks')
    const readings = { count: 0 }
    doc.layers = Array.from({ length: 200 }, (_, at) => createLayer(`Deck ${at} aft`, at, `deck${at}`))
    doc.groundLayerId = 'deck0'
    for (const layer of doc.layers) counting(layer, 'name', readings)
    expect(resolveUiActions(doc, { type: 'focusLayers', layers: inTurn(5000, ['DECK  199 AFT']) })).toEqual([{ type: 'focusLayers', layers: ['deck199'] }])
    expect(readings.count).toBe(200)
  })

  it('answers each call by the labels that the document bears at that call', () => {
    const doc = createDocument('Quay')
    doc.nodes.crane = createNode({ id: 'crane', layerId: doc.groundLayerId, x: 0, z: 0, label: 'Gantry' })
    expect(selected(doc, ['gantry'], ['Gantry'])).toEqual([['crane'], ['crane']])
    doc.nodes.crane.label = 'Derrick'
    expect(selected(doc, ['derrick'], ['Derrick'])).toEqual([['crane'], ['crane']])
    expect(() => selected(doc, ['gantry'], [])).toThrow(UiActionError)
  })
})
