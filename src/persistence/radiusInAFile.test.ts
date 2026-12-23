import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { RADIUS_BOUNDS } from '../model/radiusWord'
import type { ShapeKind } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'

type Raw = ReturnType<typeof full>

const CRATE = ['nodes', 'crate', 'style'] as const

/** A drawing of one shape, as a file holds it, with `words` written last on the style of the shape. */
function yard(words: Record<string, unknown> = {}, kind: ShapeKind = 'box'): Raw {
  const doc = createDocument('Yard')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.crate = createNode({ id: 'crate', layerId: 'base', x: 0, z: 0, label: 'Crate', kind })
  const file = JSON.parse(serializeDocument(doc)) as Raw
  Object.assign(at(file, ...CRATE), words)
  return file
}

/** What the reader keeps of a radius and says of it, and what a save writes. */
function through(file: Raw, path: readonly string[] = CRATE) {
  const { doc, warnings } = parseDocument(file)
  const style = at(doc, ...path)
  const saved = at(JSON.parse(serializeDocument(doc)), ...path)
  return { radius: 'radius' in style ? style.radius : 'no key', said: warnings.filter((warning) => warning.includes('radius"')), saved: 'radius' in saved ? saved.radius : 'no key' }
}
const NONE = { radius: 'no key', said: [], saved: 'no key' }

describe('the radius of a box, in a file', () => {
  it.each([12, 0.5, 50_000])('%s comes back byte for byte through a read and a save', (radius) => {
    const text = serializeDocument(parseDocument(yard({ labelMode: 'flat', radius })).doc)
    expect(at(JSON.parse(text), ...CRATE).radius).toBe(radius)
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
    expect(through(yard({ radius }))).toEqual({ radius, said: [], saved: radius })
  })

  it('is written after the word for the name of the shape and before every word that nobody knows, wherever the file had it', () => {
    const { doc, warnings, kept } = parseDocument(yard({ sheen: 3, radius: 12, labelMode: 'flat', brand: 'oak' }))
    expect(warnings).toEqual([])
    expect(kept).toEqual(['brand', 'sheen'])
    expect(Object.keys(at(JSON.parse(serializeDocument(doc)), ...CRATE)).slice(-4)).toEqual(['labelMode', 'radius', 'brand', 'sheen'])
  })

  it('nothing written stays nothing: no word is kept, nothing is said, and the file gets no key', () => {
    expect(through(yard())).toEqual(NONE)
    expect(parseDocument(yard()).warnings).toEqual([])
  })

  it.each([0, -0, null])('%s is no radius: no key is kept or written, and nothing is said', (nothing) => {
    expect(through(yard({ radius: nothing }))).toEqual(NONE)
  })

  it('a number under 0 is raised to 0 and said, and is then no radius', () => {
    const { radius, said, saved } = through(yard({ radius: -1 }))
    expect([radius, saved]).toEqual(['no key', 'no key'])
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"style.radius" was -1, raised to 0.')
  })

  it.each([50_001, 1e308])('%s is limited to the most, and said', (over) => {
    const { radius, said, saved } = through(yard({ radius: over }))
    expect([radius, saved]).toEqual([RADIUS_BOUNDS.most, RADIUS_BOUNDS.most])
    expect(said).toHaveLength(1)
    expect(said[0]).toContain(`"style.radius" was ${over}, limited to 50000.`)
  })

  it('a text of digits is read as its number, and said', () => {
    const { radius, said, saved } = through(yard({ radius: '12' }))
    expect([radius, saved]).toEqual([12, 12])
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"style.radius" was the text "12", read as a number.')
  })

  it.each([
    ['true', true, 'was true, not a number'],
    ['a list', [12], 'was a list, not a number'],
    ['an object', { corner: 12 }, 'was an object, not a number'],
    ['a text of letters', 'round', 'was "round", not a usable number'],
    ['a number past every number', JSON.parse('1e999'), 'was Infinity, not a usable number'],
  ])('%s is left out and said, and is not kept as a word that nobody knows', (_what, value, why) => {
    const file = yard({ radius: value })
    const { radius, said, saved } = through(file)
    expect([radius, saved]).toEqual(['no key', 'no key'])
    expect(said).toHaveLength(1)
    expect(said[0]).toContain(`"style.radius" ${why}; ignored.`)
    expect(parseDocument(file).kept).toEqual([])
  })

  it.each<ShapeKind>(['zone', 'note', 'ellipse', 'roundedBox'])('the kind %s keeps the word, and nothing is said', (kind) => {
    const file = yard({ radius: 12 }, kind)
    expect(through(file)).toEqual({ radius: 12, said: [], saved: 12 })
    expect(parseDocument(file).warnings).toEqual([])
  })

  it('an icon keeps the word, and nothing is said', () => {
    const file = full()
    at(file, 'nodes', 'n_art', 'style').radius = 33
    expect(through(file, ['nodes', 'n_art', 'style'])).toEqual({ radius: 33, said: [], saved: 33 })
  })

  it('stays in a style whose other words fall', () => {
    const { doc, warnings } = parseDocument(yard({ radius: 12, fill: 7, opacity: 'thin', glow: 'strong' }))
    expect(at(doc, ...CRATE).radius).toBe(12)
    expect(warnings).toHaveLength(3)
    expect(warnings.filter((warning) => warning.includes('radius'))).toEqual([])
  })

  it('a wrong radius falls beside words that nobody knows, which stay', () => {
    const { doc, kept } = parseDocument(yard({ sheen: 3, radius: 'round' }))
    expect(at(doc, ...CRATE)).toMatchObject({ sheen: 3 })
    expect('radius' in at(doc, ...CRATE)).toBe(false)
    expect(kept).toEqual(['sheen'])
  })

  it('2,000 boxes that each say a wrong radius are said in no more sentences than a file may say', () => {
    const file = yard()
    const crate = at(file, 'nodes', 'crate')
    for (let n = 0; n < 2000; n++) at(file, 'nodes')[`crate${n}`] = { ...crate, id: `crate${n}`, style: { ...at(crate, 'style'), radius: -1 - n } }
    const { doc, warnings, repairs } = parseDocument(file)
    expect(Object.keys(doc.nodes)).toHaveLength(2001)
    expect(repairs).toBe(2000)
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(Object.values(doc.nodes).some((shape) => 'radius' in shape.style)).toBe(false)
  })

  it('the judge of a kept document refuses a radius that is 0, under 0, over the most, a text or nothing', () => {
    const kept = parseDocument(yard({ radius: 12 })).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of [0, -3, 50_001, '12', null]) {
      const other = structuredClone(kept)
      at(other, ...CRATE).radius = wrong
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})
