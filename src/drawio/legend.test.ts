import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { cleanText } from '../model/line'
import { markOf } from '../model/testing/unseenMarks'
import { LIMITS, parseDocument } from '../model/validate'
import type { NodeItem } from '../model/types'
import { labelOf, newTable, rowsOf } from './label'
import { DRAWIO_LIMITS } from './limits'
import { cell, drawn, geometry, holdsOfEveryFixture, opened, page, file, read, withoutIds } from './testing/file'

vi.mock('./label', async (original) => {
  const label = await original<typeof import('./label')>()
  return { ...label, rowsOf: vi.fn(label.rowsOf) }
})

vi.mock('../model/line', async (original) => {
  const line = await original<typeof import('../model/line')>()
  return { ...line, cleanText: vi.fn(line.cleanText) }
})

/** The style words in which the page of draw.io writes a legend table as a swimlane: the table, the row of its heads, a row, and the cell of a row that holds its id. */
const colours = (fill: string, line: string): string => `fillColor=${fill};strokeColor=${line};`
const YELLOW = colours('#fff2cc', '#d6b656')
const GREEN = colours('#d5e8d4', '#82b366')
const RED = colours('#f8cecc', '#b85450')
const swimlane = (pair: string): string =>
  `swimlane;fontStyle=0;childLayout=stackLayout;horizontal=1;startSize=26;horizontalStack=0;resizeParent=1;resizeParentMax=0;resizeLast=0;collapsible=1;marginBottom=0;swimlaneFillColor=#ffffff;align=center;fontSize=14;${pair}`
const HEADS = `shape=partialRectangle;top=0;left=0;right=0;bottom=1;align=left;verticalAlign=middle;spacingLeft=34;spacingRight=4;overflow=hidden;rotatable=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;dropTarget=0;fontStyle=1;fontSize=12;${YELLOW}`
const ROW = 'shape=partialRectangle;top=0;left=0;right=0;bottom=0;align=left;verticalAlign=top;fillColor=none;spacingLeft=34;spacingRight=4;overflow=hidden;rotatable=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;dropTarget=0;fontSize=12;'
const ID = 'shape=partialRectangle;top=0;left=0;bottom=0;fillColor=none;align=left;verticalAlign=top;spacingLeft=4;spacingRight=4;overflow=hidden;rotatable=0;points=[];portConstraint=eastwest;part=1;fontSize=10;'

/** The style words of the shape library for a legend table in one text, a mark, a data store and a circle. */
const TABLE = 'text;html=1;strokeColor=#c0c0c0;fillColor=#ffffff;overflow=fill;rounded=0;align=left;'
const ACTOR = `text;html=1;align=center;${RED}`
const STORE = 'shape=partialRectangle;whiteSpace=wrap;html=1;left=0;right=0;fillColor=none;'
const CIRCLE = 'ellipse;whiteSpace=wrap;html=1;aspect=fixed;'

