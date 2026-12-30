import { afterEach, describe, expect, it, vi } from 'vitest'
import { marksRead, markWritten } from '../model/formatMarks'
import { PARTS_LIMITS, readParts, writeParts } from './parts'
import { BICYCLE, LEGO_PERSON } from './testing/figures'
import * as words from './words'

const BOX = { is: 'box', at: [0, 5, 0], size: [10, 10, 10], colour: '#336699' }
const form = (...parts: unknown[]) => ({ superglass: 'shape/1', parts })
const problemsOf = (value: unknown): string[] => {
  const read = readParts(value)
  return read.ok ? [] : read.problems
}

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('reading parts', () => {
  it.each([
    ['the lego person', LEGO_PERSON, 6],
    ['the bicycle', BICYCLE, 14],
  ])('takes %s as it was written', (_name, figure, count) => {
    const read = readParts(figure)
    expect(read.ok && read.parts.parts.length).toBe(count)
  })

  it('answers the same parts for an object and for its text', () => {
    expect(readParts(JSON.stringify(LEGO_PERSON))).toEqual(readParts(LEGO_PERSON))
  })

  it('reads parts whose mark stands under either word, and answers both as the app writes them', () => {
    const written = readParts(form(BOX))
    expect(written.ok && Object.keys(written.parts)).toEqual([markWritten('parts'), 'parts'])
    for (const key of marksRead('parts')) {
      expect(readParts({ [key]: 'shape/1', parts: [BOX] })).toEqual(written)
      expect(readParts(JSON.stringify({ name: 'Crate', parts: [BOX], [key]: 'shape/1' }))).toEqual(readParts({ ...form(BOX), name: 'Crate' }))
    }
  })

  it('writes parts one way, and that reads back as itself', () => {
    const first = readParts(BICYCLE)
    if (!first.ok) throw new Error('unreadable')
    const again = readParts(first.text)
    expect(again.ok && again.text).toBe(first.text)
    expect(writeParts(first.parts)).toBe(first.text)
  })

  it('keeps the name, and takes the box the parts were written in without keeping it', () => {
    const read = readParts(LEGO_PERSON)
    expect(read.ok && read.parts).toMatchObject({ superglass: 'shape/1', name: 'Lego person' })
    expect(read.ok && read.parts).not.toHaveProperty('size')
  })

  it('keeps the name as a drawing keeps any name: on one line, with no control character, trimmed', () => {
    const read = readParts({ ...form(BOX), name: ' Pay\u009b2J\u0085desk\tone\r\n\u001b ' })
    expect(read.ok && read.parts.name).toBe('Pay2J desk one')
    const unnamed = readParts({ ...form(BOX), name: '\u009b\u001b' })
    expect(unnamed.ok && unnamed.parts).not.toHaveProperty('name')
  })

  it('keeps numbers to a thousandth, colours in small letters, blanks of a path single, and no turn of nothing', () => {
    const loose = { is: 'outline', at: [0.00049, 1.23456, -0], turn: [0, 0, 0], path: 'M0,0  L 10 0\nL 10 10 Z', height: 2, colour: '#AABBCC' }
    const read = readParts(form(loose))
    expect(read.ok && read.parts.parts[0]).toEqual({ is: 'outline', at: [0, 1.235, 0], path: 'M0 0 L 10 0 L 10 10 Z', height: 2, colour: '#aabbcc' })
  })

  it('lets a part have no colour: it takes the fill of its shape', () => {
    const read = readParts(form({ is: 'sphere', at: [0, 5, 0], size: [10] }))
    expect(read.ok && read.parts.parts[0]).toEqual({ is: 'sphere', at: [0, 5, 0], size: [10] })
  })
})

