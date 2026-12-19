import { describe, expect, it } from 'vitest'
import { weightedCrossings } from '../geometry/sankeyOrder'
import { createDocument, createNode } from './defaults'
import { SANKEY_LIMITS, bandsOf, barsOf, sankeysOf } from './sankey'
import { sankeyMade, sankeyMerged, withSankeyParts } from './sankeyMade'
import type { SankeyMadeRead, SankeyParts } from './sankeyMade'
import { SANKEY_HUES, nextHue } from './sankeyStyle'
import type { SankeyTableRow } from './sankeyTable'
import { BUDGET, budget, sankeyRecord, withSankeyOf } from './testing/sankeys'
import type { Link } from './testing/sankeys'
import type { ArchDocument, NodeItem } from './types'

const AT = { x: 100, z: 50 }

const rowsOf = (links: readonly Link[]): SankeyTableRow[] => links.map(([from, to, value]) => ({ from, to, value }))

/** A dealer of ids that counts: n1, n2 … and e1, e2 …, each from one. */
function counting(): (prefix: 'n' | 'e') => string {
  const dealt = { n: 0, e: 0 }
  return (prefix) => `${prefix}${++dealt[prefix]}`
}

const made = (links: readonly Link[], doc: ArchDocument = createDocument()): SankeyMadeRead => sankeyMade(doc, { rows: rowsOf(links), layer: doc.layers[0].id, at: AT, newId: counting() })

const merged = (doc: ArchDocument, sankey: string, links: readonly Link[]): SankeyMadeRead => sankeyMerged(doc, sankey, { rows: rowsOf(links), layer: doc.layers[0].id, newId: counting() })

function partsOf(read: SankeyMadeRead): SankeyParts {
  if (!read.ok) throw new Error(`refused: ${read.why}`)
  return read
}

const names = (bars: readonly NodeItem[]) => bars.map((bar) => bar.label)

/** The names of the bars of each column from the top, as the bars stand. */
function columnsStanding(bars: readonly NodeItem[]): string[][] {
  const columns = new Map<number, NodeItem[]>()
  for (const bar of bars) columns.set(bar.position.x, [...(columns.get(bar.position.x) ?? []), bar])
  return [...columns.entries()].sort(([a], [b]) => a - b).map(([, column]) => names(column.sort((a, b) => a.position.z - b.position.z)))
}

/** A row from one hub to each of so many bars. */
const fan = (count: number): Link[] => Array.from({ length: count }, (_, i): Link => ['Hub', `Bar ${i}`, i + 1])

