import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { footprintBounds, LEAST_SHEET, SHEET_MARGIN, sheetAround } from '../model/geometry'
import { keepSheetBox, SHEET_BOX_NAMES, sheetBoxKept } from '../model/layerSheet'
import { sheetPlaces } from '../model/sheetPlace'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'

/** The box that a layer keeps of its sheet, as a file says it and gives it back. */

const BOX = { x: 40.5, z: -20, width: 800, depth: 600 }

/** Two layers, one shape on the upper one; the upper layer keeps a box where `kept`. */
function drawing(kept = true): ArchDocument {
  const doc = createDocument('test')
  doc.layers.push({ ...createLayer('Middle', 1, 'mid'), solid: 0.6 })
  doc.nodes.c = createNode({ id: 'c', layerId: 'mid', x: 0, z: 0 })
  if (kept) keepSheetBox(doc.layers[1], BOX)
  return doc
}

/** The file of the drawing as a parsed value, with the upper layer changed. */
function fileWith(change: (layer: Record<string, unknown>) => void): unknown {
  const raw = JSON.parse(serializeDocument(drawing())) as { layers: Record<string, unknown>[] }
  change(raw.layers[1])
  return raw
}

describe('a layer that keeps a box of its sheet, in a file', () => {
  it('comes back to the byte, with the four numbers last among the keys of the layer', () => {
    const text = serializeDocument(drawing())
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(sheetBoxKept(read.doc.layers[1])).toEqual(BOX)
    expect(serializeDocument(read.doc)).toBe(text)
    const written = JSON.parse(text) as { layers: object[] }
    expect(Object.keys(written.layers[1])).toEqual(['id', 'name', 'visible', 'locked', 'color', 'solid', 'sheetDepth', 'sheetWidth', 'sheetX', 'sheetZ'])
  })

  it('a layer that keeps none is written without any of the four', () => {
    const written = JSON.parse(serializeDocument(drawing(false))) as { layers: object[] }
    expect(written.layers.map((layer) => Object.keys(layer))).toEqual([
      ['id', 'name', 'visible', 'locked', 'color'],
      ['id', 'name', 'visible', 'locked', 'color', 'solid'],
    ])
  })

  it('is read in a diagram inside a shape as in the main one', () => {
    const doc = drawing(false)
    doc.nodes.c.explodesTo = 'g1'
    const inner = createLayer('Inside', 0, 'in')
    keepSheetBox(inner, BOX)
    doc.diagrams = { g1: { id: 'g1', name: 'Inside', layers: [inner], groundLayerId: 'in', nodes: {}, edges: {}, views: [] } }
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(sheetBoxKept(read.doc.diagrams?.g1.layers[0] ?? {})).toEqual(BOX)
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it.each<[string, string, unknown, number, string]>([
    ['a middle far to the right', 'sheetX', 5_000_000, 1_000_000, '"sheetX" was 5000000, limited to 1000000.'],
    ['a middle far to the back', 'sheetZ', -5_000_000, -1_000_000, '"sheetZ" was -5000000, raised to -1000000.'],
    ['a huge width', 'sheetWidth', 1e300, 100_000, '"sheetWidth" was 1e+300, limited to 100000.'],
    ['a width of nothing', 'sheetWidth', 0, 1, '"sheetWidth" was 0, raised to 1.'],
    ['a negative depth', 'sheetDepth', -300, 1, '"sheetDepth" was -300, raised to 1.'],
    ['a number written as text', 'sheetDepth', '120', 120, '"sheetDepth" was the text "120", read as a number.'],
  ])('%s is brought to its bound and said, and the box stays', (_what, name, value, becomes, says) => {
    const read = parseDocument(fileWith((layer) => void (layer[name] = value)))
    expect(read.warnings).toEqual([`Layer "mid": ${says}`])
    expect(read.doc.layers[1]).toMatchObject({ sheetX: 40.5, sheetZ: -20, sheetWidth: 800, sheetDepth: 600, [name]: becomes })
  })

  it.each<[string, unknown, string]>([
    ['a text that is no number', 'wide', 'was "wide", not a usable number'],
    ['nothing', null, 'was empty, not a number'],
    ['a yes', true, 'was true, not a number'],
    ['a list', [1, 2], 'was a list, not a number'],
    ['an object', { x: 1 }, 'was an object, not a number'],
    ['no finite number', Number.POSITIVE_INFINITY, 'was Infinity, not a usable number'],
    ['no number at all', Number.NaN, 'was NaN, not a usable number'],
  ])('one of the four that is %s: the box is left out whole, in one sentence, and is not written back', (_what, value, why) => {
    for (const name of SHEET_BOX_NAMES) {
      const read = parseDocument(fileWith((layer) => void (layer[name] = value)))
      expect(read.warnings).toEqual([`Layer "mid": the box of its sheet is "sheetDepth", "sheetWidth", "sheetX" and "sheetZ" together, and "${name}" ${why}; left the box out.`])
      expect(read.doc.layers[1]).toEqual({ ...createLayer('Middle', 1, 'mid'), solid: 0.6 })
      expect(serializeDocument(read.doc)).not.toContain('sheet')
    }
  })

  it('a number too large for a file to say is no number: the box is left out', () => {
    const text = serializeDocument(drawing()).replace('"sheetWidth": 800', '"sheetWidth": 1e999')
    expect(text).toContain('1e999')
    const read = parseDocument(text)
    expect(read.warnings).toHaveLength(1)
    expect(sheetBoxKept(read.doc.layers[1])).toBeNull()
  })

  it('half a box: a layer that says two of the four keeps no box, and one sentence names both that are missing', () => {
    const read = parseDocument(
      fileWith((layer) => {
        delete layer.sheetWidth
        delete layer.sheetZ
        // A number past its bound beside them is not said: the box is gone whole.
        layer.sheetX = 5_000_000
      }),
    )
    expect(read.warnings).toEqual(['Layer "mid": the box of its sheet is "sheetDepth", "sheetWidth", "sheetX" and "sheetZ" together, and "sheetWidth" was missing and "sheetZ" was missing; left the box out.'])
    expect(read.doc.layers[1]).toEqual({ ...createLayer('Middle', 1, 'mid'), solid: 0.6 })
    // Its sheet is then the one worked out from its shapes.
    expect(sheetPlaces(read.doc, true).layers.get('mid')).toEqual(sheetAround(footprintBounds(read.doc.nodes.c), read.doc.settings.gridSize, SHEET_MARGIN, LEAST_SHEET / 2))
  })

  it('every one of the four that cannot be read is named, each as the reader says it, in one sentence of a bounded length', () => {
    // A long text with a control and a mark that turns the direction of text, made from their numbers.
    const hostile = `${String.fromCodePoint(0x1b)}${String.fromCodePoint(0x202e)}wide `.repeat(1000)
    const read = parseDocument(
      fileWith((layer) => {
        layer.sheetDepth = null
        delete layer.sheetWidth
        layer.sheetX = hostile
        layer.sheetZ = true
      }),
    )
    expect(read.warnings).toHaveLength(1)
    const [said] = read.warnings
    expect(said.startsWith('Layer "mid": the box of its sheet is "sheetDepth", "sheetWidth", "sheetX" and "sheetZ" together, and "sheetDepth" was empty, not a number and "sheetWidth" was missing and "sheetX" was "')).toBe(true)
    expect(said.endsWith(', not a usable number and "sheetZ" was true, not a number; left the box out.')).toBe(true)
    expect(said.length).toBeLessThanOrEqual(320)
    expect([...said].some((mark) => [0x1b, 0x202e].includes(mark.codePointAt(0) ?? 0))).toBe(false)
    expect(sheetBoxKept(read.doc.layers[1])).toBeNull()
  })

  it('a box at every bound, far from the shape of its layer, opens: the sheet reaches from the box to the shape', () => {
    const read = parseDocument(
      fileWith((layer) => Object.assign(layer, { sheetX: -1e9, sheetZ: 1e9, sheetWidth: 1e9, sheetDepth: 1e9 })),
    )
    expect(read.warnings).toHaveLength(4)
    expect(sheetBoxKept(read.doc.layers[1])).toEqual({ x: -1_000_000, z: 1_000_000, width: 100_000, depth: 100_000 })
    const sheet = sheetPlaces(read.doc, true).layers.get('mid')
    const shape = footprintBounds(read.doc.nodes.c)
    expect(sheet).toMatchObject({ minX: -1_050_000, maxZ: 1_050_000 })
    expect(sheet?.maxX).toBeLessThanOrEqual(shape.maxX + 2 * read.doc.settings.gridSize)
    expect(sheet?.minZ).toBeGreaterThanOrEqual(shape.minZ - 2 * read.doc.settings.gridSize)
  })

  /** The file of the drawing with that many layers, each with a box of its own. */
  function manyLayers(count: number): unknown {
    const raw = JSON.parse(serializeDocument(drawing())) as { layers: Record<string, unknown>[] }
    const one = raw.layers[1]
    raw.layers = [raw.layers[0], ...Array.from({ length: count - 1 }, (_, i) => ({ ...one, id: `l${i}`, sheetX: i }))]
    return raw
  }

  it('as many layers as a drawing may hold, each with a box, open with every box; ten thousand are refused as before, whatever they keep', () => {
    const read = parseDocument(manyLayers(LIMITS.layers))
    expect(read.doc.layers).toHaveLength(LIMITS.layers)
    expect(read.doc.layers.slice(1).every((layer, i) => sheetBoxKept(layer)?.x === i)).toBe(true)
    expect(sheetPlaces(read.doc, true).layers.size).toBe(LIMITS.layers)
    expect(() => parseDocument(manyLayers(10_000))).toThrow('more than the 200')
  })
})

describe('a copy of the app from before the box, with a file that says one', () => {
  /** The same file under four names that this build does not know: it then reads them as a build from before reads the four. */
  const unknown = (text: string): string => text.replaceAll('"sheet', '"plate')

  it('would keep the four: each is a plain name of letters and digits, and a layer says fewer of them than it may keep', () => {
    for (const name of SHEET_BOX_NAMES) expect(name).toMatch(/^[A-Za-z][A-Za-z0-9]{0,39}$/)
    expect(SHEET_BOX_NAMES.length).toBeLessThanOrEqual(LIMITS.keptProperties)
    // Such a build writes the names it does not know sorted, after the ones it knows: the order they are written in here.
    expect([...SHEET_BOX_NAMES].sort()).toEqual([...SHEET_BOX_NAMES])
  })

  it('gives the file back to the byte, a number past a bound too, and lays the sheet around the shapes', () => {
    const doc = drawing()
    keepSheetBox(doc.layers[1], { ...BOX, x: 5_000_000 })
    const text = unknown(serializeDocument(doc))
    expect(text).toContain('"plateX": 5000000')
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual(['plateDepth', 'plateWidth', 'plateX', 'plateZ'])
    expect(serializeDocument(read.doc)).toBe(text)
    expect(sheetPlaces(read.doc, true).layers.get('mid')).toEqual(sheetAround(footprintBounds(read.doc.nodes.c), read.doc.settings.gridSize, SHEET_MARGIN, LEAST_SHEET / 2))
  })
})
