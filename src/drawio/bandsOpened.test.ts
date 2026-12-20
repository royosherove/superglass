import { describe, expect, it } from 'vitest'
import { sankeysOf } from '../model/sankey'
import { leftOutInAll, openedSays, sankeysAmong } from './index'
import type { DrawioRead } from './index'
import { DRAWIO_LIMITS } from './limits'
import { arrow, bar, box, cell, drawn, file, geometry, holdsOfEveryFixture, line, ONE_PAGE, opened, page, point, read, ribbon } from './testing/file'

/*
 * A page whose wide connectors are a Sankey opens as one. Every drawing here is made up: a canteen whose till takes
 * in two kinds of sales and pays three kinds of costs.
 */

/** The till of the canteen: a thin bar, 100 tall, whose left edge is at 300 and whose top is at 100. */
const TILL = bar('till', 'Till', 300, 100, 6, 100)

/** A band that comes into the till from a free end on the left, and one that leaves it for a free end on the right. */
const into = (id: string, label: string, y: number, width: number, style = ribbon(width)): string => line(id, 'target="till"', point('sourcePoint', 100, y), style, label)
const outOf = (id: string, label: string, y: number, width: number, style = ribbon(width)): string => line(id, 'source="till"', point('targetPoint', 500, y), style, label)

/** What the till takes in, the lower band first in the file, and what it pays. As much comes in as goes out: 100. */
const SALES = [into('c', 'Catering', 180, 40), into('l', 'Lunch', 130, 60)]
const COSTS = [outOf('p', 'Produce', 110, 45), outOf('w', 'Wages', 150, 35), outOf('g', 'Gas', 190, 20)]
const CANTEEN = drawn(TILL, ...SALES, ...COSTS)

/** The bands of a diagram as rows: from which bar, to which, and the amount. */
const bandsOf = ({ nodes, edges }: Awaited<ReturnType<typeof opened>>): unknown[] => {
  const named = new Map(nodes.map((node) => [node.id, node.label]))
  return edges.map((edge) => [named.get(edge.source.nodeId), named.get(edge.target.nodeId), edge.value, edge.sankey])
}

/** The sentence of a door that opened every page of a file. */
const says = (answer: DrawioRead, name = 'plan.drawio'): string => {
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  return openedSays(name, { inFile: answer.inFile, opened: answer.pages.length, notOpened: answer.notOpened, asSankey: sankeysAmong(answer.pages) }, leftOutInAll(answer.pages))
}

const AS_TODAY = 'Opened “plan.drawio” as a new diagram. Left out: 5 connectors that end on no shape. The draw.io file stays as it is.'

