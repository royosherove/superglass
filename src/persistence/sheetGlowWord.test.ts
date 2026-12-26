import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheet, keepSheetBox, keepSheetGlow, keepSheetShape, sheetGlowOf } from '../model/layerSheet'
import { keepBeside } from '../model/storey'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { problems } from './testing/documents'

/** The glowing edge that a layer keeps of its sheet (`Layer.sheetGlow`), as a file says it and gives it back. */

/** The numbers that the layers of the drawing say, lowest layer first. */
const SAID = [0.01, 0.35, 1] as const

/** A drawing of a layer for each number, with a shape on each; a layer whose number is undefined says nothing. */
function drawing(glows: readonly (number | undefined)[] = SAID): ArchDocument {
  const doc = createDocument('quay')
  doc.layers = glows.map((glow, index) => {
    const layer = createLayer(`Deck ${index + 1}`, index, `deck${index}`)
    keepSheetGlow(layer, glow)
    doc.nodes[`crate${index}`] = createNode({ id: `crate${index}`, layerId: layer.id, x: index * 200, z: 0 })
    return layer
  })
  doc.groundLayerId = doc.layers[0].id
  return doc
}

/** The same drawing with a diagram inside its first shape, whose layers say the same numbers. */
function drawingWithInside(): ArchDocument {
  const doc = drawing()
  doc.nodes.crate0.explodesTo = 'hold'
  doc.diagrams = { hold: { id: 'hold', name: 'Hold', layers: SAID.map((glow, index) => ({ ...createLayer(`Bay ${index + 1}`, index, `bay${index}`), sheetGlow: glow })), groundLayerId: 'bay0', views: [], nodes: {}, edges: {} } }
  return doc
}

type RawLayer = Record<string, unknown>

/** The file of the drawing as a parsed value, with its middle layer changed. */
function fileWith(change: (layer: RawLayer) => void): unknown {
  const raw = JSON.parse(serializeDocument(drawing())) as { layers: RawLayer[] }
  change(raw.layers[1])
  return raw
}

/** What the reader makes of a value under the word on the middle layer: the layer, what it said of the word, and how much of the drawing opened. */
function read(value: unknown) {
  const { doc, warnings } = parseDocument(fileWith((layer) => (layer.sheetGlow = value)))
  const layer = doc.layers[1]
  const written = (JSON.parse(serializeDocument(doc)) as { layers: RawLayer[] }).layers[1]
  // What is kept is what is written: a word that is left out is not carried on as a word that the reader does not know.
  expect(written.sheetGlow).toBe(layer.sheetGlow)
  return { glow: 'sheetGlow' in layer ? layer.sheetGlow : 'no word', said: warnings, layers: doc.layers.length, shapes: Object.keys(doc.nodes).length }
}

/** Every layer and every shape of the drawing opened. */
const WHOLE = { layers: SAID.length, shapes: SAID.length }

/** A mark that no eye sees, by its number: a sentence never carries one. */
const UNSEEN = String.fromCodePoint(0x202e)

describe('a layer whose sheet has a glowing edge, in a file', () => {
  it('comes back to the byte with every number, in the main diagram', () => {
    const text = serializeDocument(drawing())
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.doc.layers.map((layer) => layer.sheetGlow)).toEqual([...SAID])
    expect(serializeDocument(back.doc)).toBe(text)
  })

  it('comes back to the byte in a diagram inside a shape', () => {
    const text = serializeDocument(drawingWithInside())
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.doc.diagrams?.hold.layers.map((layer) => layer.sheetGlow)).toEqual([...SAID])
    expect(serializeDocument(back.doc)).toBe(text)
  })

  it('the word is the last key of its layer, after the word of a layer that stands beside', () => {
    const doc = drawing()
    keepSheet(doc.layers[1], { solid: 0.6 })
    keepSheetBox(doc.layers[1], { x: 0, z: 0, width: 800, depth: 600 })
    keepSheetShape(doc.layers[1], 'diamond')
    keepBeside(doc.layers[1], true)
    const written = JSON.parse(serializeDocument(doc)) as { layers: object[] }
    expect(Object.keys(written.layers[1])).toEqual(['id', 'name', 'visible', 'locked', 'color', 'solid', 'sheetDepth', 'sheetWidth', 'sheetX', 'sheetZ', 'sheetShape', 'beside', 'sheetGlow'])
    // It stands there wherever the file had it.
    const first = parseDocument(
      fileWith((layer) => {
        const rest = { ...layer }
        for (const key of Object.keys(layer)) delete layer[key]
        Object.assign(layer, { sheetGlow: 0.2 }, rest, { sheetGlow: 0.2 })
      }),
    )
    expect(Object.keys((JSON.parse(serializeDocument(first.doc)) as { layers: object[] }).layers[1]).at(-1)).toBe('sheetGlow')
  })

  it('a layer without the word writes none', () => {
    const written = JSON.parse(serializeDocument(drawing([undefined, 0.35]))) as { layers: object[] }
    expect(Object.keys(written.layers[0])).toEqual(['id', 'name', 'visible', 'locked', 'color'])
    expect(serializeDocument(parseDocument(serializeDocument(drawing([undefined, undefined]))).doc)).not.toContain('sheetGlow')
  })

  it.each([0, -0])('%s is no glowing edge: no word is kept or written, and nothing is said', (zero) => {
    expect(read(zero)).toEqual({ glow: 'no word', said: [], ...WHOLE })
  })

  it('an empty value is read as a word that is not there, and nothing is said', () => {
    expect(read(null)).toEqual({ glow: 'no word', said: [], ...WHOLE })
  })
})

