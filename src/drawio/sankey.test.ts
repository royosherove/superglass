import { describe, expect, it } from 'vitest'
import { XmlWalk } from '../solid/model/xml'
import { connectorsOf } from './connectors'
import type { Connector, Connectors, End, FreeConnector } from './connectors'
import { DRAWIO_LIMITS } from './limits'
import { Reading } from './read'
import type { Cell } from './read'
import { sankeyOf } from './sankey'
import type { PageTold } from './sankey'
import { shapesOf } from './shapes'
import type { Shape } from './shapes'
import { styleOf } from './style'
import { arrow, box, bytesOf, cell, drawn, geometry, mermaidPicture } from './testing/file'

interface Page {
  connectors: Connectors
  shapes: Shape[]
}

/** What the reader hands on of a file of one page: its connectors and its shapes. */
function handedOn(fixture: string): Page {
  const pages: Page[] = []
  const reading: Reading = new Reading(() => {
    const placed = shapesOf(reading)
    pages.push({ connectors: connectorsOf(reading, placed), shapes: placed.shapes })
  })
  const walk = new XmlWalk(reading, { valueBytes: Math.max(DRAWIO_LIMITS.labelBytes, DRAWIO_LIMITS.styleBytes), numbered: true })
  expect(walk.take(bytesOf(fixture)) && walk.whole()).toBe(true)
  reading.fileEnds()
  expect(pages.length).toBe(1)
  return pages[0]
}

/** What a drawing of one page is told as, with the Mermaid texts that its cells carry. */
function told(fixture: string, tables: string[] = []): PageTold {
  const { connectors, shapes } = handedOn(fixture)
  return sankeyOf(connectors, shapes, tables)
}

/** An end as a row says it: the label of its shape, or its point. */
const said = (end: End): unknown => ('shape' in end ? end.shape.cell.value : [end.at.x, end.at.z])

/** The bands of an answer as rows say them: the label, where it comes from, where it goes, and its width. */
const bandsOf = (answer: PageTold): unknown[] => (answer.sankey === 'bands' ? answer.bands.map(({ connector, source, target, width }) => [connector.label, said(source), said(target), width]) : [])

const NO: PageTold = { sankey: 'no' }

/** A point of a geometry that is an end of its connector. */
const point = (as: 'sourcePoint' | 'targetPoint', x: number, y: number): string => `<mxPoint x="${x}" y="${y}" as="${as}"/>`

/** A connector that is tied as its attributes say, with the points of its free ends. */
const line = (id: string, ties: string, points: string, style: string, label = ''): string =>
  cell(`id="${id}" value="${label}" style="${style}" edge="1" parent="1" ${ties}`, `<mxGeometry relative="1" as="geometry">${points}</mxGeometry>`)

/** A connector with two free ends, from one point to another. */
const loose = (id: string, from: [number, number], to: [number, number], style: string, label = ''): string =>
  line(id, '', point('sourcePoint', ...from) + point('targetPoint', ...to), style, label)

/** A thin dark bar. */
const bar = (id: string, label: string, x: number, y: number, width: number, height: number): string =>
  cell(`id="${id}" value="${label}" style="fillColor=#1f2933;strokeColor=none" vertex="1" parent="1"`, geometry(x, y, width, height))

/** The style of a connector that is drawn as a body in its fill, of a width where one is said. */
const ribbon = (width?: number): string => `shape=filledEdge;fillColor=#cfe8d8;strokeColor=#3f7f5a;endArrow=none;edgeStyle=entityRelationEdgeStyle${width === undefined ? '' : `;strokeWidth=${width}`}`

/** The style of a plain connector of a width. */
const wide = (width: number): string => `strokeWidth=${width};curved=1;endArrow=none;opacity=40`

/** Four boxes that stand in a row: a, b, c and d. */
const FOUR = [box('a', 'Intake', 0, 0), box('b', 'Sorting', 240, 0), box('c', 'Packing', 480, 0), box('d', 'Returns', 480, 120)]