const sized = (id: string, label: string, style: string, x: number, y: number, width: number, height: number, parent = '1'): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="${parent}"`, geometry(x, y, width, height))

const store = sized('s', 'Orders', STORE, 2000, 0, 120, 30)

/** A row of a swimlane, 310 wide, with the cell of its id at its left where it has one. */
const rowOf = (id: string, parent: string, y: number, depth: number, text: string, mark: string | null, style = ROW): string =>
  sized(id, text, style, 0, y, 310, depth, parent) + (mark === null ? '' : sized(`${id}i`, mark, ID, 0, 0, 30, depth, id))

/** A legend as a swimlane at a place: its name, the row of its heads and a row for each id. */
function stacked(id: string, name: string, pair: string, x: number, y: number, rows: ReadonlyArray<readonly [mark: string | null, text: string]>): string {
  const body = rows.map(([mark, text], at) => rowOf(`${id}r${at}`, id, 56 + 26 * at, 26, text, mark))
  return sized(id, name, swimlane(pair), x, y, 310, 56 + 26 * rows.length) + rowOf(`${id}h`, id, 26, 30, 'Description', 'ID', HEADS) + body.join('')
}

/** A text as it stands in an attribute of a file. */
const written = (html: string): string => html.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const tr = (...cells: string[]): string => `<tr>${cells.map((words) => `<td style="border: 1px solid #b85450">${words}</td>`).join('')}</tr>`

/** A legend as the library writes it: a table with its name over both columns, the heads, and a row for each id. */
const tableOf = (name: string, ...rows: string[]): string =>
  `<table border="1" width="100%" style="width: 100% ; height: 100% ; border-collapse: collapse"><tbody><tr style="background-color: #f8cecc"><th align="center" colspan="2">${name}</th></tr><tr><th>ID</th><th>Description</th></tr>${rows.join('')}</tbody></table>`

const ACTORS = tableOf('Threat Actors', tr('TA01', 'Malicious user'), tr('TA02', 'Network eavesdropper'))

/** A text at a place that holds a table. */
const tableAt = (html: string, x: number, y: number, width: number, height: number, id = 't'): string => sized(id, written(html), TABLE, x, y, width, height)

/** A text of 340 by 120 at 750, 560 that holds a table. */
const table = (html: string, id = 't'): string => tableAt(html, 750, 560, 340, 120, id)

/** What a row holds of a shape: its words, its kind, what it is of the pack, the place of its middle and its sides. */
const told = (node: NodeItem) => [node.label, node.kind, node.concept, node.position.x, node.position.z, node.size.width, node.size.depth]

const ASSETS = stacked('a', 'Assets', YELLOW, 70, 520, [
  ['A01', 'User Credentials'],
  ['A02', 'Card numbers'],
])

/** Both builds of a legend beside a circle, on a page with no sign of a threat model. */
const NO_SIGN = drawn(ASSETS, table(ACTORS), sized('p', 'Shop', CIRCLE, 0, 0, 80, 80))

/** What the reader made of that page before it read a legend. */
const NO_SIGN_AS_IT_WAS = '3402 a701881c9185f66a'

/** What the reader makes of a file, to the letter: the length of its answer and sixteen letters that change with any letter of it. */
async function lettersOf(fixture: string): Promise<string> {
  const text = JSON.stringify(withoutIds(await read(fixture, 'plan.drawio')))
  return `${text.length} ${createHash('sha256').update(text).digest('hex').slice(0, 16)}`
}

const kindsOf = (nodes: readonly NodeItem[]): string[] => nodes.map((node) => node.concept ?? node.kind)

/** How many shapes of each kind a page has, a shape of the pack by its id. */
function counted(nodes: readonly NodeItem[]): Array<[string, number]> {
  const counts = new Map<string, number>()
  for (const what of kindsOf(nodes)) counts.set(what, (counts.get(what) ?? 0) + 1)
  return [...counts].sort()
}

describe('a legend table of a draw.io page that is a threat model', () => {
  it('opens a swimlane of stacked rows that each hold an id as one Legend: a chip in the colours of the table for each id and the words of each row as a text beside it, and counts none', async () => {
    const { nodes, leftOut } = await opened(drawn(ASSETS, store))
    expect(nodes.slice(0, 7).map(told)).toEqual([
      ['Assets', 'zone', 'threat-legend', 225, 574, 310, 108],
      ['Description', 'text', undefined, 240, 561, 280, 30],
      ['ID', 'box', 'threat-asset', 85, 561, 30, 30],
      ['User Credentials', 'text', undefined, 240, 589, 280, 26],
      ['A01', 'box', 'threat-asset', 85, 589, 30, 26],
      ['Card numbers', 'text', undefined, 240, 615, 280, 26],
      ['A02', 'box', 'threat-asset', 85, 615, 30, 26],
    ])
    expect(nodes).toHaveLength(8)
    expect(leftOut).toEqual([])
  })

  it('opens an HTML table in one text as one Legend under the name over its columns: a chip and a text for each row, the chips as the mark of the page that wears one of its ids', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('m', 'TA01', ACTOR, 0, 0, 40, 20), table(ACTORS), store))
    expect(nodes.map(told)).toEqual([
      ['TA01', 'box', 'threat-actor', 20, 10, 40, 20],
      ['Threat Actors', 'zone', 'threat-legend', 920, 620, 340, 120],
      ['Orders', nodes[2].kind, 'threat-data-store', 2060, 15, 120, nodes[2].size.depth],
      ['ID', 'box', 'threat-actor', 774, 605, 40, 20],
      ['Description', 'text', undefined, 942, 605, 288, 30],
      ['TA01', 'box', 'threat-actor', 774, 635, 40, 20],
      ['Malicious user', 'text', undefined, 942, 635, 288, 30],
      ['TA02', 'box', 'threat-actor', 774, 665, 40, 20],
      ['Network eavesdropper', 'text', undefined, 942, 665, 288, 30],
    ])
    expect(leftOut).toEqual([])
  })

  it('shows the ids of a legend as texts where neither its colours nor a mark of the page says which mark they are, and names a table with no name over its columns Legend', async () => {
    const { nodes } = await opened(drawn(table(`<table><tr><td>K1</td><td>Keys</td></tr><tr><td>K2</td><td>Tokens</td></tr></table>`), store))
    expect(nodes.map((node) => [node.label, node.concept ?? node.kind])).toEqual([
      ['Legend', 'threat-legend'],
      ['Orders', 'threat-data-store'],
      ['K1', 'text'],
      ['Keys', 'text'],
      ['K2', 'text'],
      ['Tokens', 'text'],
    ])
  })

  it('takes the mark of its chips from a mark that wears one of its ids alone: a mark with no words says nothing of a row with no id', async () => {
    const { nodes } = await opened(drawn(sized('m', '', ACTOR, 0, 0, 40, 20), table('<table><tr><td>Applies to every flow</td></tr><tr><td></td><td>Unnumbered</td></tr><tr><td>K1</td><td>Keys</td></tr></table>'), store))
    expect(nodes.map((node) => [node.label, node.concept ?? node.kind])).toEqual([
      ['', 'threat-actor'],
      ['Applies to every flow', 'threat-legend'],
      ['Orders', 'threat-data-store'],
      ['Unnumbered', 'text'],
      ['K1', 'text'],
      ['Keys', 'text'],
    ])
  })

  it('opens three legends of twelve rows as three zones, twelve chips and twelve texts, where they were fifteen zones and twelve boxes', async () => {
    const controls = stacked('c', 'Security Controls', GREEN, 400, 520, [['C01', 'Firewall'], ['C02', 'Encryption'], ['C03', 'Sign-in']])
    const actors = stacked('t', 'Threat Actors', RED, 730, 520, [['T01', 'Malicious user'], ['T02', 'Insider'], ['T03', 'Partner'], ['T04', 'Blog']])
    const { nodes, leftOut } = await opened(drawn(ASSETS, controls, actors, store))
    expect(counted(nodes)).toEqual([
      ['text', 12],
      ['threat-actor', 5],
      ['threat-asset', 3],
      ['threat-control', 4],
      ['threat-data-store', 1],
      ['threat-legend', 3],
    ])
    expect(leftOut).toEqual([])
  })

  it('opens a row with no id as its words alone, in both builds: a row of a swimlane that holds no cell, and a row of a table with one cell, with an empty first cell or with a first cell of more than twelve letters', async () => {
    const lane = sized('a', 'Assets', swimlane(YELLOW), 70, 520, 310, 108) + rowOf('h', 'a', 26, 30, 'Description', 'ID', HEADS) + rowOf('r1', 'a', 56, 26, 'A note for all', null) + rowOf('r2', 'a', 82, 26, 'Keys', 'A01')
    const { nodes } = await opened(drawn(lane, table(tableOf('Actors', tr('TA01', 'Malicious user'), '<tr><td>Applies to every flow</td></tr>', tr('', 'Unnumbered'), tr('A long first cell', 'plus more'))), store))
    expect(nodes.map(told)).toEqual([
      ['Assets', 'zone', 'threat-legend', 225, 574, 310, 108],
      ['Description', 'text', undefined, 240, 561, 280, 30],
      ['ID', 'box', 'threat-asset', 85, 561, 30, 30],
      ['A note for all', 'text', undefined, 225, 589, 310, 26],
      ['Keys', 'text', undefined, 240, 615, 280, 26],
      ['A01', 'box', 'threat-asset', 85, 615, 30, 26],
      ['Actors', 'zone', 'threat-legend', 920, 620, 340, 120],
      ['Orders', nodes[7].kind, 'threat-data-store', 2060, 15, 120, nodes[7].size.depth],
      ['ID', 'text', undefined, 774, 590, 40, 16],
      ['Description', 'text', undefined, 942, 590, 288, 20],
      ['TA01', 'text', undefined, 774, 610, 40, 16],
      ['Malicious user', 'text', undefined, 942, 610, 288, 20],
      ['Applies to every flow', 'text', undefined, 920, 630, 332, 20],
      ['Unnumbered', 'text', undefined, 920, 650, 332, 20],
      ['A long first cell plus more', 'text', undefined, 920, 670, 332, 20],
    ])
  })

  it('keeps no word of the HTML of a table in a name: the tags, their attributes, a script, a style and a comment in a cell are dropped, and a reference is read once', async () => {
    const hostile = `<table onclick="steal()"><tr><th colspan="2"><b>Actors</b><style>th { color: red }</style></th></tr><tr><td class="id" onmouseover="run()"><i>TA01</i><script>alert(1)</script></td><td><a href="javascript:go()">Malicious</a><!-- hidden --> user &lt;b&gt; &amp; co</td></tr></table>`
    const { nodes } = await opened(drawn(table(hostile), store))
    expect(nodes.map((node) => node.label)).toEqual(['Actors', 'Orders', 'TA01', 'Malicious user <b> & co'])
  })

  it('reads the rows of a table by the reader of a label alone, and the label of a text with a table is to the letter what it was', () => {
    const read = newTable()
    expect(labelOf(ACTORS, true, read)).toBe(labelOf(ACTORS, true))
    expect(labelOf(ACTORS, true)).toBe('Threat Actors\nID Description\nTA01 Malicious user\nTA02 Network eavesdropper')
    expect(rowsOf(read)).toEqual([['Threat Actors'], ['ID', 'Description'], ['TA01', 'Malicious user'], ['TA02', 'Network eavesdropper']])
    const loose = newTable()
    labelOf('Before<table><tr><td>A1<br>second line</td><td></td><td>x\ty</td></tr></table>After', true, loose)
    expect(rowsOf(loose)).toEqual([['Before'], ['A1 second line', '', 'x y After']])
    const plain = newTable()
    labelOf(ACTORS, false, plain)
    expect(rowsOf(plain)).toEqual([])
  })

  it('makes a legend of thirty rows at the most: a table and a swimlane of thirty-one stay what they were, a text and zones', async () => {
    const rows = (count: number): string[] => Array.from({ length: count }, (_, at) => tr(`A${at}`, `Row ${at}`))
    const most = DRAWIO_LIMITS.legendRows
    expect(most).toBe(30)
    const fits = await opened(drawn(table(`<table>${rows(most).join('')}</table>`), store))
    expect(counted(fits.nodes)).toEqual([['text', 2 * most], ['threat-data-store', 1], ['threat-legend', 1]])
    const over = await opened(drawn(table(`<table>${rows(most + 1).join('')}</table>`), store))
    expect(counted(over.nodes)).toEqual([['box', 1], ['threat-data-store', 1]])
    expect(over.nodes[0].label.split('\n')).toHaveLength(most + 1)
    const lanes = await opened(drawn(stacked('a', 'Assets', YELLOW, 70, 520, Array.from({ length: most }, (_, at) => [`A${at}`, `Row ${at}`] as const)), store))
    expect(counted(lanes.nodes)).toEqual([['box', most + 1], ['threat-data-store', 1], ['zone', most + 2]])
  })

  it('counts no row of its name among the thirty: a table with a name over thirty rows is a legend under that name, one with a name over thirty-one stays a text', async () => {
    const named = (rows: number): string => tableOf('Assets', ...Array.from({ length: rows - 1 }, (_, at) => tr(`A${at}`, `Row ${at}`)))
    const fits = await opened(drawn(table(named(DRAWIO_LIMITS.legendRows)), store))
    expect([fits.nodes[0].label, counted(fits.nodes)]).toEqual(['Assets', [['text', 2 * DRAWIO_LIMITS.legendRows], ['threat-data-store', 1], ['threat-legend', 1]]])
    const over = await opened(drawn(table(named(DRAWIO_LIMITS.legendRows + 1)), store))
    expect(counted(over.nodes)).toEqual([['box', 1], ['threat-data-store', 1]])
  })

  it('leaves a table of 200 rows, one of 10,000 rows and a megabyte in one cell the one text that each was: as many shapes as the file has cells, by a count', { timeout: 60_000 }, async () => {
    const rows = (count: number): string => Array.from({ length: count }, (_, at) => tr(`A${at}`, 'x')).join('')
    for (const html of [`<table>${rows(200)}</table>`, `<table>${rows(10_000)}</table>`, `<table><tr><td>A1</td><td>${'x'.repeat(1024 * 1024)}</td></tr></table>`]) {
      const { nodes } = await opened(drawn(table(html), store))
      expect(counted(nodes)).toEqual([['box', 1], ['threat-data-store', 1]])
      expect(nodes[0].label.length).toBeLessThanOrEqual(LIMITS.label)
    }
  })

  it('reads a table inside a table as the rows of both, bounded by the cells of one label: 100 deep is one legend of the one row that holds words, 300 deep stays a text', async () => {
    const deep = (count: number): string => `${'<table><tr><td>'.repeat(count)}<table><tr><td>A1</td><td>deep</td></tr></table>${'</td></tr></table>'.repeat(count)}`
    const hundred = await opened(drawn(table(deep(100)), store))
    expect(hundred.nodes.map((node) => [node.label, node.concept ?? node.kind])).toEqual([['Legend', 'threat-legend'], ['Orders', 'threat-data-store'], ['A1', 'text'], ['deep', 'text']])
    const more = await opened(drawn(table(deep(300)), store))
    expect(more.nodes.map((node) => [node.label, node.concept ?? node.kind])).toEqual([['A1 deep', 'box'], ['Orders', 'threat-data-store']])
  })

  it('makes a legend only while its page has room for its shapes: on a page of 1,000 shapes a table stays a text', { timeout: 60_000 }, async () => {
    const boxes = Array.from({ length: 998 }, (_, at) => sized(`b${at}`, `B${at}`, CIRCLE, 3000 + 100 * (at % 40), 100 * Math.floor(at / 40), 80, 80))
    const { nodes } = await opened(drawn(table(ACTORS), store, ...boxes))
    expect(nodes).toHaveLength(DRAWIO_LIMITS.ofEach)
    expect(counted(nodes)).toEqual([['box', 1], ['threat-data-store', 1], ['threat-process', 998]])
  })

  it('lays the chips and the texts of a legend on the layer of the file that the legend lies on', async () => {
    const second = '<mxCell id="2" value="Notes" parent="0"/>'
    const { nodes, doc } = await opened(file(page(second, sized('t', written(ACTORS), TABLE, 750, 560, 340, 120, '2'), store)))
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Layer 1', 'Notes'])
    expect(nodes.filter((node) => node.layerId === doc.layers[1].id).map((node) => node.label)).toEqual(['Threat Actors', 'ID', 'Description', 'TA01', 'Malicious user', 'TA02', 'Network eavesdropper'])
  })

  it('leaves what is no legend what it was on a page that is a threat model: a swimlane whose rows are not stacked, one whose row holds two cells, one whose rows hold none, and a table with no row of an id and words', async () => {
    const loose = sized('a', 'Lanes', 'swimlane;horizontal=0;', 0, 1000, 310, 108) + rowOf('h', 'a', 26, 30, 'Description', 'ID')
    const two = sized('b', 'Pool', swimlane(YELLOW), 400, 1000, 310, 108) + rowOf('k', 'b', 26, 30, 'Lane', 'ID') + sized('kk', 'Task', '', 100, 5, 60, 20, 'k')
    const none = sized('c', 'Class', swimlane(YELLOW), 800, 1000, 310, 108) + rowOf('f1', 'c', 26, 26, 'name: text', null) + rowOf('f2', 'c', 52, 26, 'size: number', null)
    const { nodes } = await opened(drawn(loose, two, none, table('<table><tr><td>Framed words</td></tr></table>'), store))
    expect(nodes.map((node) => [node.label, node.concept ?? node.kind])).toEqual([
      ['Lanes', 'zone'],
      ['Description', 'zone'],
      ['ID', 'box'],
      ['Pool', 'zone'],
      ['Lane', 'zone'],
      ['ID', 'box'],
      ['Task', 'threat-external-entity'],
      ['Class', 'zone'],
      ['name: text', 'box'],
      ['size: number', 'box'],
      ['Framed words', 'box'],
      ['Orders', 'threat-data-store'],
    ])
  })

  /** A legend as a swimlane of 100,000 with one row, whose id takes nearly all of it. */
  const wideId = (x: number): string =>
    sized('w', 'Assets', swimlane(YELLOW), x, 0, 100_000, 52) + sized('wr', 'User Credentials', ROW, 0, 26, 100_000, 26, 'w') + sized('wri', 'A01', ID, 0, 0, 99_000, 26, 'wr')

  it.each([
    ['a table of 100,000 at the far corner', tableAt(ACTORS, 950_000, 950_000, 100_000, 100_000)],
    ['a table of 100,000 at the near corner', tableAt(ACTORS, -1_050_000, -1_050_000, 100_000, 100_000)],
    ['a table of a usual size', tableAt(ACTORS, 999_830, 999_940, 340, 120)],
    ['a swimlane of a usual size', stacked('a', 'Assets', YELLOW, 999_845, 999_900, [['A01', 'User Credentials']])],
    ['a swimlane whose id takes nearly all of its row', wideId(950_000)],
  ])('lays the parts of a legend whose middle is at the edge of the world within it, and the diagram is read back with no repair: %s', async (_what, legend) => {
    const { doc, nodes } = await opened(drawn(legend, store))
    expect(kindsOf(nodes)).toContain('threat-legend')
    expect(Math.max(...nodes.flatMap(({ position }) => [Math.abs(position.x), Math.abs(position.z)]))).toBeLessThanOrEqual(DRAWIO_LIMITS.place)
    expect(parseDocument(JSON.parse(JSON.stringify(doc))).repairs).toBe(0)
  })

  /** Ten legends that stand inside the world, each with what the reader makes of its page to the letter. */
  const INSIDE: ReadonlyArray<readonly [legend: string, letters: string]> = [
    [ASSETS, '3131 313c94d61707d19c'],
    [table(ACTORS), '3071 bf7a6c278561c7e1'],
    [sized('m', 'TA01', ACTOR, 0, 0, 40, 20) + table(ACTORS), '3454 e6c21c97e65969b4'],
    [ASSETS + table(ACTORS), '5213 eca259e3bdbfbc5e'],
    [tableAt(ACTORS, -5_000, -5_000, 340, 120), '3099 a0936d5ca7f08138'],
    [tableAt(ACTORS, 998_830, 998_940, 340, 120), '3113 63a3a914c2ab6fa5'],
    [tableAt(ACTORS, 899_000, 899_000, 100_000, 100_000), '3134 d90d8aa3d5295396'],
    [tableAt(ACTORS, 0, 0, 0, 0), '3087 36b9fcaa5c664361'],
    [stacked('a', 'Assets', GREEN, 900_000, -900_000, [['A01', 'User Credentials'], [null, 'Card numbers']]), '2871 f20ece381143d079'],
    [stacked('a', 'Assets', RED, 999_000, 999_000, [['A01', 'User Credentials']]), '2560 559d15f400ce2d3b'],
  ]

  it('leaves a legend that stands inside the world to the letter what it was: ten of them', async () => {
    expect(INSIDE).toHaveLength(10)
    for (const [legend] of INSIDE) expect(kindsOf((await opened(drawn(legend, store))).nodes)).toContain('threat-legend')
    expect(await Promise.all(INSIDE.map(([legend]) => lettersOf(drawn(legend, store))))).toEqual(INSIDE.map(([, letters]) => letters))
  })

  it('keeps in the name, a chip and a text of a legend what a label keeps, in both builds: no mark that turns the direction of a text and no isolate, as in a plain label', async () => {
    const [override, isolate] = [0x202e, 0x2066].map(markOf)
    const name = `Vault${isolate}keys`
    const id = `K${override}1`
    const words = `Quartz${override}lo${isolate}ck`
    const [nameKept, idKept, wordsKept] = ['Vaultkeys', 'K1', 'Quartzlock']
    const ofATable = await opened(drawn(table(tableOf(name, tr(id, words))), sized('b', words, CIRCLE, 0, 0, 80, 80), store))
    expect(ofATable.labels).toEqual([nameKept, wordsKept, 'Orders', 'ID', 'Description', idKept, wordsKept])
    expect(kindsOf(ofATable.nodes)).toEqual(['threat-legend', 'threat-process', 'threat-data-store', 'text', 'text', 'text', 'text'])
    const stackedRows = await opened(drawn(stacked('a', name, YELLOW, 70, 520, [[id, words]]), store))
    expect(stackedRows.labels).toEqual([nameKept, 'Description', 'ID', wordsKept, idKept, 'Orders'])
  })

  it('cuts no row of a table on a page with no sure sign: of 999 texts of 240 cells the cleaner of a label walks the letters of each label once, by a count', { timeout: 60_000 }, async () => {
    const full = `<table><tr>${'<td>abc</td>'.repeat(DRAWIO_LIMITS.tableCells)}</tr></table>`
    const texts = Array.from({ length: 999 }, (_, at) => tableAt(full, 400 * (at % 40), 200 * Math.floor(at / 40), 340, 120, `t${at}`))
    vi.mocked(rowsOf).mockClear()
    vi.mocked(cleanText).mockClear()
    const { labels } = await opened(drawn(...texts))
    expect(rowsOf).not.toHaveBeenCalled()
    const letters = labels.reduce((sum, label) => sum + label.length, 0)
    expect(letters).toBe(999 * (4 * DRAWIO_LIMITS.tableCells - 1))
    const walked = vi.mocked(cleanText).mock.calls.reduce((sum, [text]) => sum + text.length, 0)
    expect(walked).toBeLessThanOrEqual(1.1 * letters)
  })

  it('cuts the rows of a table once for each text that may be a legend, on a page that is a threat model: not of a text with no table', async () => {
    vi.mocked(rowsOf).mockClear()
    const { nodes } = await opened(drawn(table(ACTORS), table(ACTORS, 'u'), sized('n', 'Notes', TABLE, 0, 400, 120, 40), store))
    expect(counted(nodes).filter(([what]) => what === 'threat-legend')).toEqual([['threat-legend', 2]])
    expect(rowsOf).toHaveBeenCalledTimes(2)
  })

  it('reads no legend on a page with no sure sign: a swimlane of rows with ids and a table in a text open to the letter as they did before', async () => {
    expect(await lettersOf(NO_SIGN)).toBe(NO_SIGN_AS_IT_WAS)
    const { nodes } = await opened(NO_SIGN)
    expect(counted(nodes)).toEqual([['box', 4], ['ellipse', 1], ['zone', 4]])
  })

  holdsOfEveryFixture()
})