describe('refusing parts', () => {
  it.each([
    ['a cylinder with three numbers of size', { is: 'cylinder', at: [0, 0, 0], size: [1, 2, 3] }, "part 1: a cylinder's size is [across, height]."],
    ['a box with two', { is: 'box', at: [0, 0, 0], size: [1, 2] }, "part 1: a box's size is [width, height, depth]."],
    ['a sphere with two', { is: 'sphere', at: [0, 0, 0], size: [1, 2] }, "part 1: a sphere's size is [across] or [width, height, depth]."],
    ['a colour by its name', { ...BOX, colour: 'red' }, 'part 1: "colour" is "#rrggbb", as "#d01c1f".'],
    ['a key that names an address', { ...BOX, href: 'http://192.0.2.1/x' }, 'part 1: "href" is not part of a box. A box has "is", "at", "size", "turn" and "colour".'],
    ['a kind that is none of the six', { is: 'pyramid' }, 'part 1: "is" must be one of "box", "cylinder", "cone", "sphere", "rod" and "outline", not "pyramid".'],
    ['a part with no place', { is: 'box', size: [1, 2, 3] }, 'part 1: "at" is [x, y, z], the middle of the part.'],
    ['a turn of two numbers', { ...BOX, turn: [90, 0] }, 'part 1: "turn" is [degrees about x, degrees about y, degrees about z].'],
    ['a rod with a place', { is: 'rod', at: [0, 0, 0], from: [0, 0, 0], to: [0, 9, 0], width: 2 }, 'part 1: "at" is not part of a rod. A rod has "is", "from", "to", "width" and "colour".'],
    ['a rod with one end', { is: 'rod', from: [0, 0, 0], width: 2 }, 'part 1: a rod has "from" [x, y, z], "to" [x, y, z] and "width".'],
    ['a rod of no length', { is: 'rod', from: [1, 1, 1], to: [1, 1, 1], width: 2 }, 'part 1: the two ends of a rod, "from" and "to", are different points.'],
    ['an outline with no height', { is: 'outline', at: [0, 0, 0], path: 'M 0 0 L 9 0 L 9 9 Z' }, 'part 1: an outline has "path" (SVG path data seen from above) and "height" (how far it rises from "at").'],
    ['an outline with no place', { is: 'outline', path: 'M 0 0 L 9 0 L 9 9 Z', height: 2 }, 'part 1: "at" is [x, y, z], where the 0 0 of "path" stands, at the foot of the outline.'],
    ['a part that asks to be see-through', { ...BOX, opacity: 0.4 }, 'part 1: "opacity" is not part of a box. A box has "is", "at", "size", "turn" and "colour". For the whole figure: "style": { "opacity": 0.4 } beside "parts".'],
    ['an outline left open', { is: 'outline', at: [0, 0, 0], path: 'M 0 0 L 9 0 L 9 9', height: 2 }, 'part 1: every sub-path of "path" is closed: end each with Z.'],
    ['a path with a word in it', { is: 'outline', at: [0, 0, 0], path: 'M 0 0 url(x) Z', height: 2 }, 'part 1: "path" holds only the letters M L H V C S Q T A Z and numbers.'],
    ['a size under the least', { ...BOX, size: [10, 0.2, 10] }, 'part 1: a size is at least 0.5.'],
    ['a number too far out', { ...BOX, at: [0, 2001, 0] }, 'part 1: every number is within 2,000 either way.'],
    ['a number that is none', { ...BOX, at: [0, null, 0] }, 'part 1: "at" is [x, y, z], the middle of the part.'],
    ['something that is no part', 'box', 'part 1: a part is { "is": "box" | "cylinder" | "cone" | "sphere" | "rod" | "outline", … }.'],
  ])('refuses %s with one sentence that names the part', (_what, part, sentence) => {
    expect(problemsOf(form(part))).toEqual([sentence])
  })

  it('says every problem, never the first few only: five wrong parts give five sentences', () => {
    const wrong = [
      { is: 'cylinder', at: [0, 0, 0], size: [1, 2, 3] },
      { ...BOX, colour: 'red' },
      BOX,
      { ...BOX, href: 'x' },
      { is: 'cone', at: [0, 0], size: [4, 4] },
      { is: 'gear' },
    ]
    expect(problemsOf(form(...wrong)).map((sentence) => sentence.split(':')[0])).toEqual(['part 1', 'part 2', 'part 4', 'part 5', 'part 6'])
  })

  it('refuses more parts than it takes, by the figure', () => {
    const many = Array.from({ length: PARTS_LIMITS.parts + 1 }, () => BOX)
    expect(problemsOf(form(...many))).toEqual(['There are 201 parts; at most 200 are taken.'])
    expect(readParts(form(...many.slice(1))).ok).toBe(true)
  })

  it('refuses a text longer than it takes, by the figure, before it is read', () => {
    expect(problemsOf(' '.repeat(PARTS_LIMITS.text + 1))).toEqual(['The parts are 100,001 characters as text; at most 100,000 are taken.'])
  })

  it('refuses a path that is too long or makes too many points', () => {
    const outline = (path: string) => form({ is: 'outline', at: [0, 0, 0], path, height: 2 })
    expect(problemsOf(outline(`M 0 0 ${'L 1 1 '.repeat(700)}Z`))).toEqual(['part 1: "path" is 4,207 characters; at most 4,000 are taken.'])
    const curves = `M 0 0 ${'Q 900 900 0 0 '.repeat(120)}Z`
    expect(problemsOf(outline(curves))).toEqual(['part 1: "path" makes more than 2,000 points. Use a simpler outline.'])
  })

  it.each([
    ['text that is no JSON', '{ "arch3d": ', 'The parts are not JSON that can be read. Parts are { "superglass": "shape/1", "parts": [ … ] }.'],
    ['a list', [BOX], 'Parts are { "superglass": "shape/1", "parts": [ … ] }.'],
    ['another form', { arch3d: 'shape/2', parts: [BOX] }, words.WRONG_MARK],
    ['no parts', { superglass: 'shape/1', parts: [] }, '"parts" is a list of at least one part.'],
    ['a key of its own', { ...form(BOX), src: 'lego.glb' }, words.unknownTopKey('src')],
    ['a size that is no three numbers', { ...form(BOX), size: { width: 1, depth: 'deep', height: 2 } }, '"size" is { "width": number, "depth": number, "height": number }.'],
    ['a name too long', { ...form(BOX), name: 'n'.repeat(121) }, '"name" is a text of at most 120 characters.'],
  ])('refuses %s', (_what, value, sentence) => {
    expect(problemsOf(value)).toEqual([sentence])
  })

  it('refuses parts that carry the mark under both words: the key that is not written is said as no part of the form', async () => {
    const notWritten = marksRead('parts').filter((key) => key !== markWritten('parts'))
    expect(notWritten).not.toEqual([])
    for (const key of notWritten) expect(problemsOf({ ...form(BOX), [key]: 'shape/1' })).toEqual([words.unknownTopKey(key)])
    // With made-up words whose form has turned: today's key is the mark, and the earlier one is the key that is said.
    const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
    vi.resetModules()
    vi.doMock('../name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib'], notYet: [] }) }))
    const turned = await import('./parts')
    const turnedWords = await import('./words')
    const both = turned.readParts({ kit: 'shape/1', quib: 'shape/1', parts: [BOX] })
    // The sentence names the key that is written with those words.
    expect(both.ok ? [] : both.problems).toEqual([turnedWords.unknownTopKey('quib')])
    expect(turnedWords.unknownTopKey('quib')).toContain('It has "kit",')
    expect([{ kit: 'shape/1', parts: [BOX] }, { quib: 'shape/1', parts: [BOX] }].map((value) => turned.readParts(value).ok)).toEqual([true, true])
  })
})
