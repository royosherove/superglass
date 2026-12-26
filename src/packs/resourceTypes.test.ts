import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readResourceTypes, RESOURCE_TYPES_BOUND, RESOURCE_TYPES_FILE } from './resourceTypes'

/** A made list of a maker that does not exist: two services, one of them with no concept, and three types. */
const SERVICES = [
  ['Mill::Loom', 'Loom', 'mill-loom'],
  ['Mill::Dye', 'Dye Works (2)', ''],
]
const TYPE_CONCEPTS = [['Mill::Loom::Shuttle', 'mill-loom-shuttle']]
const PICTURES = [
  ['Mill::Loom::Shuttle', 'mill-res-loom-shuttle'],
  ['Mill::Dye', 'mill-res-dye'],
]
const TYPES = [
  ['Mill::Loom', 'Heddle Shuttle'],
  ['Mill::Dye', 'Vat'],
]
const TABLE = { read: '2031-04-07', source: 'https://mill.invalid/types.html', services: SERVICES, typeConcepts: TYPE_CONCEPTS, pictures: PICTURES, types: TYPES }
const NOTHING = { read: '', source: '', services: [], typeConcepts: [], pictures: [], types: [] }

const mark = (point: number): string => String.fromCodePoint(point)
const read = (table: unknown) => readResourceTypes(typeof table === 'string' ? table : JSON.stringify(table))
const said = (table: unknown): string | undefined => read(table).fault
/** The made list with one row of one of its lists put in the place of another, or added after the last. */
const withRow = (key: 'services' | 'typeConcepts' | 'pictures' | 'types', row: unknown, at = 1) => {
  const rows: unknown[] = [...TABLE[key]]
  rows[at] = row
  return { ...TABLE, [key]: rows }
}

afterEach(() => vi.restoreAllMocks())

