import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { createDocument, createEdge } from './defaults'
import { SANKEY_LIMITS, amountSaid, bandsOf, barAmounts, barsOf, createSankey, isBand, patchedSankey, readSankeys, sankeyOf, sankeysOf, withSankey, withoutSankeys } from './sankey'
import { band, budget, sankeyRecord, withSankeyOf } from './testing/sankeys'
import type { ArchDocument, EdgeItem, Sankey } from './types'

const ids = (things: readonly { id: string }[]) => things.map((thing) => thing.id)

describe('the Sankeys of a diagram', () => {
  it('are its records in the order made, each with its bands and its bars in the order made', () => {
    const doc = withSankeyOf(budget(), [['Tax', 'Office', 5]], 'sk2')
    expect(ids(sankeysOf(doc))).toEqual(['sk1', 'sk2'])
    expect(bandsOf(doc, 'sk1')).toHaveLength(8)
    expect(ids(barsOf(doc, 'sk1'))).toEqual(['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending'])
    expect(ids(bandsOf(doc, 'sk2'))).toEqual(['e-Tax-Office'])
    expect(ids(barsOf(doc, 'sk2'))).toEqual(['Tax', 'Office'])
    expect(bandsOf(doc, 'sk3')).toEqual([])
  })

  it('are none where the diagram has no record, and what memory holds in the place of a record is none', () => {
    expect(sankeysOf(createDocument())).toEqual([])
    const doc = budget()
    const held = { none: null, bare: { id: 'bare' }, other: sankeyRecord('named'), ...doc.sankeys, far: { ...sankeyRecord('far'), along: 9 } }
    expect(ids(sankeysOf({ ...doc, sankeys: held as unknown as ArchDocument['sankeys'] }))).toEqual(['sk1'])
    expect(sankeysOf({ sankeys: doc.sankeys } as unknown as ArchDocument)).toEqual(Object.values(doc.sankeys ?? {}))
  })

  it('a shape is a bar of one Sankey at the most: at a bar of an earlier Sankey the connectors of a later one are plain', () => {
    const doc = withSankeyOf(budget(), [['Rent', 'Landlord', 30], ['Tax', 'Office', 5]], 'sk2')
    expect(ids(bandsOf(doc, 'sk2'))).toEqual(['e-Tax-Office'])
    expect(isBand(doc, doc.edges['e-Rent-Landlord'])).toBe(false)
    expect(sankeyOf(doc, 'Rent')?.id).toBe('sk1')
    expect(sankeyOf(doc, 'Landlord')).toBeUndefined()
    expect(bandsOf(doc, 'sk1')).toHaveLength(8)
  })

  it.each<[string, (doc: ArchDocument) => EdgeItem]>([
    ['goes from a shape to itself', () => band('sk1', ['Budget', 'Budget', 5])],
    ['ends at no shape of the diagram', () => band('sk1', ['Budget', 'Nowhere', 5])],
    ['says no amount', () => ({ ...createEdge({ source: 'Budget', target: 'Rent' }), sankey: 'sk1' })],
    ['says an amount below nought', () => band('sk1', ['Budget', 'Rent', -5])],
    ['says an amount that is no number', () => band('sk1', ['Budget', 'Rent', Number.NaN])],
    ['says a text as its amount', () => ({ ...band('sk1', ['Budget', 'Rent', 0]), value: 'ten' as unknown as number })],
    ['says an amount above the bound', () => band('sk1', ['Budget', 'Rent', SANKEY_LIMITS.amount * 10])],
    ['names no Sankey', () => ({ ...createEdge({ source: 'Budget', target: 'Rent' }), value: 5 })],
    ['names a Sankey that the diagram has not', () => band('sk9', ['Budget', 'Rent', 5])],
  ])('a connector that %s is no band', (_why, made) => {
    const doc = budget()
    const edge = { ...made(doc), id: 'tried' }
    doc.edges.tried = edge
    expect(isBand(doc, edge)).toBe(false)
    expect(bandsOf(doc, 'sk1')).toHaveLength(8)
    expect(sankeyOf(doc, 'tried')).toBeUndefined()
  })

  it('a band of nought is a band', () => {
    const doc = budget()
    doc.edges.none = band('sk1', ['Budget', 'Rent', 0], 'none')
    expect(isBand(doc, doc.edges.none)).toBe(true)
  })

  it('finds a Sankey by its id, by a bar and by a band', () => {
    const doc = budget()
    expect(['sk1', 'Budget', 'e-Salary-Budget', 'nothing'].map((id) => sankeyOf(doc, id)?.id)).toEqual(['sk1', 'sk1', 'sk1', undefined])
  })

  it('a connector that goes by the id of a shape makes that shape no bar, and is found by its own id after the shape', () => {
    const doc = withSankeyOf(budget(), [['Tax', 'Office', 5]], 'sk2')
    doc.edges.Tax = band('sk1', ['Salary', 'Budget', 1], 'Tax')
    expect(sankeyOf(doc, 'Tax')?.id).toBe('sk2')
    expect(ids(barsOf(doc, 'sk1'))).not.toContain('Tax')
    expect(ids(bandsOf(doc, 'sk2'))).toEqual(['e-Tax-Office'])
  })

  it('of too many bands the first stay bands and the rest are plain connectors', () => {
    const doc = withSankeyOf(createDocument(), [['a', 'b', 1]])
    for (let at = 1; at <= SANKEY_LIMITS.bands; at++) doc.edges[`e${at}`] = band('sk1', ['a', 'b', 1], `e${at}`)
    const read = readSankeys(doc)
    expect(read.bandsOf('sk1')).toHaveLength(SANKEY_LIMITS.bands)
    expect(read.isBand(doc.edges[`e${SANKEY_LIMITS.bands - 1}`])).toBe(true)
    expect(read.isBand(doc.edges[`e${SANKEY_LIMITS.bands}`])).toBe(false)
  })

  it('of too many Sankeys in one diagram the first are kept', () => {
    const doc = createDocument()
    for (let at = 0; at <= SANKEY_LIMITS.sankeys; at++) doc.sankeys = { ...doc.sankeys, [`sk${at}`]: sankeyRecord(`sk${at}`) }
    expect(sankeysOf(doc)).toHaveLength(SANKEY_LIMITS.sankeys)
    expect(sankeyOf(doc, `sk${SANKEY_LIMITS.sankeys}`)).toBeUndefined()
    expect(createSankey(doc, { ...sankeyRecord('one-more') })).toBeNull()
  })
})