describe('a draw.io page that is a Sankey by its bands', () => {
  it('tells a bar with filled connectors whose outer ends lie free, and is sure where as much comes into the bar as goes out', () => {
    const bakery = drawn(
      bar('till', 'Till', 300, 100, 6, 90),
      line('m', 'target="till"', point('sourcePoint', 100, 115), ribbon(30), 'Market stall'),
      line('w', 'target="till"', point('sourcePoint', 100, 160), ribbon(60), 'Wholesale'),
      line('f', 'source="till"', point('targetPoint', 500, 120), ribbon(40), 'Flour'),
      line('g', 'source="till"', point('targetPoint', 500, 160), ribbon(35), 'Wages'),
      line('r', 'source="till"', point('targetPoint', 500, 185), ribbon(15), 'Rent'),
    )
    const answer = told(bakery)
    expect(answer).toMatchObject({ sankey: 'bands', sure: true })
    expect(bandsOf(answer)).toEqual([
      ['Market stall', [100, 115], 'Till', 30],
      ['Wholesale', [100, 160], 'Till', 60],
      ['Flour', 'Till', [500, 120], 40],
      ['Wages', 'Till', [500, 160], 35],
      ['Rent', 'Till', [500, 185], 15],
    ])
  })

  it('tells plain connectors that are 5 or more wide between shapes, in the order of the file', () => {
    const power = drawn(
      box('s', 'Solar', 0, 0),
      box('w', 'Wind', 0, 120),
      box('g', 'Grid', 240, 60),
      box('h', 'Homes', 480, 0),
      box('k', 'Works', 480, 120),
      arrow('e1', 's', 'g', wide(30)),
      arrow('e2', 'w', 'g', wide(50)),
      arrow('e3', 'g', 'h', wide(45), 'Evening'),
      arrow('e4', 'g', 'k', wide(5)),
    )
    const answer = told(power)
    expect(answer).toMatchObject({ sankey: 'bands', sure: false })
    expect(bandsOf(answer)).toEqual([
      ['', 'Solar', 'Grid', 30],
      ['', 'Wind', 'Grid', 50],
      ['Evening', 'Grid', 'Homes', 45],
      ['', 'Grid', 'Works', 5],
    ])
  })

  it('takes a free end as on the shape whose edge its point lies within 8 of, outside it or inside, and leaves one that lies farther free', () => {
    const depot = drawn(
      bar('d', 'Depot', 200, 100, 10, 80),
      box('y', 'Yard', 600, 300),
      loose('a', [60, 120], [196, 120], wide(20), 'four short of it'),
      loose('b', [60, 150], [192, 150], wide(12), 'eight short of it'),
      loose('c', [214, 160], [400, 160], wide(30), 'four past it'),
      loose('e', [205, 140], [400, 100], wide(7), 'in its middle'),
      loose('f', [219, 130], [400, 130], wide(9), 'nine past it'),
      loose('g', [190, 90], [60, 90], wide(6), 'ten off its corner each way'),
      loose('h', [660, 330], [900, 330], wide(8), 'deep in the yard'),
    )
    const answer = told(depot)
    expect(bandsOf(answer)).toEqual([
      ['four short of it', [60, 120], 'Depot', 20],
      ['eight short of it', [60, 150], 'Depot', 12],
      ['four past it', 'Depot', [400, 160], 30],
      ['in its middle', 'Depot', [400, 100], 7],
      ['nine past it', [219, 130], [400, 130], 9],
      ['ten off its corner each way', [190, 90], [60, 90], 6],
      ['deep in the yard', [660, 330], [900, 330], 8],
    ])
    // 32 come in and 37 go out.
    expect(answer).toMatchObject({ sankey: 'bands', sure: true })
  })

  it('takes of two shapes whose edges a free end lies near the nearer one, and of two as near the first of the file', () => {
    const pair = drawn(
      bar('l', 'Left', 100, 0, 10, 200),
      bar('r', 'Right', 120, 0, 10, 200),
      loose('a', [0, 20], [113, 20], wide(10), 'three from the left one'),
      loose('b', [0, 60], [115, 60], wide(20), 'between them'),
      loose('c', [0, 100], [117, 100], wide(30), 'three from the right one'),
    )
    expect(bandsOf(told(pair)).map((band) => (band as unknown[])[2])).toEqual(['Left', 'Left', 'Right'])
  })

  it('is not sure where no shape takes in what it gives out', () => {
    const [intake, sorting, packing, returns] = FOUR
    const answer = told(drawn(intake, sorting, packing, returns, arrow('e1', 'a', 'b', wide(20)), arrow('e2', 'b', 'c', wide(60)), arrow('e3', 'b', 'd', wide(30))))
    expect(answer).toMatchObject({ sankey: 'bands', sure: false })
    expect(bandsOf(answer).length).toBe(3)
  })

  it.each([
    [100, 100, true],
    [100, 85, true],
    [85, 100, true],
    [100, 84, false],
    [84, 100, false],
  ])('takes %i in and %i out at a shape as equal, within 15 parts of a hundred of the larger: %s', (comes, goes, sure) => {
    const [intake, sorting, packing, returns] = FOUR
    // What leaves Packing is far from what reaches it, so Sorting alone can say that the page is sure.
    const answer = told(drawn(intake, sorting, packing, returns, arrow('e1', 'a', 'b', wide(comes)), arrow('e2', 'b', 'c', wide(goes)), arrow('e3', 'c', 'd', wide(5))))
    expect(answer).toMatchObject({ sankey: 'bands', sure })
  })

  it('counts a band that goes from a shape back to itself for nothing where the amounts are held against each other', () => {
    const [intake, sorting, packing] = FOUR
    const answer = told(drawn(intake, sorting, packing, arrow('e1', 'a', 'a', wide(40)), arrow('e2', 'a', 'b', wide(5)), arrow('e3', 'b', 'c', wide(90))))
    expect(answer).toMatchObject({ sankey: 'bands', sure: false })
    expect(bandsOf(answer).length).toBe(3)
  })

  it('takes a filled connector as a band whatever its width, 1 wide where it says none', () => {
    const [intake, sorting, packing] = FOUR
    const answer = told(drawn(intake, sorting, packing, arrow('e1', 'a', 'b', ribbon()), arrow('e2', 'b', 'c', ribbon(2)), arrow('e3', 'a', 'c', ribbon(7))))
    expect(bandsOf(answer)).toEqual([
      ['', 'Intake', 'Sorting', 1],
      ['', 'Sorting', 'Packing', 2],
      ['', 'Intake', 'Packing', 7],
    ])
  })

  it('tells a page whose bands are just half of its connectors', () => {
    const [intake, sorting, packing, returns] = FOUR
    const thin = [arrow('e4', 'a', 'd'), arrow('e5', 'c', 'd'), arrow('e6', 'd', 'b', 'strokeWidth=4')]
    const bands = [arrow('e1', 'a', 'b', wide(10)), arrow('e2', 'b', 'c', wide(20)), arrow('e3', 'a', 'c', wide(30))]
    expect(told(drawn(intake, sorting, packing, returns, ...bands, ...thin)).sankey).toBe('bands')
  })
})

