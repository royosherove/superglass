import { describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { notMeantToRun } from '../../model/notMeantToRun'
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

  it('opens in the drawing of a file: named after the file, on one layer, marked as every imported drawing, its frame around the middle of the page', async () => {
    const { doc } = await opened(sankey(ORCHARD), '/opt/plans/flows.mermaid')
    expect(doc.name).toBe('flows')
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Layer 1'])
    expect(notMeantToRun(doc)).toBe(true)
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