describe('a draw.io page whose wide connectors are a Sankey', () => {
  it('opens as one Sankey: a bar for the shape and one at each open end, named by the label of its band, each amount the width of its band', async () => {
    const canteen = await opened(CANTEEN)
    expect(canteen.sankey).toEqual({ bands: 5, barsMade: 5 })
    expect(canteen.counts).toEqual({ shapes: 6, connectors: 5, pages: 1 })
    expect(canteen.labels).toEqual(['Catering', 'Till', 'Lunch', 'Produce', 'Wages', 'Gas'])
    expect(bandsOf(canteen)).toEqual([
      ['Catering', 'Till', 40, 'sk1'],
      ['Lunch', 'Till', 60, 'sk1'],
      ['Till', 'Produce', 45, 'sk1'],
      ['Till', 'Wages', 35, 'sk1'],
      ['Till', 'Gas', 20, 'sk1'],
    ])
    expect(canteen.leftOut).toEqual([])
    expect(canteen.doc.layers.map(({ name }) => name)).toEqual(['Layer 1'])
  })

  it('makes it in the usual style, with no unit, in a frame that is the box of the drawing', async () => {
    const { doc } = await opened(CANTEEN)
    const [sankey] = sankeysOf(doc)
    expect(sankey).toMatchObject({ id: 'sk1', style: 'ribbons', theme: 'drawing' })
    expect(sankey.unit).toBeUndefined()
    // From the free ends on the left to those on the right, less and more half the thickness of a bar; from the top of the till to its foot.
    expect(sankey.at.x).toBeCloseTo(92, 0)
    expect(sankey.at.x + sankey.along).toBeCloseTo(508, 0)
    expect(sankey.at.z).toBeCloseTo(87.5, 0)
    expect(sankey.at.z + sankey.across).toBeCloseTo(200, 0)
  })

  it('stands the bars of a column in the order of the drawing, not in that of the file', async () => {
    const { nodes } = await opened(CANTEEN)
    const across = (label: string): number => nodes.find((node) => node.label === label)!.position.z
    expect(across('Lunch')).toBeLessThan(across('Catering'))
    expect(across('Produce')).toBeLessThan(across('Wages'))
    expect(across('Wages')).toBeLessThan(across('Gas'))
  })

  it('fills the bar at an open end with the colour of the body of its band: of a filled one its fill, of a wide line its colour', async () => {
    const plain = (width: number): string => `strokeWidth=${width};strokeColor=#aa5500;endArrow=none`
    const { nodes } = await opened(drawn(TILL, into('c', 'Catering', 180, 40), into('l', 'Lunch', 130, 60, plain(60)), ...COSTS))
    const fill = (label: string): string => nodes.find((node) => node.label === label)!.style.fill
    expect(fill('Catering')).toBe('#cfe8d8')
    expect(fill('Lunch')).toBe('#aa5500')
    expect(fill('Till')).toBe('#1f2933')
  })

  it('fills a bar of the file whose fill is said as the colour of its line in that colour, and where it names no line as a bar that says no fill at all', async () => {
    const till = (style: string): string => cell(`id="till" value="Till" style="${style}" vertex="1" parent="1"`, geometry(300, 100, 6, 100))
    const fillOf = async (style: string): Promise<string> => (await opened(drawn(till(style), ...SALES, ...COSTS))).nodes.find((node) => node.label === 'Till')!.style.fill
    expect(await fillOf('fillColor=strokeColor;strokeColor=#aa5500')).toBe('#aa5500')
    expect(await fillOf('fillColor=strokeColor')).toBe(await fillOf('rounded=0'))
  })

  it('leaves a bar that has no name in the file without one, and keeps two bars of one name two', async () => {
    const nameless = bar('till', '', 300, 100, 6, 100)
    const twice = await opened(drawn(nameless, into('c', 'Sundry', 180, 40), into('l', 'Lunch', 130, 60), outOf('p', 'Sundry', 110, 45), outOf('w', 'Wages', 150, 35), outOf('g', 'Gas', 190, 20)))
    expect(twice.labels).toEqual(['Sundry', '', 'Lunch', 'Sundry', 'Wages', 'Gas'])
    expect(bandsOf(twice).map((row) => (row as unknown[]).slice(0, 3))).toEqual([
      ['Sundry', '', 40],
      ['Lunch', '', 60],
      ['', 'Sundry', 45],
      ['', 'Wages', 35],
      ['', 'Gas', 20],
    ])
  })

  /** A quarry whose stone goes through a mill to a yard and a tip: wide lines between four boxes, 50 in and 50 out at the mill. `label`: that of the band to the yard. */
  const works = (label = ''): string => {
    const wide = (width: number): string => `strokeWidth=${width};endArrow=none`
    return drawn(box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), box('d', 'Tip', 480, 120), arrow('e1', 'a', 'b', wide(50)), arrow('e2', 'b', 'c', wide(30), label), arrow('e3', 'b', 'd', wide(20)))
  }

  it('opens bands that join shapes at both ends with no bar made, and keeps the names of the shapes', async () => {
    const plain = await opened(works())
    expect(plain.sankey).toEqual({ bands: 3, barsMade: 0 })
    expect(plain.labels).toEqual(['Quarry', 'Mill', 'Yard', 'Tip'])
  })

  it('counts the label of a band that joins two shapes as not read: a Sankey shows the names of its bars, and such a label names none', async () => {
    const [plain, labelled] = [await opened(works()), await opened(works('Haulage'))]
    expect(labelled.sankey).toEqual({ bands: 3, barsMade: 0 })
    expect(labelled.count('notRead')).toBe(plain.count('notRead') + 1)
    expect(labelled.edges.map((edge) => edge.label)).toEqual(['', '', ''])
  })

  it('makes a name of the plain words of a label that is written as markup', async () => {
    const [less, more] = [String.fromCodePoint(60), String.fromCodePoint(62)].map((mark) => (mark === '<' ? '&lt;' : '&gt;'))
    const marked = `${less}b${more}Lunch${less}/b${more}${less}img src=x${more}`
    const { labels } = await opened(drawn(TILL, into('c', 'Catering', 180, 40), into('l', marked, 130, 60, `${ribbon(60)};html=1`), ...COSTS))
    expect(labels[2]).toBe('Lunch')
  })

  it('counts each layer after the first as merged: a Sankey stands on one', async () => {
    const upper = cell('id="2" value="Notes" parent="0"')
    const canteen = await opened(file(page(upper, TILL, ...SALES, ...COSTS)))
    expect(canteen.sankey).toEqual({ bands: 5, barsMade: 5 })
    expect(canteen.leftOut).toEqual([{ kind: 'merged', count: 1 }])
  })
})