describe('a Sankey made from rows', () => {
  const parts = partsOf(made(BUDGET))

  it('the eight rows of the budget give nine bars in three columns, eight bands and a record', () => {
    expect(names(parts.bars)).toEqual(['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending'])
    expect(columnsStanding(parts.bars).map((column) => column.length)).toEqual([2, 1, 6])
    expect(parts.bands.map((band) => [band.source.nodeId, band.target.nodeId, band.value, band.sankey])).toEqual([
      ['n1', 'n2', 80, 'sk1'],
      ['n3', 'n2', 20, 'sk1'],
      ...[30, 10, 15, 25, 15, 5].map((amount, i) => ['n2', `n${i + 4}`, amount, 'sk1']),
    ])
    expect(parts.changed).toEqual([])
  })

  it('the record says the frame of its columns and of its fullest column, and the usual look', () => {
    expect(parts.sankey).toEqual({ id: 'sk1', at: AT, along: 660, across: 336, style: 'ribbons', theme: 'drawing', fall: 70 })
    expect(partsOf(made([['A', 'B', 1]])).sankey).toMatchObject({ along: 440, across: 240 })
    expect(partsOf(made(fan(30))).sankey).toMatchObject({ along: 440, across: 900 })
  })

  it('a bar is a box with its name on the layer in use, where the layout places it from the corner of the frame', () => {
    const doc = createDocument()
    const [salary, hub, , rent] = partsOf(made(BUDGET, doc)).bars
    expect(salary).toMatchObject({ id: 'n1', kind: 'box', layerId: doc.layers[0].id, label: 'Salary' })
    expect(salary.position.x).toBeCloseTo(AT.x + 8, 10)
    expect(hub.position.x).toBeCloseTo(AT.x + 330, 10)
    expect(hub.position.z).toBeCloseTo(AT.z + 168, 10)
    expect(rent.position.x).toBeCloseTo(AT.x + 660 - 8, 10)
  })

  it('the same rows twice give the same drawing', () => {
    const doc = createDocument()
    expect(made(BUDGET, doc)).toEqual(made(BUDGET, doc))
  })

  it('the bars stand in an order that the search found: two bands that cross in the order made do not cross as they stand', () => {
    const links: Link[] = [['A', 'Y', 0], ['A', 'X', 10], ['B', 'Y', 10]]
    const crossing = { from: 'A', to: 'X', value: 10 }
    const other = { from: 'B', to: 'Y', value: 10 }
    expect(weightedCrossings([['A', 'B'], ['Y', 'X']], [crossing, other])).toBe(100)
    expect(weightedCrossings(columnsStanding(partsOf(made(links)).bars), [crossing, other])).toBe(0)
  })

  it('each bar wears the first hue that no bar wears: ten bars wear the nine hues and the first again', () => {
    expect(partsOf(made(fan(9))).bars.map((bar) => bar.style.fill)).toEqual([...SANKEY_HUES, SANKEY_HUES[0]])
  })

  it('says its unit where it is told one', () => {
    const doc = createDocument()
    const read = sankeyMade(doc, { rows: rowsOf(BUDGET), layer: doc.layers[0].id, at: AT, unit: 'TWh', newId: counting() })
    expect(partsOf(read).sankey.unit).toBe('TWh')
  })

  it('a new bar has the text size of a new shape of the drawing', () => {
    const doc = createDocument()
    const ask = { rows: rowsOf(BUDGET), layer: doc.layers[0].id, at: AT }
    const drawing = { shapeFontSize: 28 }
    const sized = partsOf(sankeyMade(doc, { ...ask, newId: counting(), drawing })).bars[0].style.fontSize
    expect(sized).toBe(createNode({ kind: 'box', layerId: doc.layers[0].id, drawing }).style.fontSize)
    expect(sized).not.toBe(partsOf(sankeyMade(doc, { ...ask, newId: counting() })).bars[0].style.fontSize)
  })

  it('a name is cleaned and cut as a label is, and two names that differ in capitals or blanks are one bar', () => {
    const bell = String.fromCharCode(7)
    const noWidth = String.fromCharCode(0xfeff)
    const long = 'n'.repeat(10_001)
    const read = partsOf(made([[`  Sal${bell}ary${noWidth} `, 'Budget', 80], ['salary', long, 5], ['SALARY', 'budget', 70]]))
    expect(names(read.bars)).toEqual(['Salary', 'Budget', 'n'.repeat(10_000)])
    expect(read.bands.map((band) => band.value)).toEqual([70, 5])
  })

  it('two rows of one pair: the later amount stands', () => {
    expect(partsOf(made([['A', 'B', 1], ['A', 'B', 2], ['B', 'A', 3]])).bands.map((band) => band.value)).toEqual([2, 3])
  })

  it('a name that is a key of every object is a name like any other', () => {
    const proto = ['__', 'proto', '__'].join('')
    const read = partsOf(made([[proto, 'constructor', 4], ['constructor', 'toString', 4]]))
    expect(names(read.bars)).toEqual([proto, 'constructor', 'toString'])
    expect(read.bands).toHaveLength(2)
  })

  it('takes the first id that the diagram holds nothing under', () => {
    const doc = budget()
    expect(partsOf(made(BUDGET, doc)).sankey.id).toBe('sk2')
    expect(partsOf(made(BUDGET, { ...doc, sankeys: { ...doc.sankeys, sk2: null } as unknown as ArchDocument['sankeys'] })).sankey.id).toBe('sk3')
  })
})

