import { describe, expect, it, vi } from 'vitest'
import { IMPORT_LIMITS } from '../import/limits'
import { readSankeys } from '../model/sankey'
import { SANKEY_TABLE_LIMITS } from '../model/sankeyTable'
import type { ArchDocument } from '../model/types'
import { answerOf } from './answer'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, bytesOf, cell, drawn, file, geometry, holdsOfEveryFixture, mermaidPicture, ONE_PAGE, opened, packed, page, read, written } from './testing/file'
import { openedSays } from './words'

/** The Mermaid text of a Sankey: the word, then its rows. */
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
    /** A Sankey of so many bars in a row, each feeding the next. */
    const chain = (bars: number): string => 'sankey-beta\n\n' + Array.from({ length: bars - 1 }, (_, at) => `B${at},B${at + 1},1`).join('\n') + '\n'
    const table = (bars: number): string => page(mermaidPicture('m', kept(chain(bars))))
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

  it('reads no text that a plain cell writes under the same name', async () => {
    await opensAsAPicture(drawn(cell(`id="m" value="" mermaidData="${written(kept(GRAIN))}" style="shape=image;image=data:image/svg+xml,PHN2Zy8+" vertex="1" parent="1"`, geometry(0, 0, 600, 400))))
  })
})

describe('what is said of a page that opened as a Sankey', () => {
  it('says it in the sentence of a file that was opened, after what was opened and before what was left out', async () => {
    const one = openedSays('plan.drawio', { ...ONE_PAGE, asSankey: [{ number: 1, bands: 3 }] }, [])
    expect(one).toBe('Opened “plan.drawio” as a new diagram. Opened page 1 as a Sankey from the table in the file: 3 bands. The draw.io file stays as it is.')
    const several = openedSays('plan.drawio', { inFile: 3, opened: 3, notOpened: [], asSankey: [{ number: 2, bands: 1 }, { number: 3, bands: 1200 }] }, [{ kind: 'notRead', count: 2 }])
    expect(several).toBe(
      'Opened the 3 pages of “plan.drawio” as tabs. Opened page 2 as a Sankey from the table in the file: 1 band. Opened page 3 as a Sankey from the table in the file: 1,200 bands. Left out in all: 2 other things that were not read. The draw.io file stays as it is.',
    )
  })

  it('says it in a line of the answer of a command, after the line of the page', async () => {
    const answer = await read(drawn(mermaidPicture('m', kept(GRAIN))))
    if ('refused' in answer) throw new Error('refused')
    expect(answerOf(answer, 'plan.drawio').pages[0].lines).toEqual(['Read “plan.drawio”: 1 page, 4 shapes, 3 connectors.', 'Read page 1 as a Sankey from the table in the file: 3 bands.'])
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

holdsOfEveryFixture(13)
