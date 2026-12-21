import { describe, expect, it } from 'vitest'
import { formatOf, FORMATS } from '../formats'
import { IMPORT_LIMITS } from '../limits'
import { openedSays, refusedSays } from '../words'
import type { ImportFormat } from '../format'
import type { ArchDocument } from '../../model/types'
import { pointInFootprint } from '../../model/geometry'
import { parseDocument } from '../../model/validate'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import type { ImportProgress } from '../result'
import { d2 as row } from './format'
import { importer } from './index'
import { D2_LIMITS } from './limits'
import { atEveryBound, bytesOf, d2 } from './testing/d2'
import { sample } from './testing/sample'
import { PAST_READING, PAST_SETTING } from './walk'

async function opened(text: string, name = 'plan.d2') {
  const read = await importer.read(bytesOf(text), name)
  if ('refused' in read) throw new Error(`The file was refused: ${read.refused.kind}`)
  return read
}

const said = (leftOut: Array<{ kind: string; count: number }>): string[] =>
  leftOut.map(({ kind, count }) => {
    const words = importer.leftOut?.[kind]
    return words ? (count === 1 ? words.one : words.several(String(count))) : `${kind}: ${count}`
  })

const withoutId = (doc: ArchDocument): unknown => ({ ...doc, id: '' })

/** As many lines as the box of a table or a class keeps under its name. */
const MOST_LINES = PLANTUML_LIMITS.memberLines
/** Rows of a table, as entries of one line of D2. */
const rowsOf = (count: number): string => Array.from({ length: count }, (_, nth) => `r${nth}: int`).join('; ')
/** A row that is longer than a line of a box keeps. */
const LONG_ROW = `note: ${'word '.repeat(PLANTUML_LIMITS.memberCharacters / 4)}`

