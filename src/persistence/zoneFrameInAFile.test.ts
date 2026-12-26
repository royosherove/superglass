import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { NEWER_FRAMES, NO_FRAME_WORDS } from '../model/testing/zoneFrameValues'
import type { ShapeKind } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { BRACKETS, zoneFrame } from '../model/zoneWords'
import { at, full, problems } from './testing/documents'

type Raw = ReturnType<typeof full>

const PADDOCK = ['nodes', 'paddock', 'style'] as const

/** A name that no build knows: what a copy of the app from before the word did with `frame`, it does with this. */
const TWIN = 'fence'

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

/** What the reader keeps of the word and says of it, and what a save writes. */
function through(file: Raw, path: readonly string[] = PADDOCK) {
  const { doc, warnings } = parseDocument(file)
  const style = at(doc, ...path)
  const saved = at(JSON.parse(serializeDocument(doc)), ...path)
  return { frame: 'frame' in style ? style.frame : 'no key', said: warnings.filter((warning) => warning.includes('frame"')), saved: 'frame' in saved ? saved.frame : 'no key' }
}
const NONE = { frame: 'no key', said: [], saved: 'no key' }

/** A character that a sentence must not carry: a control, or a mark that turns the reading order. */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/

/** The text that a save writes, which a second read and save must give back to the byte. */
function savedTwice(file: Raw): string {
  const text = serializeDocument(parseDocument(file).doc)
  expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  return text
}

/** What the zone of a read file draws in the place of its wall. */
function drawn(file: Raw) {
  const zone = parseDocument(file).doc.nodes.paddock
  return zoneFrame(zone.kind, zone.style)
}

describe('the frame of a zone, in a file', () => {
  it('brackets come back byte for byte on a zone, with a dash and with none, and the zone draws brackets', () => {
    for (const words of [{ frame: BRACKETS }, { dash: 'dashed', frame: BRACKETS }]) {
      const file = farm(words)
      expect(at(JSON.parse(savedTwice(file)), ...PADDOCK)).toMatchObject(words)
      expect(through(file)).toEqual({ frame: BRACKETS, said: [], saved: BRACKETS })
      expect(parseDocument(file).warnings).toEqual([])
      expect(drawn(file)).toBe(BRACKETS)
    }
  })

  it('brackets are read and saved on a shape of an inner diagram', () => {
    const file = full()
    const inner = Object.keys(at(file, 'diagrams'))[0]
    const path = ['diagrams', inner, 'nodes', Object.keys(at(file, 'diagrams', inner, 'nodes'))[0], 'style']
    at(file, ...path).frame = BRACKETS
    expect(through(file, path)).toEqual({ frame: BRACKETS, said: [], saved: BRACKETS })
    expect(at(JSON.parse(savedTwice(file)), ...path).frame).toBe(BRACKETS)
  })

  it('a box keeps the word, nothing is said, and it draws nothing of it', () => {
    const file = farm({ frame: BRACKETS }, 'box')
    expect(through(file)).toEqual({ frame: BRACKETS, said: [], saved: BRACKETS })
    expect(parseDocument(file).warnings).toEqual([])
    expect(at(JSON.parse(savedTwice(file)), ...PADDOCK).frame).toBe(BRACKETS)
    expect(drawn(file)).toBeUndefined()
  })

  it('is written right behind the word for the corners and before every word that nobody knows, wherever the file had it', () => {
    const { doc, warnings, kept } = parseDocument(farm({ maker: 'elm', frame: BRACKETS, sheen: 3, corner: 'cut', radius: 12 }))
    expect(warnings).toEqual([])
    expect(kept).toEqual(['maker', 'sheen'])
    expect(Object.keys(at(JSON.parse(serializeDocument(doc)), ...PADDOCK)).slice(-5)).toEqual(['radius', 'corner', 'frame', 'maker', 'sheen'])
  })

  it('nothing written stays nothing: no word is kept, nothing is said, and the file gets no key', () => {
    expect(through(farm())).toEqual(NONE)
    expect(parseDocument(farm()).warnings).toEqual([])
  })

  it('an empty value is no word: no key is kept or written, and nothing is said', () => {
    expect(through(farm({ frame: null }))).toEqual(NONE)
    expect(parseDocument(farm({ frame: null })).warnings).toEqual([])
  })

  it.each(NEWER_FRAMES)('the word %s is kept as written with no sentence, draws the frame of today, and is written again', (word) => {
    for (const dash of ['dotted', undefined]) {
      const file = farm(dash ? { dash, frame: word } : { frame: word })
      expect(through(file)).toEqual({ frame: word, said: [], saved: word })
      expect(parseDocument(file).warnings).toEqual([])
      expect(drawn(file)).toBe(dash)
      expect(at(JSON.parse(savedTwice(file)), ...PADDOCK).frame).toBe(word)
    }
  })

  it.each(NO_FRAME_WORDS)('%s is left out and said, the rest of the style stays, and it is not kept as a word that nobody knows', (_what, value) => {
    const file = farm({ fill: '#446688', dash: 'dashed', frame: value })
    const { frame, said, saved } = through(file)
    expect([frame, saved]).toEqual(['no key', 'no key'])
    expect(said).toHaveLength(1)
    const sentence = said[0].slice(said[0].indexOf('"style.frame"'))
    // A text of the file stands in the sentence in quotes alone, a value that is no text by its kind, and no hidden character stands in it at all.
    expect(sentence).toMatch(typeof value === 'string' ? /^"style\.frame" was "[^"]*", not a word for the frame of a zone like "brackets"; ignored\.$/ : /^"style\.frame" was (4|true|a list|an object), not a word for the frame of a zone like "brackets"; ignored\.$/)
    expect(sentence).not.toMatch(HIDDEN)
    const { doc, kept } = parseDocument(file)
    expect(at(doc, ...PADDOCK)).toMatchObject({ fill: '#446688', dash: 'dashed' })
    expect(kept).toEqual([])
    expect(drawn(file)).toBe('dashed')
  })

  it('2,000 zones that each say a wrong word all open, in no more sentences than a file may say', () => {
    const file = farm()
    const paddock = at(file, 'nodes', 'paddock')
    for (let n = 0; n < 2000; n++) at(file, 'nodes')[`paddock${n}`] = { ...paddock, id: `paddock${n}`, style: { ...at(paddock, 'style'), frame: `brackets ${n}` } }
    const { doc, warnings, repairs } = parseDocument(file)
    expect(Object.keys(doc.nodes)).toHaveLength(2001)
    expect(repairs).toBe(2000)
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(Object.values(doc.nodes).some((shape) => 'frame' in shape.style)).toBe(false)
  })

  it('the judge of a kept document knows the word, and refuses an empty text, a number, 41 letters and a name of every object', () => {
    const kept = parseDocument(farm({ frame: BRACKETS })).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of ['', 4, 'q'.repeat(41), 'constructor', 'toString']) {
      const other = structuredClone(kept)
      at(other, ...PADDOCK).frame = wrong
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })

  it('the word for a title on a tab is not read yet: a file keeps it as a word that nobody knows', () => {
    const { doc, warnings, kept } = parseDocument(farm({ frame: BRACKETS, titleAs: 'tab' }))
    expect(warnings).toEqual([])
    expect(kept).toEqual(['titleAs'])
    expect(Object.keys(at(JSON.parse(serializeDocument(doc)), ...PADDOCK)).slice(-2)).toEqual(['frame', 'titleAs'])
  })
})

