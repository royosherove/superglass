import { describe, expect, it, vi } from 'vitest'
import { IMPORT_LIMITS } from '../import/limits'
import { readSankeys, SANKEY_USUAL, sankeysOf } from '../model/sankey'
import { SANKEY_TABLE_LIMITS } from '../model/sankeyTable'
import type { ArchDocument } from '../model/types'
import { answerOf } from './answer'
import { leftOutInAll, sankeysAmong } from './index'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, bytesOf, cell, drawn, file, geometry, holdsOfEveryFixture, mermaidPicture, ONE_PAGE, opened, packed, page, read, wrapped, written } from './testing/file'
import { openedSays } from './words'

/** The Mermaid text of a Sankey: the word, then its rows. */
const BY = { shapes: 'add --as-shapes', sankey: 'add --as-sankey' }
const GRAIN = 'sankey-beta\n\nField,Mill,90\nMill,Flour,70\nMill,Bran,20\n'

/** A Mermaid text as draw.io keeps it in a cell: JSON on several lines, the text under `data`. */
const kept = (text: string): string => JSON.stringify({ data: text, config: null }, null, 2)

/** The bands of the one Sankey of a diagram as rows say them: from which bar, to which, and how much. */
function bandsOf(doc: ArchDocument): unknown[] {
  const { sankeys, bandsOf: bands } = readSankeys(doc)
  expect(sankeys.length).toBe(1)
  return bands(sankeys[0].id).map((band) => [doc.nodes[band.source.nodeId].label, doc.nodes[band.target.nodeId].label, band.value])
}

const GRAIN_BANDS = [
  ['Field', 'Mill', 90],
  ['Mill', 'Flour', 70],
  ['Mill', 'Bran', 20],
]

/** A page that opens as it did before a table was read: one picture, drawn as a plain box. */
async function opensAsAPicture(fixture: string | Uint8Array): Promise<void> {
  const { sankey, counts, count } = await opened(fixture)
  expect(sankey).toBeUndefined()
  expect(counts).toEqual({ shapes: 1, connectors: 0, pages: 1 })
  expect(count('pictures')).toBe(1)
}

/** The Mermaid text of a Sankey of so many bars in a row, each feeding the next, and a page whose picture keeps it. */
const chain = (bars: number): string => 'sankey-beta\n\n' + Array.from({ length: bars - 1 }, (_, at) => `B${at},B${at + 1},1`).join('\n') + '\n'
const chainPage = (bars: number): string => page(mermaidPicture('m', kept(chain(bars))))

