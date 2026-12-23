import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheetBox, keepSheetShape, sheetBoxKept } from '../model/layerSheet'
import { applyLayerSplit, planLayerSplit } from '../model/layerSplit'
import type { LayerSplit } from '../model/layerSplit'
import { sheetBoxRect } from '../model/sheetPlace'
import { keepBeside, storeyRuns } from '../model/storey'
import { stackOf } from '../model/testing/storeyStack'
import type { ArchDocument, ID } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps, TOO_MUCH_ARRANGING } from './ops'
import type { OpResult } from './ops'
import { describeDocument } from './outline'

/** How often the shapes of a drawing were walked by the plan of a split and by its carrying out, as the rows of the model count a walk. */
const walked = vi.hoisted(() => ({ plan: 0, carry: 0 }))

vi.mock('../model/layerSplit', async (original) => {
  const real = await original<typeof import('../model/layerSplit')>()
  const counting = <T extends object>(nodes: T, told: 'plan' | 'carry'): T => new Proxy(nodes, { ownKeys: (target) => ((walked[told] += 1), Reflect.ownKeys(target)) })
  return {
    ...real,
    planLayerSplit: ((diagram, layer, selected) => real.planLayerSplit({ ...diagram, nodes: counting(diagram.nodes, 'plan') }, layer, selected)) as typeof real.planLayerSplit,
    applyLayerSplit: ((diagram, split, id) => real.applyLayerSplit({ ...diagram, nodes: counting(diagram.nodes, 'carry') }, split, id)) as typeof real.applyLayerSplit,
  }
})

/*
 * `splitLayer`, and `mergeLayers` as the way back. Cellar holds Barrel; Bakery over it holds Oven, Sieve, Churn
 * and Ladle; Attic over that holds Lamp.
 */
function bakery(): ArchDocument {
  const doc = createDocument('Loaves')
  doc.layers = [createLayer('Cellar', 0, 'cel'), createLayer('Bakery', 1, 'bak'), createLayer('Attic', 2, 'att')]
  doc.groundLayerId = 'cel'
  const shapes = [
    createNode({ id: 'barrel', layerId: 'cel', x: 0, z: 0, label: 'Barrel' }),
    createNode({ id: 'oven', layerId: 'bak', x: 0, z: 0, label: 'Oven' }),
    createNode({ id: 'sieve', layerId: 'bak', x: 200, z: 0, label: 'Sieve' }),
    createNode({ id: 'churn', layerId: 'bak', x: 400, z: 0, label: 'Churn' }),
    createNode({ id: 'ladle', layerId: 'bak', x: 600, z: 200, label: 'Ladle' }),
    createNode({ id: 'lamp', layerId: 'att', x: 0, z: 0, label: 'Lamp' }),
  ]
  doc.nodes = Object.fromEntries(shapes.map((shape) => [shape.id, shape]))
  return doc
}

const split = (doc: ArchDocument, fields: Record<string, unknown> = {}) => applyOps(doc, [{ op: 'splitLayer', layer: 'Bakery', ...fields }])
const mergeBack = { op: 'mergeLayers', layers: ['bak', 'half'], into: 'bak' }

/** What a batch is refused with, without the place of the operation in the batch. */
function refused(doc: ArchDocument, ops: unknown[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message.replace(/^ops\[\d+\] \(\w+\): /, '')
  }
  return ''
}

const refusal = (doc: ArchDocument, fields: Record<string, unknown> = {}) => refused(doc, [{ op: 'splitLayer', layer: 'Bakery', ...fields }])
const storeys = (doc: Pick<ArchDocument, 'layers'>) => storeyRuns(doc.layers).map((run) => run.map((layer) => layer.name))
const on = (doc: ArchDocument, layer: ID) => Object.values(doc.nodes).filter((node) => node.layerId === layer).map((node) => node.id)
/** A mark that turns the direction of the text after it, by its number. */
const TURNS = String.fromCodePoint(0x202e)

/** A drawing of 20,000 shapes on Bakery. */
function large(): ArchDocument {
  const doc = bakery()
  for (let at = 0; at < 19994; at += 1) doc.nodes[`loaf${at}`] = createNode({ id: `loaf${at}`, layerId: 'bak', x: (at % 100) * 100, z: Math.floor(at / 100) * 100 })
  return doc
}