describe('a draw.io page that is no Sankey', () => {
  it('says no of a flowchart whose arrows are thin or thickened up to 4', () => {
    const [intake, sorting, packing, returns] = FOUR
    const flowchart = drawn(intake, sorting, packing, returns, arrow('e1', 'a', 'b'), arrow('e2', 'b', 'c', 'strokeWidth=2'), arrow('e3', 'b', 'd', 'strokeWidth=3'), arrow('e4', 'c', 'd', 'strokeWidth=4'))
    expect(told(flowchart)).toEqual(NO)
  })

  it('says no of a network whose trunk lines are all of one width, though as much comes in as goes out', () => {
    const network = drawn(
      box('u', 'Uplink', 0, 0),
      box('s', 'Core switch', 240, 0),
      box('r', 'Rack', 480, 0),
      box('h', 'Shelf', 720, 0),
      arrow('e1', 'u', 's', 'strokeWidth=6;endArrow=none'),
      arrow('e2', 's', 'r', 'strokeWidth=6;endArrow=none'),
      arrow('e3', 'r', 'h', 'strokeWidth=6;endArrow=none'),
    )
    expect(told(network)).toEqual(NO)
  })

  it('says no where the bands are fewer than half of the connectors, though as much comes in as goes out', () => {
    const [intake, sorting, packing, returns] = FOUR
    const bands = [arrow('e1', 'a', 'b', wide(10)), arrow('e2', 'd', 'b', wide(20)), arrow('e3', 'b', 'c', wide(30))]
    const thin = [arrow('e4', 'a', 'd'), arrow('e5', 'c', 'd'), arrow('e6', 'd', 'a', 'strokeWidth=4'), arrow('e7', 'a', 'c', 'dashed=1')]
    expect(told(drawn(intake, sorting, packing, returns, ...bands, ...thin))).toEqual(NO)
  })

  it('says no of two bands, though as much comes in as goes out', () => {
    const [intake, sorting, packing] = FOUR
    expect(told(drawn(intake, sorting, packing, arrow('e1', 'a', 'b', wide(10)), arrow('e2', 'b', 'c', wide(11))))).toEqual(NO)
  })

  it('says no of filled connectors of which one alone says its width: a width that is not said is none of the two that a page of bands has', () => {
    const [intake, sorting] = FOUR
    const unsaid = ['e2', 'e3', 'e4', 'e5', 'e6'].map((id) => arrow(id, 'a', 'b', ribbon()))
    expect(told(drawn(intake, sorting, arrow('e1', 'a', 'b', ribbon(30)), ...unsaid))).toEqual(NO)
  })

  it('says no of a flowchart whose arrows were thickened to 5 and 6 and keep their heads, though as much comes into a box as goes out', () => {
    const [intake, sorting, packing, returns] = FOUR
    const thickened = drawn(intake, sorting, packing, returns, arrow('e1', 'a', 'b', 'strokeWidth=5'), arrow('e2', 'b', 'c', 'strokeWidth=5'), arrow('e3', 'c', 'd', 'strokeWidth=6'))
    expect(told(thickened)).toEqual(NO)
  })

  it('says no where fewer than half of the bands have no head at either end, and tells the bands where just half have none', () => {
    const [intake, sorting, packing, returns] = FOUR
    const headed = 'strokeWidth=6'
    const four = (...styles: string[]): string => drawn(intake, sorting, packing, returns, arrow('e1', 'a', 'b', styles[0]), arrow('e2', 'b', 'c', styles[1]), arrow('e3', 'b', 'd', styles[2]), arrow('e4', 'c', 'd', styles[3]))
    expect(told(four(wide(12), headed, headed, headed))).toEqual(NO)
    expect(told(four(wide(12), wide(8), headed, headed)).sankey).toBe('bands')
  })

  it('takes a head at the start of a band for a head as one at its end', () => {
    const [intake, sorting, packing] = FOUR
    const backwards = 'strokeWidth=9;startArrow=classic;endArrow=none'
    expect(told(drawn(intake, sorting, packing, arrow('e1', 'a', 'b', backwards), arrow('e2', 'b', 'c', backwards), arrow('e3', 'a', 'c', wide(30))))).toEqual(NO)
  })

  it('says no of a page with no connector, and of nothing at all', () => {
    expect(told(drawn(...FOUR))).toEqual(NO)
    expect(sankeyOf({ joined: [], free: [] }, [], [])).toEqual(NO)
  })
})