/** A sign by its number. */
const sign = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('a draw.io page whose picture carries the Mermaid text of a Sankey', () => {
  it('opens as one Sankey from the table, with its amounts, and draws no picture', async () => {
    const { sankey, counts, doc, nodes, leftOut } = await opened(drawn(mermaidPicture('m', kept(GRAIN))))
    expect(sankey).toEqual({ bands: 3 })
    expect(counts).toEqual({ shapes: 4, connectors: 3, pages: 1 })
    expect(bandsOf(doc)).toEqual(GRAIN_BANDS)
    expect(nodes.map((node) => node.label).sort()).toEqual(['Bran', 'Field', 'Flour', 'Mill'])
    expect(leftOut).toEqual([])
    expect(doc.name).toBe('plan')
  })

  it('makes that Sankey in the usual style, as a Mermaid file opens', async () => {
    const { doc } = await opened(drawn(mermaidPicture('m', kept(GRAIN))))
    expect(sankeysOf(doc).map(({ style }) => style)).toEqual([SANKEY_USUAL.style])
  })

  it('reads past the settings that stand before the word, and takes the text of either wrapper', async () => {
    const dressed = `---\nconfig:\n  sankey:\n    showValues: false\n---\n${GRAIN}`
    expect(bandsOf((await opened(drawn(mermaidPicture('m', kept(dressed))))).doc)).toEqual(GRAIN_BANDS)
    expect(bandsOf((await opened(drawn(mermaidPicture('m', kept(GRAIN), 0, 'object')))).doc)).toEqual(GRAIN_BANDS)
  })

  it('opens a page in the compressed form the same way', async () => {
    const { sankey, doc } = await opened(`<mxfile><diagram>${await packed(page(mermaidPicture('m', kept(GRAIN))))}</diagram></mxfile>`)
    expect(sankey).toEqual({ bands: 3 })
    expect(bandsOf(doc)).toEqual(GRAIN_BANDS)
  })

  it('opens such a page of a file of several as a diagram of its own, named as its page, and the pages round it as before', async () => {
    const answer = await opened(file(page(box('a', 'Yard', 0, 0)), page(mermaidPicture('m', kept(GRAIN))), page(box('b', 'Dock', 0, 0))), 'mill.drawio')
    expect(answer.pages.map((one) => [one.number, one.doc.name, one.sankey, one.counts])).toEqual([
      [1, 'mill 1', undefined, { shapes: 1, connectors: 0 }],
      [2, 'mill 2', { bands: 3 }, { shapes: 4, connectors: 3 }],
      [3, 'mill 3', undefined, { shapes: 1, connectors: 0 }],
    ])
    expect(bandsOf(answer.pages[1].doc)).toEqual(GRAIN_BANDS)
  })

  it('counts the bars and bands of such a page with the shapes and connectors that the pages of a file may hold together', async () => {
    const table = chainPage
    const three = await opened(file(table(400), table(400), table(400)), 'rows.drawio')
    expect(three.pages.map((one) => [one.number, one.sankey, one.counts])).toEqual([
      [1, { bands: 399 }, { shapes: 400, connectors: 399 }],
      [2, { bands: 399 }, { shapes: 400, connectors: 399 }],
      [3, undefined, { shapes: 1, connectors: 0 }],
    ])
    const full = await opened(file(table(DRAWIO_LIMITS.ofEach), page(box('a', 'Yard', 0, 0))), 'rows.drawio')
    expect(full.pages.map((one) => [one.number, one.counts])).toEqual([[1, { shapes: DRAWIO_LIMITS.ofEach, connectors: DRAWIO_LIMITS.ofEach - 1 }]])
    expect(full.notOpened.map((one) => one.number)).toEqual([2])
    const plainFirst = await opened(file(page(...Array.from({ length: 700 }, (_, at) => box(`p${at}`, `P${at}`, at * 10, 0))), table(400)), 'rows.drawio')
    expect(plainFirst.pages.map((one) => [one.number, one.sankey, one.counts.shapes])).toEqual([
      [1, undefined, 700],
      [2, undefined, 1],
    ])
  })

  it('marks a page that is drawn as any other because its table would take the pages together past the most, and no other', async () => {
    const three = await opened(file(chainPage(400), chainPage(400), chainPage(400)), 'rows.drawio')
    expect(sankeysAmong(three.pages)).toEqual([
      { number: 1, bands: 399 },
      { number: 2, bands: 399 },
      { number: 3, notUsed: true },
    ])
    // A text of which no Sankey is made, and a table past what a Mermaid Sankey may hold, are no table that was not used.
    expect((await opened(drawn(mermaidPicture('m', kept('flowchart LR\nYard --> Dock'))))).tableNotUsed).toBeUndefined()
    expect((await opened(drawn(mermaidPicture('m', kept(chain(IMPORT_LIMITS.laidOfEach + 1)))))).tableNotUsed).toBeUndefined()
  })

  it('opens the first text of a page that is one of a Sankey, and counts what else the page holds as not read', async () => {
    const other = 'sankey\nQuarry,Kiln,5\n'
    const crowded = drawn(box('a', 'Yard', 0, 0), box('b', 'Dock', 240, 0), arrow('e', 'a', 'b'), mermaidPicture('f', kept('flowchart LR\nYard --> Dock'), 200), mermaidPicture('m', kept(GRAIN), 700), mermaidPicture('n', kept(other), 1200))
    const { doc, leftOut, counts } = await opened(crowded)
    expect(bandsOf(doc)).toEqual(GRAIN_BANDS)
    expect(counts).toEqual({ shapes: 4, connectors: 3, pages: 1 })
    // Two boxes, their connector and the two other pictures.
    expect(leftOut).toEqual([{ kind: 'notRead', count: 5 }])
  })

  it('counts a row of the table that does not read with what was not read', async () => {
    const { doc, leftOut } = await opened(drawn(mermaidPicture('m', kept(`${GRAIN}Mill,Mill,5\nBran\n`))))
    expect(bandsOf(doc)).toEqual(GRAIN_BANDS)
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('names the diagram of a file of one such page as the diagram of any draw.io file is named', async () => {
    const table = drawn(mermaidPicture('m', kept(GRAIN)))
    const plain = drawn(box('a', 'Yard', 0, 0))
    // A file name with a colour of a terminal, a bell and a mark that turns the line; one that is an ending alone.
    for (const name of [`fl${sign(0x1b)}[31m${sign(0x7, 0x202e)}o.drawio`, '.drawio']) {
      const { sankey, doc } = await opened(table, name)
      expect(sankey).toEqual({ bands: 3 })
      expect(doc.name).toBe((await opened(plain, name)).doc.name)
      expect(doc.name).not.toContain(sign(0x202e))
    }
  })

  it('counts each thing of the page that is not drawn, whatever cell keeps the table', async () => {
    /** A wrapper that keeps the table, around a cell of these attributes. */
    const keeps = (attributes: string, id = 'm'): string => wrapped('UserObject', `label="" mermaidData="${written(kept(GRAIN))}" id="${id}"`, cell(attributes))
    const yard = box('a', 'Yard', 0, 0)
    const notRead = async (fixture: string): Promise<number> => {
      const { sankey, count } = await opened(fixture)
      expect(sankey).toEqual({ bands: 3 })
      return count('notRead')
    }
    // The picture of the table is not counted, and neither is a connector that keeps it between two shapes.
    expect(await notRead(drawn(yard, mermaidPicture('m', kept(GRAIN), 200)))).toBe(1)
    expect(await notRead(drawn(yard, box('b', 'Dock', 240, 0), keeps('edge="1" parent="1" source="a" target="b"')))).toBe(2)
    // A cell that is no shape and no connector of the page keeps the table: the one shape is left out, and said.
    expect(await notRead(drawn(keeps('parent="0"', 'upper'), box('a', 'Yard', 0, 0, '', 'upper')))).toBe(1)
    expect(await notRead(drawn(yard, keeps('vertex="1" parent="1" visible="0"')))).toBe(1)
    expect(await notRead(drawn(yard, keeps('edge="1" parent="1"')))).toBe(1)
    expect(await notRead(file(`<mxGraphModel><root>${keeps('', '0')}<mxCell id="1" parent="0"/>${yard}</root></mxGraphModel>`))).toBe(1)
  })

  it('reads no text that a plain cell writes under the same name', async () => {
    await opensAsAPicture(drawn(cell(`id="m" value="" mermaidData="${written(kept(GRAIN))}" style="shape=image;image=data:image/svg+xml,PHN2Zy8+" vertex="1" parent="1"`, geometry(0, 0, 600, 400))))
  })
})

describe('what is said of the pages that are a Sankey', () => {
  /** A file of so many pages, all opened, each a Sankey of 1,000 bands. */
  const allSankeys = (pages: number): string =>
    openedSays('plan.drawio', { inFile: pages, opened: pages, notOpened: [], asSankey: Array.from({ length: pages }, (_, at) => ({ number: at + 1, bands: 1000 })) }, [])

  it('says them in one sentence of the message of a file that was opened, after what was opened and before what was left out', () => {
    const one = openedSays('plan.drawio', { ...ONE_PAGE, asSankey: [{ number: 1, bands: 3 }] }, [])
    expect(one).toBe('Opened “plan.drawio” as a new diagram. Page 1 is a Sankey from the table in the file: 3 bands. The draw.io file stays as it is.')
    const several = openedSays('plan.drawio', { inFile: 3, opened: 3, notOpened: [], asSankey: [{ number: 2, bands: 1 }, { number: 3, bands: 1200 }] }, [{ kind: 'notRead', count: 2 }])
    expect(several).toBe(
      'Opened the 3 pages of “plan.drawio” as tabs. Pages 2 and 3 are Sankeys from the tables in the file: 1,201 bands in all. Left out in all: 2 other things that were not read. The draw.io file stays as it is.',
    )
  })

  it('names three pages at the most by their numbers, and then says how many more', () => {
    expect(allSankeys(3)).toBe('Opened the 3 pages of “plan.drawio” as tabs. Pages 1, 2 and 3 are Sankeys from the tables in the file: 3,000 bands in all. The draw.io file stays as it is.')
    expect(allSankeys(4)).toContain(' Pages 1, 2, 3 and 1 more are Sankeys from the tables in the file: 4,000 bands in all.')
    expect(allSankeys(12)).toBe('Opened the 12 pages of “plan.drawio” as tabs. Pages 1, 2, 3 and 9 more are Sankeys from the tables in the file: 12,000 bands in all. The draw.io file stays as it is.')
  })

  it('begins no sentence of the message with the word that the sentence before it begins with', () => {
    const firstWords = (allSankeys(12).match(/(?:^|\. )([A-Z][a-z]*)/g) ?? []).map((found) => found.replace('. ', ''))
    expect(firstWords).toEqual(['Opened', 'Pages', 'The'])
  })

  it('says after them the pages whose table was not used, in the message and in the lines of a command', async () => {
    const three = await opened(file(chainPage(400), chainPage(400), chainPage(400)), 'rows.drawio')
    const notUsed = 'The Sankey table of page 3 was not used: it would take the file past 1,000 shapes or connectors.'
    expect(openedSays('rows.drawio', { inFile: 3, opened: 3, notOpened: [], asSankey: sankeysAmong(three.pages) }, leftOutInAll(three.pages))).toBe(
      `Opened the 3 pages of “rows.drawio” as tabs. Pages 1 and 2 are Sankeys from the tables in the file: 798 bands in all. ${notUsed} Left out in all: 1 picture, now a plain box; links and details of 1 shape. The draw.io file stays as it is.`,
    )
    expect(answerOf(three, 'rows.drawio', BY).pages[2].lines).toEqual(['Page 3: 1 shape, 0 connectors.', notUsed, 'Left out: 1 picture, now a plain box.', 'Left out: links and details of 1 shape.'])
    const two = openedSays('plan.drawio', { inFile: 3, opened: 3, notOpened: [], asSankey: [{ number: 2, notUsed: true }, { number: 3, notUsed: true }] }, [])
    expect(two).toBe('Opened the 3 pages of “plan.drawio” as tabs. The Sankey tables of pages 2 and 3 were not used: they would take the file past 1,000 shapes or connectors. The draw.io file stays as it is.')
  })

  it('says it in a line of the answer of a command, after the line of the page, and after the pages how to open every page as shapes', async () => {
    const answer = await read(drawn(mermaidPicture('m', kept(GRAIN))))
    if ('refused' in answer) throw new Error('refused')
    const { pages, after } = answerOf(answer, 'plan.drawio', BY)
    expect(pages[0].lines).toEqual(['Read “plan.drawio”: 1 page, 4 shapes, 3 connectors.', 'Page 1 is a Sankey from the table in the file: 3 bands.'])
    expect(after).toEqual(['To open every page as shapes and connectors instead, add --as-shapes.'])
  })
})

describe('a Mermaid text of which no Sankey is made', () => {
  const rows = (count: number, row: (at: number) => string): string => `sankey\n${Array.from({ length: count }, (_, at) => row(at)).join('\n')}\n`

  it.each([
    ['a flowchart', 'flowchart LR\nField --> Mill'],
    ['the word over no row', 'sankey-beta\n'],
    ['the word over rows of which none reads', 'sankey\nField\nMill\n'],
    ['one row more than a table may have', rows(SANKEY_TABLE_LIMITS.rows + 1, (at) => `a,b${at % 7},1`)],
    ['more bars than a drawing that is laid out here holds', rows(IMPORT_LIMITS.laidOfEach / 2 + 1, (at) => `a${at},b${at},1`)],
  ])('opens the page as before where the text is %s', async (_, text) => {
    await opensAsAPicture(drawn(mermaidPicture('m', kept(text))))
  })
})

describe('a value of a stranger under the name of the Mermaid text', () => {
  const table = JSON.stringify('sankey\nField,Mill,90')

  it.each([
    ['no JSON', 'sankey\nField,Mill,90'],
    ['JSON that ends early', '{"data":'],
    ['a text alone', table],
    ['a list', `[${table}]`],
    ['nothing', 'null'],
    ['a number under the name', '{"data":7}'],
    ['nothing under the name', '{"data":null}'],
    ['a list under the name', `{"data":[${table}]}`],
    ['an object under the name', `{"data":{"data":${table}}}`],
    ['the name in other letters', `{"Data":${table}}`],
    ['the name under the name of what every object comes from', `{"__proto__":{"data":${table}}}`],
    ['lists inside each other, as deep as a value is long', `${'['.repeat(30_000)}${']'.repeat(30_000)}`],
    ['objects inside each other', `${'{"data":'.repeat(7_000)}1${'}'.repeat(7_000)}`],
  ])('opens the page as before where the value is %s', async (_, value) => {
    await opensAsAPicture(drawn(mermaidPicture('m', value)))
  })

  it('makes names of a table whose names are made of signs that steer a line, tags and signs that no line shows', async () => {
    const turned = `${sign(0x202e)}Mill${sign(0x202c)}`
    const tagged = `${sign(60)}script${sign(62)}Flour${sign(60, 47)}script${sign(62)}`
    const unseen = `Bran${sign(0x200b, 0xfeff)}${sign(7)}`
    const { doc, sankey } = await opened(drawn(mermaidPicture('m', kept(`sankey\n${turned},${tagged},70\n${turned},${unseen},20\n`))))
    expect(sankey).toEqual({ bands: 2 })
    for (const { label } of Object.values(doc.nodes)) expect([...label].every((one) => (one.codePointAt(0) as number) >= 32 && one !== sign(127))).toBe(true)
    expect(openedSays('plan.drawio', { ...ONE_PAGE, asSankey: [{ number: 1, bands: 2 }] }, [])).not.toMatch(/Mill|Flour|Bran|script/)
  })

  it('reads a value of as many bytes as the walk hands whole, and parses nothing of one byte more or of a megabyte', async () => {
    const padded = (bytes: number): string => {
      const short = JSON.stringify({ data: `${GRAIN}%% ` })
      return JSON.stringify({ data: `${GRAIN}%% ${'x'.repeat(bytes - short.length)}` })
    }
    expect(padded(DRAWIO_LIMITS.labelBytes).length).toBe(DRAWIO_LIMITS.labelBytes)
    expect((await opened(drawn(mermaidPicture('m', padded(DRAWIO_LIMITS.labelBytes))))).sankey).toEqual({ bands: 3 })
    const parse = vi.spyOn(JSON, 'parse')
    try {
      await opensAsAPicture(drawn(mermaidPicture('m', padded(DRAWIO_LIMITS.labelBytes + 1))))
      await opensAsAPicture(drawn(mermaidPicture('m', padded(DRAWIO_LIMITS.megabyte))))
      expect(parse).not.toHaveBeenCalled()
    } finally {
      parse.mockRestore()
    }
  })

  it('takes a value whose bytes are no text for no table', async () => {
    const bytes = bytesOf(drawn(mermaidPicture('m', kept(GRAIN))))
    const at = new TextDecoder().decode(bytes).indexOf('Field')
    bytes[at] = 0xff
    await opensAsAPicture(bytes)
  })
})

holdsOfEveryFixture(26)
