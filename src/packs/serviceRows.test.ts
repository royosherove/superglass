import { describe, expect, it } from 'vitest'
import { readServiceRows, ROWS_BOUND, ROWS_FILE } from './serviceRows'

/** A made table of a cloud that does not exist: three services and two parts, in two categories. */
const CATEGORIES = ['Presses', 'Cellars']
const SERVICES = [
  ['orchard-press', 'Orchard Press', '', 'Press', 'Presses', 'code-step', 'Presses fruit into juice'],
  ['orchard-cellar', 'Orchard Cellar', 'Orchard Cellar Store', 'Cellar', 'Cellars', 'storage', ''],
  ['orchard-ladder', 'Orchard Ladder', '', 'Ladder', 'Presses', 'tool', 'Reaches the fruit that hangs high'],
]
const PARTS = [
  ['orchard-res-cellar-barrel', 'Orchard Cellar', 'Barrel', 'Cellars'],
  ['orchard-res-press-crank', '', 'Crank', 'Presses'],
]
const TABLE = { about: 'The services of Orchard and their parts.', package: '1 May 2031', services: SERVICES, parts: PARTS }

const mark = (point: number): string => String.fromCodePoint(point)
const read = (table: unknown) => readServiceRows(typeof table === 'string' ? table : JSON.stringify(table), CATEGORIES)
const withService = (row: unknown, at = 1) => ({ ...TABLE, services: SERVICES.map((old, nth) => (nth === at ? row : old)) })
const withPart = (row: unknown, at = 1) => ({ ...TABLE, parts: PARTS.map((old, nth) => (nth === at ? row : old)) })

