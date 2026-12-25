import { describe, expect, it, vi } from 'vitest'
import { ROW_NAME_MOST, shapesOfRows } from './rowsAsShapes'
import type { RowRules } from './rowsAsShapes'
import type { PartRow, ServiceRow } from './serviceRows'
import type { Liked, ShapeLists } from './shape'

type Kind = 'box' | 'roundedBox' | 'zone'
type Group = 'Docks' | 'Ships'

/** The shapes of a made catalogue that a row can be like. */
const CATALOGUE = new Map<string, Liked<Kind, Group>>([
  ['lift', { kind: 'box', group: 'Docks', size: { width: 120 }, sim: { delay: 2 } }],
  ['berth', { kind: 'zone', group: 'Ships' }],
  ['service', { kind: 'roundedBox', group: 'Ships' }],
  ['tug', { kind: 'box', group: 'Ships', like: 'lift' }],
  ['constructor', { kind: 'box', group: 'Docks' }],
])
const LISTS: ShapeLists<Kind, Group> = { kinds: ['box', 'roundedBox', 'zone'], groups: ['Docks', 'Ships'], hasGlyph: () => false, shipped: (id) => CATALOGUE.get(id), awsCategories: ['Cranes', 'Quays', 'Lights'] }
const RULES: RowRules = {
  wording: (text) => text.replace(/\bHarbour (?=[A-Z])/g, 'HB '),
  partName: ([, service, part]) => (service === '' ? part : `${service}: ${part}`),
  colours: new Map([
    ['Cranes', '#112233'],
    ['Quays', '#445566'],
  ]),
}

/** A made table of a harbour that does not exist: three services and two parts. */
const CRANE: ServiceRow = ['harbour-crane', 'Harbour Crane Works', 'Harbour Crane', 'Crane', 'Cranes', 'lift', 'Lifts what Harbour Quay holds']
const QUAY: ServiceRow = ['harbour-quay', 'Harbour Quay', '', 'Quay', 'Quays', 'berth', '']
const PILOT: ServiceRow = ['harbour-pilot', 'Harbour Pilot', '', 'Pilot', 'Lights', 'tug', 'Brings a ship in']
const HOOK: PartRow = ['harbour-res-crane-hook', 'Harbour Crane Works', 'Hook', 'Cranes']
const BUOY: PartRow = ['harbour-res-buoy', '', 'Harbour Buoy', 'Lights']
const SERVICES = [CRANE, QUAY, PILOT]
const PARTS = [HOOK, BUOY]

const shapes = (services: readonly ServiceRow[] = SERVICES, parts: readonly PartRow[] = PARTS, lists = LISTS) => shapesOfRows({ services, parts }, lists, RULES)
const service = (row: ServiceRow) => shapes([row], [])
const written = (value: unknown): string => JSON.stringify(value)

describe('the rows of a table as shapes', () => {
  it('says a service in the wording of the app, as the shape it is like, with the keys in their order', () => {
    expect(written(service(CRANE).services)).toBe(
      written([
        {
          id: 'harbour-crane',
          name: 'HB Crane Works',
          group: 'Docks',
          kind: 'box',
          label: 'HB Crane',
          hint: 'Lifts what HB Quay holds',
          aws: { category: 'Cranes', like: 'lift', short: 'Crane' },
          style: { fill: '#112233' },
          size: { width: 120 },
          sim: { delay: 2 },
        },
      ]),
    )
  })

  it('labels a service by its name where the row writes no label, and takes a hint that is empty', () => {
    expect(service(QUAY).services[0]).toMatchObject({ name: 'HB Quay', label: 'HB Quay', hint: '' })
    expect(service(QUAY).left).toEqual([])
  })

  it('gives a zone no fill, and a category that has no colour none', () => {
    expect(service(QUAY).services[0]).not.toHaveProperty('style')
    expect(service(PILOT).services[0]).not.toHaveProperty('style')
  })

  it('keeps the cell of the row as what it runs as, where that shape is itself like another, and no like beside it', () => {
    const [pilot] = service(PILOT).services
    expect(pilot).toMatchObject({ kind: 'box', group: 'Ships', aws: { category: 'Lights', like: 'tug', short: 'Pilot' } })
    expect(pilot).not.toHaveProperty('like')
  })

  it('says a part by its service: named by both, labelled and found by the part, run as a service', () => {
    expect(written(shapes().parts)).toBe(
      written([
        { id: 'harbour-res-crane-hook', name: 'HB Crane Works: Hook', group: 'Ships', kind: 'roundedBox', label: 'Hook', hint: 'Part of HB Crane', aws: { category: 'Cranes', like: 'service', short: 'Hook' }, style: { fill: '#112233' } },
        { id: 'harbour-res-buoy', name: 'HB Buoy', group: 'Ships', kind: 'roundedBox', label: 'HB Buoy', hint: '', aws: { category: 'Lights', like: 'service', short: 'HB Buoy' } },
      ]),
    )
  })

  it('says whose part it is by the name of the service as written, where no row is that service', () => {
    expect(shapes([], [['harbour-res-mast-flag', 'Harbour Mast', 'Flag', 'Quays']]).parts[0]).toMatchObject({ name: 'HB Mast: Flag', hint: 'Part of HB Mast' })
  })

  it('answers the shapes of each list in the order of its rows', () => {
    const read = shapes()
    expect(read.services.map((shape) => shape.id)).toEqual(['harbour-crane', 'harbour-quay', 'harbour-pilot'])
    expect(read.parts.map((shape) => shape.id)).toEqual(['harbour-res-crane-hook', 'harbour-res-buoy'])
    expect(read.left).toEqual([])
    expect(shapes([], [])).toEqual({ services: [], parts: [], left: [] })
  })
})

