import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { NO_FRAME_WORDS } from '../model/testing/zoneFrameValues'
import { NEWER_TITLES } from '../model/testing/zoneTitleValues'
import type { ShapeKind } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { BRACKETS, TAB, titleOnTab } from '../model/zoneWords'
import { loadSample, SAMPLES } from '../samples'
import { at, full, problems } from './testing/documents'

type Raw = ReturnType<typeof full>

const ORCHARD = ['nodes', 'orchard', 'style'] as const

/** A drawing of one shape, as a file holds it, with `words` written last on the style of the shape. */
function grove(words: Record<string, unknown> = {}, kind: ShapeKind = 'zone'): Raw {
  const doc = createDocument('Grove')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.orchard = createNode({ id: 'orchard', layerId: 'base', x: 0, z: 0, label: 'Orchard', kind })
  const file = JSON.parse(serializeDocument(doc)) as Raw
  Object.assign(at(file, ...ORCHARD), words)
  return file
}

/** What the reader keeps of the word and says of it, and what a save writes. */
function through(file: Raw, path: readonly string[] = ORCHARD) {
  const { doc, warnings } = parseDocument(file)
  const style = at(doc, ...path)
  const saved = at(JSON.parse(serializeDocument(doc)), ...path)
  return { titleAs: 'titleAs' in style ? style.titleAs : 'no key', said: warnings.filter((warning) => warning.includes('titleAs"')), saved: 'titleAs' in saved ? saved.titleAs : 'no key' }
}
const NONE = { titleAs: 'no key', said: [], saved: 'no key' }

/** The text that a save writes, which a second read and save must give back to the byte. */
function savedTwice(file: Raw): string {
  const text = serializeDocument(parseDocument(file).doc)
  expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  return text
}

/** Whether the zone of a read file lays its title on a tab. */
function onTab(file: Raw): boolean {
  const zone = parseDocument(file).doc.nodes.orchard
  return titleOnTab(zone.kind, zone.style)
}

describe('the title of a zone on a tab, in a file', () => {
  it('the word comes back byte for byte on a zone, alone and with brackets, and the zone lays its title on a tab', () => {
    for (const words of [{ titleAs: TAB }, { frame: BRACKETS, titleAs: TAB }]) {
      const file = grove(words)
      expect(at(JSON.parse(savedTwice(file)), ...ORCHARD)).toMatchObject(words)
      expect(through(file)).toEqual({ titleAs: TAB, said: [], saved: TAB })
      expect(parseDocument(file).warnings).toEqual([])
      expect(onTab(file)).toBe(true)
    }
  })

  it('is read and saved on a shape of an inner diagram', () => {
    const file = full()
    const inner = Object.keys(at(file, 'diagrams'))[0]
    const path = ['diagrams', inner, 'nodes', Object.keys(at(file, 'diagrams', inner, 'nodes'))[0], 'style']
    at(file, ...path).titleAs = 'Banner-7'
    expect(through(file, path)).toEqual({ titleAs: 'Banner-7', said: [], saved: 'Banner-7' })
    expect(at(JSON.parse(savedTwice(file)), ...path).titleAs).toBe('Banner-7')
  })

  it('a box keeps the word, nothing is said, and it lays no title on a tab', () => {
    const file = grove({ titleAs: TAB }, 'box')
    expect(through(file)).toEqual({ titleAs: TAB, said: [], saved: TAB })
    expect(parseDocument(file).warnings).toEqual([])
    expect(onTab(file)).toBe(false)
  })

  it('is written right behind the word for the frame and before every word that nobody knows, wherever the file had it', () => {
    const { doc, warnings, kept } = parseDocument(grove({ maker: 'elm', titleAs: TAB, sheen: 3, frame: BRACKETS, radius: 12 }))
    expect(warnings).toEqual([])
    expect(kept).toEqual(['maker', 'sheen'])
    expect(Object.keys(at(JSON.parse(serializeDocument(doc)), ...ORCHARD)).slice(-5)).toEqual(['radius', 'frame', 'titleAs', 'maker', 'sheen'])
  })

  it('a zone that says no word, or nothing under it, keeps no key: nothing is said and the file gets none', () => {
    for (const file of [grove(), grove({ titleAs: null })]) {
      expect(through(file)).toEqual(NONE)
      expect(parseDocument(file).warnings).toEqual([])
      expect(onTab(file)).toBe(false)
    }
    expect(serializeDocument(parseDocument(grove()).doc)).not.toContain('titleAs')
  })

  it.each([...NEWER_TITLES, 'corner'])('the word %s is kept as written with no sentence, lays the title in the corner, and is written again', (word) => {
    const file = grove({ titleAs: word })
    expect(through(file)).toEqual({ titleAs: word, said: [], saved: word })
    expect(parseDocument(file).warnings).toEqual([])
    expect(onTab(file)).toBe(false)
    expect(at(JSON.parse(savedTwice(file)), ...ORCHARD).titleAs).toBe(word)
  })

  it.each(NO_FRAME_WORDS)('%s is left out and said, the rest of the style stays, and it is not kept as a word that nobody knows', (_what, value) => {
    const file = grove({ fill: '#446688', frame: BRACKETS, titleAs: value })
    const { titleAs, said, saved } = through(file)
    expect([titleAs, saved]).toEqual(['no key', 'no key'])
    expect(said).toHaveLength(1)
    const sentence = said[0].slice(said[0].indexOf('"style.titleAs"'))
    expect(sentence).toMatch(typeof value === 'string' ? /^"style\.titleAs" was "[^"]*", not a word for the title of a zone like "tab"; ignored\.$/ : /^"style\.titleAs" was (4|true|a list|an object), not a word for the title of a zone like "tab"; ignored\.$/)
    const { doc, kept } = parseDocument(file)
    expect(at(doc, ...ORCHARD)).toMatchObject({ fill: '#446688', frame: BRACKETS })
    expect(kept).toEqual([])
    expect(onTab(file)).toBe(false)
  })

  it('the judge of a kept document knows the word, and refuses an empty text, a number, 41 letters and a name of every object', () => {
    const kept = parseDocument(grove({ titleAs: TAB })).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of ['', 4, 'q'.repeat(41), 'constructor', 'toString']) {
      const other = structuredClone(kept)
      at(other, ...ORCHARD).titleAs = wrong
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})

describe('a file of today, which says no word for the title of a zone', () => {
  it('keeps the order of the words that its style says: the prompt of a label stays behind the frame, and the title stands between them', () => {
    const today = grove({ prompt: '$', frame: BRACKETS, radius: 12 })
    expect(Object.keys(at(JSON.parse(savedTwice(today)), ...ORCHARD)).slice(-3)).toEqual(['radius', 'frame', 'prompt'])
    const withTitle = grove({ prompt: '$', titleAs: TAB, frame: BRACKETS, radius: 12 })
    expect(Object.keys(at(JSON.parse(savedTwice(withTitle)), ...ORCHARD)).slice(-4)).toEqual(['radius', 'frame', 'titleAs', 'prompt'])
  })

  it.each(SAMPLES.map((sample) => sample.id))('the example %s says no such word, is read with nothing said of it and is saved again to the same bytes', (id) => {
    const saved = serializeDocument(loadSample(id)!)
    expect(saved).not.toContain('"titleAs"')
    const opened = parseDocument(saved)
    expect(opened.warnings.filter((warning) => warning.includes('titleAs'))).toEqual([])
    expect(serializeDocument(opened.doc)).toBe(saved)
  })
})