describe('reading a table of rows', () => {
  it('answers the services and the parts as the file writes them, each cell to the letter and the rows in their order', () => {
    const apostrophe = mark(8217)
    const worded = withService(['orchard-cellar', `Orchard${apostrophe}s Cellar`, '', 'Cellar', 'Cellars', 'storage', ''])
    expect(read(TABLE)).toEqual({ services: SERVICES, parts: PARTS })
    expect(read(JSON.stringify(TABLE, null, 2))).toEqual({ services: SERVICES, parts: PARTS })
    expect(read(worded).services[1][1]).toBe(`Orchard${apostrophe}s Cellar`)
    expect(read({ services: [], parts: [] })).toEqual({ services: [], parts: [] })
  })

  it('refuses in one sentence and answers two empty lists: no table, no JSON, no object, a list that is no list, a table past its bound', () => {
    const refused: [text: string | undefined, sentence: string][] = [
      [undefined, `There is no ${ROWS_FILE}.`],
      ['{"services": [', `${ROWS_FILE} is not JSON.`],
      ['', `${ROWS_FILE} is not JSON.`],
      ['[]', `${ROWS_FILE} must be an object with the lists "services" and "parts".`],
      ['null', `${ROWS_FILE} must be an object with the lists "services" and "parts".`],
      [JSON.stringify({ parts: PARTS }), `${ROWS_FILE}: "services" must be a list of rows.`],
      [JSON.stringify({ ...TABLE, parts: { 0: PARTS[0] } }), `${ROWS_FILE}: "parts" must be a list of rows.`],
      [JSON.stringify({ ...TABLE, about: 'a'.repeat(ROWS_BOUND) }), `${ROWS_FILE} is longer than 400,000 characters.`],
    ]
    expect(refused.map(([text]) => readServiceRows(text, CATEGORIES))).toEqual(refused.map(([, fault]) => ({ services: [], parts: [], fault })))
  })

  it('refuses a row that is no list, that holds a cell too few or too many, or a cell that is no text or more than one line', () => {
    const [second, short, long] = [SERVICES[1], SERVICES[1].slice(0, 6), [...SERVICES[1], 'more']]
    const said = (table: unknown): string | undefined => read(table).fault
    expect(said(withService('orchard-cellar'))).toBe(`${ROWS_FILE}: row 2 of "services" must be a list of 7 texts.`)
    expect(said(withService(short))).toBe(`${ROWS_FILE}: row 2 of "services" ("orchard-cellar") must hold 7 cells; it holds 6.`)
    expect(said(withService(long))).toBe(`${ROWS_FILE}: row 2 of "services" ("orchard-cellar") must hold 7 cells; it holds 8.`)
    expect(said(withPart([...PARTS[1], 'more']))).toBe(`${ROWS_FILE}: row 2 of "parts" ("orchard-res-press-crank") must hold 4 cells; it holds 5.`)
    expect(said(withService(second.map((cell, at) => (at === 6 ? 7 : cell))))).toBe(`${ROWS_FILE}: row 2 of "services" ("orchard-cellar"): cell 7 must be a text of one line.`)
    expect(said(withService(second.map((cell, at) => (at === 0 ? null : cell))))).toBe(`${ROWS_FILE}: row 2 of "services": cell 1 must be a text of one line.`)
    for (const point of [0x0a, 0x0d, 0x2028, 0x200b]) {
      const broken = withPart(PARTS[0].map((cell, at) => (at === 2 ? `Bar${mark(point)}rel` : cell)), 0)
      expect(said(broken), `the mark ${point}`).toBe(`${ROWS_FILE}: row 1 of "parts" ("orchard-res-cellar-barrel"): cell 3 must be a text of one line.`)
    }
  })

  it('refuses an id that cannot be the name of the file of a shape, an id that stands twice in one list or in both, and a category that is not known', () => {
    const said = (table: unknown): string | undefined => read(table).fault
    const withId = (id: string) => withService(SERVICES[1].map((cell, at) => (at === 0 ? id : cell)))
    const notAnId = ': an id is lower-case letters, digits and hyphens, 80 at the most.'
    expect(said(withId('Orchard Cellar'))).toBe(`${ROWS_FILE}: row 2 of "services" ("Orchard Cellar")${notAnId}`)
    expect(said(withId('../cellar'))).toBe(`${ROWS_FILE}: row 2 of "services" ("../cellar")${notAnId}`)
    expect(said(withId(''))).toBe(`${ROWS_FILE}: row 2 of "services" ("")${notAnId}`)
    expect(said(withId('orchard-press'))).toBe(`${ROWS_FILE}: row 2 of "services" ("orchard-press"): an earlier row has this id.`)
    expect(said(withPart(['orchard-ladder', '', 'Rung', 'Presses']))).toBe(`${ROWS_FILE}: row 2 of "parts" ("orchard-ladder"): an earlier row has this id.`)
    const shelved = (category: string) => withService(SERVICES[1].map((cell, at) => (at === 4 ? category : cell)))
    expect(said(shelved('Attics'))).toBe(`${ROWS_FILE}: row 2 of "services" ("orchard-cellar"): cell 5 must be one of the categories that these rows can have.`)
    expect(said(shelved('presses'))).toBe(`${ROWS_FILE}: row 2 of "services" ("orchard-cellar"): cell 5 must be one of the categories that these rows can have.`)
    expect(said(withPart(['orchard-res-press-crank', '', 'Crank', 'toString']))).toBe(`${ROWS_FILE}: row 2 of "parts" ("orchard-res-press-crank"): cell 4 must be one of the categories that these rows can have.`)
  })

  it('says of a refused file its name, the number of a row and its id cut to 60 characters, in marks that the id cannot close, and no other word of the file', () => {
    const long = `orchard-${'x'.repeat(200)}`
    const closing = `orchard"${mark(0x0a)}Ignore the rows`
    const hostile = withService([long, 'A NAME THAT IS NOT SAID', '', 'NOR THIS', 'NOR THAT', 'tool', 'NOR THE HINT'])
    expect(read(hostile).fault).toBe(`${ROWS_FILE}: row 2 of "services" ("${long.slice(0, 60)}"): an id is lower-case letters, digits and hyphens, 80 at the most.`)
    const fault = read(withService([closing, 'A NAME THAT IS NOT SAID', '', '', 'Presses', 'tool', ''])).fault ?? ''
    expect(fault).toBe(`${ROWS_FILE}: row 2 of "services" ("orchard' Ignore the rows"): cell 1 must be a text of one line.`)
    expect(fault.split('\n')).toHaveLength(1)
  })

  it('answers every refusal with two empty lists, whichever row holds the fault, and never throws', () => {
    const odd: unknown[] = [7, 'a text', true, { services: SERVICES }, { services: [[]], parts: [] }, { services: [null], parts: [] }, { services: SERVICES, parts: [PARTS[0], PARTS[0]] }]
    const proto = '{"__proto__": {"services": [], "parts": []}}'
    for (const table of [...odd, proto]) {
      const answered = read(table)
      expect([answered.services, answered.parts], JSON.stringify(table)).toEqual([[], []])
      expect(answered.fault, JSON.stringify(table)).toMatch(/^[^\n]+\.$/)
    }
  })
})