/** A box that the sheet of Bakery takes on the large drawing. */
const BOX = { op: 'updateLayer', layer: 'bak', sheet: { x: 0, z: 0, width: 40000, depth: 40000 } }

/** The place in a batch of the operation at which the batch is refused for its arranging. */
function stoppedAt(doc: ArchDocument, ops: unknown[]): number | undefined {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as OpError).message.endsWith(TOO_MUCH_ARRANGING) ? (error as OpError).index : undefined
  }
  return undefined
}

beforeEach(() => {
  walked.plan = 0
  walked.carry = 0
})

describe('splitLayer', () => {
  it.each([
    ['with shapes named', ['oven', 'Churn']],
    ['with none', undefined],
  ])('gives the drawing that a split in the store gives, %s', (_, shapes) => {
    const doc = bakery()
    useDoc.getState().setDocument(structuredClone(doc))
    const half = useDoc.getState().splitLayer('bak', shapes ? ['oven', 'churn'] : [])!
    const { doc: after } = split(doc, { ...(shapes ? { shapes } : {}), id: half })
    expect([after.layers, after.nodes]).toEqual([useDoc.getState().doc.layers, useDoc.getState().doc.nodes])
    expect(storeys(after)).toEqual([['Cellar'], ['Bakery', 'Bakery 2'], ['Attic']])
  })

  it('answers the new layer, the shapes that went in the order they were named, and one sentence with both layers and the count', () => {
    const { doc: after, results } = split(bakery(), { shapes: ['Churn', 'oven', 'churn'], name: '  Pastry \n room ', id: 'half' })
    expect(results).toEqual<OpResult[]>([{ op: 'splitLayer', id: 'half', ids: ['churn', 'oven'], say: 'Split layer "Bakery" (bak): 2 shapes went to the new layer "Pastry room" (half) beside it.' }])
    expect([on(after, 'bak'), on(after, 'half')]).toEqual([['sieve', 'ladle'], ['oven', 'churn']])
    expect(split(bakery(), { id: 'half' }).results).toEqual<OpResult[]>([{ op: 'splitLayer', id: 'half', ids: [], say: 'Split layer "Bakery" (bak): the new layer "Bakery 2" (half) stands beside it and is empty.' }])
  })

  it('leaves a locked shape that is named on the layer and counts it', () => {
    const doc = bakery()
    doc.nodes.sieve.locked = true
    doc.nodes.ladle.locked = true
    const { doc: after, results } = split(doc, { shapes: ['oven', 'sieve', 'ladle'], id: 'half' })
    expect(results[0]).toEqual<OpResult>({ op: 'splitLayer', id: 'half', ids: ['oven'], stayed: 2, say: 'Split layer "Bakery" (bak): 1 shape went to the new layer "Bakery 2" (half) beside it, and 2 locked shapes stayed where they were.' })
    expect(on(after, 'half')).toEqual(['oven'])
    // Every shape of the layer named, the locked ones among them: those stay, so the layer keeps a shape.
    expect(split(doc, { shapes: ['oven', 'sieve', 'churn', 'ladle'], id: 'half' }).results[0]).toMatchObject({ ids: ['oven', 'churn'], stayed: 2 })
    expect(split(doc, { shapes: ['sieve'], id: 'half' }).results[0]).toEqual<OpResult>({ op: 'splitLayer', id: 'half', ids: [], stayed: 1, say: 'Split layer "Bakery" (bak): the new layer "Bakery 2" (half) stands beside it and is empty, and 1 locked shape stayed where it was.' })
  })

  it('refuses in one sentence that names what is there and the operation that helps', () => {
    expect(refusal(bakery(), { layer: 'Pantry' })).toBe(
      '"layer" "Pantry" is not the id or the name of a layer in the diagram. Layers there, top first: "Attic" (att), "Bakery" (bak), "Cellar" (cel). Add one with { "op": "addLayer", "name": … }.',
    )
    const locked = bakery()
    locked.layers[1].locked = true
    expect(refusal(locked, { shapes: ['oven'] })).toBe('layer "Bakery" (bak) is locked, so splitLayer cannot split it: unlock it before with { "op": "updateLayer", "layer": "bak", "locked": false }.')
    expect(refusal(bakery(), { shapes: ['oven', 'Barrel'] })).toBe(
      '"shapes" names "Barrel" (barrel), which stands on layer "Cellar" (cel) and not on "Bakery" (bak), the layer to split: leave it out, or bring it there first with { "op": "moveToLayer", "shapes": ["barrel"], "layer": "bak" }.',
    )
    expect(refusal(bakery(), { shapes: ['oven', 'sieve', 'churn', 'ladle'] })).toBe(
      '"shapes" names every shape of layer "Bakery" (bak), and a split leaves one on it at the least: name fewer, leave "shapes" out for an empty layer beside it, or move the layer whole with { "op": "updateLayer", "layer": "bak", "moveBy": { "x": … } }.',
    )
    expect(refusal(bakery(), { shapes: [] })).toBe('"shapes" must be a list of one or more shape ids or labels, not an empty list: leave it out for an empty layer beside the layer.')
    expect(refusal(bakery(), { shapes: 'oven' })).toBe('"shapes" must be a list of one or more shape ids or labels, not "oven": leave it out for an empty layer beside the layer.')
    expect(refusal(bakery(), { shapes: ['oven'], name: 'attic' })).toBe('a layer named "Attic" already exists (att). Layer names are unique, so that ops can refer to a layer by name.')
    expect(refusal(bakery(), { id: 'oven' })).toMatch(/^"id" "oven" is already in use in this document\./)
    expect(refusal(bakery(), { beside: true })).toMatch(/"beside"/)
  })

  it('refuses the name that it would make where a layer bears it but for its capitals', () => {
    const doc = bakery()
    doc.layers[2].name = 'BAKERY 2'
    expect(refusal(doc)).toBe('the new layer would be called "Bakery 2", and layer "BAKERY 2" (att) bears that name but for its capitals: say what to call it with "name".')
    expect(split(doc, { name: 'Pastry', id: 'half' }).doc.layers.map((layer) => layer.name)).toEqual(['Cellar', 'Bakery', 'Pastry', 'BAKERY 2'])
  })

  it('splits a hidden layer, and the empty half of a split stays when the batch ends', () => {
    const doc = bakery()
    doc.layers[1].visible = false
    const { doc: after } = applyOps(doc, [{ op: 'splitLayer', layer: 'bak', id: 'half' }, { op: 'updateLayer', layer: 'att', name: 'Loft' }])
    expect(after.layers.map((layer) => [layer.id, layer.visible])).toEqual([['cel', true], ['bak', false], ['half', true], ['att', true]])
  })

  it('takes a zone without the shapes that stand in it, and a shape with what it keeps for a later phase', () => {
    const doc = bakery()
    doc.nodes.shelf = { ...createNode({ id: 'shelf', layerId: 'bak', kind: 'zone', x: 100, z: 0, label: 'Shelf', size: { width: 500, depth: 300 } }) }
    doc.phases = [{ id: 'now', name: 'Now' }, { id: 'next', name: 'Next' }]
    doc.nodes.churn.later = [{ from: 'next', position: { x: 440, z: 80 } }]
    const { doc: after } = split(doc, { shapes: ['shelf', 'churn'], id: 'half' })
    expect([on(after, 'bak'), on(after, 'half')]).toEqual([['oven', 'sieve', 'ladle'], ['churn', 'shelf']])
    expect(after.nodes.churn.later).toEqual([{ from: 'next', position: { x: 440, z: 80 } }])
  })

  it('splits a layer of the diagram inside a shape there', () => {
    const { doc: inside } = applyOps(bakery(), [
      { op: 'createSubDiagram', shape: 'oven', name: 'Hearth' },
      { op: 'addLayer', diagram: 'Hearth', name: 'Grate', id: 'grate' },
      { op: 'addShape', diagram: 'Hearth', layer: 'grate', label: 'Coal', id: 'coal' },
      { op: 'addShape', diagram: 'Hearth', layer: 'grate', label: 'Ash', id: 'ash' },
    ])
    const { doc: after, results } = applyOps(inside, [{ op: 'splitLayer', diagram: 'Hearth', layer: 'Grate', shapes: ['Ash'], id: 'half' }])
    const hearth = Object.values(after.diagrams ?? {})[0]
    expect(results[0].say).toBe('Split layer "Grate" (grate): 1 shape went to the new layer "Grate 2" (half) beside it.')
    expect([hearth.nodes.ash.layerId, hearth.nodes.coal.layerId, hearth.layers.find((layer) => layer.id === 'half')?.beside]).toEqual(['half', 'grate', true])
    expect(after.layers.map((layer) => layer.id)).toEqual(['cel', 'bak', 'att'])
  })

  it('takes one shape of a group without its mates and a bar of a Sankey, as moveToLayer takes them', () => {
    const { doc: grouped } = applyOps(bakery(), [{ op: 'groupShapes', shapes: ['oven', 'sieve'], id: 'pair' }])
    const { doc: after } = split(grouped, { shapes: ['oven'], id: 'half' })
    expect([after.nodes.oven.layerId, after.nodes.sieve.layerId]).toEqual(['half', 'bak'])
    const { doc: flows } = applyOps(bakery(), [{ op: 'setSankey', id: 'grain', links: [{ from: 'Field', to: 'Mill', value: 4 }], layer: 'bak' }])
    const bar = Object.values(flows.nodes).find((node) => node.label === 'Mill')!
    const halved = split(flows, { shapes: [bar.id], id: 'half' }).doc
    const moved = applyOps(flows, [{ op: 'addLayer', name: 'Bakery 2', id: 'half', relativeTo: 'bak' }, { op: 'moveToLayer', shapes: [bar.id], layer: 'half' }]).doc
    expect(halved.nodes[bar.id]).toEqual(moved.nodes[bar.id])
  })

  it('splits where a drawing holds one layer fewer than it may, and no further', () => {
    const doc = bakery()
    for (let at = doc.layers.length; at < LIMITS.layers - 1; at += 1) doc.layers.push(createLayer(`Shed ${at}`, at, `shed${at}`))
    const { doc: full } = split(doc, { shapes: ['oven'], id: 'half' })
    expect(full.layers).toHaveLength(LIMITS.layers)
    expect(refused(full, [{ op: 'splitLayer', layer: 'bak', shapes: ['sieve'] }])).toBe('a diagram holds 200 layers at most, and a split adds one: merge two of them with mergeLayers or remove one with removeLayer first.')
  })

  it('holds the bound of layers in the middle of a batch, and writes nothing of a batch that passes it', () => {
    const doc = bakery()
    const before = serializeDocument(doc)
    let failed: OpError | undefined
    try {
      applyOps(doc, Array.from({ length: 200 }, () => ({ op: 'splitLayer', layer: 'bak' })))
    } catch (error) {
      failed = error as OpError
    }
    expect([failed?.index, failed?.message.includes('200 layers at most'), serializeDocument(doc)]).toEqual([LIMITS.layers - 3, true, before])
  })

  it('plans a layer of 2,000 shapes in one walk of the shapes and carries the split out in one', () => {
    const doc = bakery()
    for (let at = 0; at < 2000; at += 1) doc.nodes[`loaf${at}`] = createNode({ id: `loaf${at}`, layerId: 'bak', x: (at % 50) * 200, z: Math.floor(at / 50) * 200 })
    const { results } = split(doc, { shapes: Array.from({ length: 1500 }, (_, at) => `loaf${at}`), id: 'half' })
    expect([results[0].ids?.length, walked.plan, walked.carry]).toEqual([1500, 1, 1])
  })

  it('reads a reference and a name of the batch as a name and nothing else', () => {
    for (const word of ['__proto__', 'constructor']) {
      expect(refusal(bakery(), { layer: word })).toMatch(new RegExp(`^"layer" "${word}" is not the id or the name of a layer in the diagram\\.`))
      expect(refusal(bakery(), { shapes: [word] })).toMatch(new RegExp(`^"shapes\\[0\\]" "${word}" is not the id or the label of a shape in the diagram\\.`))
      const { doc: after } = split(bakery(), { shapes: ['oven'], name: word, id: 'half' })
      expect([after.layers[2].name, Object.getPrototypeOf(after.layers[2])]).toEqual([word, Object.prototype])
    }
    // A name is held to what addLayer holds a name to: the same refusal, or the same name on the layer.
    for (const name of ['x'.repeat(201), `Rye\nroom`, `Rye${TURNS}room`]) {
      const added = refused(bakery(), [{ op: 'addLayer', name }])
      expect(refusal(bakery(), { name })).toBe(added)
      if (added === '') expect(split(bakery(), { name, id: 'half' }).doc.layers[2].name).toBe(applyOps(bakery(), [{ op: 'addLayer', name, id: 'half' }]).doc.layers[3].name)
    }
    expect(refusal(bakery(), { name: 'x'.repeat(201) })).not.toBe('')
  })

  it('takes a shape that is named many times once, however long the list', () => {
    expect(split(bakery(), { shapes: ['oven', 'oven'], id: 'half' }).results[0].ids).toEqual(['oven'])
    expect(split(bakery(), { shapes: Array.from({ length: 10000 }, () => 'Oven'), id: 'half' }).results[0].ids).toEqual(['oven'])
    expect(split(bakery(), { shapes: Array.from({ length: 100000 }, (_, at) => (at % 2 === 0 ? 'oven' : 'Ladle')), id: 'half' }).results[0].ids).toEqual(['oven', 'ladle'])
  })
})