describe('a file that said the word before a build read it as a glow', () => {
  it.each([
    ['7', 7, 1, 'was 7, limited to 1.'],
    ['a number past every size', 1e308, 1, 'was 1e+308, limited to 1.'],
    ['minus 3', -3, 'no word', 'was -3, raised to 0.'],
    ['a number written as text', '0.5', 0.5, 'was the text "0.5", read as a number.'],
  ])('%s opens whole and is read as a number of a file, with one sentence', (_what, value, glow, why) => {
    const { said, ...rest } = read(value)
    expect(rest).toEqual({ glow, ...WHOLE })
    expect(said).toHaveLength(1)
    expect(said[0]).toContain(`"sheetGlow" ${why}`)
    expect(said[0]).toContain('deck1')
  })

  it.each([
    ['true', true, 'was true, not a number'],
    ['false', false, 'was false, not a number'],
    ['a text that is no number', 'bright', 'was "bright", not a usable number'],
    ['an empty text', '', 'was "", not a number'],
    ['a list', [0.4], 'was a list, not a number'],
    ['an object', { strength: 0.4 }, 'was an object, not a number'],
  ])('%s opens whole and is left out with one sentence that names the word', (_what, value, why) => {
    const { said, ...rest } = read(value)
    expect(rest).toEqual({ glow: 'no word', ...WHOLE })
    expect(said).toEqual([expect.stringContaining(`"sheetGlow" ${why}; ignored.`)])
  })

  it('a number written as a text of 201 letters is read as that number, and the sentence carries forty of them', () => {
    const long = `0.${'5'.repeat(199)}`
    expect(long).toHaveLength(201)
    const { glow, said } = read(long)
    expect(glow).toBe(Number(long))
    expect(said).toHaveLength(1)
    expect(said[0]).not.toContain('5'.repeat(41))
  })

  it('a text of 201 letters that is no number is left out, and the sentence carries forty of them', () => {
    const { glow, said } = read('z'.repeat(201))
    expect(glow).toBe('no word')
    expect(said).toHaveLength(1)
    expect(said[0]).not.toContain('z'.repeat(41))
  })

  it('a text with a mark that no eye sees is left out, and the sentence does not carry the mark', () => {
    const { glow, said, ...rest } = read(`0.5${UNSEEN}\n`)
    expect(rest).toEqual(WHOLE)
    expect(glow).toBe('no word')
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"sheetGlow"')
    expect(said[0]).not.toContain(UNSEEN)
    expect(said[0]).not.toContain('\n')
  })

  it('the word beside the names that every object has is read as it is said, and nothing of those names is kept', () => {
    const plain = serializeDocument(drawing())
    const text = plain.replace('"id": "deck1",', '"id": "deck1", "__proto__": { "sheetGlow": 1, "tainted": true }, "constructor": 0.9,')
    expect(text).toContain('"constructor": 0.9')
    const back = parseDocument(text)
    expect(back.doc.layers.map((layer) => layer.sheetGlow)).toEqual([...SAID])
    expect(Object.getPrototypeOf(back.doc.layers[1])).toBe(Object.prototype)
    expect(Object.hasOwn(back.doc.layers[1], 'constructor')).toBe(false)
    expect(({} as { tainted?: boolean }).tainted).toBeUndefined()
    expect(serializeDocument(back.doc)).toBe(plain)
  })

  it('the word on as many layers as a drawing holds: each keeps its own, and the file comes back to the byte', () => {
    const glows = Array.from({ length: LIMITS.layers }, (_, index) => (index + 1) / LIMITS.layers)
    const text = serializeDocument(drawing(glows))
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.doc.layers.map(sheetGlowOf)).toEqual(glows)
    expect(serializeDocument(back.doc)).toBe(text)
  })
})

describe('a copy of the app from before the glowing edge, with a file that says one', () => {
  it('would keep the word: its name is a plain name of letters and digits, and its value a finite number', () => {
    expect('sheetGlow').toMatch(/^[A-Za-z][A-Za-z0-9]{0,39}$/)
    for (const glow of SAID) expect(Number.isFinite(glow)).toBe(true)
    expect(LIMITS.keptProperties).toBeGreaterThanOrEqual(1)
  })

  it('gives the file back to the byte under a name that this build does not know, and draws no glowing edge', () => {
    const text = serializeDocument(drawing()).replaceAll('"sheetGlow"', '"sheetGleam"')
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.kept).toEqual(['sheetGleam'])
    expect(back.doc.layers.map(sheetGlowOf)).toEqual([0, 0, 0])
    expect(serializeDocument(back.doc)).toBe(text)
  })
})

describe('the judge of a kept document', () => {
  it('takes the word above 0 up to 1 and refuses 0, a number under 0 or over 1, a text and nothing', () => {
    const kept = parseDocument(serializeDocument(drawing())).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of [0, -0.5, 1.5, 'bright', null]) {
      const other = structuredClone(kept) as unknown as { layers: RawLayer[] }
      other.layers[1].sheetGlow = wrong
      expect(problems(other as unknown as ArchDocument).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})
