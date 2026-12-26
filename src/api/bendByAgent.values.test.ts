import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * What `bow` of `updateConnector` refuses: every value that is no number, and a number beyond the bounds of a
 * bend. Each refusal is one short line in letters alone that never writes the value out whole.
 */

/** A dye works with one band, `e1`, from the vat to the loom. */
const works = (): ArchDocument => applyOps(createDocument('Dye works'), [{ op: 'setSankey', links: [{ from: 'Vat', to: 'Loom', value: 12 }] }]).doc

const START = works()
const AS_MADE = serializeDocument(START)
const LONGEST = 160
/** A mark that turns the writing of what follows it, made from its number. */
const TURNS = String.fromCodePoint(0x202e)
/** The units that no sentence writes raw, as ranges of their numbers: the controls and the marks that turn or hide writing. */
const HIDDEN: readonly (readonly [number, number])[] = [[0x00, 0x1f], [0x7f, 0x9f], [0x061c, 0x061c], [0x200b, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]]
const hasRawMark = (text: string): boolean => Array.from(text, (unit) => unit.charCodeAt(0)).some((unit) => HIDDEN.some(([from, to]) => unit >= from && unit <= to))

const refused = (bow: unknown): string => refusal(START, { op: 'updateConnector', connector: 'e1', bow }).replace('ops[0] (updateConnector): ', '')

describe('a value of "bow" that is no bend', () => {
  it('stands on a band', () => {
    expect(START.edges.e1).toMatchObject({ sankey: 'sk1', value: 12 })
  })

  it.each<[what: string, value: unknown, shown: string]>([
    ['a number as a text', '40', '"40"'],
    ['a word', 'yes', '"yes"'],
    ['true', true, 'true'],
    ['false', false, 'false'],
    ['an empty text', '', '""'],
    ['a list', [], 'a list'],
    ['a list of one number', [40], 'a list'],
    ['a record', {}, 'an object'],
    ['a record that names a bend', { bow: 40 }, 'an object'],
    ['the name __proto__', '__proto__', '"__proto__"'],
    ['the name constructor', 'constructor', '"constructor"'],
    ['what is no number', Number.NaN, 'NaN'],
    ['a number without end', Number.POSITIVE_INFINITY, 'Infinity'],
  ])('%s is refused as no number', (_, value, shown) => {
    expect(refused(value)).toBe(`"bow" must be a number, not ${shown}.`)
  })

  it('a number far beyond the largest bend is refused by the bounds', () => {
    expect(refused(1e308)).toBe('"bow" must be between -40000 and 40000, not 1e+308.')
    expect(refused(-1e308)).toBe('"bow" must be between -40000 and 40000, not -1e+308.')
  })

  it('a text of 100,000 letters is refused with its first letters alone', () => {
    const said = refused('k'.repeat(100_000))
    expect(said.startsWith('"bow" must be a number, not "kkk')).toBe(true)
    expect(said.length).toBeLessThanOrEqual(LONGEST)
  })

  it('a text with a mark that turns the writing is refused with the mark written by its number', () => {
    const said = refused(`${TURNS}04`)
    expect(said).toMatch(/^"bow" must be a number, not "\\u202e04"\.$/i)
    expect(hasRawMark(said)).toBe(false)
  })

  it.each(['__proto__', 'constructor'])('a field named %s beside the bend is refused as a field that is none, and nothing is bent', (name) => {
    const op: unknown = JSON.parse(`{ "op": "updateConnector", "connector": "e1", "bow": 5, "${name}": { "bow": 9 } }`)
    const said = refusal(START, op as object)
    expect(said.startsWith(`ops[0] (updateConnector): unknown field "${name}".`)).toBe(true)
    expect(said).not.toContain('\n')
    expect(serializeDocument(START)).toBe(AS_MADE)
    expect(({} as Record<string, unknown>).bow).toBeUndefined()
  })

  it('every refusal is one line', () => {
    for (const value of ['40', [], {}, 1e308, 'k'.repeat(100_000), `${TURNS}04`, 'line\nbreak']) {
      const said = refused(value)
      expect(said).not.toContain('\n')
      expect(said.length).toBeLessThanOrEqual(LONGEST)
      expect(hasRawMark(said)).toBe(false)
    }
  })
})