describe('a new Sankey', () => {
  const frame = { at: { x: 0, z: 0 }, along: 600, across: 400 }

  it('always says its style, its colours and how far its columns step down', () => {
    expect(createSankey(createDocument(), { id: 'sk1', ...frame })).toEqual(sankeyRecord())
    const said: Sankey = { id: 'sk1', ...frame, unit: '$', style: 'paper', theme: 'pastel', fall: 40, columns: { a: 2 } }
    expect(createSankey(createDocument(), said)).toEqual(said)
  })

  it('keeps a word of a style that this build does not know, and no columns where none is set', () => {
    expect(createSankey(createDocument(), { id: 'sk1', ...frame, style: 'marble7', columns: {} })).toEqual({ ...sankeyRecord(), style: 'marble7' })
  })

  it.each<[string, Partial<Sankey>]>([
    ['a frame too short', { along: 79 }],
    ['a frame too long', { along: 40_001 }],
    ['a frame of no number across', { across: Number.NaN }],
    ['a corner too far out', { at: { x: 100_001, z: 0 } }],
    ['a corner that is no place', { at: { x: 0 } as Sankey['at'] }],
    ['an empty unit', { unit: '' }],
    ['a unit of thirteen letters', { unit: 'x'.repeat(13) }],
    ['a unit of two lines', { unit: `a${String.fromCodePoint(10)}b` }],
    ['a style that begins with a digit', { style: '9lives' }],
    ['a style of forty-one letters', { style: 'x'.repeat(41) }],
    ['colours with a mark in their word', { theme: 'pas-tel' }],
    ['a step below nought', { fall: -1 }],
    ['a step above the bound', { fall: 201 }],
    ['a column past the last', { columns: { a: 64 } }],
    ['half a column', { columns: { a: 1.5 } }],
    ['no id', { id: '' }],
    ['the id of a Sankey that is there', { id: 'sk1' }],
  ])('is none with %s', (_why, wrong) => {
    expect(createSankey(budget(), { id: 'sk2', ...frame, ...wrong })).toBeNull()
  })
})

describe('a patched Sankey', () => {
  it('takes what the patch says and keeps the rest', () => {
    const doc = budget()
    expect(patchedSankey(doc, 'sk1', { style: 'paper', fall: 40, unit: '$', columns: { Rent: 3 } })).toEqual({ ...sankeyRecord(), style: 'paper', fall: 40, unit: '$', columns: { Rent: 3 } })
    expect(doc.sankeys?.sk1).toEqual(sankeyRecord())
  })

  it('leaves out a unit and columns that the patch takes away, and columns that it empties', () => {
    const doc = withSankey(budget(), { ...sankeyRecord(), unit: 'TWh', columns: { Rent: 3 } })
    expect(patchedSankey(doc, 'sk1', { unit: null, columns: null })).toEqual(sankeyRecord())
    expect(patchedSankey(doc, 'sk1', { columns: {} })).toEqual({ ...sankeyRecord(), unit: 'TWh' })
  })

  it.each<[string, Parameters<typeof patchedSankey>[2]]>([
    ['a frame too short', { along: 10 }],
    ['a step above the bound', { fall: 500 }],
    ['a unit too long', { unit: 'x'.repeat(13) }],
    ['a column that is no whole number', { columns: { Rent: 0.5 } }],
    ['a word that is no name', { theme: 'two words' }],
  ])('a patch that breaks a bound changes nothing: %s', (_why, patch) => {
    const doc = budget()
    expect(patchedSankey(doc, 'sk1', { ...patch, style: 'paper' })).toBeNull()
    expect(doc.sankeys?.sk1).toEqual(sankeyRecord())
  })

  it('is the record itself where the patch says what stands, and none where there is no such Sankey', () => {
    const doc = budget()
    expect(patchedSankey(doc, 'sk1', { style: 'ribbons', at: { x: 0, z: 0 }, columns: null })).toBe(doc.sankeys?.sk1)
    expect(patchedSankey(doc, 'sk7', { style: 'paper' })).toBeNull()
  })
})

