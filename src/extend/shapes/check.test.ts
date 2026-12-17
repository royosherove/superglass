import { describe, expect, it } from 'vitest'
import { Fields } from '../../api/fields'
import { readShapeFilter } from '../../api/filterRead'
import { conceptById, layCopiedConcepts } from '../../model/defaults'
import { checkShapes, shapeFieldNames } from './check'
import { EXTENSION_SHAPE_FIELDS, EXTENSION_SHAPE_LIMITS, WITHHELD_SHAPE_FIELDS } from './fields'

/*
 * How an extension says "which shapes" (check.ts, fields.ts): the filter as read, the fields that are not for
 * an extension, the bounds, and every fault at once. The sentences of the reader itself are held where they are
 * said (src/api/filterRead.test.ts).
 */

/** What the check says of a written filter: the filter as read, and every fault. */
function checked(written: unknown): { filter: unknown; problems: string[] } {
  const problems: string[] = []
  return { filter: checkShapes(written, problems, 'content.shapes'), problems }
}

const faultsOf = (written: unknown): string[] => checked(written).problems

/** A text made from the numbers of its marks. */
const marks = (...units: number[]): string => String.fromCharCode(...units)

describe('a filter of shapes that an extension wrote', () => {
  it('is answered as the app\'s one reader reads it: plain data, held to the catalogue', () => {
    expect(checked({ does: 'Agent', not: { family: 'agent processes' } })).toStrictEqual({ filter: { does: ['agent'], not: { family: ['Agent processes'] } }, problems: [] })
  })

  it('is read as itself when it is read again', () => {
    const { filter } = checked({ concept: ['Production', 'deploy'], label: '*prod*', connected: true, not: { not: { kind: 'zone' } } })
    expect(checked(JSON.parse(JSON.stringify(filter)))).toStrictEqual({ filter, problems: [] })
  })

  it('is refused in the reader\'s own sentence, with the path in front', () => {
    expect(faultsOf({ family: 'Robots' })).toEqual([expect.stringMatching(/^"content\.shapes\.family" "Robots" is not one of "Agents", /)])
  })

  it.each(Object.entries(WITHHELD_SHAPE_FIELDS))('is refused a field that is not for an extension, with why: %s', (field, why) => {
    expect(faultsOf({ [field]: 'x' })).toEqual([`"content.shapes.${field}" is not for an extension: ${why}`])
  })

  it("is told of the id of a copied pack's shape in an extension's own words, by the field's path: what the id is, that an extension takes none, and what \"concept\" takes", () => {
    expect(faultsOf({ concept: 'x-acme.router' })).toEqual([
      '"content.shapes.concept" names "x-acme.router", which has the form of the id of a shape from a pack in the workspace\'s "packs" folder (a pack "acme"), and an extension takes no such id. ' +
        '"concept" is what the shape is, by the catalogue\'s id or name, one or a list: "production", ["deploy", "release"]. Find a pack\'s shapes by "label" or "kind".',
    ])
    expect(faultsOf({ concept: ['agent', 'x-ghost.thing'] })).toEqual([expect.stringMatching(/^"content\.shapes\.concept" names "x-ghost\.thing", which has the form of .* \(a pack "ghost"\), and an extension takes no such id\. /)])
    expect(faultsOf({ not: { concept: 'x-acme.router' } })).toEqual([expect.stringMatching(/^"content\.shapes\.not\.concept" names "x-acme\.router", /)])
  })

  it("is told of such an id together with the first thing the reader cannot read and with a list that is too long, and an id that only looks like one is the reader's to refuse", () => {
    expect(faultsOf({ concept: 'x-acme.router', kind: 'blob' })).toEqual([expect.stringMatching(/^"content\.shapes\.concept" names "x-acme\.router", /), expect.stringMatching(/^"content\.shapes\.kind" "blob" is not one of /)])
    expect(faultsOf({ concept: 'x-Ghost.thing' })).toEqual([expect.stringMatching(/^"content\.shapes": "concept" "x-Ghost\.thing" is not in the catalogue\. /)])
    expect(faultsOf({ concept: Array.from({ length: 21 }, () => 'x-acme.router') })).toEqual([expect.stringMatching(/^"content\.shapes\.concept" names "x-acme\.router", /), '"content.shapes.concept" lists 21 values; 20 is the most in an extension.'])
  })

  it("takes the id of a copied pack's shape while that shape is laid, as the page lays one", () => {
    layCopiedConcepts([{ ...conceptById('agent')!, id: 'x-acme.router', name: 'Router · Acme pack' }])
    try {
      expect(checked({ concept: 'x-acme.router' })).toStrictEqual({ filter: { concept: ['x-acme.router'] }, problems: [] })
    } finally {
      layCopiedConcepts([])
    }
    expect(faultsOf({ concept: 'x-acme.router' })).toHaveLength(1)
  })

  it('is refused a field that a filter does not have, with the fields an extension may use', () => {
    expect(faultsOf({ colour: 'red' })).toEqual([`"content.shapes.colour" is not a field of a filter of shapes. Fields: ${shapeFieldNames()}.`])
  })

  it('is refused a property that every object has, and reaches no prototype', () => {
    const written: unknown = JSON.parse('{ "__proto__": { "polluted": true }, "does": "agent" }')
    expect([faultsOf(written).length, ({} as { polluted?: boolean }).polluted]).toEqual([1, undefined])
  })

  it.each<[string, string, string]>([
    ['a line break', `a${marks(10)}ops[9] done.`, 'a\\nops[9] done.'],
    ['an escape and a colour', `a${marks(27)}[31mb`, 'a\\u001b[31mb'],
    ['a mark of direction', `a${marks(0x202e)}b`, 'a\\u202eb'],
    ['a separator of lines', `a${marks(0x2028)}b`, 'a\\u2028b'],
    ['half of a pair', `a${marks(0xd800)}b`, 'a\\ud800b'],
    ['a quotation mark', 'a"b', 'a\\"b'],
    ['100,000 letters', 'k'.repeat(100_000), `${'k'.repeat(60)}${marks(0x2026)}`],
  ])('says a key that is no field on one line, sixty of it at the most, its marks written out: %s', (_what, key, said) => {
    const sentence = (path: string): string => `"${path}.${said}" is not a field of a filter of shapes. Fields: ${shapeFieldNames()}.`
    expect(faultsOf({ [key]: 1, does: 'agent' })).toEqual([sentence('content.shapes')])
    expect(faultsOf({ not: { not: { [key]: 1 } } })).toEqual([sentence('content.shapes.not.not')])
  })

  it.each(['__proto__', 'constructor', 'toString'])('says the key %s, written as a field, as a key that is no field', (key) => {
    const written: unknown = JSON.parse(`{ "${key}": { "does": "agent" } }`)
    expect(faultsOf(written)).toEqual([`"content.shapes.${key}" is not a field of a filter of shapes. Fields: ${shapeFieldNames()}.`])
  })

  it('is refused a label with more wildcards than an extension\'s holds', () => {
    expect(faultsOf({ label: '*a*a*a*a*b' })).toEqual(['"content.shapes.label" has 5 wildcards (* and ?); an extension\'s label holds 3 at the most.'])
  })

  it('is refused a label that is longer than an extension\'s', () => {
    expect(faultsOf({ label: 'a'.repeat(96) })).toEqual(['"content.shapes.label" is 96 characters long; 80 is the most in an extension.'])
  })

  it('may have a label at both bounds', () => {
    expect(faultsOf({ label: `*?*${'a'.repeat(EXTENSION_SHAPE_LIMITS.label - 3)}` })).toEqual([])
  })

  it('is refused a list that is longer than an extension\'s', () => {
    expect(faultsOf({ concept: Array.from({ length: 21 }, () => 'production') })).toEqual(['"content.shapes.concept" lists 21 values; 20 is the most in an extension.'])
  })

  it('may nest "not" inside "not"', () => {
    expect(faultsOf({ not: { not: { does: 'agent' } } })).toEqual([])
  })

  it('is refused a "not" that nests deeper, in one sentence however deep it goes', () => {
    let deep: object = { does: 'agent' }
    for (let i = 0; i < 30; i++) deep = { not: deep }
    expect(faultsOf(deep)).toEqual(['"content.shapes.not.not.not" nests too deep: in an extension "not" stands inside "not" and no deeper.'])
  })

  it('is told every fault at once: what is not for an extension, and the first thing the reader cannot read', () => {
    expect(faultsOf({ labelMatches: '^a', fill: 'red', family: 'Robots', not: { among: ['n1'] } })).toHaveLength(4)
  })

  it('is refused what is no filter at all', () => {
    expect(faultsOf('agents')).toEqual(['"content.shapes" must say which shapes, like { "does": "agent" }, not "agents".'])
  })

  it('is refused a field that is null, in the sentence of a rule that takes "not", and inside "not" by its path', () => {
    const sentence = (path: string, field: string): string => `"${path}" must not be null: leave it out, or match the shapes without "${field}" through "not", which matches what its rule does not: { "not": { "${field}": … } }.`
    expect(checked({ does: null })).toEqual({ filter: null, problems: [sentence('content.shapes.does', 'does')] })
    expect(checked({ does: 'agent', not: { kind: null } })).toEqual({ filter: null, problems: ['"content.shapes.not.kind" must not be null: leave it out.'] })
  })

  it('answers no filter where there is a fault', () => {
    expect(checked({ does: 'agent', locked: true }).filter).toBeNull()
  })
})

describe('the fields of a filter, for an extension', () => {
  it('are, with the fields that are not for one, exactly the fields the reader reads', () => {
    const refusal = (): string => {
      try {
        const fail = (sentence: string): never => {
          throw new Error(sentence)
        }
        readShapeFilter(new Fields({ noSuchField: 1 }, fail, ''), fail, '')
        return ''
      } catch (error) {
        return String(error)
      }
    }
    const read = [...refusal().split('Fields here:')[1].matchAll(/"([A-Za-z]+)"/g)].map((match) => match[1])
    expect([...Object.keys(EXTENSION_SHAPE_FIELDS), ...Object.keys(WITHHELD_SHAPE_FIELDS)].sort()).toEqual(read.sort())
  })
})