describe('what a door says of a page that opened as a Sankey of its wide connectors', () => {
  it('says the bands, the bars made at open ends, and that the amounts are widths', async () => {
    expect(says(await read(CANTEEN))).toBe(
      'Opened “plan.drawio” as a new diagram. Opened page 1 as a Sankey: 5 bands, 5 bars made at open ends. Its amounts are the widths as drawn, not figures from a table. The draw.io file stays as it is.',
    )
  })

  it('says several such pages in one sentence, with their bands and bars together', () => {
    const three = openedSays('plan.drawio', { inFile: 4, opened: 4, notOpened: [], asSankey: [{ number: 2, bands: 4, barsMade: 1 }, { number: 4, bands: 8, barsMade: 8 }] }, [])
    expect(three).toBe(
      'Opened the 4 pages of “plan.drawio” as tabs. Opened pages 2 and 4 as Sankeys: 12 bands, 9 bars made at open ends in all. Their amounts are the widths as drawn, not figures from a table. The draw.io file stays as it is.',
    )
  })

  it('says one bar as one, and no bar not at all', () => {
    const one = openedSays('plan.drawio', { ...ONE_PAGE, asSankey: [{ number: 1, bands: 3, barsMade: 1 }] }, [])
    expect(one).toContain('Opened page 1 as a Sankey: 3 bands, 1 bar made at an open end. Its amounts')
    const none = openedSays('plan.drawio', { ...ONE_PAGE, asSankey: [{ number: 1, bands: 3, barsMade: 0 }] }, [])
    expect(none).toContain('Opened page 1 as a Sankey: 3 bands. Its amounts')
  })

  it('says a page that is a Sankey by its table before one that is a Sankey by its wide connectors', () => {
    const both = openedSays('plan.drawio', { inFile: 2, opened: 2, notOpened: [], asSankey: [{ number: 1, bands: 3, barsMade: 2 }, { number: 2, bands: 7 }] }, [])
    expect(both).toContain('as tabs. Page 2 is a Sankey from the table in the file: 7 bands. Opened page 1 as a Sankey: 3 bands, 2 bars made at open ends. Its amounts')
  })
})

