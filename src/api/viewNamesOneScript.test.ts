import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { contentOf } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { readScript } from './takeScript'
import { nameTables, resolveUiActions } from './view'

/**
 * The tables of names that the reader of view commands makes of a document last the reading of one script:
 * every label and every name of a layer is read once for all its steps. A caller that hands no tables gets
 * tables for its call alone.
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

/** A marina of so many slips and so many decks, with the count of how often a label or the name of a layer was read. */
function marina(slips: number, decks = 1): { doc: ArchDocument; read: () => number } {
  const doc = createDocument('Marina')
  const readings = { count: 0 }
  doc.layers = Array.from({ length: decks }, (_, at) => createLayer(`Deck ${at} aft`, at, `deck${at}`))
  doc.groundLayerId = 'deck0'
  for (const layer of doc.layers) counting(layer, 'name', readings)
  for (let at = 0; at < slips; at++) {
    const shape = createNode({ id: `slip${at}`, layerId: 'deck0', x: at * 200, z: 0, label: `Slip ${at} East` })
    counting(shape, 'label', readings)
    doc.nodes[shape.id] = shape
  }
  return { doc, read: () => readings.count }
}

/** A script of so many steps, a tenth of a second apart, each with the one action that `action` makes for its number. */
const script = (steps: number, action: (step: number) => unknown): unknown[] => Array.from({ length: steps }, (_, step) => ({ at: step / 10, actions: [action(step)] }))

/** The ids that each step of a script that was taken shows alone. */
function shown(read: ReturnType<typeof readScript>): unknown[] {
  return 'refused' in read ? [read.refused] : read.steps.map(({ actions }) => actions.map((action) => (action.type === 'showOnly' ? action.shapes : action.type === 'focusLayers' ? action.layers : action.type)))
}

describe('the tables of names while one script is read', () => {
  it('reads each of 300 labels once for 100 steps that each name a shape by its label', () => {
    const { doc, read } = marina(300)
    const taken = readScript(doc, script(100, (step) => ({ type: 'showOnly', shapes: [`SLIP  ${step * 3} east`] })), { gif: false })
    expect(shown(taken)).toEqual(Array.from({ length: 100 }, (_, step) => [[`slip${step * 3}`]]))
    expect(read()).toBe(300)
  })

  it('reads each of 60 names of layers once for 100 steps that each name a layer', () => {
    const { doc, read } = marina(2, 60)
    const taken = readScript(doc, script(100, (step) => ({ type: 'focusLayers', layers: [`DECK  ${step % 60} aft`] })), { gif: false })
    expect(shown(taken)).toEqual(Array.from({ length: 100 }, (_, step) => [[`deck${step % 60}`]]))
    expect(read()).toBe(60)
  })

  it('reads each label once for a document that was saved with an inner diagram open', () => {
    const { doc: main, read } = marina(300)
    main.nodes.slip0.explodesTo = 'hold'
    const hold = { layers: main.layers, groundLayerId: main.groundLayerId, nodes: {}, edges: {}, views: [] }
    const saved: ArchDocument = { ...main, ...hold, openDiagramId: 'hold', trail: [{ ...contentOf(main), diagramId: null, viaNodeId: 'slip0' }], diagrams: { hold: { id: 'hold', name: 'Hold', ...hold } } }
    const taken = readScript(saved, script(100, (step) => ({ type: 'showOnly', shapes: [`SLIP  ${step} east`] })), { gif: false })
    expect(shown(taken)).toEqual(Array.from({ length: 100 }, (_, step) => [[`slip${step}`]]))
    expect(read()).toBe(300)
  })

  it('answers the next script by the labels that the document bears then', () => {
    const { doc, read } = marina(3)
    const first = (name: string): unknown => shown(readScript(doc, script(2, () => ({ type: 'showOnly', shapes: [name] })), { gif: false }))
    expect(first('slip 1 EAST')).toEqual([[['slip1']], [['slip1']]])
    Object.defineProperty(doc.nodes.slip1, 'label', { enumerable: true, value: 'Fuel dock' })
    expect(first('FUEL  dock')).toEqual([[['slip1']], [['slip1']]])
    expect(first('slip 1 EAST')).toEqual(['steps[0]: actions[0] (showOnly): "shapes[0]" "slip 1 EAST" is not the id or the label of a shape in the diagram. Did you mean "Slip 0 East" or "Slip 2 East"?'])
    // Three scripts: the two labels that still count were read once for each.
    expect(read()).toBe(3 + 2 + 2 + 4)
  })
})

describe('the tables of names that a caller hands to the reader of view commands', () => {
  it('are made at the first call and asked at the next: no label is read again', () => {
    const { doc, read } = marina(300)
    const tables = nameTables()
    expect(resolveUiActions(doc, { type: 'showOnly', shapes: ['SLIP  7 east'] }, { tables })).toEqual([{ type: 'showOnly', shapes: ['slip7'] }])
    expect(read()).toBe(300)
    expect(resolveUiActions(doc, [{ type: 'showOnly', shapes: ['SLIP  8 east'] }, { type: 'focusLayers', layers: ['DECK 0  AFT'] }], { tables })).toEqual([
      { type: 'showOnly', shapes: ['slip8'] },
      { type: 'focusLayers', layers: ['deck0'] },
    ])
    expect(read()).toBe(301)
  })

  it('are for one call alone where a caller hands none', () => {
    const { doc, read } = marina(300)
    for (let call = 1; call <= 3; call++) {
      expect(resolveUiActions(doc, { type: 'showOnly', shapes: ['SLIP  7 east'] })).toEqual([{ type: 'showOnly', shapes: ['slip7'] }])
      expect(read()).toBe(300 * call)
    }
  })
})
