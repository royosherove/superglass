import { describe, expect, it } from 'vitest'
import { backgroundOf, documentBackground } from './backgroundOf'
import { createDocument, createNode } from './defaults'
import { diagramAsDocument, newSubDiagram } from './diagrams'
import type { ArchDocument, DocSettings } from './types'
import { useDoc } from '../store/docStore'

/** A drawing whose settings say this of the background. */
function drawnOn(background: string): ArchDocument {
  const doc = createDocument()
  return { ...doc, settings: { ...doc.settings, background } }
}

/** A drawing with a press, a pump inside the press and a valve inside the pump, each shape with a diagram of its own but the last. */
function threeDeep(background: string): ArchDocument {
  const doc = drawnOn(background)
  const shape = (id: string, layerId: string, explodesTo?: string) => ({ [id]: { ...createNode({ layerId, id }), ...(explodesTo && { explodesTo }) } })
  const press = newSubDiagram('Inside the press', 'g_press')
  const pump = newSubDiagram('Inside the pump', 'g_pump')
  press.nodes = shape('pump', press.layers[0].id, 'g_pump')
  pump.nodes = shape('valve', pump.layers[0].id)
  return { ...doc, nodes: shape('press', doc.layers[0].id, 'g_press'), diagrams: { g_press: press, g_pump: pump } }
}

const SAID: [string, string][] = [
  ['a colour of six digits', '#1f6f5c'],
  ['a colour of three digits', '#3a9'],
  ['a colour in capitals', '#C0FFEE'],
  ['a named colour', 'rebeccapurple'],
  ['a text that is no colour', 'the wall of the plant'],
  ['an empty text', ''],
]

describe('the background that the diagram on the stage is drawn on', () => {
  it.each(SAID)('is the value under the word as it stands: %s', (_, said) => {
    expect(backgroundOf(drawnOn(said))).toBe(said)
  })

  it('is nothing, and nothing is thrown, where the settings of a document made in memory say no background', () => {
    expect(backgroundOf({ settings: {} as DocSettings })).toBeUndefined()
  })

  it('is asked of the settings and of nothing beside them', () => {
    expect(backgroundOf({ settings: drawnOn('#204060').settings })).toBe('#204060')
  })

  it('is the background of the document for a diagram inside a shape that is made a document of its own', () => {
    const doc = drawnOn('#2b1d3a')
    doc.nodes.press = { ...createNode({ layerId: doc.layers[0].id, id: 'press' }), explodesTo: 'g_press' }
    doc.diagrams = { g_press: newSubDiagram('Inside the press', 'g_press') }
    const inside = diagramAsDocument(doc, 'g_press')
    expect(inside?.id).toBe('g_press')
    expect(inside && backgroundOf(inside)).toBe('#2b1d3a')
  })
})

describe('the background that the document says', () => {
  it.each(SAID)('is the value under the word of its settings as it stands: %s', (_, said) => {
    expect(documentBackground(drawnOn(said))).toBe(said)
  })

  it('is nothing, and nothing is thrown, where the settings say no background', () => {
    expect(documentBackground({ settings: {} as DocSettings })).toBeUndefined()
  })

  it('is the word of the document for a diagram inside a shape that is made a document of its own', () => {
    const inside = diagramAsDocument(threeDeep('#2b1d3a'), 'g_press')
    expect(inside?.id).toBe('g_press')
    expect(inside && documentBackground(inside)).toBe('#2b1d3a')
  })

  it('is the word of the document at the root and with the diagram of a shape open one level down and two, letter for letter what the reader of the stage answers', () => {
    useDoc.getState().setDocument(threeDeep('#5A3E1b'))
    const open = [useDoc.getState().doc]
    for (const shape of ['press', 'pump']) {
      useDoc.getState().enterDiagram(shape)
      open.push(useDoc.getState().doc)
    }
    expect(open.map((doc) => Object.keys(doc.nodes))).toEqual([['press'], ['pump'], ['valve']])
    expect(open.map((doc) => [documentBackground(doc), backgroundOf(doc)])).toEqual(Array(3).fill(['#5A3E1b', '#5A3E1b']))
  })
})
