import { describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { saysNoWork } from '../../model/saysNoWork'
import { readSankeys } from '../../model/sankey'
import { sankeyMade, withSankeyParts } from '../../model/sankeyMade'
import { readSankeyTable, SANKEY_TABLE_LIMITS } from '../../model/sankeyTable'
import type { ArchDocument } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import type { Imported, ImportProgress } from '../result'
import { importer } from './index'
import { SANKEY_WORDS } from './kinds'
import { MERMAID_LIMITS } from './limits'
import { bytesOf, many, tag } from './testing/text'
import { walk } from './walk'

/** A Mermaid file that is a Sankey opens as one Sankey, read by the reader of pasted tables and held to its bounds and to those of every import. */

type Opened = Extract<Imported, { doc: ArchDocument }>

const sankey = (rows: readonly string[], header = 'sankey-beta'): string => `${[header, ...rows].join('\n')}\n`
const read = (text: string, fileName = 'flows.mmd'): Promise<Imported> => importer.read(bytesOf(text), fileName)
async function opened(text: string, fileName?: string): Promise<Opened> {
  const out = await read(text, fileName)
  if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
  return out
}
const refusal = async (text: string): Promise<unknown> => {
  const out = await read(text)
  return 'refused' in out ? out.refused : null
}

/** What a diagram holds of its one Sankey: the names of the bars in their order, each band as from, to and amount, and the unit. */
function held(doc: Pick<ArchDocument, 'nodes' | 'edges' | 'sankeys'>): { bars: string[]; bands: Array<[string, string, number]>; unit: string | undefined } {
  const all = readSankeys(doc)
  expect(all.sankeys).toHaveLength(1)
  const [{ id, unit }] = all.sankeys
  const bands = all.bandsOf(id).map((band): [string, string, number] => [doc.nodes[band.source.nodeId].label, doc.nodes[band.target.nodeId].label, band.value])
  return { bars: all.barsOf(id).map((bar) => bar.label), bands, unit }
}

/** The diagram that was opened, letter for letter, without the id that every new diagram is dealt by chance. */
const lettersOf = ({ doc }: Opened): string => JSON.stringify({ ...doc, id: '' })

const ORCHARD = ['Orchard,Press,120 kg', 'Orchard,Market,45 kg', 'Press,Bottles,90 kg', 'Press,Compost,30 kg']

describe('a Mermaid file that is a Sankey', () => {
  it.each(SANKEY_WORDS)('opens under the header %s as one Sankey: a bar for each name, a band for each pair with its amount, and the unit', async (word) => {
    const out = await opened(sankey([...ORCHARD, 'Orchard,Press,5 kg'], word))
    expect(held(out.doc)).toEqual({
      bars: ['Orchard', 'Press', 'Market', 'Bottles', 'Compost'],
      bands: [
        ['Orchard', 'Press', 125],
        ['Orchard', 'Market', 45],
        ['Press', 'Bottles', 90],
        ['Press', 'Compost', 30],
      ],
      unit: 'kg',
    })
    expect(out.counts).toEqual({ parts: 1, shapes: 5, connectors: 4 })
    expect(out.leftOut).toEqual([])
    expect(out.laidOut).toBe(true)
    expect(Object.keys(out.doc.nodes)).toHaveLength(5)
    expect(Object.keys(out.doc.edges)).toHaveLength(4)
  })

  it.each(SANKEY_WORDS)('reads under the header %s what the reader of tables reads for sure: the two lists of header words do not part', (word) => {
    expect(readSankeyTable(sankey(['Orchard,Press,1'], word))).toMatchObject({ ok: true, sure: true })
  })

  it('holds the Sankey that the reader and the maker of a paste make of the same text', async () => {
    const text = sankey([...ORCHARD, 'Market,Stalls,40 kg'])
    const table = readSankeyTable(text)
    if (!table.ok) throw new Error(table.why)
    const empty = createDocument()
    let dealt = 0
    const made = sankeyMade(empty, { rows: table.rows, unit: table.unit, layer: empty.layers[0].id, at: { x: 0, z: 0 }, newId: (prefix) => `${prefix}${++dealt}` })
    if (!made.ok) throw new Error(made.why)
    expect(held((await opened(text)).doc)).toEqual(held(withSankeyParts(empty, made)))
  })

  it('opens in the drawing of a file: named after the file, on one layer, saying nothing of how work runs, its frame around the middle of the page', async () => {
    const { doc } = await opened(sankey(ORCHARD), '/opt/plans/flows.mermaid')
    expect(doc.name).toBe('flows')
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Layer 1'])
    expect(saysNoWork(doc)).toBe(true)
    expect(new Set(Object.values(doc.nodes).map((node) => node.layerId))).toEqual(new Set([doc.groundLayerId]))
    const [{ at, along, across }] = readSankeys(doc).sankeys
    expect([at.x + along / 2, at.z + across / 2]).toEqual([0, 0])
    expect(parseDocument(JSON.parse(JSON.stringify(doc)))).toMatchObject({ doc, warnings: [] })
  })

  it('makes the same drawing of the same bytes, to the letter but for the id of the diagram', async () => {
    const text = sankey(ORCHARD)
    expect(lettersOf(await opened(text))).toBe(lettersOf(await opened(text)))
  })

  it('leaves out a row that cannot be read and a row of totals, and counts them as one kind', async () => {
    const out = await opened(sankey([...ORCHARD, 'Press,Press,5', 'Market,Stalls,plenty', 'Total,,285']))
    expect(held(out.doc).bands).toHaveLength(ORCHARD.length)
    expect(out.leftOut).toEqual([{ kind: 'rows', count: 3 }])
    expect(importer.leftOut?.rows.one).toBe('1 row that could not be read')
    expect(importer.leftOut?.rows.several('3')).toBe('3 rows that could not be read')
  })

  it('steps over a front block, comments and a block of settings unread: nothing of the file says a look', async () => {
    const plain = await opened(sankey(ORCHARD))
    const dressed = await opened(['---', 'config:', '  sankey:', '    showValues: false', '    width: 4000', '---', '%% a note', ...sankey(ORCHARD).split('\n')].join('\n'))
    expect(lettersOf(dressed)).toBe(lettersOf(plain))
  })

  it('tells a listener how far the reading is, and that the drawing stands', async () => {
    const heard: ImportProgress[] = []
    await importer.read(bytesOf(sankey(ORCHARD)), 'flows.mmd', { progress: (at) => void heard.push(at) })
    expect(heard[0]).toMatchObject({ read: 0, shapes: 0, connectors: 0 })
    expect(heard.at(-1)).toMatchObject({ shapes: 5, connectors: 4 })
    expect(heard.at(-1)?.read).toBe(heard.at(-1)?.of)
  })
})

describe('a Mermaid Sankey file with signs that draw nothing', () => {
  const sign = (code: number): string => String.fromCodePoint(code)
  const SEPARATORS = [['U+2028', sign(0x2028)], ['U+2029', sign(0x2029)]] as const
  const [NO_WIDTH, LEFT_TO_RIGHT, OVERRIDE, SOFT_HYPHEN] = [sign(0x200b), sign(0x200e), sign(0x202e), sign(0x00ad)]

  it.each(SEPARATORS)('a comment that holds %s stays a comment: it draws nothing and is not counted', async (_, separator) => {
    const out = await opened(sankey(['Quay,Shed,5', `%% a note${separator}Yard,Gate,500`]))
    expect(held(out.doc)).toEqual({ bars: ['Quay', 'Shed'], bands: [['Quay', 'Shed', 5]], unit: undefined })
    expect(out.leftOut).toEqual([])
  })

  it.each(SEPARATORS)('%s inside a name is a blank and ends no row', async (_, separator) => {
    const out = await opened(sankey([`North${separator}quay,Shed,500`, `"Old${separator}yard",Shed,2`]))
    expect(held(out.doc).bands).toEqual([
      ['North quay', 'Shed', 500],
      ['Old yard', 'Shed', 2],
    ])
    expect(out.leftOut).toEqual([])
  })

  it.each(SEPARATORS)('two rows on one line of the file, parted by %s, are not two rows', async (_, separator) => {
    const { bars, bands } = held((await opened(sankey(['Quay,Shed,5', `Yard,Gate,7 t${separator}Mill,Silo,9`]))).doc)
    expect(bars.filter((bar) => bar === 'Mill' || bar === 'Silo')).toEqual([])
    expect(bands.map(([, , amount]) => amount)).not.toContain(9)
  })

  it.each([
    ['a space of no width between two digits', `5${NO_WIDTH}0`],
    ['an override between two digits', `1${OVERRIDE}05`],
    ['a soft hyphen between two digits', `1${SOFT_HYPHEN}5`],
  ])('an amount with %s is no number: its row is counted as not read', async (_, amount) => {
    const out = await opened(sankey(['Quay,Shed,5', `Yard,Gate,${amount}`]))
    expect(held(out.doc)).toEqual({ bars: ['Quay', 'Shed'], bands: [['Quay', 'Shed', 5]], unit: undefined })
    expect(out.leftOut).toEqual([{ kind: 'rows', count: 1 }])
  })

  it.each([
    ['between the letter of a power of ten and its digits', `1e${NO_WIDTH}3`],
    ['before the letter of a power of ten', `2${OVERRIDE}E6`],
    ['beside the decimal mark', `1.${SOFT_HYPHEN}5 kg`],
  ])('an amount with a sign that shows nothing %s is no number: its row is counted as not read', async (_, amount) => {
    const out = await opened(sankey(['Well,Tank,5', `Field,Tank,${amount}`, 'Tank,Barn,4']))
    expect(held(out.doc).bands).toEqual([['Well', 'Tank', 5], ['Tank', 'Barn', 4]])
    expect(out.leftOut).toEqual([{ kind: 'rows', count: 1 }])
  })

  it.each([
    ['a mark of direction before it', `${LEFT_TO_RIGHT}50`],
    ['a space of no width after it', `50${NO_WIDTH}`],
  ])('an amount with %s reads as the number that shows', async (_, amount) => {
    const out = await opened(sankey(['Well,Tank,5', `Field,Tank,${amount}`]))
    expect(held(out.doc).bands).toEqual([['Well', 'Tank', 5], ['Field', 'Tank', 50]])
    expect(out.leftOut).toEqual([])
  })

  it('an amount with such a sign behind its multiplier, inside its unit or behind it reads as it shows, and the drawing keeps no sign', async () => {
    const out = await opened(sankey(['Well,Tank,5 kg', `Field,Tank,2k${NO_WIDTH} k${OVERRIDE}g`, `Tank,Barn,4 kg${SOFT_HYPHEN}`]))
    const { bands, unit } = held(out.doc)
    expect(bands).toEqual([['Well', 'Tank', 5], ['Field', 'Tank', 2000], ['Tank', 'Barn', 4]])
    expect(unit).toBe('kg')
    expect(out.leftOut).toEqual([])
    for (const mark of [NO_WIDTH, OVERRIDE, SOFT_HYPHEN]) expect(JSON.stringify(out.doc)).not.toContain(mark)
  })

  it('a first row whose amount holds such a sign is read as no other number', async () => {
    const { bands } = held((await opened(sankey([`Quay,Shed,5${NO_WIDTH}0`, 'Yard,Gate,7', 'Mill,Silo,2']))).doc)
    expect(bands).toEqual([
      ['Yard', 'Gate', 7],
      ['Mill', 'Silo', 2],
    ])
  })

  it('two names that read the same are one bar with both amounts; a row that then runs from a bar to itself, names no bar or holds too much is counted', async () => {
    const most = 900_000_000_000_000
    const rows = ['Quay,Shed,5', `Qu${NO_WIDTH}ay,Shed,7`, `Shed,Sh${LEFT_TO_RIGHT}ed,3`, `${NO_WIDTH},Gate,4`, `Yard,Gate,${most}`, `Ya${SOFT_HYPHEN}rd,Gate,${most}`]
    const out = await opened(sankey(rows))
    expect(held(out.doc)).toEqual({
      bars: ['Quay', 'Shed', 'Yard', 'Gate'],
      bands: [
        ['Quay', 'Shed', 12],
        ['Yard', 'Gate', most],
      ],
      unit: undefined,
    })
    expect(out.leftOut).toEqual([{ kind: 'rows', count: 3 }])
  })
})

describe('a Mermaid Sankey file that is not opened', () => {
  const pair = 'Orchard,Press,1'

  it('takes a text of as many characters as a table may have and refuses one more', async () => {
    const most = SANKEY_TABLE_LIMITS.characters
    const padded = (length: number): string => {
      const text = sankey([pair])
      return `${text}%%${'x'.repeat(length - text.length - 2)}`
    }
    expect(padded(most)).toHaveLength(most)
    expect(held((await opened(padded(most))).doc).bands).toEqual([['Orchard', 'Press', 1]])
    expect(await refusal(padded(most + 1))).toEqual({ kind: 'own', key: 'sankeyCharacters' })
    expect(importer.refusals?.sankeyCharacters).toEqual({ why: 'is too long for a Sankey (100,000 characters at the most)' })
  })

  it('takes as many rows as a table may have and refuses one more', async () => {
    const most = SANKEY_TABLE_LIMITS.rows
    expect(held((await opened(sankey(many(most, () => pair)))).doc).bands).toEqual([['Orchard', 'Press', most]])
    expect(await refusal(sankey(many(most + 1, () => pair)))).toEqual({ kind: 'own', key: 'sankeyRows' })
    expect(importer.refusals?.sankeyRows).toEqual({ why: 'is too long for a Sankey (2,000 rows at the most)' })
  })

  it('takes as many bars and as many bands as an import that is laid out here may hold, and refuses one more of either', async () => {
    const most = IMPORT_LIMITS.laidOfEach
    const chain = (bands: number): string[] => many(bands, (n) => `stop ${n},stop ${n + 1},1`)
    expect((await opened(sankey(chain(most - 1)))).counts).toEqual({ parts: 1, shapes: most, connectors: most - 1 })
    expect(await refusal(sankey(chain(most)))).toEqual({ kind: 'tooMany', shapes: most + 1, connectors: most, most })
    const names = 46
    const web = many(names, (from) => many(names - from, (step) => `site ${from},site ${from + step},1`)).flat()
    expect((await opened(sankey(web.slice(0, most)))).counts).toEqual({ parts: 1, shapes: names, connectors: most })
    expect(await refusal(sankey(web.slice(0, most + 1)))).toEqual({ kind: 'tooMany', shapes: names, connectors: most + 1, most })
  })

  it('refuses a header over no row that reads as a file with nothing drawn', async () => {
    expect(await refusal(sankey([]))).toEqual({ kind: 'nothingDrawn' })
    expect(await refusal(sankey(['Press,Press,5', 'Market,Stalls,plenty']))).toEqual({ kind: 'nothingDrawn' })
  })

  it('refuses a file over the bound of a Mermaid file and bytes that are no text, as a flowchart', async () => {
    const tooLarge = new Uint8Array(MERMAID_LIMITS.fileBytes + 1)
    tooLarge.set(bytesOf(sankey([pair])))
    expect(await importer.read(tooLarge, 'flows.mmd')).toEqual({ refused: { kind: 'tooLarge' } })
    expect(await importer.read(Uint8Array.of(...bytesOf(sankey([pair])), 0xff), 'flows.mmd')).toEqual({ refused: { kind: 'notText' } })
  })

  it('hands no text to the reader of tables that stands under another header or under none', async () => {
    expect(await refusal(`${ORCHARD.join('\n')}\n`)).toEqual({ kind: 'notThis' })
    expect(await refusal(sankey(ORCHARD, 'sankeys'))).toEqual({ kind: 'notThis' })
    expect(await refusal(sankey(ORCHARD, 'pie'))).toEqual({ kind: 'own', key: 'pie' })
    expect(walk(sankey(ORCHARD))).toEqual({ refused: { kind: 'notThis' } })
  })

  it('has nothing drawn where the header says a Sankey and the reader of tables does not read one for sure', async () => {
    const TAB = String.fromCodePoint(0x09)
    const directive = ['%%{init: {', '  "theme": "dark"', '}}%%', ...sankey(ORCHARD).split('\n')].join('\n')
    for (const text of [directive, sankey(ORCHARD, 'sankey-beta Orchard,Press,7'), sankey(ORCHARD, `sankey${TAB}Orchard,Press,7`)]) {
      expect(readSankeyTable(text)).not.toMatchObject({ ok: true, sure: true })
      expect(await refusal(text)).toEqual({ kind: 'nothingDrawn' })
    }
  })

  it('puts no word of the file into a refusal or into what is counted', async () => {
    const name = `Orchard ${tag('b')}`
    const refused = await read(sankey(many(IMPORT_LIMITS.laidOfEach + 1, (n) => `${name} ${n},${name} ${n + 1},1`)))
    expect(JSON.stringify(refused)).not.toContain('Orchard')
    const out = await opened(sankey([`${name},Press,1`, `${name},${name},2`]))
    expect(JSON.stringify([out.counts, out.leftOut])).not.toContain('Orchard')
  })
})
