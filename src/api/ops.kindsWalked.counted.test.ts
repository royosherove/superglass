import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { roomFor } from '../testing/time'
import { BATCH_KINDS_TELL } from './batchKindsTell'
import { OpError } from './fields'
import { applyOps, BATCH_WORK_AT_MOST, MAX_OPS, TOO_MUCH_WORK } from './ops'
import { FORMS } from './testing/batchForms'
import { laidByHand, laidByHandWithSpares } from './testing/drawingsLaidByHand'
import type { Op } from './testing/spotDrawings'

/**
 * Heard at the doors of a batch since the counts were last set to nought: the units that the table told, the units
 * of the shapes counted on their layers, the readings of the factory, and the batches that came to their end.
 */
const heard = vi.hoisted(() => ({ told: 0, layers: 0, factory: 0, ended: 0 }))
const NOTHING_HEARD = { told: 0, layers: 0, factory: 0, ended: 0 }

vi.mock('./batchKindsTell', async (importOriginal) => {
  const real = await importOriginal<typeof import('./batchKindsTell')>()
  const toldBeforehand: typeof real.toldBeforehand = (kind, diagram) => {
    const told = real.toldBeforehand(kind, diagram)
    heard.told += told
    return told
  }
  const toldOfDocument: typeof real.toldOfDocument = (kind, diagrams) => {
    const told = real.toldOfDocument(kind, diagrams)
    heard.told += told
    return told
  }
  return { ...real, toldBeforehand, toldOfDocument }
})

// A count of the layers before an operation is followed by one after it: each shape is heard twice. The count itself is the real one.
vi.mock('../model/layersLeft', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/layersLeft')>()
  const thingsOnLayers: typeof real.thingsOnLayers = (nodes) => {
    heard.layers += 2 * Object.keys(nodes).length
    return real.thingsOnLayers(nodes)
  }
  return { ...real, thingsOnLayers }
})

vi.mock('../factory/engine', async (importOriginal) => {
  const real = await importOriginal<typeof import('../factory/engine')>()
  const readFactory: typeof real.readFactory = (...given) => {
    heard.factory++
    return real.readFactory(...given)
  }
  return { ...real, readFactory }
})

vi.mock('./packsForBatch', async (importOriginal) => {
  const real = await importOriginal<typeof import('./packsForBatch')>()
  const outlinesSaid: typeof real.outlinesSaid = (before, after) => {
    heard.ended++
    return real.outlinesSaid(before, after)
  }
  return { ...real, outlinesSaid }
})

/** Carries a batch out with the counts at nought before it; says the drawing. */
function carriedOut(doc: ArchDocument, ops: Op[]): ArchDocument {
  Object.assign(heard, NOTHING_HEARD)
  return applyOps(doc, ops).doc
}

/** Where a batch is refused and with what: the index and the whole sentence. */
function refusal(doc: ArchDocument, ops: Op[]): { index: number; message: string } {
  try {
    carriedOut(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, message: error.message }
    throw error
  }
  throw new Error('the batch was carried out')
}

/** The index of the first operation, never the first of its batch, that takes the count past the number, by what each operation tells in turn. */
function firstPast(tells: (nth: number) => number, count: number): number {
  let told = 0
  for (let nth = 0; nth < count; nth++) {
    told += tells(nth)
    if (told > BATCH_WORK_AT_MOST && nth > 0) return nth
  }
  throw new Error('the batch stays under the number')
}

const T = BATCH_KINDS_TELL
/** Twice the shapes of the drawing: the count of the layers around an operation that may take the last thing off one. */
const layers = (shapes: number): number => 2 * shapes
const wrapOf = (id: string, shapes: string[]): Op => ({ op: 'wrapShapes', id, shapes, label: `Cell ${id}` })
/** The nth wrap of two spares that no other wrap names. */
const wrapOfSpares = (nth: number): Op => wrapOf(`cell${nth}`, [`spare${2 * nth}`, `spare${2 * nth + 1}`])

/** A drawing of few shapes and as many connectors as a diagram nearly holds, with spares to wrap. */
const CROWDED = { shapes: 200, connectors: 39_000, spares: 80 } as const

