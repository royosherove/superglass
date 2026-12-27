import { describe, expect, it } from 'vitest'
import type { Material, Mesh } from 'three'
import { buildFlatDiagram } from '../export/flat/build'
import { buildModel } from '../export/glb'
import { renderSvg } from '../export/svg'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { ZONE_STRENGTH_WORDS, zoneStrengths } from '../model/zoneStrengths'
import { loadSample, SAMPLES } from '../samples'
import { at, full, problems } from './testing/documents'

type Raw = ReturnType<typeof full>

const PADDOCK = ['nodes', 'paddock', 'style'] as const
const ALL = { fillOpacity: 0.6, labelOpacity: 0.8, strokeOpacity: 0.3 }

/** A drawing of one shape, as a file holds it, with `words` written last on the style of the shape. */
function farm(words: Record<string, unknown> = {}, kind: ShapeKind = 'zone'): Raw {
  const doc = createDocument('Farm')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.paddock = createNode({ id: 'paddock', layerId: 'base', x: 0, z: 0, label: 'Paddock', kind })
  const file = JSON.parse(serializeDocument(doc)) as Raw
  Object.assign(at(file, ...PADDOCK), words)
  return file
}

/** The same value under each of the three words. */
const thrice = (value: unknown): Record<string, unknown> => Object.fromEntries(ZONE_STRENGTH_WORDS.map((word) => [word, value]))

