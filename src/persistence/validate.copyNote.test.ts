import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, expectSound, full } from './testing/documents'

/** The note of a copy in a file (`copyOf`, `copyPhase`, `copyLevel`, `copyPrint`, `copyLive`): what is kept, what is left out, and what is said of it. */

type Note = Record<string, unknown>
const NOTE = { copyOf: 'corner-bakery', copyPhase: 'After the new oven', copyPrint: 'n:oven=0f1e2d3c' }
const made = (...codes: number[]): string => String.fromCodePoint(...codes)

function withNote(note: Note): ReturnType<typeof full> {
  const doc = full()
  const inside = at(doc, 'diagrams', 'g_inside')
  for (const key of ['copyOf', 'copyPhase', 'copyLevel', 'copyPrint', 'copyLive']) delete inside[key]
  Object.assign(inside, note)
  return doc
}
const read = (note: Note) => {
  const { doc, warnings } = expectSound(withNote(note))
  const inside = doc.diagrams?.g_inside as unknown as Note
  return { kept: Object.fromEntries(Object.entries(inside).filter(([key]) => key.startsWith('copy'))), said: warnings.filter((line) => line.includes('copy')) }
}

describe('the note of a copy, in a file', () => {
  it('is kept as it is written, after what the diagram holds', () => {
    expect(read(NOTE)).toEqual({ kept: NOTE, said: [] })
    const further = { copyLevel: 'g2', copyPrint: '' }
    expect(read(further)).toEqual({ kept: further, said: [] })
    const keys = Object.keys(at(JSON.parse(serializeDocument(parseDocument(withNote(NOTE)).doc)), 'diagrams', 'g_inside'))
    expect(keys.slice(-3)).toEqual(['copyOf', 'copyPhase', 'copyPrint'])
  })

  it('a file that has none gets none', () => {
    expect(read({})).toEqual({ kept: {}, said: [] })
    const text = serializeDocument(parseDocument(withNote({})).doc)
    expect(at(JSON.parse(text), 'diagrams', 'g_inside')).not.toHaveProperty('copyOf')
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
  })

  it.each([
    ['a path up', '../corner-bakery'],
    ['a path down', 'shops/corner-bakery'],
    ['a path from the root', '/srv/corner-bakery'],
    ['a path of Windows', `C:${made(92)}bakery`],
    ['an address', 'https://example.com/bakery'],
    ['another scheme', 'file:bakery'],
    ['a hidden file', '.bakery'],
    ['nothing', ''],
    ['two lines', `corner${made(10)}bakery`],
    ['a mark that nobody sees', `corner${made(0x202e)}bakery`],
    ['a mark of nothing', `corner${made(0)}bakery`],
    ['a number', 7],
    ['a list', ['corner-bakery']],
    ['an object', { id: 'corner-bakery' }],
    ['a very long one', 'x'.repeat(100_000)],
  ])('an original that is %s is left out with all that goes with it', (_, copyOf) => {
    const { kept, said } = read({ ...NOTE, copyOf })
    expect(kept).toEqual({})
    expect(said.length).toBeGreaterThan(0)
    expect(said.join('').length).toBeLessThan(2_000)
  })

  it.each([
    ['no list of hashes', 'the oven'],
    ['a short hash', 'n:oven=0f1e'],
    ['one thing twice', 'n:oven=0f1e2d3c n:oven=0f1e2d3c'],
    ['a kind that is none', 'z:oven=0f1e2d3c'],
    ['no text', 12],
    ['a list', ['n:oven=0f1e2d3c']],
    ['two lines', `n:oven=0f1e2d3c${made(10)}n:till=0f1e2d3c`],
    ['more than any diagram holds', Array.from({ length: 100_000 }, (__, i) => `n:s${i}=0f1e2d3c`).join(' ')],
  ])('a print that is %s is left out, and the original stays named', (_, copyPrint) => {
    const { kept, said } = read({ ...NOTE, copyPrint })
    expect(kept).toEqual({ copyOf: NOTE.copyOf, copyPhase: NOTE.copyPhase })
    expect(said).toHaveLength(1)
    expect(said[0].length).toBeLessThan(400)
  })

  it('that somebody asked for it to follow is kept as true beside its original, and is nothing without one', () => {
    expect(read({ ...NOTE, copyLive: true })).toEqual({ kept: { ...NOTE, copyLive: true }, said: [] })
    expect(read({ ...NOTE, copyLive: false })).toEqual({ kept: NOTE, said: [] })
    for (const copyLive of ['true', 1, {}, null]) expect(read({ ...NOTE, copyLive }).kept).toEqual(NOTE)
    expect(read({ copyLevel: 'g2', copyPrint: '', copyLive: true })).toEqual({ kept: { copyLevel: 'g2', copyPrint: '' }, said: [expect.stringContaining('"copyLive" is said only beside "copyOf"')] })
  })

  it('names of the language are ids like any other, and touch nothing', () => {
    expect(read({ copyOf: 'constructor', copyPrint: 'n:constructor=0f1e2d3c n:__proto__=0f1e2d3c' }).kept).toEqual({ copyOf: 'constructor', copyPrint: 'n:constructor=0f1e2d3c n:__proto__=0f1e2d3c' })
    expect(({} as Note).copyOf).toBeUndefined()
  })

  it('a diagram is the outermost of a copy or one further in, and what goes with neither goes', () => {
    expect(read({ ...NOTE, copyLevel: 'g2' })).toMatchObject({ kept: NOTE })
    expect(read({ copyPhase: 'After the new oven', copyPrint: 'n:oven=0f1e2d3c' })).toMatchObject({ kept: {} })
    expect(read({ copyLevel: '../g2', copyPrint: '' }).kept).toEqual({})
  })
})