describe('the reader of a D2 file', () => {
  it('opens two shapes and an arrow as two boxes and one connector, the first above the second', async () => {
    const { doc, counts, leftOut, laidOut } = await opened('first -> second')
    expect(Object.keys(doc.nodes)).toEqual(['n1', 'n2'])
    expect(Object.keys(doc.edges)).toEqual(['e1'])
    expect(doc.nodes.n1).toMatchObject({ kind: 'box', label: 'first' })
    expect(doc.nodes.n1.position.z).toBeLessThan(doc.nodes.n2.position.z)
    expect(doc.nodes.n1.position.x).toBe(doc.nodes.n2.position.x)
    expect(doc.edges.e1).toMatchObject({ source: { nodeId: 'n1' }, target: { nodeId: 'n2' }, style: { arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' } })
    expect({ counts, leftOut, laidOut, name: doc.name }).toEqual({ counts: { parts: 1, shapes: 2, connectors: 1 }, leftOut: [], laidOut: true, name: 'plan' })
  })

  it('runs to the right where the root says so', async () => {
    const { doc } = await opened(d2('direction: right', 'first -> second'))
    expect(doc.nodes.n1.position.x).toBeLessThan(doc.nodes.n2.position.x)
    expect(doc.nodes.n1.position.z).toBe(doc.nodes.n2.position.z)
  })

  it('stands each shape of containers three deep inside the outline of its own zone', async () => {
    const { doc } = await opened(d2('cloud: { vpc: { subnet: { api; db }; gate }; edge }', 'user -> cloud.vpc.subnet.api', 'cloud.vpc.gate -> cloud.vpc.subnet.db'))
    const zoneOf = { n1: 'z3', n2: 'z3', n3: 'z2', n4: 'z1' }
    for (const [shape, zone] of Object.entries(zoneOf)) expect(pointInFootprint(doc.nodes[zone], doc.nodes[shape].position), `${shape} in ${zone}`).toBe(true)
    expect(pointInFootprint(doc.nodes.z1, doc.nodes.n5.position)).toBe(false)
    expect(pointInFootprint(doc.nodes.z2, doc.nodes.z3.position)).toBe(true)
  })

  it('makes a diagram that the app takes as it is, the same for the same file twice, with ids in the order of the file', async () => {
    const text = d2('b -> a: x', 'c: { d -> _.a }', 'a.shape: cloud', 'e <-> b: { style.stroke-dash: 2 }')
    const first = await opened(text)
    const written = JSON.parse(JSON.stringify(first.doc))
    const parsed = parseDocument(written)
    expect([parsed.repairs, parsed.warnings, parsed.kept]).toEqual([0, [], []])
    expect(JSON.parse(JSON.stringify(parsed.doc))).toEqual(written)
    expect(withoutId((await opened(text)).doc)).toEqual(withoutId(first.doc))
    expect(Object.values(first.doc.nodes).map((node) => [node.id, node.kind, node.label])).toEqual([
      ['n1', 'box', 'b'],
      ['n2', 'cloud', 'a'],
      ['n3', 'box', 'd'],
      ['n4', 'box', 'e'],
      ['z1', 'zone', 'c'],
    ])
    expect(first.doc.edges.e3.style).toMatchObject({ arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'dashed' })
  })

  it('asks and keeps no address of an icon, a picture or a link: each is a plain box, and counted', async () => {
    const host = ['icons', 'example'].join('.')
    const { doc, leftOut } = await opened(d2(`a: { icon: https://${host}/a.svg }`, `b: { shape: image; icon: ./cat.png }`, `c: { shape: image; src: https://${host}/c.png }`, `d.link: https://${host}/page`, `e: { icon: https://${host}/e.svg; f }`))
    const json = JSON.stringify(doc)
    for (const word of [host, 'https', 'cat.png', 'svg']) expect(json).not.toContain(word)
    expect(Object.values(doc.nodes).map((node) => [node.kind, node.label])).toEqual([
      ['box', 'a'],
      ['box', 'b'],
      ['box', 'c'],
      ['box', 'd'],
      ['box', 'f'],
      ['zone', 'e'],
    ])
    expect(leftOut).toEqual([
      { kind: 'icons', count: 2 },
      { kind: 'pictures', count: 1 },
      { kind: 'styles', count: 1 },
      { kind: 'links', count: 1 },
      { kind: 'notRead', count: 1 },
    ])
  })

  it('opens no file that the text imports: each import is counted, and a key with one is a plain shape', async () => {
    const { doc, leftOut } = await opened(d2('x: @a', '...@a', '@/etc/a', 'y: { ...@../b; z: @"c d" }', '...${spread}'))
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(['x', 'z', 'y'])
    expect(leftOut).toEqual([
      { kind: 'imports', count: 5 },
      { kind: 'notRead', count: 1 },
    ])
    expect(said(leftOut)[0]).toBe('5 imports of other files')
  })

  it('makes nothing of an entry with a wildcard, and counts it', async () => {
    const { doc, counts, leftOut } = await opened(d2('a; b; c', '* -> *', '**: { style.fill: red }', 'a -> *', '*.style.opacity: 0.2', 'a: { &shape: person }', '(a -> *)[*].style.stroke: blue'))
    expect(Object.keys(doc.nodes)).toEqual(['n1', 'n2', 'n3'])
    expect({ counts, leftOut }).toEqual({ counts: { parts: 1, shapes: 3, connectors: 0 }, leftOut: [{ kind: 'wildcards', count: 6 }] })
  })

  it('keeps `${x}` as it is written', async () => {
    const { doc } = await opened(d2('vars: { x: y }', 'a: ${x} and ${x}', 'b: "${x}${x}"', 'c -> a: ${x} {style.stroke-dash: 1}'))
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(['${x} and ${x}', '${x}${x}', 'c'])
    expect(doc.edges.e1).toMatchObject({ label: '${x}', style: { dash: 'dashed' } })
  })

  it('says each kind of its own that it leaves out in words of its own', async () => {
    const one = await opened(d2(`t: { shape: class; ${LONG_ROW}; ${rowsOf(MOST_LINES)} }`, 's: { shape: sequence_diagram; a -> b }', '* -> *', '...@x', 'gone: null'))
    expect(said(one.leftOut).sort()).toEqual(['1 entry with a wildcard', '1 import of another file', '1 row of a table or a class', '1 sequence diagram, drawn as plain shapes', '1 shape or connector that the file takes away again', 'the lines of 1 box, cut short'])
    const deep = 34
    const several = await opened(d2(`t: { shape: class; ${LONG_ROW}; ${rowsOf(MOST_LINES + 1)} }`, `u: { shape: sql_table; ${LONG_ROW} }`, 's: { shape: sequence_diagram }', 'r: { shape: sequence-diagram }', '*; **', '@x; @y', 'p: null; q: null', `${'z: {'.repeat(deep)} leaf ${'}'.repeat(deep)}`))
    expect(said(several.leftOut).sort()).toEqual(['2 containers, merged into the ones around them', '2 entries with wildcards', '2 imports of other files', '2 rows of tables and classes', '2 sequence diagrams, drawn as plain shapes', '2 shapes and connectors that the file takes away again', 'the lines of 2 boxes, cut short'])
  })

  it('opens a table and a class as one box each with its rows as lines under its name, and a connector to a row ends on the table', async () => {
    const read = await opened(d2('users: { shape: sql_table; id: int; name: text }', 'orders: { shape: sql-table; id: int; user_id: int }', 'orders.user_id -> users.id', 'Parser: { shape: class; +read(): void }'))
    expect(Object.values(read.doc.nodes).map(({ kind, label }) => ({ kind, label }))).toEqual([{ kind: 'box', label: 'users\nid: int\nname: text' }, { kind: 'box', label: 'orders\nid: int\nuser_id: int' }, { kind: 'box', label: 'Parser\n+read(): void' }])
    expect(read.doc.edges.e1).toMatchObject({ source: { nodeId: 'n2' }, target: { nodeId: 'n1' } })
    expect(read.counts).toEqual({ parts: 1, shapes: 3, connectors: 1 })
    expect(openedSays(row, 'plan.d2', read, importer)).toBe('Opened “plan.d2” as a new diagram, laid out by Superglass in its own colours. The D2 file stays as it is.')
  })

  it('says after opening how many rows of a long table do not stand in its box, and nothing of a table whose rows all stand', async () => {
    const long = await opened(`t: { shape: sql_table; ${rowsOf(IMPORT_LIMITS.laidOfEach + 5)} }`)
    const left = (IMPORT_LIMITS.laidOfEach + 5 - MOST_LINES).toLocaleString('en-US')
    expect(openedSays(row, 'plan.d2', long, importer)).toBe(`Opened “plan.d2” as a new diagram, laid out by Superglass in its own colours. Left out: ${left} rows of tables and classes. The D2 file stays as it is.`)
    const whole = await opened(`t: { shape: sql_table; ${rowsOf(MOST_LINES)} }`)
    expect(openedSays(row, 'plan.d2', whole, importer)).toBe('Opened “plan.d2” as a new diagram, laid out by Superglass in its own colours. The D2 file stays as it is.')
  })

  it('makes the box of a table with rows deeper than the box of its name alone, and writes each row once in its label', async () => {
    const { doc } = await opened(d2('bare: { shape: sql_table }', `ledger: { shape: sql_table; ${rowsOf(6)} }`))
    const [bare, ledger] = Object.values(doc.nodes)
    expect(ledger.label.split('\n')).toEqual(['ledger', 'r0: int', 'r1: int', 'r2: int', 'r3: int', 'r4: int', 'r5: int'])
    expect(ledger.size.depth).toBeGreaterThan(bare.size.depth)
  })

  it('opens a block of Markdown as a text shape of plain words', async () => {
    const { doc, leftOut } = await opened(d2('note: |md', '  # Orders', '  Paid *before* they ship.', '|', 'note -> shop'))
    expect(doc.nodes.n1).toMatchObject({ kind: 'text', label: 'Orders\nPaid *before* they ship.' })
    expect(doc.nodes.n2).toMatchObject({ kind: 'box', label: 'shop' })
    expect(leftOut).toEqual([])
  })

  it('opens the first board alone, and its sentence counts the boards that were not opened', async () => {
    const read = await opened(d2('a -> b', 'layers: { one: { x }; two: { y } }', 'scenarios: { busy: { a.label: Busy } }'))
    expect(read.counts).toEqual({ parts: 4, shapes: 2, connectors: 1 })
    expect(openedSays(row, 'plan.d2', read, importer)).toBe('Opened board 1 of 4 of “plan.d2” as a new diagram, laid out by Superglass in its own colours. The other 3 boards were not opened. The D2 file stays as it is.')
    const two = await opened(d2('a', 'steps: { 1: { b } }'))
    expect(openedSays(row, 'plan.d2', two, importer)).toContain('Opened board 1 of 2 of “plan.d2” as a new diagram, laid out by Superglass in its own colours. The other board was not opened.')
  })

  it('tells a listener how far the reading is, from the first byte to the diagram', async () => {
    const told: ImportProgress[] = []
    const bytes = bytesOf(Array.from({ length: 400 }, (_, nth) => `k${nth} -> k${nth + 1}`).join('\n'))
    await importer.read(bytes, 'plan.d2', { progress: (at) => void told.push(at) })
    expect(told.length).toBeGreaterThan(10)
    expect(told[0]).toEqual({ read: 0, of: bytes.length, shapes: 0, connectors: 0 })
    expect(told.at(-1)).toEqual({ read: bytes.length, of: bytes.length, shapes: 401, connectors: 400 })
    expect(told.map((at) => at.read)).toEqual([...told.map((at) => at.read)].sort((a, b) => a - b))
  })

  it('opens a file at every bound at once', async () => {
    const most = IMPORT_LIMITS.laidOfEach
    const read = await importer.read(bytesOf(atEveryBound(most)), 'bounds.d2')
    expect(read).toMatchObject({ counts: { parts: 1, shapes: most, connectors: most - IMPORT_LIMITS.zonesDeep - 1 }, leftOut: [{ kind: 'styles', count: most - IMPORT_LIMITS.zonesDeep }] })
  })

  it('refuses what the walk refuses, and says its own refusal in a sentence with no word of the file', async () => {
    expect(await importer.read(new Uint8Array(D2_LIMITS.fileBytes + 1), 'plan.d2')).toEqual({ refused: { kind: 'tooLarge' } })
    expect(await importer.read(bytesOf('a: {'), 'plan.d2')).toEqual({ refused: { kind: 'damaged' } })
    const many = Array.from({ length: D2_LIMITS.named + 1 }, (_, nth) => `k${nth}`).join(';')
    expect(await importer.read(bytesOf(many), 'plan.d2')).toEqual({ refused: { kind: 'own', key: PAST_READING } })
    expect(importer.refusals?.[PAST_READING]).toEqual({ why: 'names more keys or connections than Superglass reads in one file (over 20,000)' })
    const set = `a${' -> a'.repeat(D2_LIMITS.named)} {${'x;'.repeat(D2_LIMITS.touched / D2_LIMITS.named + 1)}}`
    expect(await importer.read(bytesOf(set), 'plan.d2')).toEqual({ refused: { kind: 'own', key: PAST_SETTING } })
    expect(refusedSays(row, { name: 'plan.d2', bytes: set.length }, { kind: 'own', key: PAST_SETTING }, 'made', importer)).toBe(
      '\u201cplan.d2\u201d sets something on its connections more than 1,000,000 times, which is more than Superglass reads in one file, so nothing was made.',
    )
  })
})

describe('the row of D2', () => {
  it('says the facts of a D2 file, tells it by its name alone and loads the reader late', async () => {
    const format: ImportFormat = row
    expect(format).toMatchObject({ word: 'd2', name: 'D2', article: 'a', thing: 'diagram', counted: 'shapes and zones together', endings: ['.d2'], nameTells: true, type: 'text/plain', fileBytes: 4 * 1024 * 1024, part: ['board', 'boards'], plainText: true, fences: ['d2'] })
    expect(format.head).toBeUndefined()
    expect((await format.load?.())?.importer).toBe(importer)
  })

  it('is in the list, so that every door opens a D2 file', () => {
    expect(FORMATS.map((format) => format.word)).toContain('d2')
    expect(formatOf('d2')).toBe(row)
  })

  it('reads its sample, which begins as a text STL does, to the counts that the sample says', async () => {
    expect(new TextDecoder().decode(sample.bytes).startsWith('solid ')).toBe(true)
    const read = await importer.read(sample.bytes, sample.name)
    expect(read).toMatchObject({ counts: { parts: 1, shapes: sample.shapes, connectors: sample.connectors }, leftOut: [] })
    expect('doc' in read && Object.values(read.doc.nodes).some((node) => node.label.includes(sample.word))).toBe(true)
    expect(sample.name.endsWith(row.endings[0])).toBe(true)
  })
})
