import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { createDocument, createEdge, createNode, DEFAULT_NODE_STYLE, KINDS } from './defaults'
import type { NewNodeInput } from './defaults'
import { boundMetBy, CONNECTOR_TEXT_SIZE, connectorTextSize, LAYER_TEXT_SIZE, layerTextSize, newShapeTextSize, scaledFontSize, SHAPE_TEXT_SIZE, TEXT_SIZE_BOUNDS, TEXT_SIZE_FIELD, withShapeTextSize } from './textSize'
import type { ArchDocument, NodeItem } from './types'
import { knownEdgeStyle, LIMITS, parseDocument, serializeDocument } from './validate'

const { least, most } = TEXT_SIZE_BOUNDS

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
/** Every source file under `src` that is no test, with its text. */
const SOURCES: ReadonlyArray<readonly [file: string, text: string]> = sourcesOf('src').map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')])

describe('the size of the text on a connector', () => {
  it('is the connector’s own where it says one, else the one its drawing says for every connector, else the usual one', () => {
    expect(connectorTextSize({ style: { fontSize: 26 } }, { connectorFontSize: 20 })).toBe(26)
    expect(connectorTextSize({ style: {} }, { connectorFontSize: 20 })).toBe(20)
    expect(connectorTextSize(undefined, { connectorFontSize: 20 })).toBe(20)
    expect(connectorTextSize({ style: {} }, {})).toBe(CONNECTOR_TEXT_SIZE)
  })

  it('takes a size at either bound as it is said, of the connector and of the drawing', () => {
    for (const size of [least, most]) {
      expect(connectorTextSize({ style: { fontSize: size } }, {})).toBe(size)
      expect(connectorTextSize({ style: {} }, { connectorFontSize: size })).toBe(size)
    }
  })
})

/** A drawing of two shapes and one connector, "e". */
function drawing(): ArchDocument {
  const doc = createDocument('Two shapes')
  const layerId = doc.layers[0].id
  for (const [id, x] of [['a', 0], ['b', 300]] as const) doc.nodes[id] = createNode({ id, kind: 'box', x, z: 0, layerId })
  doc.edges.e = createEdge({ id: 'e', source: 'a', target: 'b', label: 'asks' })
  return doc
}

/** The drawing as a file, with these values where a file says the size of the connector's text and of the drawing's. */
function fileSaying(own: unknown, ofDrawing: unknown): { edges: { e: { style: Record<string, unknown> } }; settings: Record<string, unknown> } {
  const file = JSON.parse(serializeDocument(drawing()))
  file.edges.e.style.fontSize = own
  file.settings.connectorFontSize = ofDrawing
  return file
}