/** The Mermaid text of a Sankey as draw.io keeps it: settings first, then the word, then the rows. */
const CIDER = '---\nconfig:\n  sankey:\n    showValues: false\n---\nsankey\n\nOrchard,Press,120\nPress,Cider,84\nPress,Pulp,36\n'

describe('a draw.io page that is a Sankey by the Mermaid text of a table', () => {
  /** One picture, which draw.io drew of the text that the same cell carries. */
  const picture = drawn(mermaidPicture('m', JSON.stringify({ data: CIDER })))

  it('answers with the text where a cell carries one that begins with the word after its settings, and no where the page has none', () => {
    expect(told(picture, [CIDER])).toEqual({ sankey: 'table', text: CIDER })
    expect(told(picture)).toEqual(NO)
  })

  it.each([
    ['sankey', true],
    ['sankey-beta\nOrchard,Press,120', true],
    ['\n\n   sankey   \nOrchard,Press,120', true],
    ['sankey\r\nOrchard,Press,120', true],
    ['%% a week of pressing\nsankey\nOrchard,Press,120', true],
    ['---\ntitle: sankey of nothing\n---\n%%{init: {}}%%\nsankey-beta\n', true],
    ['', false],
    ['\n\n', false],
    ['flowchart LR\nOrchard --> Press', false],
    ['flowchart LR\nsankey --> Press', false],
    ['sankeys\nOrchard,Press,120', false],
    ['sankey-gamma\nOrchard,Press,120', false],
    ['Sankey\nOrchard,Press,120', false],
    ['---\nsankey\nOrchard,Press,120', false],
    ['%% a note\n---\ntitle: late\n---\nsankey', false],
    ['---\ntitle: one\n---\n---\nsankey', false],
  ])('reads the Mermaid text %j as that of a Sankey: %s', (text, sankey) => {
    expect(sankeyOf({ joined: [], free: [] }, [], [text]).sankey).toBe(sankey ? 'table' : 'no')
  })

  it('answers with the first text that is one of a Sankey, before any band is looked at', () => {
    const [intake, sorting, packing] = FOUR
    const bands = drawn(intake, sorting, packing, arrow('e1', 'a', 'b', wide(10)), arrow('e2', 'b', 'c', wide(10)), arrow('e3', 'a', 'c', wide(30)))
    expect(told(bands).sankey).toBe('bands')
    expect(told(bands, ['flowchart LR', 'sankey\nOrchard,Press,1', CIDER])).toEqual({ sankey: 'table', text: 'sankey\nOrchard,Press,1' })
  })
})