describe('the budget of arranging of a batch of splits', () => {
  it('stops a batch of splits on a large drawing where it stops a batch of boxes', () => {
    const doc = large()
    const boxes = stoppedAt(doc, Array.from({ length: 150 }, () => BOX))
    expect(boxes).toBeGreaterThan(10)
    expect(stoppedAt(doc, Array.from({ length: 150 }, () => ({ op: 'splitLayer', layer: 'bak' })))).toBe(boxes)
  })

  it('carries out a batch of 150 splits and renames on a small drawing', () => {
    const ops = Array.from({ length: 150 }, (_, at) => [{ op: 'splitLayer', layer: 'bak', id: `half${at}` }, { op: 'updateLayer', layer: `half${at}`, name: `Tray ${at}` }]).flat()
    expect(applyOps(bakery(), ops).doc.layers).toHaveLength(153)
  })
})

describe('mergeLayers after a split', () => {
  const kept = (doc: ArchDocument) => doc.layers.map((layer) => sheetBoxKept(layer))

  it.each([
    ['with shapes', { shapes: ['oven', 'churn'] }, false],
    ['with none', {}, false],
    ['with shapes and a box kept before', { shapes: ['oven', 'churn'] }, true],
    ['with none and a box kept before', {}, true],
  ])('leaves the written file as it was to the byte: a split %s', (_, fields, boxed) => {
    const doc = bakery()
    if (boxed) keepSheetBox(doc.layers[1], { x: 300, z: 100, width: 2400, depth: 1800 })
    const { doc: after, results } = applyOps(doc, [{ op: 'splitLayer', layer: 'bak', id: 'half', ...fields }, mergeBack])
    expect(serializeDocument(after)).toBe(serializeDocument(doc))
    expect(results[1]).toMatchObject({ id: 'bak', removedLayers: ['half'] })
  })

  it.each([
    ['with none', {}],
    ['with a shape inside its sheet', { shapes: ['sieve'] }],
    ['with a shape at the rim of its sheet', { shapes: ['oven'] }],
  ])('leaves the file of a layer that still has the half of an earlier split beside it as it was, in one batch and in two: a second split %s', (_, fields) => {
    const { doc } = applyOps(bakery(), [{ op: 'splitLayer', layer: 'bak', shapes: ['ladle'], id: 'first' }])
    const again = { op: 'splitLayer', layer: 'bak', id: 'half', ...fields }
    const before = serializeDocument(doc)
    expect(serializeDocument(applyOps(doc, [again, mergeBack]).doc)).toBe(before)
    expect(serializeDocument(applyOps(applyOps(doc, [again]).doc, [mergeBack]).doc)).toBe(before)
  })

  it('leaves the file as it was after three splits of one layer and one merge of all its halves, in one batch and in two', () => {
    const doc = bakery()
    const splits = ['ladle', 'oven', 'churn'].map((shape, at) => ({ op: 'splitLayer', layer: 'bak', shapes: [shape], id: `half${at}` }))
    const merge = { op: 'mergeLayers', layers: ['bak', 'half0', 'half1', 'half2'], into: 'bak' }
    const before = serializeDocument(doc)
    expect(serializeDocument(applyOps(doc, [...splits, merge]).doc)).toBe(before)
    expect(serializeDocument(applyOps(applyOps(doc, splits).doc, [merge]).doc)).toBe(before)
  })

  it('leaves the file of a layer with a round sheet as it was', () => {
    const doc = bakery()
    keepSheetShape(doc.layers[1], 'circle')
    const { doc: halved } = split(doc, { shapes: ['ladle'], id: 'half' })
    expect(kept(halved).map((box) => box !== null)).toEqual([false, true, true, false])
    expect(serializeDocument(applyOps(halved, [mergeBack]).doc)).toBe(serializeDocument(doc))
  })

  it('gives back a layer that the store split', () => {
    const doc = bakery()
    useDoc.getState().setDocument(structuredClone(doc))
    const half = useDoc.getState().splitLayer('bak', ['sieve', 'ladle'])!
    const { doc: after } = applyOps(useDoc.getState().doc, [{ op: 'mergeLayers', layers: ['bak', half], into: 'bak' }])
    expect([after.layers, after.nodes]).toEqual([doc.layers, doc.nodes])
  })

  it('keeps a box that updateLayer sized between the two', () => {
    const sized = { x: 300, z: 100, width: 2400, depth: 1800 }
    const { doc: after } = applyOps(bakery(), [{ op: 'splitLayer', layer: 'bak', shapes: ['oven'], id: 'half' }, { op: 'updateLayer', layer: 'bak', sheet: sized }, mergeBack])
    expect(kept(after)).toEqual([null, sized, null])
  })

  it('stops a batch of splits, each merged back, on a large drawing where it stops a batch of boxes: a merge that lets go of a box tells what a split tells', () => {
    const doc = large()
    const pairs = Array.from({ length: 150 }, (_, at) => (at % 2 === 0 ? { op: 'splitLayer', layer: 'bak', id: `half${at}` } : { op: 'mergeLayers', layers: ['bak', `half${at - 1}`], into: 'bak' }))
    expect(stoppedAt(doc, pairs)).toBe(stoppedAt(doc, Array.from({ length: 150 }, () => BOX)))
  })

  it('carries out a batch of 5,000 splits, each merged back, on a small drawing, and leaves the file as it was', () => {
    const doc = bakery()
    const ops = Array.from({ length: 5000 }, (_, at) => [{ op: 'splitLayer', layer: 'bak', shapes: ['oven', 'churn'], id: `half${at}` }, { op: 'mergeLayers', layers: ['bak', `half${at}`], into: 'bak' }]).flat()
    const { doc: after, results } = applyOps(doc, ops)
    expect([results.length, serializeDocument(after)]).toEqual([10000, serializeDocument(doc)])
  })

  it('keeps the box of a layer that takes in a layer of another storey', () => {
    const doc = bakery()
    const { doc: halved } = split(doc, { shapes: ['oven'], id: 'half' })
    const box = sheetBoxKept(halved.layers[1])
    const { doc: after } = applyOps(halved, [{ op: 'mergeLayers', layers: ['bak', 'att'], into: 'bak' }])
    expect(sheetBoxKept(after.layers[1])).toEqual(box)
  })
})