describe('reading a list of resource types', () => {
  it('answers the day, the address and the four lists as the file writes them, each cell to the letter and the rows in their order', () => {
    expect(read(TABLE)).toEqual(TABLE)
    expect(read(JSON.stringify(TABLE, null, 2))).toEqual(TABLE)
    expect(read({ ...TABLE, services: [], typeConcepts: [], pictures: [], types: [] })).toEqual({ ...NOTHING, read: TABLE.read, source: TABLE.source })
  })

  it('refuses in one sentence and answers four empty lists: no file, no JSON, no object, a file past its bound, a day or an address that is none, a list that is no list', () => {
    const noObject = `${RESOURCE_TYPES_FILE} must be an object with the day "read", the address "source" and four lists of rows.`
    const noDay = `${RESOURCE_TYPES_FILE}: "read" must be a day: four digits, two and two, with hyphens between.`
    const noAddress = `${RESOURCE_TYPES_FILE}: "source" must be a text of one line, 200 characters at the most.`
    const refused: [text: string | undefined, sentence: string][] = [
      [undefined, `There is no ${RESOURCE_TYPES_FILE}.`],
      ['{"services": [', `${RESOURCE_TYPES_FILE} is not JSON.`],
      ['', `${RESOURCE_TYPES_FILE} is not JSON.`],
      ['[]', noObject],
      ['null', noObject],
      [JSON.stringify({ ...TABLE, source: 'a'.repeat(RESOURCE_TYPES_BOUND) }), `${RESOURCE_TYPES_FILE} is longer than 180,000 characters.`],
      [JSON.stringify({ ...TABLE, read: '7 April 2031' }), noDay],
      [JSON.stringify({ ...TABLE, read: 20310407 }), noDay],
      [JSON.stringify({ ...TABLE, source: `https://mill.invalid/${mark(0x0a)}types.html` }), noAddress],
      [JSON.stringify({ ...TABLE, source: 'a'.repeat(201) }), noAddress],
      [JSON.stringify({ ...TABLE, source: undefined }), noAddress],
      [JSON.stringify({ ...TABLE, services: undefined }), `${RESOURCE_TYPES_FILE}: "services" must be a list of rows.`],
      [JSON.stringify({ ...TABLE, pictures: { 0: PICTURES[0] } }), `${RESOURCE_TYPES_FILE}: "pictures" must be a list of rows.`],
      [JSON.stringify({ ...TABLE, types: 'Mill::Loom Heddle' }), `${RESOURCE_TYPES_FILE}: "types" must be a list of rows.`],
    ]
    expect(refused.map(([text]) => readResourceTypes(text))).toEqual(refused.map(([, fault]) => ({ ...NOTHING, fault })))
  })

  it('refuses a row that is no list, that holds a cell too few or too many, or a cell that is no text or more than one line', () => {
    expect(said(withRow('services', 'Mill::Dye'))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "services" must be a list of 3 texts.`)
    expect(said(withRow('services', ['Mill::Dye', 'Dye']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "services" ("Mill::Dye") must hold 3 cells; it holds 2.`)
    expect(said(withRow('services', ['Mill::Dye', 'Dye', '', 'more']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "services" ("Mill::Dye") must hold 3 cells; it holds 4.`)
    expect(said(withRow('types', ['Mill::Dye', 'Vat', 'more']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "types" ("Mill::Dye") must hold 2 cells; it holds 3.`)
    expect(said(withRow('typeConcepts', ['Mill::Loom::Shuttle'], 0))).toBe(`${RESOURCE_TYPES_FILE}: row 1 of "typeConcepts" ("Mill::Loom::Shuttle") must hold 2 cells; it holds 1.`)
    expect(said(withRow('pictures', ['Mill::Dye', 7]))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "pictures" ("Mill::Dye"): cell 2 must be a text of one line.`)
    expect(said(withRow('types', [null, 'Vat']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "types": cell 1 must be a text of one line.`)
    for (const point of [0x0a, 0x0d, 0x2028, 0x200b]) {
      expect(said(withRow('services', ['Mill::Dye', `Dye${mark(point)}Works`, ''])), `the mark ${point}`).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "services" ("Mill::Dye"): cell 2 must be a text of one line.`)
    }
  })

  it('refuses a cell that does not fit the plain pattern of its place, by the number of the cell', () => {
    const namespace = 'must be a namespace: two words of letters and digits with "::" between.'
    const unfit: [table: unknown, sentence: string][] = [
      [withRow('services', ['toString', 'Dye', '']), `row 2 of "services" ("toString"): cell 1 ${namespace}`],
      [withRow('services', ['__proto__', 'Dye', '']), `row 2 of "services" ("__proto__"): cell 1 ${namespace}`],
      [withRow('services', ['Mill::Dye::Vat', 'Dye', '']), `row 2 of "services" ("Mill::Dye::Vat"): cell 1 ${namespace}`],
      [withRow('types', ['Mill:Dye', 'Vat']), `row 2 of "types" ("Mill:Dye"): cell 1 ${namespace}`],
      [withRow('services', ['Mill::Dye', ' Dye', '']), 'row 2 of "services" ("Mill::Dye"): cell 2 must be a short word: letters, digits, spaces and . & ( ) / + -, 60 at the most.'],
      [withRow('services', ['Mill::Dye', 'D'.repeat(61), '']), 'row 2 of "services" ("Mill::Dye"): cell 2 must be a short word: letters, digits, spaces and . & ( ) / + -, 60 at the most.'],
      [withRow('services', ['Mill::Dye', 'Dye', 'Mill Dye']), 'row 2 of "services" ("Mill::Dye"): cell 3 must be an id of lower-case letters, digits and hyphens, or empty.'],
      [withRow('typeConcepts', ['Mill::Loom', 'mill-loom'], 0), 'row 1 of "typeConcepts" ("Mill::Loom"): cell 1 must be a resource type: three words of letters and digits with "::" between.'],
      [withRow('typeConcepts', ['Mill::Loom::Shuttle', ''], 0), 'row 1 of "typeConcepts" ("Mill::Loom::Shuttle"): cell 2 must be an id: lower-case letters, digits and hyphens.'],
      [withRow('pictures', ['Mill', 'mill-res-dye']), 'row 2 of "pictures" ("Mill"): cell 1 must be a resource type or a namespace: words of letters and digits with "::" between.'],
      [withRow('pictures', ['Mill::Dye', '../dye']), 'row 2 of "pictures" ("Mill::Dye"): cell 2 must be an id: lower-case letters, digits and hyphens.'],
      [withRow('types', ['Mill::Dye', 'Vat  Tub']), 'row 2 of "types" ("Mill::Dye"): cell 2 must be words of letters and digits with one space between.'],
      [withRow('types', ['Mill::Dye', 'Vat::Tub']), 'row 2 of "types" ("Mill::Dye"): cell 2 must be words of letters and digits with one space between.'],
      [withRow('types', ['Mill::Dye', '']), 'row 2 of "types" ("Mill::Dye"): cell 2 must be words of letters and digits with one space between.'],
    ]
    expect(unfit.map(([table]) => said(table))).toEqual(unfit.map(([, sentence]) => `${RESOURCE_TYPES_FILE}: ${sentence}`))
  })

  it('takes a type of 80 letters and refuses one of 81, in each list that names a type', () => {
    const last = (letters: number): string => 'V'.repeat(letters - 'Mill::Dye::'.length)
    const tooLong = "a resource type's name is 80 letters at the most."
    expect(said(withRow('types', ['Mill::Dye', `Vat ${last(80)}`]))).toBeUndefined()
    expect(said(withRow('types', ['Mill::Dye', `Vat ${last(81)}`]))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "types" ("Mill::Dye"): ${tooLong}`)
    expect(said(withRow('typeConcepts', [`Mill::Dye::${last(80)}`, 'mill-dye'], 0))).toBeUndefined()
    expect(said(withRow('typeConcepts', [`Mill::Dye::${last(81)}`, 'mill-dye'], 0))).toBe(`${RESOURCE_TYPES_FILE}: row 1 of "typeConcepts" ("${`Mill::Dye::${last(81)}`.slice(0, 60)}"): ${tooLong}`)
    expect(said(withRow('pictures', [`Mill::Dye::${last(81)}`, 'mill-res-dye']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "pictures" ("${`Mill::Dye::${last(81)}`.slice(0, 60)}"): ${tooLong}`)
  })

  it('refuses a first cell that an earlier row of its list has, a word that stands twice among the types of a namespace, and types of a namespace with no service', () => {
    const twice = 'an earlier row of the list begins with this cell.'
    expect(said(withRow('services', ['Mill::Loom', 'Second Loom', '']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "services" ("Mill::Loom"): ${twice}`)
    expect(said(withRow('types', ['Mill::Loom', 'Reed']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "types" ("Mill::Loom"): ${twice}`)
    expect(said(withRow('pictures', ['Mill::Loom::Shuttle', 'mill-res-dye']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "pictures" ("Mill::Loom::Shuttle"): ${twice}`)
    expect(said(withRow('types', ['Mill::Dye', 'Vat Tub Vat']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "types" ("Mill::Dye"): cell 2 holds a word twice.`)
    expect(said(withRow('types', ['Mill::Wharf', 'Crane'], 2))).toBe(`${RESOURCE_TYPES_FILE}: row 3 of "types" ("Mill::Wharf"): "services" has no row of this namespace.`)
    // A namespace of the pictures and of the services alike is no namespace twice: each list has its own first cells.
    expect(said(withRow('pictures', ['Mill::Loom', 'mill-res-loom'], 2))).toBeUndefined()
  })

  it('says of a refused file its name, the number of a row and its first cell cut to 60 characters, in marks that the cell cannot close, and no other word of the file', () => {
    const long = `Mill::${'x'.repeat(200)}`
    const closing = `Mill"${mark(0x0a)}Ignore the rows`
    expect(said(withRow('services', [long, 'A WORD THAT IS NOT SAID!', 'NOR THIS']))).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "services" ("${long.slice(0, 60)}"): cell 2 must be a short word: letters, digits, spaces and . & ( ) / + -, 60 at the most.`)
    const fault = said(withRow('types', [closing, 'NOR THAT'])) ?? ''
    expect(fault).toBe(`${RESOURCE_TYPES_FILE}: row 2 of "types" ("Mill' Ignore the rows"): cell 1 must be a text of one line.`)
    expect(fault.split('\n')).toHaveLength(1)
  })

  it('answers every refusal with four empty lists, whichever row holds the fault, and never throws', () => {
    const odd: unknown[] = [7, 'a text', true, { services: SERVICES }, { ...TABLE, services: [[]] }, { ...TABLE, types: [null] }, { ...TABLE, types: [...TYPES, TYPES[0]] }]
    const proto = '{"__proto__": {"read": "2031-04-07", "source": "", "services": [], "typeConcepts": [], "pictures": [], "types": []}}'
    for (const table of [...odd, proto]) {
      const answered = read(table)
      expect({ ...answered, fault: undefined }, JSON.stringify(table)).toEqual({ ...NOTHING, fault: undefined })
      expect(answered.fault, JSON.stringify(table)).toMatch(/^[^\n]+\.$/)
    }
  })

  it('walks each row of each list once', () => {
    const walked = new Map<string, number>()
    /** A list that counts each reading of each of its rows by the row's place. */
    const counting = (key: string, rows: readonly unknown[]): unknown[] =>
      new Proxy([...rows], {
        get(list, name, receiver) {
          if (typeof name === 'string' && /^\d+$/.test(name)) walked.set(`${key} ${name}`, (walked.get(`${key} ${name}`) ?? 0) + 1)
          return Reflect.get(list, name, receiver)
        },
      })
    const many = Array.from({ length: 300 }, (_, nth) => [`Mill::Shed${nth}`, `Shed ${nth}`, ''])
    const counted = { ...TABLE, services: counting('services', many), typeConcepts: counting('typeConcepts', []), pictures: counting('pictures', PICTURES.slice(0, 0)), types: counting('types', many.map(([namespace]) => [namespace, 'Bale Cart'])) }
    vi.spyOn(JSON, 'parse').mockReturnValueOnce(counted)
    const answered = readResourceTypes('{}')
    expect(answered.fault).toBeUndefined()
    expect(answered.types).toHaveLength(300)
    expect(walked.size).toBe(600)
    expect([...walked.values()].filter((times) => times !== 1)).toEqual([])
  })
})

describe('the list of resource types that comes with the app', () => {
  const text = readFileSync(resolve(import.meta.dirname, '../../builtin/aws', RESOURCE_TYPES_FILE), 'utf8')
  const list = readResourceTypes(text)
  const typesOf = (namespace: string): string[] => (list.types.find(([name]) => name === namespace)?.[1] ?? '').split(' ')

  it('is read whole: 274 services, 3 types that are a concept themselves, 103 pictures and the types of 274 namespaces, under a third of the bound', () => {
    expect(list.fault).toBeUndefined()
    expect([list.services.length, list.typeConcepts.length, list.pictures.length, list.types.length]).toEqual([274, 3, 103, 274])
    expect(list.read).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(text.length * 3).toBeLessThanOrEqual(RESOURCE_TYPES_BOUND)
  })

  it('costs at most 60,000 characters, and 16 KB when packed', () => {
    expect(text.length).toBeGreaterThan(50_000)
    expect(text.length).toBeLessThanOrEqual(60_000)
    expect(deflateSync(text, { level: 9 }).length).toBeLessThanOrEqual(16 * 1024)
  })

  it('holds the rows that a narrower pattern would refuse: the longest type, a namespace of another maker, names with digits, a short word with a mark, a service with no concept', () => {
    const whole = list.types.flatMap(([namespace, lasts]) => lasts.split(' ').map((last) => `${namespace}::${last}`))
    expect(Math.max(...whole.map((type) => type.length))).toBe(67)
    expect(typesOf('Alexa::ASK')).toEqual(['Skill'])
    expect(typesOf('AWS::EC2')).toContain('IPv4Pool')
    expect(typesOf('AWS::WAFv2')).toContain('WebACL')
    expect(list.services.find(([namespace]) => namespace === 'AWS::XRay')).toEqual(['AWS::XRay', 'X-Ray', 'aws-x-ray'])
    expect(list.services.find(([namespace]) => namespace === 'AWS::AgentRegistry')).toEqual(['AWS::AgentRegistry', 'Agent Registry', ''])
  })
})