describe('rows that make no Sankey', () => {
  it('2,001 rows are refused, 2,000 are taken', () => {
    expect(made(fan(SANKEY_LIMITS.bands + 1))).toEqual({ ok: false, why: 'rows' })
    expect(partsOf(made(fan(SANKEY_LIMITS.bands))).bands).toHaveLength(SANKEY_LIMITS.bands)
  })

  it('2,000 rows that share no bar give 4,000 bars in two columns', () => {
    const apart = Array.from({ length: SANKEY_LIMITS.bands }, (_, i): Link => [`From ${i}`, `To ${i}`, 1])
    const read = partsOf(made(apart))
    expect(read.bars).toHaveLength(2 * SANKEY_LIMITS.bands)
    expect(new Set(read.bars.map((bar) => bar.position.x)).size).toBe(2)
  })

  it('no row is too few', () => {
    expect(made([])).toEqual({ ok: false, why: 'few' })
  })

  it.each<[string, Link, string]>([
    ['leaves a name empty', ['', 'B', 1], 'name'],
    ['has only blanks as a name', ['A', ' \t ', 1], 'name'],
    ['goes from a bar to itself', ['A', ' a', 1], 'itself'],
    ['says an amount that is no number', ['A', 'B', Number.NaN], 'number'],
    ['says a text as its amount', ['A', 'B', 'ten' as unknown as number], 'number'],
    ['says an amount below nought', ['A', 'B', -1], 'below'],
    ['says an amount past the largest', ['A', 'B', SANKEY_LIMITS.amount * 10], 'large'],
  ])('a row that %s is named by its number, and nothing is made', (_, link, fault) => {
    expect(made([['A', 'B', 1], link])).toEqual({ ok: false, why: 'row', row: 2, fault })
  })

  it('a refusal asks for no id', () => {
    let asked = 0
    const doc = createDocument()
    const read = sankeyMade(doc, { rows: rowsOf([['A', 'B', 1], ['C', 'C', 1]]), layer: doc.layers[0].id, at: AT, newId: (prefix) => `${prefix}${++asked}` })
    expect(read.ok).toBe(false)
    expect(asked).toBe(0)
  })

  it('a diagram that holds as many Sankeys as it may takes no more', () => {
    const doc = createDocument()
    const sankeys = Object.fromEntries(Array.from({ length: SANKEY_LIMITS.sankeys }, (_, i) => [`sk${i + 1}`, sankeyRecord(`sk${i + 1}`)]))
    expect(made(BUDGET, { ...doc, sankeys })).toEqual({ ok: false, why: 'full' })
  })

  it('a corner or a unit past its bound makes no record', () => {
    const doc = createDocument()
    const ask = { rows: rowsOf(BUDGET), layer: doc.layers[0].id, newId: counting() }
    expect(sankeyMade(doc, { ...ask, at: { x: SANKEY_LIMITS.at + 1, z: 0 } })).toEqual({ ok: false, why: 'record' })
    expect(sankeyMade(doc, { ...ask, at: AT, unit: 'u'.repeat(SANKEY_LIMITS.unit + 1) })).toEqual({ ok: false, why: 'record' })
  })
})