describe('a wrap tells the count of the work of its batch the connectors of its diagram', () => {
  it('forty wraps of two shapes each on a drawing of 39,000 connectors are refused where the table says; the drawing stays as it was and the wraps before are carried out as a batch', () => {
    const drawing = laidByHandWithSpares(CROWDED.shapes, CROWDED.connectors, CROWDED.spares)
    const before = JSON.stringify(drawing)
    const ops = Array.from({ length: CROWDED.spares / 2 }, (_, nth) => wrapOfSpares(nth))
    // Each wrap leaves one shape fewer in the diagram, and every connector where it was.
    const index = firstPast((nth) => layers(CROWDED.shapes + CROWDED.spares - nth) + T.wrapShapes.connectors * CROWDED.connectors, ops.length)
    expect(index).toBeGreaterThan(0)
    expect(refusal(drawing, ops)).toEqual({ index, message: `ops[${index}] (wrapShapes): ${TOO_MUCH_WORK}` })
    expect(heard.told + heard.layers).toBeGreaterThan(BATCH_WORK_AT_MOST)
    expect(heard.ended).toBe(0)
    expect(JSON.stringify(drawing)).toBe(before)
    const wrapped = carriedOut(drawing, ops.slice(0, index))
    expect(heard.told + heard.layers).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    expect(heard.ended).toBe(1)
    expect(Object.keys(wrapped.nodes)).toHaveLength(CROWDED.shapes + CROWDED.spares - index)
  }, roomFor(120))

  it('the form with a zone laid around each of 800 shapes holds no connector: it is carried out, and the table tells nothing beside the layers', () => {
    const { doc, ops } = FORMS['800 shapes on a drawing of 2,000, a zone laid around each and one that stood']()
    expect(ops.filter((op) => op.op === 'wrapShapes')).toHaveLength(800)
    carriedOut(doc, ops)
    expect(heard.told).toBe(0)
    expect(heard.layers).toBeGreaterThan(0)
    expect(heard.told + heard.layers).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
  }, roomFor(120))

  it('every example with a wrap of two shapes of its main diagram and the unwrap of it: carried out, and it tells a quarter of the number at the most', () => {
    const leftOut: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const [first, second] = Object.keys(doc.nodes)
      try {
        carriedOut(doc, [wrapOf('cellOfTwo', [first, second]), { op: 'unwrapShape', shape: 'cellOfTwo' }])
      } catch (error) {
        if (!(error instanceof OpError) || error.message.endsWith(TOO_MUCH_WORK)) throw error
        leftOut.push(`${id}: ${error.message}`)
        continue
      }
      expect(heard.told + heard.layers, id).toBeGreaterThan(0)
      expect(heard.told + heard.layers, id).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
    }
    // Examples that refuse the wrap or the unwrap for a reason of their own.
    expect(leftOut).toEqual([])
  }, roomFor(120))
})

/** The shapes and the connectors of every diagram of a document. */
function heldByAll(doc: ArchDocument): { shapes: number; things: number } {
  const diagrams = [doc, ...Object.values(doc.diagrams ?? {})]
  const shapes = diagrams.reduce((sum, diagram) => sum + Object.keys(diagram.nodes).length, 0)
  return { shapes, things: diagrams.reduce((sum, diagram) => sum + Object.keys(diagram.edges).length, shapes) }
}

/** A page of so many bays and runs with the shape Yard, whose diagram inside holds `cells` shapes that each hold two parts. */
function yardOfCells(shapes: number, connectors: number, cells: number): ArchDocument {
  const parts = Array.from({ length: 2 * cells }, (_, nth) => ({ op: 'addShape', diagram: 'Yard floor', id: `part${nth}`, label: `Part ${nth}`, position: { x: nth * 220, z: 0 } }))
  const wraps = Array.from({ length: cells }, (_, nth) => ({ ...wrapOf(`cell${nth}`, [`part${2 * nth}`, `part${2 * nth + 1}`]), diagram: 'Yard floor' }))
  return applyOps(laidByHand(shapes, connectors), [{ op: 'addShape', id: 'yard', label: 'Yard', position: { x: -2_000, z: -2_000 } }, { op: 'createSubDiagram', shape: 'yard', name: 'Yard floor' }, ...parts, ...wraps]).doc
}

describe('an unwrap tells the count of the work of its batch the whole document', () => {
  it('a wrap of two shapes and the unwrap of it by turns on a drawing of 39,000 connectors: refused where the table says, and the drawing stays as it was', () => {
    const { shapes, connectors } = CROWDED
    const drawing = laidByHandWithSpares(shapes, connectors, 2)
    const before = JSON.stringify(drawing)
    const ops = Array.from({ length: 40 }, (_, nth) => (nth % 2 === 0 ? wrapOf(`cell${nth}`, ['spare0', 'spare1']) : { op: 'unwrapShape', shape: `cell${nth - 1}` }))
    // A wrap finds the page with its two spares; an unwrap finds one shape for the two, which stand in the diagram inside.
    const index = firstPast((nth) => (nth % 2 === 0 ? layers(shapes + 2) + T.wrapShapes.connectors * connectors : layers(shapes + 3) + T.unwrapShape.document * (shapes + 3 + connectors)), ops.length)
    expect(refusal(drawing, ops)).toEqual({ index, message: `ops[${index}] (${index % 2 === 0 ? 'wrapShapes' : 'unwrapShape'}): ${TOO_MUCH_WORK}` })
    expect(heard.ended).toBe(0)
    expect(JSON.stringify(drawing)).toBe(before)
    carriedOut(drawing, ops.slice(0, index))
    expect(heard.told + heard.layers).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    expect(heard.ended).toBe(1)
  }, roomFor(120))

  it('unwraps in a diagram of a few shapes inside a shape of a large document are refused where the document says, and the refused one reads no factory', () => {
    const drawing = yardOfCells(2_000, 3_000, 70)
    const before = JSON.stringify(drawing)
    const held = heldByAll(drawing)
    const ops = Array.from({ length: 70 }, (_, nth) => ({ op: 'unwrapShape', diagram: 'Yard floor', shape: `cell${nth}` }))
    // Each unwrap takes its shape away and leaves the two parts in the diagram around it.
    const index = firstPast((nth) => layers(held.shapes - nth) + T.unwrapShape.document * (held.things - nth), ops.length)
    expect(index).toBeGreaterThan(0)
    expect(refusal(drawing, ops)).toEqual({ index, message: `ops[${index}] (unwrapShape): ${TOO_MUCH_WORK}` })
    // One reading of the factory for each unwrap that was carried out, none for the one refused.
    expect(heard.factory).toBe(index)
    expect(heard.ended).toBe(0)
    expect(JSON.stringify(drawing)).toBe(before)
  }, roomFor(120))
})