/** The three words as a style says them: those that it holds, each with its value. */
const three = (style: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(ZONE_STRENGTH_WORDS.filter((word) => word in style).map((word) => [word, style[word]]))

/** What the reader keeps of the three words and says of them, what it keeps unread, and what a save writes of them. */
function through(file: Raw) {
  const { doc, warnings, kept } = parseDocument(file)
  const said = warnings.filter((warning) => ZONE_STRENGTH_WORDS.some((word) => warning.includes(`${word}"`)))
  return { read: three(at(doc, ...PADDOCK)), said, kept, saved: three(at(JSON.parse(serializeDocument(doc)), ...PADDOCK)) }
}

/** The text that a save writes, which a second read and save must give back to the byte. */
function savedTwice(file: Raw): string {
  const text = serializeDocument(parseDocument(file).doc)
  expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  return text
}

/** The strengths that the shape of a read file draws. */
function drawn(file: Raw) {
  const shape = parseDocument(file).doc.nodes.paddock
  return zoneStrengths(shape.kind, shape.style)
}

/** The sentence of a word, from its name on. */
const sentences = (said: readonly string[]): string[] => said.map((sentence) => sentence.slice(sentence.indexOf('"style.')))

describe('the three strengths of a zone, in a file', () => {
  it('are opened, written, opened and written again to the same text, last of the known words in the order of their names', () => {
    const file = farm({ zest: 2, strokeOpacity: 0.3, inks: 'shell', labelOpacity: 0.8, titleAs: 'tab', fillOpacity: 0.6 })
    expect(Object.keys(at(JSON.parse(savedTwice(file)), ...PADDOCK)).slice(-6)).toEqual(['titleAs', 'inks', 'fillOpacity', 'labelOpacity', 'strokeOpacity', 'zest'])
    expect(through(file)).toEqual({ read: ALL, said: [], kept: ['zest'], saved: ALL })
    expect(parseDocument(file).warnings).toEqual([])
    expect(drawn(file)).toEqual({ floor: 0.6, frame: 0.3, title: 0.8 })
  })

  it('a nought is a word: a file that says 0 three times writes 0 three times, and the zone draws no floor and no frame', () => {
    const file = farm(thrice(0))
    expect(through(file)).toEqual({ read: thrice(0), said: [], kept: [], saved: thrice(0) })
    expect(three(at(JSON.parse(savedTwice(file)), ...PADDOCK))).toEqual(thrice(0))
    expect(drawn(file)).toEqual({ floor: 0, frame: 0, title: 0 })
  })

  it('minus nought is read as nought and written as 0, with nothing said', () => {
    const { read, said, saved } = through(farm(thrice(-0)))
    expect(Object.values(read).map((value) => Object.is(value, 0))).toEqual([true, true, true])
    expect([said, saved]).toEqual([[], thrice(0)])
  })

  it('a zone that says none keeps no key: nothing is said, the file gets none, and it is drawn by its one opacity', () => {
    const file = farm()
    expect(through(file)).toEqual({ read: {}, said: [], kept: [], saved: {} })
    for (const word of ZONE_STRENGTH_WORDS) expect(serializeDocument(parseDocument(file).doc)).not.toContain(word)
    expect(drawn(file)).toEqual({ floor: parseDocument(file).doc.nodes.paddock.style.opacity, frame: 1, title: 1 })
  })

  it('a box keeps the three with nothing said, and is drawn as a box that says none', () => {
    const file = farm(ALL, 'box')
    expect(through(file)).toEqual({ read: ALL, said: [], kept: [], saved: ALL })
    expect(drawn(file)).toEqual(drawn(farm({}, 'box')))
  })

  it.each([
    ['7', 7, 1, 'was 7, limited to 1.'],
    ['a number past every size', 1e308, 1, 'was 1e+308, limited to 1.'],
    ['minus a half', -0.5, 0, 'was -0.5, raised to 0.'],
    ['the text 0.4', '0.4', 0.4, 'was the text "0.4", read as a number.'],
  ])('%s is held to the bound or read, kept so and said once a word', (_what, written, held, says) => {
    const { read, said, kept, saved } = through(farm(thrice(written)))
    expect([read, saved, kept]).toEqual([thrice(held), thrice(held), []])
    expect(sentences(said)).toEqual(ZONE_STRENGTH_WORDS.map((word) => `"style.${word}" ${says}`))
  })

  it.each([
    ['a made-up word', 'quarter', 'was "quarter", not a usable number; ignored.'],
    ['true', true, 'was true, not a number; ignored.'],
    ['a list', [0.5], 'was a list, not a number; ignored.'],
    ['an object', { share: 0.5 }, 'was an object, not a number; ignored.'],
  ])('%s is left out and said once a word, is not kept as a word that nobody knows, and the zone is drawn by its one opacity', (_what, written, says) => {
    const file = farm({ fill: '#557799', opacity: 0.35, ...thrice(written) })
    const { read, said, kept, saved } = through(file)
    expect([read, saved, kept]).toEqual([{}, {}, []])
    expect(sentences(said)).toEqual(ZONE_STRENGTH_WORDS.map((word) => `"style.${word}" ${says}`))
    expect(at(parseDocument(file).doc, ...PADDOCK)).toMatchObject({ fill: '#557799', opacity: 0.35 })
    expect(drawn(file)).toEqual({ floor: 0.35, frame: 1, title: 1 })
  })

  it('nothing under a word is no word: no key, and the zone is drawn by its one opacity', () => {
    const { read, kept, saved } = through(farm(thrice(null)))
    expect([read, saved, kept]).toEqual([{}, {}, []])
    expect(drawn(farm(thrice(null)))).toEqual(drawn(farm()))
  })

  it(
    'as many zones as a drawing holds, each saying all three, open with no sentence and with their words',
    () => {
      const file = farm(ALL)
      const one = at(file, 'nodes').paddock as Record<string, unknown>
      const many: Record<string, unknown> = {}
      for (let index = 0; index < LIMITS.nodes; index++) many[`z${index}`] = { ...one, id: `z${index}` }
      const { doc, warnings } = parseDocument({ ...file, nodes: many })
      expect(warnings).toEqual([])
      expect(Object.values(doc.nodes).filter((zone) => ZONE_STRENGTH_WORDS.every((word) => zone.style[word] === ALL[word]))).toHaveLength(LIMITS.nodes)
    },
    120_000,
  )

  it('the judge of a kept document knows the three, a nought too, and refuses a number outside 0 to 1, a text and a flag', () => {
    for (const words of [ALL, thrice(0), thrice(1)]) expect(problems(parseDocument(farm(words)).doc)).toEqual([])
    const kept = parseDocument(farm(ALL)).doc
    for (const word of ZONE_STRENGTH_WORDS) {
      for (const wrong of [7, -0.5, '0.4', true, null]) {
        const other = structuredClone(kept)
        at(other, ...PADDOCK)[word] = wrong
        expect(problems(other).length, `${word} ${String(wrong)}`).toBeGreaterThan(0)
      }
    }
  })

  it.each(SAMPLES.map((sample) => sample.id))('the example %s says none of the three and is saved again to the same bytes', (id) => {
    const saved = serializeDocument(loadSample(id)!)
    for (const word of ZONE_STRENGTH_WORDS) expect(saved).not.toContain(`"${word}"`)
    const opened = parseDocument(saved)
    expect(opened.warnings.filter((warning) => ZONE_STRENGTH_WORDS.some((word) => warning.includes(word)))).toEqual([])
    expect(serializeDocument(opened.doc)).toBe(saved)
  })
})

describe('a saved picture of a zone that says the three', () => {
  const look = { fill: '#557799', dash: 'dashed', titleAs: 'tab' }

  /** The same file with these words more on the style of the shape. */
  const saying = (file: Raw, words: Record<string, unknown>): Raw => {
    const copy = structuredClone(file)
    Object.assign(at(copy, ...PADDOCK), words)
    return copy
  }

  /** Words that say what the zone of a file draws without them. */
  const asWithout = (file: Raw) => ({ fillOpacity: at(file, ...PADDOCK).opacity, labelOpacity: 1, strokeOpacity: 1 })

  it.each([
    ['a share and a strength', ALL],
    ['a nought three times', thrice(0)],
  ])('%s: the SVG draws them: it is no longer the SVG of the same zone without the words', (_what, words) => {
    const plain = farm(look)
    expect(renderSvg(parseDocument(plain).doc).svg).toContain('#557799')
    expect(renderSvg(parseDocument(saying(plain, words)).doc).svg).not.toBe(renderSvg(parseDocument(plain).doc).svg)
  })

  it('the share of the title alone moves the SVG, a nought too; words that say what the zone draws without them leave it byte for byte', () => {
    const plain = farm(look)
    for (const words of [{ labelOpacity: 0.4 }, { labelOpacity: 0 }]) expect(renderSvg(parseDocument(saying(plain, words)).doc).svg).not.toBe(renderSvg(parseDocument(plain).doc).svg)
    expect(renderSvg(parseDocument(saying(plain, asWithout(plain))).doc).svg).toBe(renderSvg(parseDocument(plain).doc).svg)
  })

  /** What the 3D model of a drawing is painted with: each mesh by its name, the kind of each of its materials and how strong and how see-through that is. */
  function modelPaints(file: Raw): unknown[] {
    const { root, dispose } = buildModel(parseDocument(file).doc)
    const found: unknown[] = []
    root.traverse((object) => {
      const materials = (object as Mesh).material as Material | Material[] | undefined
      for (const material of materials ? [materials].flat() : []) found.push([object.name, material.type, material.opacity, material.transparent])
    })
    dispose()
    return found
  }

  it('what a PDF and a deck are drawn from, and the paints of the 3D model, draw a share and a strength, and are those of the same zone without the words where the words say what it draws without them', () => {
    const plain = farm(look)
    for (const words of [ALL, thrice(0)]) {
      expect(buildFlatDiagram(parseDocument(saying(plain, words)).doc)).not.toEqual(buildFlatDiagram(parseDocument(plain).doc))
      expect(modelPaints(saying(plain, words))).not.toEqual(modelPaints(plain))
    }
    // The share of the title moves the flat diagram. The model of this row is built with no painter and bears no label: none of its paints moves by that share.
    expect(buildFlatDiagram(parseDocument(saying(plain, { labelOpacity: 0.4 })).doc)).not.toEqual(buildFlatDiagram(parseDocument(plain).doc))
    expect(modelPaints(saying(plain, { labelOpacity: 0.4 }))).toEqual(modelPaints(plain))
    expect(buildFlatDiagram(parseDocument(saying(plain, asWithout(plain))).doc)).toEqual(buildFlatDiagram(parseDocument(plain).doc))
    expect(modelPaints(saying(plain, asWithout(plain)))).toEqual(modelPaints(plain))
    expect(modelPaints(plain).length).toBeGreaterThan(1)
  })
})
