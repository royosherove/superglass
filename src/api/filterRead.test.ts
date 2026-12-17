import { describe, expect, it } from 'vitest'
import { DASHES, ROUTINGS } from '../model/choices'
import { createDocument, swatch } from '../model/defaults'
import { SHAPE_KINDS } from '../model/shapeFilter'
import type { ConnectorFilter, ShapeFilter } from '../model/shapeFilter'
import { Fields } from './fields'
import { readConnectorFilter, readShapeFilter } from './filterRead'
import * as api from './ops'

/**
 * The reader of the filter "which shapes" (src/api/filterRead.ts): the filter it answers for what somebody
 * wrote, which is read as itself after JSON, the sentences it refuses in, and the lists a filter is held to.
 * What a filter as read matches in a diagram is the model's to hold (src/model/shapeFilter.test.ts).
 */

describe('the filter as read', () => {
  const fail = (sentence: string): never => {
    throw new Error(sentence)
  }
  const readShapes = (written: object): ShapeFilter => readShapeFilter(new Fields(written as Record<string, unknown>, fail, 'shapes.'), fail, 'shapes.')
  const readConnectors = (written: object): ConnectorFilter => readConnectorFilter(new Fields(written as Record<string, unknown>, fail, 'connectors.'), fail, 'connectors.')
  const throughJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

  const WRITTEN_SHAPES: object[] = [
    { concept: 'Database' },
    { kind: ['BOX', 'zone'], connected: false },
    { family: 'agents', not: { label: 'coder' } },
    { label: '*db', labelMatches: '^users' },
    { layer: 'services', fill: 'Teal' },
    { in: 'Vault', locked: false, hasSubDiagram: false, among: ['Orders DB', 'jobs'] },
  ]
  const WRITTEN_CONNECTORS: object[] = [
    { from: 'Coder', dash: 'Dashed' },
    { to: { concept: 'Database', not: { fill: 'teal' } }, routing: ['curved', 'orthogonal'] },
    { touches: { family: 'Agents' }, color: 'Red', crossLayer: true, not: { label: 'assign*' } },
    { labelMatches: 'queue', color: 'auto' },
  ]

  it('is a filter again: a concept by its id, a kind and a family as the catalogue spells them, a colour as a document stores it, lists', () => {
    expect(readShapes({ concept: 'DATABASE', kind: 'BOX', family: 'agents', layer: 'Services', fill: 'Teal', among: ['Jobs'], not: { concept: ['queue', ' cache'] } })).toStrictEqual({
      concept: ['database'],
      kind: ['box'],
      family: ['Agents'],
      layer: ['Services'],
      fill: swatch('teal'),
      among: ['Jobs'],
      not: { concept: ['queue', 'cache'] },
    })
    expect(readConnectors({ from: 'Coder', to: { kind: 'Zone' }, routing: 'CURVED', dash: ['dashed', 'Dotted'], color: 'AUTO' })).toStrictEqual({
      from: 'Coder',
      to: { kind: ['zone'] },
      routing: ['curved'],
      dash: ['dashed', 'dotted'],
      color: 'auto',
    })
  })

  it('holds the fields somebody wrote and no other, in the order the reader reads them', () => {
    expect(Object.keys(readShapes({}))).toEqual([])
    expect(Object.keys(readShapes({ not: {}, locked: false, label: '' }))).toEqual(['label', 'locked', 'not'])
    expect(Object.keys(readConnectors({}))).toEqual([])
    expect(Object.keys(readConnectors({ crossLayer: false, from: 'Coder', labelMatches: 'queue' }))).toEqual(['labelMatches', 'from', 'crossLayer'])
  })

  it('holds once what was written twice, where the catalogue spells it', () => {
    expect(readShapes({ concept: ['database', 'Database'], kind: ['box', 'BOX'], family: ['Agents', 'agents'] })).toStrictEqual({ concept: ['database'], kind: ['box'], family: ['Agents'] })
    expect(readConnectors({ routing: ['curved', 'Curved'], dash: ['dotted', 'solid', 'DOTTED'] })).toStrictEqual({ routing: ['curved'], dash: ['dotted', 'solid'] })
  })

  it('keeps the names of layers and of shapes as they were written, a repeat too: a name is refused by its place in its list', () => {
    const written = { layer: ['Agents', 'agents', 'Agents'], among: ['Jobs', 'Jobs'] }
    expect(readShapes(written)).toStrictEqual(written)
  })

  it('holds a colour as a document stores it: a named colour as its digits, digits in lower case, three as three', () => {
    expect(readShapes({ fill: 'Teal' }).fill).toBe(swatch('teal'))
    expect(readShapes({ fill: '#A8ECC0' }).fill).toBe('#a8ecc0')
    expect(readShapes({ fill: '#ABC' }).fill).toBe('#abc')
  })

  it.each(WRITTEN_SHAPES)('is read as itself, a shape filter: %j', (written) => {
    const read = readShapes(written)
    expect(readShapes(throughJson(read))).toEqual(read)
  })

  it.each(WRITTEN_CONNECTORS)('is read as itself, a connector filter: %j', (written) => {
    const read = readConnectors(written)
    expect(readConnectors(throughJson(read))).toEqual(read)
  })

  it.each<[string, object, string]>([
    ['a label of more than 400 characters', { label: 'a'.repeat(401) }, '"shapes.label" is too long (401 characters; the limit is 400).'],
    ['a regular expression of more than 200', { labelMatches: 'a'.repeat(201) }, '"shapes.labelMatches" is too long (201 characters; the limit is 200).'],
    ['a regular expression that is empty', { labelMatches: ' ' }, '"shapes.labelMatches" must not be empty.'],
    ['a regular expression that cannot be read', { labelMatches: '(' }, '"shapes.labelMatches" "(" is not a regular expression ('],
    [
      'a regular expression that cannot be read, with why and the simpler way',
      { labelMatches: 'a**' },
      '"shapes.labelMatches" "a**" is not a regular expression (nothing stands before "*" to repeat). For simple cases use "label" with * wildcards: "*queue*".',
    ],
    [
      'a look ahead, with what a pattern may hold',
      { labelMatches: '(?=a)b' },
      '"shapes.labelMatches" "(?=a)b" holds a look ahead ("(?="), which a pattern here does not take. A pattern may hold letters, ".", classes such as [a-z] and \\d \\w \\s, groups ( ) with "|", the repeats * + ? and {2,5} (a count of 100 at the most), ^ $ and \\b. For simple cases use "label" with * wildcards: "*queue*".',
    ],
    ['a reference back to a group', { labelMatches: '(a)\\1' }, '"shapes.labelMatches" "(a)\\\\1" holds a reference back to a group ("\\1"), which a pattern here does not take.'],
    ['a named group, in a filter inside "not"', { not: { labelMatches: '(?<n>a)' } }, '"shapes.not.labelMatches" "(?<n>a)" holds a named group ("(?<"), which a pattern here does not take.'],
    ['a count past 100', { labelMatches: 'a{101}' }, '"shapes.labelMatches" "a{101}" holds a count past 100 ({101}), which a pattern here does not take.'],
    ['repeats that multiply to more states than a pattern may make', { labelMatches: '(a{50}){40}' }, '"shapes.labelMatches" "(a{50}){40}" holds repeats that multiply to more than 2000 states, which a pattern here does not take.'],
    ['a concept that is not in the catalogue, with the one that was meant', { concept: 'databse' }, '"concept" "databse" is not in the catalogue. Did you mean "database" or "dataset"?'],
    [
      'the id of a copied pack\'s shape, with what that id is and no shape of the app\'s in its place',
      { concept: 'x-acme.database' },
      '"concept" "x-acme.database" has the form of the id of a shape from a pack in the workspace\'s "packs" folder (a pack "acme"), and no operation takes such an id. If that pack is there, a person adds the shape in the app, with "/" and its name. One that is on a diagram already is changed by its own id from the outline, such as "n1".',
    ],
    ['a kind inside "not" inside "not", with its path', { not: { not: { kind: 'blob' } } }, '"shapes.not.not.kind" "blob" is not one of "roundedBox", '],
    ['a filter four deep in "not", before the fourth is read', { not: { not: { not: { not: { kind: 'blob' } } } } }, '"shapes.not.not.not.not" nests too deep: a filter holds filters 3 deep and no deeper.'],
    [
      'a field that a shape filter does not have, with the fields it has',
      { colour: 'red' },
      'unknown field "shapes.colour". Fields here: "label", "labelMatches", "concept", "kind", "family", "does", "layer", "fill", "in", "connected", "hasSubDiagram", "locked", "state", "among", "not".',
    ],
  ])('refuses in the sentence of the API: %s', (_what, written, sentence) => {
    expect(() => readShapes(written)).toThrow(sentence)
  })

  it('reads a filter three deep in "not", and a connector filter three deep through an end', () => {
    expect(readShapes({ not: { not: { not: { locked: true } } } })).toEqual({ not: { not: { not: { locked: true } } } })
    expect(readConnectors({ not: { to: { not: { locked: true } } } })).toEqual({ not: { to: { not: { locked: true } } } })
  })

  it('reads "state" as one word or a list, each word once and as it was written, at its place after "locked"', () => {
    expect(readShapes({ state: 'planned' })).toEqual({ state: ['planned'] })
    expect(readShapes({ state: ['open', 'Closed', 'open'] })).toEqual({ state: ['open', 'Closed'] })
    expect(Object.keys(readShapes({ among: ['a'], state: 'x', locked: true }))).toEqual(['locked', 'state', 'among'])
    expect(readShapes({ not: { not: { not: { state: 'built' } } } })).toEqual({ not: { not: { not: { state: ['built'] } } } })
    expect(readConnectors({ to: { state: 'built' } })).toEqual({ to: { state: ['built'] } })
  })

  it.each([
    ['a word past the bound', { state: 'x'.repeat(25) }, '"shapes.state" is too long (25 characters; the limit is 24).'],
    ['a word past the bound in a list, by its place', { state: ['open', 'x'.repeat(100_000)] }, '"shapes.state[1]" is too long (100000 characters; the limit is 24).'],
    ['201 words', { state: Array.from({ length: 201 }, (_, at) => `s${at}`) }, '"shapes.state" holds 201 texts; a filter takes 200 at most.'],
    ['an empty list', { state: [] }, '"shapes.state" must be a text or a list of texts (any of them matches), not an empty list.'],
    ['an empty word', { state: '' }, '"shapes.state" must be a text or a list of texts (any of them matches), not "".'],
    ['a word of blanks', { state: '  ' }, '"shapes.state" must be a text or a list of texts (any of them matches), not "  ".'],
    ['a number', { state: 3 }, '"shapes.state" must be a text or a list of texts (any of them matches), not 3.'],
    ['an object', { state: { word: 'planned' } }, '"shapes.state" must be a text or a list of texts (any of them matches), not an object.'],
    ['a list inside a list', { state: [['planned']] }, '"shapes.state" must be a text or a list of texts (any of them matches), not a list that holds a list.'],
    ['a number in a list, after a word', { state: ['planned', 5] }, '"shapes.state" must be a text or a list of texts (any of them matches), not a list that holds 5.'],
    ['an empty word in a list', { state: ['planned', ''] }, '"shapes.state" must be a text or a list of texts (any of them matches), not a list that holds "".'],
    ['a list that holds two wrong things, by the first', { state: [true, 5, []] }, '"shapes.state" must be a text or a list of texts (any of them matches), not a list that holds true.'],
    ['nothing in a list', { state: [null] }, '"shapes.state" must be a text or a list of texts (any of them matches), not a list that holds null.'],
    ['a word past the bound inside "not"', { not: { state: 'x'.repeat(25) } }, '"shapes.not.state" is too long (25 characters; the limit is 24).'],
  ])('refuses the state of a rule: %s', (_what, written, sentence) => {
    expect(() => readShapes(written)).toThrow(sentence)
  })

  it.each<[string, object, string]>([
    ['the layers', { layer: [] }, '"shapes.layer" must be a text or a list of texts (any of them matches), not an empty list.'],
    ['the kinds', { kind: [['box']] }, '"shapes.kind" must be a text or a list of texts (any of them matches), not a list that holds a list.'],
    ['the concepts', { concept: ['database', 7] }, '"shapes.concept" must be a text or a list of texts (any of them matches), not a list that holds 7.'],
    ['the shapes to pick among', { among: [{}] }, '"shapes.among" must be a text or a list of texts (any of them matches), not a list that holds an object.'],
  ])('says the same of every list of a shape rule: %s', (_what, written, sentence) => {
    expect(() => readShapes(written)).toThrow(sentence)
  })

  it('says the same of a list of a connector rule', () => {
    expect(() => readConnectors({ dash: [] })).toThrow('"connectors.dash" must be a text or a list of texts (any of them matches), not an empty list.')
    expect(() => readConnectors({ routing: ['curved', 2] })).toThrow('"connectors.routing" must be a text or a list of texts (any of them matches), not a list that holds 2.')
  })

  it.each<[string, object, string]>([
    ['the state', { state: null }, '"shapes.state" must not be null: leave it out, or match the shapes without "state" through "not", which matches what its rule does not: { "not": { "state": … } }.'],
    ['the lock, a field of yes and no', { locked: null }, '"shapes.locked" must not be null: leave it out, or send false to match the shapes without "locked": { "locked": false }.'],
    ['connected or not', { connected: null }, '"shapes.connected" must not be null: leave it out, or send false to match the shapes without "connected": { "connected": false }.'],
    ['with a diagram inside or not, in "not"', { not: { hasSubDiagram: null } }, '"shapes.not.hasSubDiagram" must not be null: leave it out.'],
    ['the kind', { kind: null }, '"shapes.kind" must not be null: leave it out, or match the shapes without "kind" through "not"'],
    ['the label, a text that may be empty', { label: null }, '"shapes.label" must not be null: leave it out, or send the empty text to match the shapes without "label": { "label": "" }.'],
    ['the pattern of a label, which may not be empty', { labelMatches: null }, '"shapes.labelMatches" must not be null: leave it out, or match the shapes without "labelMatches" through "not"'],
    ['the zone, which may not be empty', { in: null }, '"shapes.in" must not be null: leave it out, or match the shapes without "in" through "not"'],
    ['the shapes to pick among', { among: null }, '"shapes.among" must not be null: leave it out, or match the shapes without "among" through "not"'],
    ['a field beside one that holds', { kind: 'box', state: null }, '"shapes.state" must not be null: '],
    ['a field inside "not", by its path', { not: { state: null } }, '"shapes.not.state" must not be null: leave it out.'],
    ['"not" itself', { not: null }, '"shapes.not" must not be null: give it a rule, or leave it out.'],
  ])('refuses a field of a shape rule that is null, and says how the shapes without it are matched: %s', (_what, written, sentence) => {
    expect(() => readShapes(written)).toThrow(sentence)
  })

  it.each<[string, object, string]>([
    ['the dash', { dash: null }, '"connectors.dash" must not be null: leave it out, or match the connectors without "dash" through "not", which matches what its rule does not: { "not": { "dash": … } }.'],
    ['what a connector means', { means: null }, '"connectors.means" must not be null: leave it out, or match the connectors without "means" through "not", which matches what its rule does not: { "not": { "means": … } }.'],
    ['what a connector means, inside a not', { not: { means: null } }, '"connectors.not.means" must not be null: leave it out.'],
    ['an end', { from: null }, '"connectors.from" must not be null: leave it out, or match the connectors without "from" through "not"'],
    ['between two layers or not, a field of yes and no', { crossLayer: null }, '"connectors.crossLayer" must not be null: leave it out, or send false to match the connectors without "crossLayer": { "crossLayer": false }.'],
    ['the label, a text that may be empty', { label: null }, '"connectors.label" must not be null: leave it out, or send the empty text to match the connectors without "label": { "label": "" }.'],
    ['a field of yes and no of the shape rule at an end', { from: { locked: null } }, '"connectors.from.locked" must not be null: leave it out, or send false to match the shapes without "locked": { "locked": false }.'],
    ['a field of the shape rule at an end, by its path', { to: { state: null } }, '"connectors.to.state" must not be null: leave it out, or match the shapes without "state" through "not"'],
    ['"not" itself', { not: null }, '"connectors.not" must not be null: give it a rule, or leave it out.'],
  ])('refuses a field of a connector rule that is null the same way: %s', (_what, written, sentence) => {
    expect(() => readConnectors(written)).toThrow(sentence)
  })

  it('what the refusal says to send matches the ones without: false the shapes that are not locked, the empty text the ones with no label', () => {
    const { doc } = api.applyOps(createDocument('Test'), [
      { op: 'addShape', id: 'a', label: 'Lint', locked: true },
      { op: 'addShape', id: 'b', label: 'Deploy', position: { x: 300, z: 0 } },
      { op: 'addShape', id: 'c', label: '', position: { x: 600, z: 0 } },
      { op: 'connect', id: 'ab', from: 'a', to: 'b', label: 'then' },
      { op: 'connect', id: 'bc', from: 'b', to: 'c' },
    ])
    const marked = (ops: unknown[]): string[] => {
      const after = api.applyOps(doc, ops).doc
      return [...Object.values(after.nodes).filter((node) => node.state === 'hit').map((node) => node.id), ...Object.values(after.edges).filter((edge) => edge.routing === 'curved').map((edge) => edge.id)]
    }
    expect(marked([{ op: 'updateWhere', shapes: { locked: false }, set: { state: 'hit' } }])).toEqual(['b', 'c'])
    expect(marked([{ op: 'updateWhere', shapes: { label: '' }, set: { state: 'hit' } }])).toEqual(['c'])
    expect(marked([{ op: 'updateWhere', connectors: { label: '' }, set: { routing: 'curved' } }])).toEqual(['bc'])
  })

  it('leaves "not" out of the sentence where the door that reads the rule takes none', () => {
    const read = (written: object): ShapeFilter => readShapeFilter(new Fields(written as Record<string, unknown>, fail, 'where.'), fail, 'where.', 0, { takesNot: false })
    expect(() => read({ family: null })).toThrow('"where.family" must not be null: leave it out.')
    expect(read({ family: 'agents' })).toEqual({ family: ['Agents'] })
  })

  it('says of a field that a rule does not have that it is unknown, written null or not', () => {
    expect(() => readShapes({ stat: null })).toThrow('unknown field "shapes.stat". Did you mean "state"?')
  })

  it('refuses a filter nested thousands deep by a count, and reads nothing of what stands too deep', () => {
    let read = 0
    /** A filter that stands too deep: it counts each reading of its concept. */
    const tooDeep = (holds: object): object => ({
      get concept(): string {
        read++
        return 'database'
      },
      not: holds,
    })
    let written: object = {}
    for (let depth = 0; depth < 20_000; depth++) written = depth < 19_996 ? tooDeep(written) : { not: written }
    expect(() => readShapes(written)).toThrow('"shapes.not.not.not.not" nests too deep: a filter holds filters 3 deep and no deeper.')
    expect(read).toBe(0)
  })

  it.each<[string, object, string]>([
    ['an end that is an empty text', { from: '' }, '"connectors.from" must be a shape (its id or label) or a shape filter such as { "concept": "queue" }, not "".'],
    ['a kind inside an end, with its path', { to: { kind: 'blob' } }, '"connectors.to.kind" "blob" is not one of "roundedBox", '],
    [
      'a filter four deep through an end and its "not", before the fourth is read',
      { not: { from: { not: { not: { kind: 'blob' } } } } },
      '"connectors.not.from.not.not" nests too deep: a filter holds filters 3 deep and no deeper.',
    ],
    ['a dash that is not one, with the dashes there are', { dash: 'wavy' }, '"connectors.dash" "wavy" is not one of "solid", "dashed", "dotted".'],
    ['a word that no connector can mean, with the words there are', { means: 'owns' }, '"connectors.means" "owns" is not one of "trusts".'],
    ['an empty list of what a connector means', { means: [] }, '"connectors.means" must be a text or a list of texts (any of them matches), not an empty list.'],
    ['a list inside the list of what a connector means', { means: [['trusts']] }, '"connectors.means"'],
    [
      'a field that a connector filter does not have, with the fields it has',
      { concept: 'queue' },
      'unknown field "connectors.concept". Fields here: "label", "labelMatches", "from", "to", "touches", "routing", "dash", "color", "crossLayer", "means", "not".',
    ],
  ])('refuses a connector filter in the sentence of the API: %s', (_what, written, sentence) => {
    expect(() => readConnectors(written)).toThrow(sentence)
  })

  it('says the path it was handed, whatever that is', () => {
    expect(() => readShapeFilter(new Fields({ family: 'Robots' }, fail, 'rule.'), fail, 'rule.')).toThrow('"rule.family" "Robots" is not one of "Agents", ')
  })
})

describe('the lists a filter is held to', () => {
  it('the kinds are the list the API publishes', () => {
    expect(api.SHAPE_KINDS).toBe(SHAPE_KINDS)
  })

  it("the model's routings and dashes are the API's own two, value for value and in their order", () => {
    expect(ROUTINGS).toEqual(api.ROUTINGS)
    expect(DASHES).toEqual(api.DASHES)
  })
})