/** What a setSankey tells on a diagram of so many shapes and connectors. */
const sankeyTells = (shapes: number, connectors: number): number => T.setSankey.shapes * shapes + T.setSankey.connectors * connectors
/** A Sankey of its own: two bars and the band between them. */
const sankeyOfTwo = (nth: number): Op => ({ op: 'setSankey', links: [{ from: `Mill ${nth}`, to: `Shop ${nth}`, value: 3 + nth }] })
/** The band of a Sankey laid again with another amount, and nothing more. */
const bandAgain = (sankey: string, from: string, to: string) => (nth: number): Op => ({ op: 'setSankey', sankey, links: [{ from, to, value: 1 + (nth % 50) }] })

describe('a change of a Sankey tells the count of the work of its batch the shapes and the connectors of its diagram', () => {
  it('10,000 changes of one Sankey by links alone on a drawing of 2,000 shapes and 3,000 connectors are refused where the table says; the drawing stays as it was and the changes before are carried out as a batch', () => {
    const drawing = applyOps(laidByHand(2_000, 3_000), [sankeyOfTwo(0)]).doc
    const before = JSON.stringify(drawing)
    const ops = Array.from({ length: MAX_OPS }, (_, nth) => bandAgain('sk1', 'Mill 0', 'Shop 0')(nth))
    // A band laid again makes no shape and no connector.
    const index = firstPast(() => sankeyTells(Object.keys(drawing.nodes).length, Object.keys(drawing.edges).length), ops.length)
    expect(index).toBeGreaterThan(0)
    expect(refusal(drawing, ops)).toEqual({ index, message: `ops[${index}] (setSankey): ${TOO_MUCH_WORK}` })
    expect(heard.layers).toBe(0)
    expect(heard.ended).toBe(0)
    expect(JSON.stringify(drawing)).toBe(before)
    carriedOut(drawing, ops.slice(0, index))
    expect(heard.told).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    expect(heard.ended).toBe(1)
  }, roomFor(120))

  it('a new Sankey each time: on a drawing of 39,000 connectors the count speaks before a diagram holds its 200 Sankeys, on a small one the 200 speak and the count does not', () => {
    const news = Array.from({ length: 201 }, (_, nth) => sankeyOfTwo(nth))
    const { shapes, connectors } = CROWDED
    // Each new Sankey leaves two bars and a band more.
    const index = firstPast((nth) => sankeyTells(shapes + 2 * nth, connectors + nth), news.length)
    expect(index).toBeLessThan(200)
    expect(refusal(laidByHand(shapes, connectors), news)).toEqual({ index, message: `ops[${index}] (setSankey): ${TOO_MUCH_WORK}` })
    const said = refusal(laidByHand(6, 5), news)
    expect(said.message.endsWith(TOO_MUCH_WORK), said.message).toBe(false)
    expect(heard.told).toBe(Array.from({ length: 201 }, (_, nth) => sankeyTells(6 + 2 * nth, 5 + nth)).reduce((sum, told) => sum + told, 0))
  }, roomFor(120))

  it('every example that holds a Sankey with ten changes of it, and an example with a Sankey that the batch makes: carried out, and it tells a quarter of the number at the most', () => {
    const withOne = SAMPLES.filter(({ id }) => Object.keys(loadSample(id)!.sankeys ?? {}).length > 0).map(({ id }) => id)
    expect(withOne.length).toBeGreaterThan(0)
    for (const id of withOne) {
      const doc = loadSample(id)!
      const [sankey] = Object.keys(doc.sankeys!)
      const band = Object.values(doc.edges).find((edge) => edge.sankey === sankey)!
      carriedOut(doc, Array.from({ length: 10 }, (_, nth) => bandAgain(sankey, band.source.nodeId, band.target.nodeId)(nth)))
      expect(heard.told, id).toBe(10 * sankeyTells(Object.keys(doc.nodes).length, Object.keys(doc.edges).length))
      expect(heard.told + heard.layers, id).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
    }
    const without = loadSample(SAMPLES.find(({ id }) => !withOne.includes(id))!.id)!
    const made = carriedOut(without, [sankeyOfTwo(0), ...Array.from({ length: 10 }, (_, nth) => bandAgain('sk1', 'Mill 0', 'Shop 0')(nth))])
    expect(Object.keys(made.sankeys ?? {})).toEqual(['sk1'])
    expect(heard.told).toBeGreaterThan(0)
    expect(heard.told + heard.layers).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
  }, roomFor(120))
})