describe('a file that says a size for the text on connectors', () => {
  it.each([
    ['nought', 0, least, `raised to ${least}`],
    ['a million', 1_000_000, most, `limited to ${most}`],
    ['a number under nought', -5, least, `raised to ${least}`],
    ['a number as a text', '26', 26, 'read as a number'],
    ['a text that is no number', 'large', undefined, 'ignored'],
    ['null, which a file says for nothing', null, undefined, null],
    ['true', true, undefined, 'ignored'],
    ['an object', { size: 26 }, undefined, 'ignored'],
  ])('%s is read within the bounds or left out, of a connector and of the drawing alike, and the reading says so', (_, said, read, note) => {
    const { doc, warnings } = parseDocument(fileSaying(said, said))
    expect([doc.edges.e.style.fontSize, doc.settings.connectorFontSize]).toEqual([read, read])
    expect(['fontSize' in doc.edges.e.style, 'connectorFontSize' in doc.settings]).toEqual([read !== undefined, read !== undefined])
    for (const name of ['style.fontSize', 'connectorFontSize']) expect(warnings.filter((sentence) => sentence.includes(`${name}"`) && sentence.includes(note ?? ''))).toHaveLength(note === null ? 0 : 1)
  })

  it('a connector and a drawing that say no size have no such property, in memory and in the file', () => {
    const text = serializeDocument(drawing())
    const { doc, warnings } = parseDocument(JSON.parse(text))
    expect(['fontSize' in doc.edges.e.style, 'connectorFontSize' in doc.settings, warnings]).toEqual([false, false, []])
    expect(Object.keys(JSON.parse(text).edges.e.style)).toEqual(['color', 'width', 'dash', 'arrowStart', 'arrowEnd', 'opacity'])
    expect(Object.keys(JSON.parse(text).settings)).not.toContain('connectorFontSize')
  })

  it('writes the size of a connector last in its style and the size of the drawing before the data flow settings, and the file read again gives the same file', () => {
    const { doc, warnings } = parseDocument(fileSaying(26, 20))
    const text = serializeDocument(doc)
    expect(warnings).toEqual([])
    expect(Object.keys(JSON.parse(text).edges.e.style).at(-1)).toBe('fontSize')
    expect(Object.keys(JSON.parse(text).settings).slice(-2)).toEqual(['connectorFontSize', 'sim'])
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it('a size that an earlier build kept as written without knowing it is read by the bounds, and is not named as kept', () => {
    const { doc, kept } = parseDocument(fileSaying(5000, 0.5))
    expect([doc.edges.e.style.fontSize, doc.settings.connectorFontSize, kept]).toEqual([most, least, []])
  })

  it('a look that one connector takes from another carries the size as it carries the width: after the look of a connector that says none, a connector says none', () => {
    const none = drawing().edges.e.style
    const own = { ...none, fontSize: 26 }
    expect('fontSize' in knownEdgeStyle(none, own)).toBe(false)
    expect(knownEdgeStyle(own, none).fontSize).toBe(26)
  })

  it('a look that one connector takes from another carries the colour of its text and of the plate under it: after the look of a connector that says neither, a connector says neither', () => {
    const none = drawing().edges.e.style
    const own = { ...none, textColor: '#ffe066', textBackground: '#101820' }
    expect(knownEdgeStyle(own, none)).toMatchObject({ textColor: '#ffe066', textBackground: '#101820' })
    const taken = knownEdgeStyle(none, own)
    expect(['textColor', 'textBackground'].filter((key) => key in taken)).toEqual([])
  })
})

/** The drawing as a file, with this value where a file says the size of the text on the shapes of the drawing. */
function fileSayingOfShapes(ofDrawing: unknown): { nodes: Record<string, { style: Record<string, unknown> }>; settings: Record<string, unknown> } {
  const file = JSON.parse(serializeDocument(drawing()))
  file.settings.shapeFontSize = ofDrawing
  return file
}

describe('a file that says a size for the text on shapes', () => {
  it.each([
    ['nought', 0, undefined, 'not a number from 6 to 200; ignored'],
    ['a million', 1_000_000, undefined, 'not a number from 6 to 200; ignored'],
    ['a number under nought', -5, undefined, 'not a number from 6 to 200; ignored'],
    ['a number as a text', '20', 20, 'read as a number'],
    ['a text that is no number', 'large', undefined, 'ignored'],
    ['null, which a file says for nothing', null, undefined, null],
    ['true', true, undefined, 'ignored'],
    ['an object', { size: 20 }, undefined, 'ignored'],
  ])('%s is read as the field of that size writes it or left out, and the reading says so', (_, said, read, note) => {
    const { doc, warnings } = parseDocument(fileSayingOfShapes(said))
    expect([doc.settings.shapeFontSize, 'shapeFontSize' in doc.settings]).toEqual([read, read !== undefined])
    expect(warnings.filter((sentence) => sentence.includes('shapeFontSize"') && sentence.includes(note ?? ''))).toHaveLength(note === null ? 0 : 1)
  })

  it('reading never resizes a shape: whatever the file says for its drawing, kept or left out, each shape keeps the size it says, and a shape that says none gets the usual one of its kind', () => {
    for (const [ofDrawing, kept] of [[20, 20], [40, 40], [1, undefined], [1000, undefined]] as const) {
      const file = fileSayingOfShapes(ofDrawing)
      file.nodes.a.style.fontSize = 22
      delete file.nodes.b.style.fontSize
      const { doc } = parseDocument(file)
      expect([doc.settings.shapeFontSize, doc.nodes.a.style.fontSize, doc.nodes.b.style.fontSize]).toEqual([kept, 22, KINDS.box.style?.fontSize ?? SHAPE_TEXT_SIZE])
    }
  })

  it('the field of a text size takes 6 to 200 and shows one decimal, declared once: the field and the reader of a file ask there', () => {
    expect(TEXT_SIZE_FIELD).toEqual({ least: 6, most: 200, decimals: 1 })
    const text = (file: string) => SOURCES.find(([name]) => name === file)?.[1]
    expect(text('src/ui/inspector/quickActions.ts')).toContain('FONT_SIZE_MIN = TEXT_SIZE_FIELD.least\nexport const FONT_SIZE_MAX = TEXT_SIZE_FIELD.most')
    expect(text('src/ui/inspector/TextSizeField.tsx')).toContain('min={FONT_SIZE_MIN} max={FONT_SIZE_MAX} step={1} precision={TEXT_SIZE_FIELD.decimals}')
    expect(text('src/model/validate.ts')).toContain("r.optional('shapeFontSize', asTheFieldWrites)")
  })

  it.each([
    ['the least that the field takes', 6, 6, null],
    ['the most that the field takes', 200, 200, null],
    ['a number with one decimal', 22.5, 22.5, null],
    ['the usual number, said', 15, 15, null],
    ['a number with more decimals than the field shows', 15.04, 15, 'was 15.04, rounded to 15.'],
    ['a number that the field shows as its most', 200.04, 200, 'was 200.04, rounded to 200.'],
    ['a number that the field shows as its least', 5.96, 6, 'was 5.96, rounded to 6.'],
    ['a text with more decimals', '40.26', 40.3, 'was 40.26, rounded to 40.3.'],
    ['a number under the least', 5.9, undefined, 'was 5.9, not a number from 6 to 200; ignored.'],
    ['a number over the most', 200.1, undefined, 'was 200.1, not a number from 6 to 200; ignored.'],
    ['the least a text size may be', 1, undefined, 'was 1, not a number from 6 to 200; ignored.'],
    ['the most a text size may be', 1000, undefined, 'was 1000, not a number from 6 to 200; ignored.'],
    ['a very large number', 1e308, undefined, 'was 1e+308, not a number from 6 to 200; ignored.'],
    ['a text that reads as a number over the most', '1e3', undefined, 'was "1e3", not a number from 6 to 200; ignored.'],
  ])('%s: a file keeps only a number that the field itself could have written, and one sentence says what was done', (_, said, read, sentence) => {
    const { doc, warnings } = parseDocument(fileSayingOfShapes(said))
    expect([doc.settings.shapeFontSize, 'shapeFontSize' in doc.settings]).toEqual([read, read !== undefined])
    expect(warnings).toEqual(sentence === null ? [] : [`Settings: "shapeFontSize" ${sentence}`])
  })

  it('a file that says 1000 over shapes at 15 to 25.5: the number is not kept, so the drawing stands at the usual 15 and 15 asked changes nothing', () => {
    const file = fileSayingOfShapes(1000)
    for (const [id, fontSize] of [['a', 15], ['b', 25.5]] as const) file.nodes[id].style.fontSize = fontSize
    const { doc } = parseDocument(file)
    expect(['shapeFontSize' in doc.settings, doc.nodes.a.style.fontSize, doc.nodes.b.style.fontSize]).toEqual([false, 15, 25.5])
    expect(withShapeTextSize(doc, SHAPE_TEXT_SIZE)).toBe(doc)
    expect(Object.keys(JSON.parse(serializeDocument(doc)).settings)).not.toContain('shapeFontSize')
  })

  it('every number that the field writes, 6 to 200 by tenths, is read as it is said with no sentence, and written again as the same file', () => {
    for (let tenths = 60; tenths <= 2000; tenths++) {
      const { doc, warnings } = parseDocument(fileSayingOfShapes(tenths / 10))
      expect([doc.settings.shapeFontSize, warnings]).toEqual([tenths / 10, []])
      const text = serializeDocument(doc)
      expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
    }
  })

  it('whatever a file says there, what is written reads again with no sentence and is written again the same, and no sentence carries a long text or a mark that paints or turns a line', () => {
    const marks = String.fromCharCode(27, 91, 51, 49, 109, 7, 10, 0x202e)
    const paints = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(31)}${String.fromCharCode(127)}-${String.fromCharCode(159)}${String.fromCharCode(0x202a)}-${String.fromCharCode(0x202e)}${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`)
    for (const said of [0, -0, 0.5, 1, 3, 5.94, 6, 15, 15.04, 199.96, 200, 200.4, 999.96, 1000, 1001, 1e21, 1e308, '40', '0x10', ' 30 ', '', 'large', `7${marks}`, '7'.repeat(100_000), true, [40], { size: 40 }, null]) {
      const { doc, warnings } = parseDocument(fileSayingOfShapes(said))
      const kept = doc.settings.shapeFontSize
      expect(kept === undefined || (kept >= 6 && kept <= 200 && Math.round(kept * 10) / 10 === kept)).toBe(true)
      expect(warnings.length).toBeLessThanOrEqual(1)
      expect(warnings.every((sentence) => sentence.length < 200 && !paints.test(sentence))).toBe(true)
      const text = serializeDocument(doc)
      const again = parseDocument(JSON.parse(text))
      expect([again.warnings, serializeDocument(again.doc)]).toEqual([[], text])
    }
  })

  it('a drawing that says no size has no such property, in memory and in the file', () => {
    const text = serializeDocument(drawing())
    const { doc, warnings } = parseDocument(JSON.parse(text))
    expect(['shapeFontSize' in doc.settings, warnings]).toEqual([false, []])
    expect(Object.keys(JSON.parse(text).settings)).not.toContain('shapeFontSize')
  })

  it('writes the size after the size of the text on connectors and before the data flow settings, and the file read again gives the same file', () => {
    const file = fileSayingOfShapes(20)
    file.settings.connectorFontSize = 16
    const { doc, warnings } = parseDocument(file)
    const text = serializeDocument(doc)
    expect(warnings).toEqual([])
    expect(Object.keys(JSON.parse(text).settings).slice(-3)).toEqual(['connectorFontSize', 'shapeFontSize', 'sim'])
    expect(Object.keys(JSON.parse(serializeDocument(parseDocument(fileSayingOfShapes(20)).doc)).settings).slice(-2)).toEqual(['shapeFontSize', 'sim'])
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it('a size that an earlier build kept as written without knowing it is read as the field writes it or left out, and is not named as kept', () => {
    for (const [said, read] of [[5000, undefined], [0.5, undefined], [20, 20]] as const) {
      const { doc, kept } = parseDocument(fileSayingOfShapes(said))
      expect([doc.settings.shapeFontSize, kept]).toEqual([read, []])
    }
  })
})

describe('the usual size of the text on a shape', () => {
  it('is 15 and stands once: the look of a plain box reads it', () => {
    expect([SHAPE_TEXT_SIZE, DEFAULT_NODE_STYLE.fontSize]).toEqual([15, SHAPE_TEXT_SIZE])
    expect(SOURCES.find(([file]) => file === 'src/model/defaults.ts')?.[1]).toContain('fontSize: SHAPE_TEXT_SIZE,')
  })
})

describe('the one rounding of a text size that changes by a share', () => {
  it('lands on a half where the share comes that close, and on two decimals elsewhere', () => {
    expect([scaledFontSize(15, 15, 20), scaledFontSize(17, 15, 20), scaledFontSize(25.5, 15, 20), scaledFontSize(13, 15, 20)]).toEqual([20, 22.67, 34, 17.33])
  })

  it('gives the size back on the way back, for the sizes that stand in drawings', () => {
    for (const size of [13, 15, 16, 17, 20, 22, 24, 25.5, 36, 40]) {
      for (const other of [20, 40, 12, 6, 200]) expect([size, other, scaledFontSize(scaledFontSize(size, 15, other), other, 15)]).toEqual([size, other, size])
    }
  })

  it('answers the size as it is where the two numbers are the same or the first is nought', () => {
    expect([scaledFontSize(17.123, 20, 20), scaledFontSize(17.123, 0, 20)]).toEqual([17.123, 17.123])
  })

  it('stands in one file: the icon sets ask it', () => {
    expect(SOURCES.filter(([, text]) => /function scaledFontSize\b/.test(text)).map(([file]) => file)).toEqual(['src/model/textSize.ts'])
    expect(SOURCES.find(([file]) => file === 'src/model/themes.ts')?.[1]).toContain('scaledFontSize(node.style.fontSize, before.style.fontSize, after.style.fontSize)')
  })
})

/** The sizes that stand in drawings beside the usual ones of the kinds. */
const SIZES_THAT_STAND = [13, 15, 16, 17, 20, 22, 24, 25.5, 36, 40]

/**
 * A document that is open inside a diagram inside a shape: the open diagram, one more diagram inside a shape
 * and one diagram under the open one, each with a shape of every size that stands.
 */
function nested(): ArchDocument {
  const doc = drawing()
  const layerId = doc.layers[0].id
  const shapes = (mark: string) => Object.fromEntries(SIZES_THAT_STAND.map((fontSize, at) => [`${mark}${at}`, createNode({ id: `${mark}${at}`, kind: 'box', x: at * 200, z: 400, layerId, style: { fontSize } })]))
  const content = { layers: doc.layers, groundLayerId: doc.groundLayerId, edges: {}, views: [] }
  return {
    ...doc,
    nodes: { ...doc.nodes, ...shapes('open') },
    diagrams: { inner: { ...content, id: 'inner', name: 'Inside', nodes: shapes('inner') } },
    trail: [{ ...content, diagramId: null, viaNodeId: 'under0', nodes: shapes('under') }],
  }
}

/** The size of every shape of a document by its id: of the open diagram, of the diagrams inside shapes and of those under the open one. */
function sizesOf(doc: ArchDocument): Record<string, number> {
  const tables = [doc.nodes, ...Object.values(doc.diagrams ?? {}).map((sub) => sub.nodes), ...(doc.trail ?? []).map((frame) => frame.nodes)]
  return Object.fromEntries(tables.flatMap((nodes) => Object.values(nodes).map((node) => [node.id, node.style.fontSize])))
}

describe('the whole document with the text on its shapes at another size', () => {
  it('20 makes every size a third larger by the one rounding: in the open diagram, in a diagram inside a shape and in a diagram under the open one', () => {
    const doc = nested()
    const larger = withShapeTextSize(doc, 20)
    expect(Object.keys(sizesOf(larger))).toHaveLength(2 + 3 * SIZES_THAT_STAND.length)
    expect(sizesOf(larger)).toEqual(Object.fromEntries(Object.entries(sizesOf(doc)).map(([id, size]) => [id, scaledFontSize(size, SHAPE_TEXT_SIZE, 20)])))
    expect([larger.nodes.open0.style.fontSize, larger.diagrams?.inner.nodes.inner3.style.fontSize, larger.trail?.[0].nodes.under7.style.fontSize]).toEqual([17.33, 22.67, 34])
    expect(larger.settings.shapeFontSize).toBe(20)
  })

  it('touches nothing but the sizes and the one number: no connector, no measure of a shape, no other setting', () => {
    const doc = nested()
    const before = serializeDocument(doc)
    const larger = withShapeTextSize(doc, 20)
    const bare = (one: ArchDocument) => JSON.parse(JSON.stringify(one, (key, value) => (key === 'fontSize' || key === 'shapeFontSize' ? undefined : value)))
    expect(bare(larger)).toEqual(bare(doc))
    expect([larger.edges, larger.layers, larger.settings.sim]).toEqual([doc.edges, doc.layers, doc.settings.sim])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('answers the same document where the drawing says that number already, and where the number is no finite one', () => {
    const doc = nested()
    const at20 = withShapeTextSize(doc, 20)
    expect([withShapeTextSize(doc, SHAPE_TEXT_SIZE), withShapeTextSize(doc, Number.NaN), withShapeTextSize(doc, Infinity)]).toEqual([doc, doc, doc])
    expect(withShapeTextSize(doc, SHAPE_TEXT_SIZE)).toBe(doc)
    expect(withShapeTextSize(at20, 20)).toBe(at20)
  })

  it.each([20, 40, 12, 6, 200])('%s and then the usual number gives every size back, and the drawing says nothing again', (other) => {
    const doc = nested()
    const back = withShapeTextSize(withShapeTextSize(doc, other), SHAPE_TEXT_SIZE)
    expect(sizesOf(back)).toEqual(sizesOf(doc))
    expect('shapeFontSize' in back.settings).toBe(false)
    expect(serializeDocument(back)).toBe(serializeDocument(doc))
  })

  it('is never a ladder: each size is its own size in one share, the new number over the number that the drawing said', () => {
    const at20 = withShapeTextSize(nested(), 20)
    const at40 = withShapeTextSize(at20, 40)
    expect(sizesOf(at40)).toEqual(Object.fromEntries(Object.entries(sizesOf(at20)).map(([id, size]) => [id, scaledFontSize(size, 20, 40)])))
    expect(at40.settings.shapeFontSize).toBe(40)
  })

  it('a size that would pass the most or fall under the least is limited to the bound: a shape at 128 and the number from 15 to 200, a shape at 6 and the number 1', () => {
    const doc = nested()
    doc.nodes.a = { ...doc.nodes.a, style: { ...doc.nodes.a.style, fontSize: 128 } }
    doc.nodes.b = { ...doc.nodes.b, style: { ...doc.nodes.b.style, fontSize: 6 } }
    expect(withShapeTextSize(doc, 200).nodes.a.style.fontSize).toBe(most)
    expect(withShapeTextSize(doc, 1).nodes.b.style.fontSize).toBe(least)
    expect(withShapeTextSize(withShapeTextSize(doc, 200), SHAPE_TEXT_SIZE).nodes.a.style.fontSize).toBe(75)
  })

  it('a number beyond the bounds is limited first, and no size is ever written that is no finite number', () => {
    const doc = nested()
    doc.nodes.a = { ...doc.nodes.a, style: { ...doc.nodes.a.style, fontSize: Number.NaN } }
    for (const size of [5000, 1e308, 0, -3, 0.001]) {
      const next = withShapeTextSize(doc, size)
      expect(next.settings.shapeFontSize).toBe(size > most ? most : least)
      expect(Object.values(sizesOf(next)).filter((one) => !Number.isFinite(one))).toEqual([Number.NaN])
      expect(next.nodes.a).toBe(doc.nodes.a)
      expect(Object.values(sizesOf(next)).filter(Number.isFinite).every((one) => one >= least && one <= most)).toBe(true)
    }
  })

  it('says which bound a number would bring a text to that stands inside the bounds: in the open diagram, in a diagram inside a shape and in a diagram under the open one', () => {
    const at = (where: 'open' | 'inner' | 'under', fontSize: number): ArchDocument => {
      const doc = nested()
      const shape = createNode({ id: 'tall', kind: 'text', x: 0, z: 800, layerId: doc.layers[0].id, style: { fontSize } })
      if (where === 'open') doc.nodes.tall = shape
      if (where === 'inner') doc.diagrams!.inner.nodes.tall = shape
      if (where === 'under') doc.trail![0].nodes.tall = shape
      return doc
    }
    expect([boundMetBy(nested(), 200), boundMetBy(nested(), 6), boundMetBy(nested(), 20)]).toEqual([null, null, null])
    for (const where of ['open', 'inner', 'under'] as const) {
      expect([where, boundMetBy(at(where, 128), 200), boundMetBy(at(where, 128), 117), boundMetBy(at(where, 2), 6), boundMetBy(at(where, 2), 8)]).toEqual([where, 'most', null, 'least', null])
    }
    // A text that comes to the bound itself, to the hundredth: 200 at 75 over 15 is 1000.
    expect([boundMetBy(at('open', 200), 75), boundMetBy(at('open', 200), 74.9)]).toEqual(['most', null])
  })

  it('a text that stands at a bound already, or says no size that a file could say, is brought to none: such a drawing takes every number', () => {
    for (const fontSize of [least, most, Number.NaN, Infinity, 0, -3]) {
      const doc = nested()
      doc.nodes.a = { ...doc.nodes.a, style: { ...doc.nodes.a.style, fontSize } }
      expect([fontSize, boundMetBy(doc, 200), boundMetBy(doc, 6)]).toEqual([fontSize, null, null])
    }
  })

  it('no number that is the one the drawing says, or no finite one, brings a text to a bound; and the entry of a diagram that is open, out of date until it is left, is not asked', () => {
    const doc = nested()
    doc.nodes.a = { ...doc.nodes.a, style: { ...doc.nodes.a.style, fontSize: 128 } }
    expect([boundMetBy(doc, SHAPE_TEXT_SIZE), boundMetBy(doc, Number.NaN), boundMetBy(doc, Infinity)]).toEqual([null, null, null])
    const open: ArchDocument = { ...nested(), openDiagramId: 'inner' }
    open.diagrams!.inner.nodes.inner0 = { ...open.diagrams!.inner.nodes.inner0, style: { ...open.diagrams!.inner.nodes.inner0.style, fontSize: 128 } }
    expect(boundMetBy(open, 200)).toBe(null)
    expect(boundMetBy({ ...open, openDiagramId: null }, 200)).toBe('most')
  })

  it('takes one walk over the shapes: the most shapes a file may hold, a part of them in diagrams inside shapes, are read ten times as often as a tenth of them', () => {
    // Each shape counts how often its look is read: what the walk costs, the same figure on every machine.
    let reads = 0
    const counting = ({ style, ...rest }: NodeItem): NodeItem =>
      Object.defineProperty(rest, 'style', {
        enumerable: true,
        get() {
          reads++
          return style
        },
      }) as NodeItem
    const many = (count: number): ArchDocument => {
      const doc = drawing()
      const layerId = doc.layers[0].id
      const shapes = (mark: string, of: number) => Object.fromEntries(Array.from({ length: of }, (_, at) => [`${mark}${at}`, counting(createNode({ id: `${mark}${at}`, kind: 'box', x: at, z: 0, layerId, style: { fontSize: SIZES_THAT_STAND[at % SIZES_THAT_STAND.length] } }))]))
      const content = { layers: doc.layers, groundLayerId: doc.groundLayerId, edges: {}, views: [] }
      return { ...doc, nodes: shapes('n', count / 2), diagrams: Object.fromEntries(Array.from({ length: 10 }, (_, at) => [`d${at}`, { ...content, id: `d${at}`, name: `Inside ${at}`, nodes: shapes(`d${at}n`, count / 20) }])) }
    }
    const [most, tenth] = [many(LIMITS.nodes), many(LIMITS.nodes / 10)]
    expect(Object.keys(sizesOf(most))).toHaveLength(LIMITS.nodes)
    expect(sizesOf(withShapeTextSize(withShapeTextSize(most, 20), SHAPE_TEXT_SIZE))).toEqual(sizesOf(most))
    const readsIn = (doc: ArchDocument): number => {
      reads = 0
      withShapeTextSize(doc, 20)
      return reads
    }
    const [ofMost, ofTenth] = [readsIn(most), readsIn(tenth)]
    expect(ofTenth).toBeGreaterThanOrEqual(LIMITS.nodes / 10)
    expect(ofMost).toBe(10 * ofTenth)
  })
})

describe('the size of the text on a new shape of a drawing', () => {
  it('is the usual size of its kind where the drawing says nothing, and that size in the share of the drawing where it says a number', () => {
    for (const usual of [13, 15, 17, 20]) expect([newShapeTextSize(usual, {}), newShapeTextSize(usual, { shapeFontSize: 20 }), newShapeTextSize(usual, { shapeFontSize: 30 })]).toEqual([usual, scaledFontSize(usual, 15, 20), usual * 2])
  })

  it('is limited to the bounds', () => {
    expect([newShapeTextSize(20, { shapeFontSize: most }), newShapeTextSize(13, { shapeFontSize: least })]).toEqual([most, least])
  })

  /** What a maker hands for a box, a person, a free text, a zone, a picture shape and a concept that the icon tiles draw as a picture. */
  const MAKERS: ReadonlyArray<Omit<NewNodeInput, 'layerId'>> = [{ kind: 'box' }, { kind: 'person' }, { kind: 'text' }, { kind: 'zone' }, { kind: 'art' }, { concept: 'service', theme: 'tiles' }]
  /** The shape of a maker, for a drawing where one is handed. */
  const made = (maker: Omit<NewNodeInput, 'layerId'>, drawing?: NewNodeInput['drawing']): NodeItem => createNode({ ...maker, id: 'new', layerId: 'layer', ...(drawing ? { drawing } : {}) })

  it('a shape made for a drawing that says 20 comes at the usual size of its kind in that share: a box, a person, a free text, a zone, a picture shape and a concept that its theme draws as a picture', () => {
    expect(made(MAKERS[5]).kind).toBe('art')
    expect(MAKERS.map((maker) => made(maker, { shapeFontSize: 20 }).style.fontSize)).toEqual(MAKERS.map((maker) => scaledFontSize(made(maker).style.fontSize, SHAPE_TEXT_SIZE, 20)))
    expect([MAKERS[0], MAKERS[1], MAKERS[2], MAKERS[4]].map((maker) => made(maker, { shapeFontSize: 20 }).style.fontSize)).toEqual([20, 17.33, 26.67, 22.67])
  })

  it('a size that the maker says stays as said, at the usual number too', () => {
    for (const fontSize of [32, SHAPE_TEXT_SIZE]) expect(made({ kind: 'box', style: { fontSize } }, { shapeFontSize: 20 }).style.fontSize).toBe(fontSize)
  })

  it('a drawing that says nothing, the usual number, or a number that is no finite one gives the shape that no drawing gives', () => {
    for (const maker of MAKERS) for (const drawing of [{}, { shapeFontSize: SHAPE_TEXT_SIZE }, { shapeFontSize: Number.NaN }]) expect(made(maker, drawing)).toEqual(made(maker))
  })
})

describe('the sources and the size of the text on the shapes of a drawing', () => {
  it('nothing that draws, measures, exports or checks names the setting or asks for it: a shape says its own size', () => {
    const theirs = SOURCES.filter(([file]) => file.startsWith('src/scene/') || file.startsWith('src/export/') || ['src/api/check.ts', 'src/api/checkShared.ts', 'src/api/readingNotes.ts'].includes(file))
    expect(theirs.length).toBeGreaterThan(100)
    expect(theirs.filter(([, text]) => /shapeFontSize|shapeTextSize|ShapeTextSize|SHAPE_TEXT_SIZE/.test(text)).map(([file]) => file)).toEqual([])
  })
})

describe('the sources and the size of the text on a connector', () => {
  it('no file reads the size of a text from the stage’s table of a label: each asks the one function', () => {
    expect(SOURCES.filter(([, text]) => text.includes('EDGE_LABEL.fontSize')).map(([file]) => file)).toEqual([])
  })

  it('no table of a connector’s label types a size: the usual one stands once, beside the one function', () => {
    const tables = SOURCES.flatMap(([file, text]) => [...text.matchAll(/\bEDGE_LABEL = \{[^}]*\}/g)].map(([table]) => [file, table] as const))
    expect(tables.length).toBeGreaterThan(1)
    expect(tables.filter(([, table]) => /fontSize:\s*\d/.test(table)).map(([file]) => file)).toEqual([])
  })

  it('the reader of a file names the bounds of a text size nowhere but through their one place', () => {
    const reader = SOURCES.find(([file]) => file === 'src/model/validate.ts')?.[1] ?? ''
    expect(reader).toContain('number(TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)')
    expect(reader).not.toMatch(/fontSize'?, number\(/i)
  })
})

describe('the size of the names of the layers', () => {
  const read = (layerFontSize: unknown) => {
    const file = JSON.parse(serializeDocument(createDocument('Drawing')))
    file.settings.layerFontSize = layerFontSize
    return parseDocument(file)
  }

  it('is the one its drawing says, else the usual one', () => {
    expect([layerTextSize({ layerFontSize: 30 }), layerTextSize({})]).toEqual([30, LAYER_TEXT_SIZE])
  })

  it('is read from a file and written back, held to the bounds of every text size, and left out with a word where it is no number', () => {
    expect([read(30).doc.settings.layerFontSize, read(30).warnings]).toEqual([30, []])
    expect([read(0).doc.settings.layerFontSize, read(most * 9).doc.settings.layerFontSize]).toEqual([least, most])
    const wrong = read('large')
    expect(['layerFontSize' in wrong.doc.settings, wrong.warnings.length]).toEqual([false, 1])
    expect(JSON.parse(serializeDocument(read(30).doc)).settings.layerFontSize).toBe(30)
  })

  it('stands in no file of a drawing that says none', () => {
    expect(serializeDocument(createDocument('Drawing'))).not.toContain('layerFontSize')
  })
})