describe('a file with the frame of a zone, in a copy of the app from before the word', () => {
  it('every word that the reader takes is kept, named and written back under a name that no build knows', () => {
    let words = 0
    for (const word of [BRACKETS, ...NEWER_FRAMES]) {
      const file = farm({ [TWIN]: word })
      const { doc, warnings, kept } = parseDocument(file)
      expect(warnings, word).toEqual([])
      expect(kept, word).toEqual([TWIN])
      expect(at(doc, ...PADDOCK)[TWIN], word).toBe(word)
      expect(at(JSON.parse(savedTwice(file)), ...PADDOCK)[TWIN], word).toBe(word)
      expect(drawn(file), word).toBeUndefined()
      words++
    }
    expect(words).toBe(5)
  })

  it('a file that says the word and no unknown word is written with the word as its last key, to the bytes that the other name gives', () => {
    const [said, twin] = [farm(), farm()]
    twin.id = said.id
    at(said, ...PADDOCK).frame = BRACKETS
    at(twin, ...PADDOCK)[TWIN] = BRACKETS
    const text = savedTwice(said)
    expect(Object.keys(at(JSON.parse(text), ...PADDOCK)).at(-1)).toBe('frame')
    expect(savedTwice(twin).replace(`"${TWIN}"`, '"frame"')).toBe(text)
  })

  /** What a copy from before the word kept as written and the reader of the word now leaves out, each with whether the rule of kept names keeps it. */
  const KEPT_BEFORE: [what: string, value: unknown, keptBefore: boolean][] = [
    ['a number', 4, true],
    ['yes', true, true],
    ['no', false, true],
    ['a text of 41 letters', 'q'.repeat(41), true],
    ['a text of 200 letters', 'q'.repeat(200), true],
    ['a text of 201 letters', 'q'.repeat(201), false],
    ['two words with a blank between them', 'corner posts', true],
  ]

  it.each(KEPT_BEFORE)('%s was kept before under the rule of kept names as that rule says, and the reader of the word leaves it out with one sentence', (_what, value, keptBefore) => {
    const before = parseDocument(farm({ [TWIN]: value }))
    expect(TWIN in at(before.doc, ...PADDOCK)).toBe(keptBefore)
    expect(before.kept).toEqual(keptBefore ? [TWIN] : [])
    expect(through(farm({ frame: value }))).toMatchObject({ frame: 'no key', saved: 'no key', said: [expect.any(String)] })
  })

  it('a file of three zones that say such values still opens, each with the rest of its style, and draws what it drew', () => {
    const file = farm()
    const paddock = at(file, 'nodes', 'paddock')
    const values = [4, true, 'corner posts']
    const dashes = ['dashed', 'dotted', undefined]
    values.forEach((value, n) => {
      const dash = dashes[n]
      at(file, 'nodes')[`field${n}`] = { ...paddock, id: `field${n}`, style: { ...at(paddock, 'style'), fill: '#446688', ...(dash && { dash }), frame: value } }
    })
    const { doc, warnings, repairs } = parseDocument(file)
    expect(Object.keys(doc.nodes)).toHaveLength(4)
    expect([warnings.length, repairs]).toEqual([3, 3])
    values.forEach((_value, n) => {
      const zone = doc.nodes[`field${n}`]
      expect(zone.style).toEqual({ ...at(paddock, 'style'), fill: '#446688', ...(dashes[n] && { dash: dashes[n] }) })
      expect(zoneFrame(zone.kind, zone.style)).toBe(dashes[n])
    })
  })
})
