import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, DiagramContent } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { applyOps, createFromOps, type Op } from './ops'
import { legendsStanding } from './legendStanding'

const layersOf = (diagram: DiagramContent | undefined): string[] | undefined => diagram?.layers.map((layer) => layer.name)
const lowestOf = (diagram: DiagramContent): string => diagram.layers[0].id

/** A bakery on a layer of its own: the drawing whose shape is given a diagram inside. */
const bakery = (): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addLayer', name: 'Shop' },
    { op: 'addShape', label: 'Bakery', layer: 'Shop' },
  ]).doc

const INSIDE: Op = { op: 'createSubDiagram', shape: 'Bakery' }
const PEOPLE: Op = { op: 'addLayer', name: 'People', diagram: 'g1' }
const OVENS: Op = { op: 'addLayer', name: 'Ovens', diagram: 'g1' }
const BAKER: Op = { op: 'addShape', label: 'Baker', layer: 'People', diagram: 'g1' }
const OVEN: Op = { op: 'addShape', label: 'Oven', layer: 'Ovens', diagram: 'g1' }
const WORKS: Op = { op: 'connect', from: 'Baker', to: 'Oven', diagram: 'g1' }

const GONE = 'Created sub-diagram g1; its empty first layer "Layer 1" was not needed and is gone.'
const STAYS = 'Created sub-diagram g1. It starts with one empty layer, "Layer 1": use it, or rename it.'
const GONE_LATER = 'The empty first layer "Layer 1" was not needed and is gone.'

function refusal(from: ArchDocument, ops: Op[]): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the operations were applied')
}

describe('the empty first layer of a diagram inside a shape', () => {
  it('goes at the end of the batch that made the diagram and gave it layers, and the answer says so', () => {
    const { doc, results } = applyOps(bakery(), [INSIDE, OVENS, PEOPLE, BAKER, OVEN, WORKS])
    const inside = doc.diagrams!.g1
    expect(layersOf(inside)).toEqual(['Ovens', 'People'])
    expect(inside.groundLayerId).toBe(lowestOf(inside))
    expect(results[0]).toEqual({ op: 'createSubDiagram', id: 'g1', created: true, say: GONE })
  })

  it('goes where the batch that made the diagram gave it layers and no shape yet', () => {
    expect(layersOf(applyOps(bakery(), [INSIDE, OVENS, PEOPLE]).doc.diagrams!.g1)).toEqual(['Ovens', 'People'])
  })

  it('stays where the batch gave the diagram no layer, and the answer says what to do with it', () => {
    const { doc, results } = applyOps(bakery(), [INSIDE])
    expect(layersOf(doc.diagrams!.g1)).toEqual(['Layer 1'])
    expect(results[0].say).toBe(STAYS)
  })

  it('stays with a shape on it, and the answer says nothing of an empty layer', () => {
    const { doc, results } = applyOps(bakery(), [INSIDE, PEOPLE, BAKER, { op: 'addShape', label: 'Flour', diagram: 'g1' }])
    expect(layersOf(doc.diagrams!.g1)).toEqual(['Layer 1', 'People'])
    expect(results[0]).toEqual({ op: 'createSubDiagram', id: 'g1', created: true })
  })

  it.each<[string, Partial<Op>]>([
    ['named', { name: 'Yard' }],
    ['coloured', { color: 'teal' }],
    ['locked', { locked: true }],
    ['hidden', { visible: false }],
    ['moved', { index: 1 }],
    ['moved and moved back', { index: 0 }],
    ['given a sheet of its own', { solid: 0.5 }],
  ])('stays where the batch says that it is %s', (_, change) => {
    const { doc, results } = applyOps(bakery(), [INSIDE, PEOPLE, BAKER, { op: 'updateLayer', layer: 'Layer 1', diagram: 'g1', ...change } as Op])
    expect(doc.diagrams!.g1.layers).toHaveLength(2)
    expect(results[0].say).toBeUndefined()
  })

  it('goes in a later batch that gives the empty diagram layers and a shape, and the first of them says so', () => {
    const made = applyOps(bakery(), [INSIDE]).doc
    const { doc, results } = applyOps(parseDocument(serializeDocument(made)).doc, [OVENS, PEOPLE, BAKER, OVEN])
    expect(layersOf(doc.diagrams!.g1)).toEqual(['Ovens', 'People'])
    expect(results.map((result) => result.say)).toEqual([GONE_LATER, undefined, undefined, undefined])
  })

  it('stays where a diagram is built one operation a batch', () => {
    const doc = [INSIDE, OVENS, PEOPLE, BAKER, OVEN].reduce((drawing, op) => applyOps(drawing, [op]).doc, bakery())
    expect(layersOf(doc.diagrams!.g1)).toEqual(['Layer 1', 'Ovens', 'People'])
  })

  it('stays in a diagram that held a second layer before the batch', () => {
    const before = applyOps(applyOps(bakery(), [INSIDE]).doc, [PEOPLE]).doc
    expect(layersOf(applyOps(before, [OVENS, OVEN]).doc.diagrams!.g1)).toEqual(['Layer 1', 'People', 'Ovens'])
  })

  it('is taken out by the batch itself as ever, and the answer claims nothing of its own', () => {
    const { doc, results } = applyOps(bakery(), [INSIDE, OVENS, PEOPLE, { op: 'removeLayer', layer: 'Layer 1', diagram: 'g1' }, BAKER, OVEN])
    expect(layersOf(doc.diagrams!.g1)).toEqual(['Ovens', 'People'])
    expect(results[0].say).toBeUndefined()
    expect(results[3]).toMatchObject({ op: 'removeLayer', removedShapes: [] })
  })

  it('leaves its id used up: a layer that a later batch adds has an id of its own', () => {
    const { doc, results } = applyOps(bakery(), [INSIDE, OVENS, OVEN])
    const added = applyOps(doc, [PEOPLE]).results[0].id
    expect(added).not.toBe(results[1].id)
    expect(doc.diagrams!.g1.layers.map((layer) => layer.id)).toEqual([results[1].id])
  })

  it('is told of where a later batch asks for it by its name', () => {
    const built = applyOps(bakery(), [INSIDE, OVENS, OVEN]).doc
    const message = refusal(built, [{ op: 'removeLayer', layer: 'Layer 1', diagram: 'g1' }])
    expect(message).toContain('"Layer 1" is not the id or the name of a layer in')
    expect(message).toContain('The empty first layer of a diagram goes by itself when a batch gives the diagram layers of its own.')
    expect(refusal(built, [{ op: 'removeLayer', layer: 'Cellar', diagram: 'g1' }])).not.toContain('goes by itself')
  })

  it('stands in none of twenty diagrams that one batch makes, each with layers of its own and a legend', () => {
    const shops = Array.from({ length: 20 }, (_, at) => `Bakery ${at + 1}`)
    const ops = shops.flatMap((shop, at): Op[] => {
      const inside = (op: Op): Op => ({ ...op, diagram: `g${at + 1}` }) as Op
      return [{ op: 'addShape', label: shop }, { op: 'createSubDiagram', shape: shop }, ...[OVENS, PEOPLE, BAKER, OVEN, WORKS, { op: 'addLegend' } as Op].map(inside)]
    })
    const inside = Object.values(createFromOps('Town', ops).doc.diagrams!)
    expect(inside).toHaveLength(20)
    for (const diagram of inside) expect(layersOf(diagram)).toEqual(['Ovens', 'People'])
  })
})