describe('the names of a row', () => {
  const named = (count: number): ServiceRow => ['harbour-long', 'n'.repeat(count), 'l'.repeat(count), 's'.repeat(count), 'Cranes', 'lift', '']

  it.each([41, ROW_NAME_MOST])('are taken whole at %i letters', (count) => {
    expect(service(named(count)).services[0]).toMatchObject({ name: 'n'.repeat(count), label: 'l'.repeat(count), aws: { short: 's'.repeat(count) } })
  })

  it('are cut at their bound, and the row stands', () => {
    expect(ROW_NAME_MOST).toBe(80)
    const read = service(named(ROW_NAME_MOST + 1))
    expect(read.services[0]).toMatchObject({ name: 'n'.repeat(ROW_NAME_MOST), label: 'l'.repeat(ROW_NAME_MOST), aws: { short: 's'.repeat(ROW_NAME_MOST) } })
    expect(read.left).toEqual([])
  })

  it('are bounded as the app words them', () => {
    const long = `Harbour ${'n'.repeat(ROW_NAME_MOST - 3)}`
    expect(service(['harbour-long', `Harbour N${'n'.repeat(ROW_NAME_MOST - 4)}`, '', 'Long', 'Cranes', 'lift', '']).services[0].name).toBe(`HB N${'n'.repeat(ROW_NAME_MOST - 4)}`)
    expect(service(['harbour-long', long, '', 'Long', 'Cranes', 'lift', '']).services[0].name).toBe(long.slice(0, ROW_NAME_MOST))
  })
})

describe('a row that the reader of a shape refuses', () => {
  const like = (id: string, runsAs: string): ServiceRow => [id, 'Harbour Light', '', 'Light', 'Lights', runsAs, '']
  const LEFT = 'service-rows.json: row 2 of "services" ("harbour-light") was left: "like" must be the id of a shape that comes with Superglass; it is'

  it.each([
    ['is like no shape of the app', 'no-such-shape'],
    ['is like a row', 'harbour-crane'],
    ['is like itself', 'harbour-light'],
  ])('is left and said in one sentence where it %s, and the other rows stand', (_what, runsAs) => {
    const read = shapes([CRANE, like('harbour-light', runsAs), QUAY])
    expect(read.left).toEqual([`${LEFT} "${runsAs}".`])
    expect(read.services.map((shape) => shape.id)).toEqual(['harbour-crane', 'harbour-quay'])
    expect(read.parts).toHaveLength(2)
  })

  it('is said with the sentences of the reader as they are: a category that is none, an id that is none', () => {
    const read = shapes([['harbour-light', 'Harbour Light', '', 'Light', 'Sheds', 'lift', '']], [['toString', '', 'Lamp', 'Lights']])
    expect(read.left).toEqual([
      'service-rows.json: row 1 of "services" ("harbour-light") was left: "aws.category" must be one of AWS\'s categories (Cranes, Quays, Lights); it is "Sheds".',
      'service-rows.json: row 1 of "parts" ("toString") was left: The name of a shape\'s file is the shape\'s id: lower-case letters, digits and hyphens, 80 at the most. This one is "toString".',
    ])
    expect(read).toMatchObject({ services: [], parts: [] })
  })

  it('names the row by 60 letters of its id at the most, in marks that the id cannot close', () => {
    const mark = String.fromCodePoint(34)
    const [sentence] = shapes([like(`${mark}${'x'.repeat(100)}`, 'lift')], []).left
    expect(sentence.startsWith(`service-rows.json: row 1 of "services" ("'${'x'.repeat(59)}") was left: `)).toBe(true)
  })

  it('takes a row whose id is a word that every object has, and finds the shape it is like by such a word only where the catalogue holds it', () => {
    const read = shapes([like('constructor', 'lift'), like('harbour-light', 'constructor'), like('harbour-lamp', 'valueOf')], [])
    expect(read.services.map((shape) => [shape.id, shape.aws.like])).toEqual([
      ['constructor', 'lift'],
      ['harbour-light', 'constructor'],
    ])
    expect(read.left).toEqual(['service-rows.json: row 3 of "services" ("harbour-lamp") was left: "like" must be the id of a shape that comes with Superglass; it is "valueOf".'])
  })

  it('is every row where the reader was handed no categories: a shape of a row says where it is shelved', () => {
    const { awsCategories: _none, ...bare } = LISTS
    const read = shapes(SERVICES, PARTS, bare)
    expect(read).toMatchObject({ services: [], parts: [] })
    expect(read.left).toHaveLength(5)
    expect(read.left[0]).toBe('service-rows.json: row 1 of "services" ("harbour-crane") was left: Ignored the unknown property "aws".')
  })
})

describe('the work of reading a table', () => {
  it('asks for the shape a row is like once a row, and parses no text', () => {
    const shipped = vi.fn((id: string) => CATALOGUE.get(id))
    const parse = vi.spyOn(JSON, 'parse')
    try {
      const many = Array.from({ length: 40 }, (_, nth): ServiceRow => [`harbour-light-${nth}`, 'Harbour Light', '', 'Light', 'Lights', nth % 2 === 0 ? 'lift' : 'no-such-shape', ''])
      const read = shapes(many, PARTS, { ...LISTS, shipped })
      expect(read.services).toHaveLength(20)
      expect(shipped).toHaveBeenCalledTimes(many.length + PARTS.length)
      expect(parse).toHaveBeenCalledTimes(0)
    } finally {
      parse.mockRestore()
    }
  })
})