describe('a draw.io page whose wide connectors are not surely a Sankey opens as any other page', () => {
  /** The canteen with one of its bands, or its cells, written another way: it is drawn as today, its bands with a free end left out. */
  const asToday = async (...cells: string[]) => {
    const answer = await read(drawn(...cells))
    const canteen = await opened(drawn(...cells))
    return { sankey: canteen.sankey, sankeys: sankeysOf(canteen.doc).length, shapes: canteen.counts.shapes, connectors: canteen.counts.connectors, says: says(answer) }
  }
  const NOT_ONE = { sankey: undefined, sankeys: 0, shapes: 1, connectors: 0, says: AS_TODAY }

  it('where a band wears an arrowhead, at its end or at its start', async () => {
    expect(await asToday(TILL, ...SALES, ...COSTS.slice(1), outOf('p', 'Produce', 110, 45, ribbon(45).replace('endArrow=none', 'endArrow=classic')))).toEqual(NOT_ONE)
    expect(await asToday(TILL, ...SALES, ...COSTS.slice(1), outOf('p', 'Produce', 110, 45, `${ribbon(45)};startArrow=block`))).toEqual(NOT_ONE)
  })

  it('where a band runs from a shape back to itself', async () => {
    const loop = arrow('o', 'till', 'till', ribbon(10))
    expect(await asToday(TILL, ...SALES, ...COSTS, loop)).toEqual({ ...NOT_ONE, connectors: 1 })
  })

  it('where a shape of the page is no end of a band', async () => {
    const title = box('t', 'Canteen, spring term', 100, 0)
    expect(await asToday(TILL, title, ...SALES, ...COSTS)).toEqual({ ...NOT_ONE, shapes: 2 })
  })

  it('where a connector of the page is no band', async () => {
    const other = bar('safe', 'Safe', 300, 260, 6, 20)
    const thin = arrow('t', 'till', 'safe', 'endArrow=none')
    const toSafe = line('s', 'target="safe"', point('sourcePoint', 100, 270), ribbon(20), 'Float')
    const fromSafe = line('b', 'source="safe"', point('targetPoint', 500, 270), ribbon(20), 'Bank')
    expect(await asToday(TILL, other, ...SALES, ...COSTS, toSafe, fromSafe, thin)).toMatchObject({ sankey: undefined, sankeys: 0, shapes: 2, connectors: 1 })
  })

  it('where a band says no width, a width of nought, one that is no number, or one wider than a line is kept', async () => {
    for (const said of ['', ';strokeWidth=0', ';strokeWidth=wide', ';strokeWidth=1e400', ';strokeWidth=101']) {
      expect(await asToday(TILL, ...SALES, ...COSTS.slice(1), outOf('p', 'Produce', 110, 45, `${ribbon()}${said}`)), said).toEqual(NOT_ONE)
    }
  })

  it('where a band has both ends free', async () => {
    const adrift = line('a', '', point('sourcePoint', 100, 300) + point('targetPoint', 500, 300), ribbon(30), 'Adrift')
    expect(await asToday(TILL, ...SALES, ...COSTS, adrift)).toEqual({ ...NOT_ONE, says: AS_TODAY.replace('5 connectors', '6 connectors') })
  })

  it('where the till takes in a fifth more than it pays out, by more than a hand draws amiss, and says that this is why', async () => {
    const why = ' Page 1 opened as shapes and connectors, not as a Sankey: its wide connectors do not balance at a shape, which gives out more or less than it takes in.'
    expect(await asToday(TILL, ...SALES, ...COSTS.slice(0, 2))).toEqual({ ...NOT_ONE, says: AS_TODAY.replace('5 connectors', '4 connectors').replace(' Left out', `${why} Left out`) })
  })

  it('where the till takes in nearly twice what it pays out, and says nothing of a Sankey', async () => {
    expect(await asToday(TILL, ...SALES, ...COSTS.slice(1))).toEqual({ ...NOT_ONE, says: AS_TODAY.replace('5 connectors', '4 connectors') })
  })

  it('where a layer of the page is hidden', async () => {
    const hidden = cell('id="2" value="Notes" parent="0" visible="0"')
    const answer = await opened(file(page(hidden, TILL, ...SALES, ...COSTS)))
    expect(answer.sankey).toBeUndefined()
    expect(sankeysOf(answer.doc).length).toBe(0)
  })

  it('where two bands join the same two bars the same way, which a Sankey holds as one', async () => {
    const wide = (width: number): string => `strokeWidth=${width};endArrow=none`
    const twice = await opened(drawn(box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), arrow('e1', 'a', 'b', wide(30)), arrow('e2', 'a', 'b', wide(20)), arrow('e3', 'b', 'c', wide(50))))
    expect(twice.sankey).toBeUndefined()
    expect(twice.counts).toMatchObject({ shapes: 3, connectors: 3 })
  })

  it('where its bars are more than the pages of a file may hold', async () => {
    const most = DRAWIO_LIMITS.ofEach
    const tall = bar('till', 'Till', 300, 0, 6, most)
    const many = Array.from({ length: most / 2 }, (_, at) => [into(`i${at}`, `Sale ${at}`, at * 2, at % 2 === 0 ? 5 : 7), outOf(`o${at}`, `Cost ${at}`, at * 2, at % 2 === 0 ? 5 : 7)]).flat()
    const answer = await opened(drawn(tall, ...many))
    expect(answer.sankey).toBeUndefined()
    expect(answer.counts).toMatchObject({ shapes: 1, connectors: 0 })
  })
})

describe('what a Sankey of a draw.io page holds', () => {
  it('holds amounts that are whole widths over nought and up to the widest line, and as many bars and bands as it says', async () => {
    const most = DRAWIO_LIMITS.ofEach
    const some = (most - 2) / 2
    const tall = bar('till', 'Till', 300, 0, 6, some * 6)
    const many = Array.from({ length: some }, (_, at) => [into(`i${at}`, `Sale ${at}`, at * 6, at % 2 === 0 ? 5 : 7), outOf(`o${at}`, `Cost ${at}`, at * 6, at % 2 === 0 ? 5 : 7)]).flat()
    const answer = await opened(drawn(tall, ...many))
    expect(answer.sankey).toEqual({ bands: most - 2, barsMade: most - 2 })
    expect(answer.nodes.length).toBe(most - 1)
    expect(answer.edges.every((edge) => edge.value === 5 || edge.value === 7)).toBe(true)
  })
})

holdsOfEveryFixture(15)