describe('the one door that writes the key', () => {
  it('lays a record after those that are there, or in the place of the one of its id, in a diagram of its own', () => {
    const doc = budget()
    const more = withSankey(doc, sankeyRecord('sk2'))
    expect(ids(sankeysOf(more))).toEqual(['sk1', 'sk2'])
    expect(ids(sankeysOf(doc))).toEqual(['sk1'])
    expect(sankeysOf(withSankey(more, { ...sankeyRecord(), fall: 40 })).map((one) => one.fall)).toEqual([40, 0])
  })

  it('without a Sankey its bands are plain connectors that keep their amounts, and the key goes with the last record', () => {
    const doc = budget()
    doc.edges['e-Budget-Fun'].back = true
    const out = withoutSankeys(doc, ['sk1'])
    expect('sankeys' in out).toBe(false)
    expect(Object.values(out.edges).filter((edge) => 'sankey' in edge || 'back' in edge)).toEqual([])
    expect(Object.values(out.edges).map((edge) => edge.value)).toEqual(Object.values(doc.edges).map((edge) => edge.value))
    expect(bandsOf(doc, 'sk1')).toHaveLength(8)
  })

  it('without a Sankey the others stay, and a diagram that has none of them is itself', () => {
    const doc = withSankeyOf(budget(), [['Tax', 'Office', 5]], 'sk2')
    const out = withoutSankeys(doc, ['sk1'])
    expect(ids(sankeysOf(out))).toEqual(['sk2'])
    expect(ids(bandsOf(out, 'sk2'))).toEqual(['e-Tax-Office'])
    expect(out.edges['e-Tax-Office']).toBe(doc.edges['e-Tax-Office'])
    expect(withoutSankeys(doc, ['sk7'])).toBe(doc)
  })

})

describe('the amounts of the bars of a Sankey', () => {
  it('are what comes in, what goes out and the larger of the two', () => {
    const amounts = barAmounts(budget(), 'sk1')
    expect(amounts.get('Budget')).toEqual({ in: 100, out: 100, amount: 100 })
    expect(amounts.get('Salary')).toEqual({ in: 0, out: 80, amount: 80 })
    expect(amounts.get('Spending')).toEqual({ in: 5, out: 0, amount: 5 })
    expect([...amounts.keys()]).toEqual(ids(barsOf(budget(), 'sk1')))
  })

  it('count a band that goes back on both bars that it touches', () => {
    const doc = budget()
    doc.edges.again = { ...band('sk1', ['Rent', 'Salary', 7], 'again'), back: true }
    const amounts = barAmounts(doc, 'sk1')
    expect(amounts.get('Rent')).toEqual({ in: 30, out: 7, amount: 30 })
    expect(amounts.get('Salary')).toEqual({ in: 7, out: 80, amount: 80 })
  })
})

describe('an amount as it is said', () => {
  it.each<[number, string | undefined, string]>([
    [30, undefined, '30'],
    [0.1 + 0.2, undefined, '0.3'],
    [12_345, undefined, '12.3k'],
    [30, '$', '$30'],
    [30, 'TWh', '30 TWh'],
    [2.5, '%', '2.5 %'],
    [0, undefined, '0'],
    [9_999.99, undefined, '9999.99'],
    [9_999.999, undefined, '10k'],
    [10_000, undefined, '10k'],
    [999_950, undefined, '1M'],
    [4_500_000, undefined, '4.5M'],
    [2_100_000_000, undefined, '2.1B'],
    [SANKEY_LIMITS.amount, undefined, '1000000B'],
    [12_345, String.fromCodePoint(0x20ac), `${String.fromCodePoint(0x20ac)}12.3k`],
    [Number.NaN, 'TWh', '0 TWh'],
  ])('%d in %s reads %s', (amount, unit, said) => {
    expect(amountSaid(amount, unit)).toBe(said)
  })
})

describe('the key of the file', () => {
  it('is read as a property in model/sankey.ts alone: everything else asks there', () => {
    const reads = /\.sankeys\b|\[['"]sankeys['"]\]/
    const walked = ['src', 'server', 'cli', 'mcp', 'e2e'].flatMap(sourcesOf).filter((file) => !file.includes('/testing/'))
    expect(walked.length).toBeGreaterThan(1000)
    expect(walked.filter((file) => reads.test(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')))).toEqual(['src/model/sankey.ts'])
  })
})