describe('splitLayer where the shapes that go stand to one side of the shapes that stay', () => {
  it('writes the two boxes that the model writes, one step of the grid apart, and mergeLayers gives the file of before', () => {
    const doc = bakery()
    const model = structuredClone(doc)
    applyLayerSplit(model, planLayerSplit(model, 'bak', ['ladle']) as LayerSplit, 'half')
    const { doc: halved } = split(doc, { shapes: ['ladle'], id: 'half' })
    const sheets = (of: ArchDocument) => ['bak', 'half'].map((id) => sheetBoxRect(sheetBoxKept(of.layers.find((layer) => layer.id === id)!)!))
    expect(sheets(halved)).toEqual(sheets(model))
    const [staying, gone] = sheets(halved)
    expect(gone.minZ - staying.maxZ).toBe(doc.settings.gridSize)
    expect(serializeDocument(applyOps(halved, [mergeBack]).doc)).toBe(serializeDocument(doc))
  })

  it.each([['the new half first', 'ladle', ['again', 'half']], ['the half first', 'churn', ['half', 'again']]] as const)('the half split again, and the two merged back into the layer one after the other, give the file of before: %s', (_, onward, order) => {
    const doc = bakery()
    const steps = [
      { op: 'splitLayer', layer: 'bak', shapes: ['churn', 'ladle'], id: 'half' },
      { op: 'splitLayer', layer: 'half', shapes: [onward], id: 'again' },
      ...order.map((back) => ({ op: 'mergeLayers', layers: ['bak', back], into: 'bak' })),
    ]
    const back = steps.reduce((drawing, step) => parseDocument(JSON.parse(serializeDocument(applyOps(drawing, [step]).doc))).doc, doc)
    expect(serializeDocument(back)).toBe(serializeDocument(doc))
  })
})