describe('rows laid onto a Sankey that is there', () => {
  it('a pair that is there gets the amount, and nothing else changes', () => {
    const doc = budget()
    const read = partsOf(merged(doc, 'sk1', [['Budget', 'rent', 45], ['Salary', 'Budget', 80]]))
    expect(read.bars).toEqual([])
    expect(read.bands).toEqual([])
    expect(read.changed).toEqual([{ ...doc.edges['e-Budget-Rent'], value: 45 }])
    expect(read.sankey).toBe(doc.sankeys?.sk1)
  })

  it('an end that is the id of a bar is that bar, and a new bar of that name where the rows go by name', () => {
    // The bars of the budget have ids that no bar is named by.
    const doc = budget()
    for (const bar of ['Budget', 'Rent']) doc.nodes[bar] = { ...doc.nodes[bar], label: `The ${bar.toLowerCase()}` }
    const rows = rowsOf([['Budget', 'Rent', 45]])
    const ask = { rows, layer: doc.layers[0].id, newId: counting() }
    const byId = partsOf(sankeyMerged(doc, 'sk1', ask))
    expect(byId.bars).toEqual([])
    expect(byId.changed).toEqual([{ ...doc.edges['e-Budget-Rent'], value: 45 }])
    const byName = partsOf(sankeyMerged(doc, 'sk1', { ...ask, byName: true }))
    expect(names(byName.bars)).toEqual(['Budget', 'Rent'])
    expect(byName.bands).toMatchObject([{ source: { nodeId: byName.bars[0].id }, target: { nodeId: byName.bars[1].id }, value: 45 }])
    expect(byName.changed).toEqual([])
  })

  it('a new pair adds a band between the bars that are there', () => {
    const read = partsOf(merged(budget(), 'sk1', [['Salary', 'Savings', 7]]))
    expect(read.bars).toEqual([])
    expect(read.bands).toMatchObject([{ id: 'e1', source: { nodeId: 'Salary' }, target: { nodeId: 'Savings' }, value: 7, sankey: 'sk1' }])
    expect(read.changed).toEqual([])
  })

  it('a new name adds a bar: a box on the layer, in the first hue, at the foot of its column', () => {
    const doc = budget()
    const read = partsOf(merged(doc, 'sk1', [['Budget', 'Tax', 12]]))
    expect(read.bars).toMatchObject([{ id: 'n1', kind: 'box', label: 'Tax', layerId: doc.layers[0].id, style: { fill: SANKEY_HUES[0] } }])
    expect(read.bars[0].position.x).toBeCloseTo(600 - 8, 10)
    expect(read.bars[0].position.z).toBeGreaterThan(300)
    expect(read.bands).toMatchObject([{ source: { nodeId: 'Budget' }, target: { nodeId: 'n1' }, value: 12 }])
  })

  it('many new bars wear what the dealer deals one by one over the fills that the bars wear', () => {
    const doc = budget()
    const wears = (bar: string, fill: string) => {
      doc.nodes[bar].style.fill = fill
    }
    wears('Salary', SANKEY_HUES[0])
    wears('Other', SANKEY_HUES[0])
    wears('Rent', SANKEY_HUES[0].toUpperCase())
    wears('Budget', SANKEY_HUES[3])
    const worn = barsOf(doc, 'sk1').map((bar) => bar.style.fill)
    const read = partsOf(merged(doc, 'sk1', Array.from({ length: 40 }, (_, i): Link => ['Budget', `New ${i}`, 1])))
    const oneByOne = read.bars.map(() => {
      const hue = nextHue(worn)
      worn.push(hue)
      return hue
    })
    expect(read.bars.map((bar) => bar.style.fill)).toEqual(oneByOne)
    expect(new Set(oneByOne).size).toBe(SANKEY_HUES.length)
  })

  it('nothing is removed: the diagram with the parts laid holds every bar and every band that it held', () => {
    const doc = budget()
    const laid = withSankeyParts(doc, partsOf(merged(doc, 'sk1', [['Budget', 'Tax', 12], ['Budget', 'Rent', 1]])))
    expect(names(barsOf(laid, 'sk1'))).toEqual([...names(barsOf(doc, 'sk1')), 'Tax'])
    expect(bandsOf(laid, 'sk1').map((band) => band.value)).toEqual([80, 20, 1, 10, 15, 25, 15, 5, 12])
    expect(bandsOf(doc, 'sk1').map((band) => band.value)).toEqual([80, 20, 30, 10, 15, 25, 15, 5])
  })

  describe('with a second Sankey that has a bar of the same name', () => {
    const two = (): ArchDocument => {
      const doc = budget()
      doc.nodes.Rent2 = createNode({ id: 'Rent2', layerId: doc.layers[0].id, label: 'Rent' })
      return withSankeyOf(doc, [['Tax', 'Office', 5], ['Office', 'Rent2', 3]], 'sk2')
    }

    it('a name of two Sankeys’ bars is looked up among its own bars first', () => {
      expect(partsOf(merged(two(), 'sk2', [['Tax', 'Rent', 9]])).bands).toMatchObject([{ source: { nodeId: 'Tax' }, target: { nodeId: 'Rent2' } }])
      expect(partsOf(merged(two(), 'sk1', [['Salary', 'Rent', 9]])).bands).toMatchObject([{ target: { nodeId: 'Rent' } }])
    })

    it('a bar of another Sankey is never taken: its name makes a new bar', () => {
      const read = partsOf(merged(two(), 'sk2', [['Tax', 'Food', 1]]))
      expect(read.bars).toMatchObject([{ id: 'n1', label: 'Food' }])
      expect(read.bands).toMatchObject([{ target: { nodeId: 'n1' } }])
    })

    it('the id of one of its bars is looked up before a name', () => {
      const read = partsOf(merged(two(), 'sk2', [['Rent2', 'Tax', 4]]))
      expect(read.bars).toEqual([])
      expect(read.bands).toMatchObject([{ source: { nodeId: 'Rent2' }, target: { nodeId: 'Tax' } }])
      expect(merged(two(), 'sk2', [['Rent2', 'rent', 4]])).toEqual({ ok: false, why: 'row', row: 1, fault: 'itself' })
      // The bar Office wears the id of the bar Tax as its name: "Tax" is the bar Tax all the same.
      const worn = two()
      worn.nodes.Tax.label = 'Levy'
      worn.nodes.Office.label = 'Tax'
      expect(partsOf(merged(worn, 'sk2', [['Tax', 'Rent2', 4]])).bands).toMatchObject([{ source: { nodeId: 'Tax' }, target: { nodeId: 'Rent2' } }])
    })
  })

  it('finds the Sankey by its id, by one of its bars and by one of its bands, and refuses where there is none', () => {
    const doc = budget()
    for (const id of ['sk1', 'Rent', 'e-Budget-Rent']) expect(partsOf(merged(doc, id, [['Budget', 'Rent', 1]])).sankey.id).toBe('sk1')
    expect(merged(doc, 'sk9', [['Budget', 'Rent', 1]])).toEqual({ ok: false, why: 'none' })
  })

  it('more bands than a Sankey holds are refused; an amount for a pair of a full Sankey is taken', () => {
    const full = withSankeyOf(createDocument(), fan(SANKEY_LIMITS.bands))
    expect(merged(full, 'sk1', [['Bar 0', 'Bar 1', 1]])).toEqual({ ok: false, why: 'rows' })
    expect(partsOf(merged(full, 'sk1', [['Hub', 'Bar 0', 7]])).changed).toHaveLength(1)
  })
})