describe('the empty first layer of the main diagram', () => {
  const SHELF: Op[] = [{ op: 'addLayer', name: 'Shelf' }, { op: 'addShape', label: 'Bread', layer: 'Shelf' }]

  it('goes from a drawing that held nothing, by the same rule', () => {
    const { doc, results } = applyOps(createDocument('Shop'), SHELF)
    expect(layersOf(doc)).toEqual(['Shelf'])
    expect(doc.groundLayerId).toBe(lowestOf(doc))
    expect(results[0].say).toBe(GONE_LATER)
  })

  it('stays in a drawing that held a shape before the batch', () => {
    const held = applyOps(createDocument('Shop'), [{ op: 'addShape', label: 'Till' }]).doc
    expect(layersOf(applyOps(held, [...SHELF, { op: 'moveToLayer', shape: 'Till', layer: 'Shelf' }]).doc)).toEqual(['Shelf'])
    expect(layersOf(applyOps(held, SHELF).doc)).toEqual(['Layer 1', 'Shelf'])
  })

  it('stays in a new drawing whose batch gave it a colour', () => {
    expect(layersOf(createFromOps('Shop', [{ op: 'updateLayer', layer: 'Layer 1', color: 'teal' }, ...SHELF]).doc)).toEqual(['Layer 1', 'Shelf'])
  })
})

describe('a legend that is told no layer', () => {
  const legendOn = (diagram: DiagramContent): string | undefined => diagram.layers.find((layer) => layer.id === legendsStanding(diagram).zones[0].layerId)?.name

  it('stands on the lowest layer that holds something while the ground is the empty first layer', () => {
    const { doc } = applyOps(bakery(), [INSIDE, OVENS, PEOPLE, BAKER, { op: 'addShape', label: 'Shaper', layer: 'People', diagram: 'g1' }, { op: 'connect', from: 'Baker', to: 'Shaper', diagram: 'g1' }, { op: 'addLegend', diagram: 'g1' }])
    expect(legendOn(doc.diagrams!.g1)).toBe('People')
    expect(layersOf(doc.diagrams!.g1)).toEqual(['Ovens', 'People'])
  })

  it('stands on the ground layer where that one holds something, or was named', () => {
    const drawn: Op[] = [INSIDE, OVENS, PEOPLE, BAKER, OVEN, WORKS]
    const used = applyOps(bakery(), [...drawn, { op: 'addShape', label: 'Flour', diagram: 'g1' }, { op: 'addLegend', diagram: 'g1' }]).doc
    const named = applyOps(bakery(), [...drawn, { op: 'updateLayer', layer: 'Layer 1', name: 'Notes', diagram: 'g1' }, { op: 'addLegend', diagram: 'g1' }]).doc
    expect([legendOn(used.diagrams!.g1), legendOn(named.diagrams!.g1)]).toEqual(['Layer 1', 'Notes'])
  })

  it('stands where it is told to, on the first layer too', () => {
    const { doc } = applyOps(bakery(), [INSIDE, OVENS, PEOPLE, BAKER, OVEN, WORKS, { op: 'addLegend', layer: 'Layer 1', diagram: 'g1' }])
    expect(legendOn(doc.diagrams!.g1)).toBe('Layer 1')
  })
})