describe('the outline and the comparison of layers that stand at one height', () => {
  const layersSaid = (doc: ArchDocument) => describeDocument(doc).split('\n').filter((line) => line.trimStart().startsWith('Layer ')).map((line) => line.trim())

  it('say beside and the first layer of the height on the line of each layer that bears the mark', () => {
    const doc = stackOf(['yard', 'mill', 'kiln+', 'silo+', 'loft'], [['yard', 40], ['kiln', 40]])
    doc.layers[3].visible = false
    expect(layersSaid(doc)).toEqual(['Layer "loft" (loft) top, empty', 'Layer "silo" (silo) hidden beside "mill", empty', 'Layer "kiln" (kiln) beside "mill", 1 shape', 'Layer "mill" (mill) empty', 'Layer "yard" (yard) ground, 1 shape'])
  })

  it('say it of the new layer after a split, and what they said before after the merge back', () => {
    const doc = bakery()
    const { doc: halved } = split(doc, { shapes: ['oven', 'churn'], id: 'half' })
    expect(layersSaid(halved).slice(1, 3)).toEqual(['Layer "Bakery 2" (half) beside "Bakery", sheet of 800 x 320 around 200,0, 2 shapes, colour #e0669b', 'Layer "Bakery" (bak) sheet of 800 x 520 around 400,100, 2 shapes'])
    expect(describeChanges(doc, halved).filter((line) => line.includes('layer half'))).toEqual(['added layer half "Bakery 2" beside "Bakery"'])
    const { doc: merged } = applyOps(halved, [mergeBack])
    expect(describeDocument(merged)).toBe(describeDocument(doc))
    expect(describeChanges(doc, merged)).toEqual([])
  })

  it('say in one line that a layer stands beside another now, and that it has a floor of its own again', () => {
    const apart = stackOf(['yard', 'mill', 'kiln', 'loft'])
    const joined = structuredClone(apart)
    keepBeside(joined.layers[2], true)
    expect(describeChanges(apart, joined)).toEqual(['layer kiln "kiln" now stands beside "mill"'])
    expect(describeChanges(joined, apart)).toEqual(['layer kiln "kiln" has a floor of its own again'])
    // A layer whose height gets another first layer says the new one; one that keeps its first layer says nothing.
    const led = stackOf(['yard', 'mill', 'kiln+', 'silo+', 'loft'])
    const without = structuredClone(led)
    without.layers.splice(1, 1)
    keepBeside(without.layers[1], false)
    expect(describeChanges(led, without).filter((line) => /beside|floor/.test(line))).toEqual(['layer kiln "kiln" has a floor of its own again', 'layer silo "silo" now stands beside "kiln"'])
  })

  it('say nothing of a height in a drawing that bears no mark', () => {
    const doc = bakery()
    expect(describeDocument(doc)).not.toMatch(/beside/)
    const { doc: renamed } = applyOps(doc, [{ op: 'updateLayer', layer: 'att', name: 'Loft' }])
    expect(describeChanges(doc, renamed)).toEqual(['renamed layer att "Attic" to "Loft"'])
  })

  it('stand at one height outside and at two in the diagram inside a shape that wraps shapes of both, and at one again when it is unwrapped', () => {
    const { doc: halved } = split(bakery(), { shapes: ['oven', 'churn'], id: 'half' })
    const { doc: wrapped } = applyOps(halved, [{ op: 'wrapShapes', shapes: ['oven', 'sieve'], label: 'Both', id: 'both' }])
    const { doc: unwrapped } = applyOps(wrapped, [{ op: 'unwrapShape', shape: 'both' }])
    const shared = [['Cellar'], ['Bakery', 'Bakery 2'], ['Attic']]
    expect([storeys(wrapped), storeys(Object.values(wrapped.diagrams ?? {})[0]), storeys(unwrapped)]).toEqual([shared, [['Bakery'], ['Bakery 2']], shared])
    expect([unwrapped.nodes.oven.layerId, unwrapped.nodes.sieve.layerId]).toEqual(['half', 'bak'])
  })
})