describe('the parts laid into a diagram', () => {
  it('give a diagram of its own that holds the Sankey; the one handed in is not changed', () => {
    const doc = createDocument()
    const laid = withSankeyParts(doc, partsOf(made(BUDGET, doc)))
    expect(sankeysOf(doc)).toEqual([])
    expect(sankeysOf(laid).map((sankey) => sankey.id)).toEqual(['sk1'])
    expect(barsOf(laid, 'sk1')).toHaveLength(9)
    expect(bandsOf(laid, 'sk1')).toHaveLength(8)
  })
})

describe('the id of a Sankey made of rows', () => {
  it('is the first of sk1, sk2 and so on that no Sankey and no shape of the diagram bears', () => {
    const doc = budget()
    doc.nodes.sk2 = createNode({ id: 'sk2', layerId: doc.layers[0].id, x: 0, z: 900, label: 'A shape' })
    expect(partsOf(made([['Ore', 'Mill', 3]], doc)).sankey.id).toBe('sk3')
  })

  it('is not an id that the caller says is taken', () => {
    const doc = createDocument()
    const read = sankeyMade(doc, { rows: rowsOf([['Ore', 'Mill', 3]]), layer: doc.layers[0].id, at: AT, newId: counting(), taken: (id) => id === 'sk1' || id === 'sk2' })
    expect(partsOf(read).sankey.id).toBe('sk3')
  })
})
