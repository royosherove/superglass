import { describe, expect, it, vi } from 'vitest'
import { MADE_DRAWINGS } from '../geometry/testing/madeDrawings'
import { everyConnector } from '../geometry/testing/routesHeld'
import { fontSaid, inFont } from '../look/testing/fontsMadeUp'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { openLaidApart } from '../model/layersApart'
import type { ArchDocument, ID, ShapeKind } from '../model/types'
import { exampleDocument, examples } from '../samples/list'
import { checkContent } from './check'
import { measureDrawing, planTidy } from './connectorTidy'
import { crowded } from './testing/yard'

/**
 * A tidy asks of the connectors that may loop over themselves whether they do, and answers as the check of the whole
 * drawing. It asks no more than that: the names of the shapes are not read for it.
 */

vi.mock('./check', async (importOriginal) => {
  const real = await importOriginal<typeof import('./check')>()
  return { ...real, checkContent: vi.fn(real.checkContent) }
})

/** The connectors that loop over themselves, by the check of the whole drawing. */
const loopsFound = (doc: ArchDocument): number => new Set(checkContent(doc, doc, null).flatMap(({ kind, connectors }) => (kind === 'loop' ? connectors : []))).size

/** The drawing with each connector held to leave at the left and to arrive at the right: many go round their own end. */
const heldAway = (doc: ArchDocument): ArchDocument => everyConnector(doc, (edge) => ({ ...edge, source: { ...edge.source, side: 'w' }, target: { ...edge.target, side: 'e' } }))

describe('the connectors that loop over themselves in a tidy are those that the check finds', () => {
  it.each(MADE_DRAWINGS.map(({ name, make }) => ({ name, make })))('as it is made and with its sides held: $name', ({ make }) => {
    const held = heldAway(make())
    for (const doc of [make(), held]) expect(measureDrawing(doc).round).toBe(loopsFound(doc))
    expect(measureDrawing(held).round, 'loops to find').toBeGreaterThan(0)
  })

  it.each(examples())('in every example: $id', (example) => {
    const doc = openLaidApart(exampleDocument(example))
    for (const one of [doc, heldAway(doc)]) expect(measureDrawing(one).round).toBe(loopsFound(one))
  })

  it('in the font of a brand, in which the wide name of a shape turns a connector round', () => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    const stand = (id: ID, kind: ShapeKind, x: number, z: number): void => {
      doc.nodes[id] = createNode({ id, layerId, kind, x, z, label: 'bread and butter' })
    }
    stand('baker', 'person', 300, 0)
    stand('oven', 'cylinder', 150, 140)
    doc.edges.bakes = createEdge({ id: 'bakes', source: 'baker', target: 'oven', sourceSide: 'w', targetSide: 'e' })
    const wide = inFont(doc, fontSaid(3000))
    expect(loopsFound(doc), 'in the usual font').toBe(0)
    expect(measureDrawing(doc).round).toBe(0)
    expect(loopsFound(wide), 'in the wide one').toBe(1)
    expect(measureDrawing(wide).round).toBe(1)
  })
})

it('a tidy of shapes with long names makes no check of the whole drawing, and takes no more work than one of short names', () => {
  const told = (letters: number): number => {
    const doc = crowded(12, 24)
    // On the face of a box a name turns no connector: the two drawings differ in their letters alone.
    for (const node of Object.values(doc.nodes)) Object.assign(node, { kind: 'box', label: 'flour and water '.repeat(Math.ceil(letters / 16)).slice(0, letters) })
    let units = 0
    planTidy(doc, Object.keys(doc.edges), true, undefined, (more) => (units += more))
    return units
  }
  const short = told(12)
  vi.mocked(checkContent).mockClear()
  expect(told(8_000)).toBe(short)
  expect(checkContent).not.toHaveBeenCalled()
})