describe('what telling a large page costs', () => {
  const cellOf = (style: string): Cell => ({
    id: '',
    parent: '1',
    source: '',
    target: '',
    vertex: false,
    edge: false,
    hidden: false,
    value: '',
    style: styleOf(style, true),
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    bends: false,
    sourceAt: null,
    targetAt: null,
  })

  /** How often a cell of a connector, and a place of a shape, was read. */
  const reads = { connectors: 0, shapes: 0 }
  const BAND_CELLS = [cellOf(wide(10)), cellOf(wide(20))]
  const SHAPE_CELL = cellOf('')

  /** So many shapes in a row, 200 apart, each of which counts every reading of its place. */
  const shapesInARow = (count: number): Shape[] =>
    Array.from({ length: count }, (_, row) => ({
      cell: SHAPE_CELL,
      row,
      kind: 'box' as const,
      get x() {
        reads.shapes++
        return row * 200
      },
      z: 0,
      width: 120,
      depth: 60,
    }))

  /** A band that counts every reading of its cell: of one width and of another by turns. */
  const counted = <Ends extends object>(row: number, ends: Ends): Ends & { cell: Cell; label: string } => ({
    ...ends,
    label: '',
    get cell() {
      reads.connectors++
      return BAND_CELLS[row % 2]
    },
  })

  /** So many bands, each from a shape to the next. */
  const joinedBands = (shapes: Shape[]): Connector[] => shapes.slice(1).map((target, row) => counted(row, { source: shapes[row], target }))

  /** So many bands with two free ends, which lie far from every shape. */
  const freeBands = (count: number): FreeConnector[] => Array.from({ length: count }, (_, row) => counted(row, { source: { at: { x: row, z: 5_000 } }, target: { at: { x: row, z: 6_000 } } }))

  const costOf = (connectors: Connectors, shapes: Shape[]): { sankey: PageTold['sankey']; connectors: number; shapes: number } => {
    reads.connectors = reads.shapes = 0
    const { sankey } = sankeyOf(connectors, shapes, [])
    return { sankey, ...reads }
  }

  it('reads each connector of a page of 40,000 cells once, and no place of a shape where no end lies free', () => {
    const shapes = shapesInARow(20_000)
    expect(costOf({ joined: joinedBands(shapes), free: [] }, shapes)).toEqual({ sankey: 'bands', connectors: 19_999, shapes: 0 })
  })

  it('looks from each free end at each shape once on the largest page that the reader keeps', () => {
    const shapes = shapesInARow(DRAWIO_LIMITS.ofEach)
    expect(costOf({ joined: [], free: freeBands(DRAWIO_LIMITS.ofEach) }, shapes)).toEqual({ sankey: 'bands', connectors: DRAWIO_LIMITS.ofEach, shapes: 2 * DRAWIO_LIMITS.ofEach ** 2 })
  })

  it('says no of a page whose free ends would look at more shapes than that, after one reading of each connector and with no look at a shape', () => {
    expect(costOf({ joined: [], free: freeBands(DRAWIO_LIMITS.ofEach + 1) }, shapesInARow(DRAWIO_LIMITS.ofEach))).toEqual({ sankey: 'no', connectors: DRAWIO_LIMITS.ofEach + 1, shapes: 0 })
    expect(costOf({ joined: [], free: freeBands(20_000) }, shapesInARow(20_000))).toEqual({ sankey: 'no', connectors: 20_000, shapes: 0 })
  })
})
