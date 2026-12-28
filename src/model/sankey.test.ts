import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { createDocument, createEdge } from './defaults'
import { contentOf } from './diagrams'
import { SANKEY_LIMITS, amountSaid, asPlainConnector, bandsOf, barAmounts, barsOf, createSankey, framesNamed, isBand, isBandBow, patchedSankey, readSankeys, sankeyOf, sankeysHeld, sankeysMadeTrue, sankeysOf, withSankey, withoutSankeys } from './sankey'
import type { Link } from './testing/sankeys'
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

  it('are read with their bars in one walk of the shapes, however many Sankeys are asked for theirs', () => {
    const doc = createDocument()
    for (let i = 0; i < 40; i++) withSankeyOf(doc, [[`From ${i}`, `To ${i}`, 5]], `flow${i}`)
    let walks = 0
    const nodes = new Proxy(doc.nodes, { ownKeys: (held) => (walks++, Reflect.ownKeys(held)) })
    const read = readSankeys({ ...doc, nodes })
    expect(read.sankeys.map(({ id }) => ids(read.barsOf(id)))).toEqual(Array.from({ length: 40 }, (_, i) => [`From ${i}`, `To ${i}`]))
    expect(walks).toBe(1)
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
    expect(createSankey(createDocument(), { id: 'sk1', ...frame })).toEqual({ ...sankeyRecord(), fall: 70 })
    const said: Sankey = { id: 'sk1', ...frame, unit: '$', style: 'paper', theme: 'pastel', fall: 40, columns: { a: 2 } }
    expect(createSankey(createDocument(), said)).toEqual(said)
  })

  it('keeps a word of a style that this build does not know, and no columns where none is set', () => {
    expect(createSankey(createDocument(), { id: 'sk1', ...frame, style: 'marble7', columns: {} })).toEqual({ ...sankeyRecord(), style: 'marble7', fall: 70 })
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

  it('keeps the bars by hand of the record, which no patch sets', () => {
    const hand = { Rent: { x: 90, z: 70 }, Food: { height: 60 } }
    const doc = withSankey(budget(), { ...sankeyRecord(), hand })
    expect(patchedSankey(doc, 'sk1', { fall: 40, columns: { Rent: 2 } })).toEqual({ ...sankeyRecord(), fall: 40, columns: { Rent: 2 }, hand })
    expect(patchedSankey(doc, 'sk1', { fall: 0 })).toBe(doc.sankeys?.sk1)
  })

  it('keeps what an entry says of following its place under a patch, and is the record itself where nothing changes', () => {
    const hand = { Rent: { x: 90, z: 70, followed: true }, Food: { z: -12, height: 60, followed: false }, Fun: { x: 4 } }
    const doc = withSankey(budget(), { ...sankeyRecord(), hand })
    expect(sankeysOf(doc).map((sankey) => sankey.hand)).toEqual([hand])
    expect(patchedSankey(doc, 'sk1', { fall: 40, columns: { Rent: 2 } })).toEqual({ ...sankeyRecord(), fall: 40, columns: { Rent: 2 }, hand })
    expect(patchedSankey(doc, 'sk1', { fall: 0 })).toBe(doc.sankeys?.sk1)
  })

  it.each<[string, unknown]>([
    ['no entry', {}],
    ['an entry that says nothing', { Rent: {} }],
    ['nought along the flow', { Rent: { x: 0, z: 5 } }],
    ['a place past its bound', { Rent: { z: SANKEY_LIMITS.hand + 1 } }],
    ['a height under the least', { Rent: { height: 1 } }],
    ['a key that is none of a bar by hand', { Rent: { x: 5, bow: 2 } }],
    ['whether a bar follows a height alone', { Rent: { height: 60, followed: true } }],
    ['whether a bar follows as a text', { Rent: { x: 5, followed: 'true' } }],
    ['whether a bar follows as a number', { Rent: { z: 5, followed: 0 } }],
    ['what is no number', { Rent: { x: Number.NaN } }],
    ['a list', [{ x: 5 }]],
  ])('a record whose "hand" holds %s is no Sankey of the diagram', (_why, hand) => {
    const doc = budget()
    doc.sankeys = { sk1: { ...sankeyRecord(), hand: hand as never } }
    expect(sankeysOf(doc)).toEqual([])
  })

  it('a new Sankey says its bars by hand without nought and without an empty entry, and none where a value breaks its bound', () => {
    const frame = { at: { x: 0, z: 0 }, along: 600, across: 400 }
    const made = createSankey(createDocument('New'), { id: 'sk1', ...frame, hand: { a: { z: 0, x: 5, height: 60 }, b: { x: 0 }, c: {} } })
    expect(made?.hand).toEqual({ a: { x: 5, height: 60 } })
    expect(Object.keys(made!.hand!.a)).toEqual(['x', 'height'])
    expect(createSankey(createDocument('New'), { id: 'sk1', ...frame, hand: { a: { x: 0 } } })).not.toHaveProperty('hand')
    const follows = createSankey(createDocument('New'), { id: 'sk1', ...frame, hand: { a: { followed: false, height: 60, z: 5 }, b: { x: 0, height: 9, followed: true }, c: { z: 0, followed: false } } })
    expect(follows?.hand).toEqual({ a: { z: 5, height: 60, followed: false }, b: { height: 9 } })
    expect(Object.keys(follows!.hand!.a)).toEqual(['z', 'height', 'followed'])
    expect(createSankey(createDocument('New'), { id: 'sk1', ...frame, hand: { a: { x: 5, followed: 1 as never } } })).toBeNull()
    expect(createSankey(createDocument('New'), { id: 'sk1', ...frame, hand: { a: { x: 50_000 } } })).toBeNull()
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

describe('the Sankeys of a diagram for another file', () => {
  it('are carried with the content of a diagram, and taken away where it has none', () => {
    const [banded, bare] = [budget(), createDocument('Bare')]
    expect(sankeysOf({ ...bare, ...contentOf(banded) })).toEqual([sankeyRecord()])
    expect(sankeysOf({ ...banded, ...contentOf(bare) })).toEqual([])
  })

  it('are counted as the file counts them, a record that is none with them', () => {
    expect(sankeysHeld(createDocument('Bare'))).toBe(0)
    expect(sankeysHeld({ sankeys: { sk1: sankeyRecord(), sk2: { ...sankeyRecord('sk2'), along: 1 } } })).toBe(2)
  })
})

describe('the frame of a Sankey that says none', () => {
  it('is the box round the shapes that the connectors naming it join', () => {
    const doc = budget()
    doc.nodes.Salary.position = { x: -200, z: -100 }
    doc.nodes.Fun.position = { x: 300, z: 250 }
    expect(framesNamed(doc)('sk1')).toEqual({ at: { x: -280, z: -140 }, along: 660, across: 430 })
  })

  it('is held to the bounds of a frame, and is the least frame at the middle of the page where no connector names it', () => {
    const doc = budget()
    for (const shape of Object.values(doc.nodes)) shape.size = { ...shape.size, width: 10, depth: 10 }
    doc.nodes.Salary.position = { x: -900_000, z: 0 }
    doc.nodes.Fun.position = { x: 900_000, z: 0 }
    expect(framesNamed(doc)('sk1')).toEqual({ at: { x: -SANKEY_LIMITS.at, z: -5 }, along: SANKEY_LIMITS.frameMost, across: SANKEY_LIMITS.frameLeast })
    expect(framesNamed(doc)('sk2')).toEqual({ at: { x: 0, z: 0 }, along: SANKEY_LIMITS.frameLeast, across: SANKEY_LIMITS.frameLeast })
  })
})

describe('a diagram held to the rules of a Sankey', () => {
  /** So many bands in a chain, the last of them from the end of the chain back to its start where `ring` says so. */
  const chain = (bands: number, ring: boolean): Link[] => [...Array.from({ length: bands - 1 }, (_, at): Link => [`s${at}`, `s${at + 1}`, 1]), ring ? [`s${bands - 1}`, 's0', 1] : [`s${bands - 1}`, `s${bands}`, 1]]

  it('hands back the very connectors and no repair where every rule holds', () => {
    const doc = budget()
    const made = sankeysMadeTrue(doc, 10)
    expect(made.edges).toBe(doc.edges)
    expect(made).toEqual({ edges: doc.edges, sankeys: doc.sankeys, repairs: [] })
    const bare = createDocument('Bare')
    expect(sankeysMadeTrue(bare, 10)).toEqual({ edges: bare.edges, repairs: [] })
  })

  it('does not change the diagram that it is handed, and finds nothing to put right in what it made', () => {
    const doc = budget()
    doc.sankeys = { ...doc.sankeys, sk9: sankeyRecord('sk9'), sk1: { ...sankeyRecord(), columns: { Nowhere: 1 } } }
    doc.edges.round = { ...createEdge({ id: 'round', source: 'Rent', target: 'Rent' }), value: 1, sankey: 'sk1' }
    doc.edges.other = band('sk5', ['Rent', 'Far', 2], 'other')
    doc.nodes.Far = { ...doc.nodes.Rent, id: 'Far' }
    doc.edges['e-Budget-Fun'] = { ...doc.edges['e-Budget-Fun'], back: true }
    delete doc.edges['e-Budget-Food'].value
    const before = JSON.stringify(doc)
    const made = sankeysMadeTrue(doc, 10)
    expect(JSON.stringify(doc)).toBe(before)
    expect(made.repairs).toEqual([
      { repair: 'no amount', connector: 'e-Budget-Food' },
      { repair: 'no two shapes', connector: 'round' },
      { repair: 'made anew', sankey: 'sk5' },
      { repair: 'bar of another', sankey: 'sk5', connectors: 1 },
      { repair: 'no bar', sankey: 'sk1', columns: 1 },
      { repair: 'no ring', connector: 'e-Budget-Fun' },
      { repair: 'no band', sankey: 'sk9' },
      { repair: 'no band', sankey: 'sk5' },
    ])
    expect(sankeysMadeTrue({ ...doc, ...made, sankeys: made.sankeys }, 10).repairs).toEqual([])
  })

  it('makes no record anew where the document has no room for one', () => {
    const doc = budget()
    delete doc.sankeys
    expect(sankeysMadeTrue(doc, 0).repairs).toEqual([{ repair: 'no Sankey', connectors: 8 }])
    expect(sankeysMadeTrue(doc, 1).repairs).toEqual([{ repair: 'made anew', sankey: 'sk1' }])
  })

  it('leaves out what stands in the place of a record and is none', () => {
    const doc = budget()
    doc.sankeys = { ...doc.sankeys, sk2: { ...sankeyRecord('sk2'), along: 1 }, sk3: sankeyRecord('sk4') }
    expect(Object.keys(sankeysMadeTrue(doc, 10).sankeys ?? {})).toEqual(['sk1'])
  })

  it.each([
    ['closes a ring', true, []],
    ['closes none', false, [{ repair: 'no ring', connector: 'last' }]],
  ])('finds whether the last band of a chain of 2,000 %s without going one call deeper for each band', (_, ring, repairs) => {
    const links = chain(SANKEY_LIMITS.bands, ring)
    const doc = withSankeyOf(createDocument('Chain'), links.slice(0, -1))
    doc.nodes.s2000 = { ...doc.nodes.s0, id: 's2000' }
    doc.edges.last = { ...band('sk1', links[links.length - 1], 'last'), back: true }
    expect(sankeysMadeTrue(doc, 10).repairs).toEqual(repairs)
  })

  it('keeps the mark of every band of a ring that says it goes back, and of none beside the ring', () => {
    const doc = withSankeyOf(createDocument('Rings'), [
      ['a', 'b', 1],
      ['b', 'c', 1],
      ['c', 'a', 1],
      ['c', 'd', 1],
      ['d', 'e', 1],
    ])
    for (const edge of Object.values(doc.edges)) edge.back = true
    expect(sankeysMadeTrue(doc, 10).repairs).toEqual([
      { repair: 'no ring', connector: 'e-c-d' },
      { repair: 'no ring', connector: 'e-d-e' },
    ])
  })

  it('walks the connectors a few times in all, however many Sankeys share them', () => {
    /** The diagram of so many Sankeys of so many bands each, and how often an entry of its connectors was read. */
    const counted = (sankeys: number, bands: number) => {
      const doc = createDocument('Counted')
      for (let at = 1; at <= sankeys; at++) withSankeyOf(doc, Array.from({ length: bands }, (_, link): Link => [`s${at}-${link}`, `s${at}-${link + 1}`, 1]), `sk${at}`)
      let reads = 0
      const edges = new Proxy(doc.edges, {
        get(table, key, receiver) {
          reads++
          return Reflect.get(table, key, receiver)
        },
      })
      expect(sankeysMadeTrue({ nodes: doc.nodes, edges, sankeys: doc.sankeys }, 10).repairs).toEqual([])
      return reads
    }
    const connectors = 20_000
    expect(counted(200, 100)).toBeLessThanOrEqual(3 * connectors)
    expect(counted(200, 100)).toBe(counted(10, 2_000))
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
  it('is read as a property in model/sankey.ts and by the reader and the writer of a file alone: everything else asks there', () => {
    const reads = /(?<!SANKEY_LIMITS)\.sankeys\b|\[['"]sankeys['"]\]/
    const walked = ['src', 'server', 'cli', 'mcp', 'e2e'].flatMap(sourcesOf).filter((file) => !file.includes('/testing/'))
    expect(walked.length).toBeGreaterThan(1000)
    expect(walked.filter((file) => reads.test(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')))).toEqual(['src/model/sankey.ts', 'src/model/validate.ts'])
  })
})

describe('the bend of a band', () => {
  const FARTHEST = SANKEY_LIMITS.frameMost

  it('reaches as far as the longest frame, each way', () => {
    expect([FARTHEST, -FARTHEST, 40, -0.5, SANKEY_LIMITS.bowLeast, -SANKEY_LIMITS.bowLeast].map(isBandBow)).toEqual([true, true, true, true, true, true])
  })

  it.each<[string, unknown]>([
    ['nought', 0],
    ['nought below nought', -0],
    ['a number nearer nought than a hundredth', 0.0099],
    ['such a number below nought', -0.0099],
    ['the least number above nought', Number.MIN_VALUE],
    ['a number past the bound', FARTHEST + 0.01],
    ['a number past the bound the other way', -FARTHEST - 0.01],
    ['no number', Number.NaN],
    ['a number without end', Number.POSITIVE_INFINITY],
    ['a number without end the other way', Number.NEGATIVE_INFINITY],
    ['a text', '40'],
    ['a number of another kind', 40n],
    ['a list', [40]],
    ['nothing', null],
    ['left out', undefined],
  ])('%s is no bend', (_what, value) => {
    expect(isBandBow(value)).toBe(false)
  })

  it('a band that is made a plain connector says no bend, and keeps its amount', () => {
    const bent: EdgeItem = { ...band('sk1', ['Salary', 'Budget', 80]), back: true, bow: 40 }
    const { sankey: _sankey, ...plain } = band('sk1', ['Salary', 'Budget', 80])
    expect(asPlainConnector(bent)).toEqual(plain)
    expect(bent.bow).toBe(40)
  })

  it('the bands of a Sankey that is taken away say no bend', () => {
    const doc = budget()
    for (const edge of Object.values(doc.edges)) edge.bow = 40
    expect(Object.values(withoutSankeys(contentOf(doc), ['sk1']).edges).filter((edge) => 'bow' in edge)).toEqual([])
  })
})
