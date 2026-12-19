import { describe, expect, it } from 'vitest'
import { sankeysOf } from '../model/sankey'
import { leftOutInAll, openedSays, readDrawio, sankeysAmong } from './index'
import type { DrawioAsked, DrawioRead } from './index'
import { arrow, box, bytesOf, drawn, file, mermaidPicture, page, withoutIds } from './testing/file'
import { sankeysSay } from './words'

/*
 * Whoever reads a draw.io file may ask for shapes: then no page is made a Sankey, and a page that is drawn as one
 * is made as any other page and says so. Every drawing here is made up: a quarry whose mill fills a yard and a tip.
 */

const thick = (width: number, more = ''): string => `strokeWidth=${width};endArrow=none${more}`

const SHAPES = [box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), box('d', 'Tip', 480, 120)]

/** The works as a flow: the mill takes 50 and gives 30 and 20. `toTip`: the style of the line to the tip. */
const works = (toTip = thick(20)): string[] => [...SHAPES, arrow('e1', 'a', 'b', thick(50)), arrow('e2', 'b', 'c', thick(30), 'by rail'), arrow('e3', 'b', 'd', toTip)]

/** A page whose picture keeps the table of a Sankey. */
const TABLE = page(mermaidPicture('m', JSON.stringify({ data: 'sankey-beta\n\nField,Barn,40\nBarn,Market,40\n' })))

type Read = Exclude<DrawioRead, { refused: unknown }>

async function read(fixture: string, options?: { asked?: DrawioAsked }): Promise<Read> {
  const answer = await readDrawio(bytesOf(fixture), 'plan.drawio', options)
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  return answer
}

const says = (answer: Read): string => openedSays('plan.drawio', { inFile: answer.inFile, opened: answer.pages.length, notOpened: answer.notOpened, asSankey: sankeysAmong(answer.pages) }, leftOutInAll(answer.pages))

describe('a draw.io file that is read as shapes', () => {
  it('makes a page that is drawn as a Sankey of its shapes and connectors, each label kept, and marks it', async () => {
    const { pages } = await read(drawn(...works()), { asked: 'shapes' })
    const [{ doc, sankey, asShapes, counts, leftOut }] = pages
    expect({ sankey, asShapes, counts, leftOut, sankeys: sankeysOf(doc).length }).toEqual({ sankey: undefined, asShapes: true, counts: { shapes: 4, connectors: 3 }, leftOut: [], sankeys: 0 })
    expect(Object.values(doc.nodes).map(({ label }) => label)).toEqual(['Quarry', 'Mill', 'Yard', 'Tip'])
    expect(Object.values(doc.edges).map(({ label }) => label)).toContain('by rail')
  })

  it('makes it as the same page is made where one of its lines wears an arrowhead and it is no Sankey, but for that head', async () => {
    const asked = await read(drawn(...works()), { asked: 'shapes' })
    const headed = await read(drawn(...works(thick(20, ';startArrow=block'))))
    expect(headed.pages[0].sankey).toBeUndefined()
    const bare = ({ pages }: Read): unknown => {
      const { nodes, edges, layers } = pages[0].doc
      return { nodes, layers, edges: Object.values(edges).map((edge) => ({ ...edge, style: { ...edge.style, arrowStart: 'none' } })) }
    }
    expect(bare(asked)).toEqual(bare(headed))
  })

  it('makes a page that keeps the table of a Sankey as any other page, and marks it', async () => {
    const [table] = (await read(file(TABLE), { asked: 'shapes' })).pages
    expect({ sankey: table.sankey, tableNotUsed: table.tableNotUsed, asShapes: table.asShapes, sankeys: sankeysOf(table.doc).length }).toEqual({ sankey: undefined, tableNotUsed: undefined, asShapes: true, sankeys: 0 })
  })

  it('reads a page that is drawn as no Sankey as it is read with nothing asked, and does not mark it', async () => {
    const plain = drawn(...works(thick(20, ';startArrow=block')))
    const asked = await read(plain, { asked: 'shapes' })
    expect(asked.pages[0].asShapes).toBeUndefined()
    expect(withoutIds(asked)).toEqual(withoutIds(await read(plain)))
  })

  it('says of each such page that it is drawn as a Sankey and was opened as shapes and connectors, as asked', async () => {
    const one = await read(drawn(...works()), { asked: 'shapes' })
    expect(says(one)).toBe('Opened “plan.drawio” as a new diagram. Page 1 is drawn as a Sankey: it was opened as shapes and connectors, as asked. The draw.io file stays as it is.')
    const two = await read(file(page(...works()), TABLE, page(box('x', 'Alone', 0, 0))), { asked: 'shapes' })
    expect(sankeysAmong(two.pages)).toEqual([
      { number: 1, asShapes: true, loose: 0 },
      { number: 2, asShapes: true, loose: 0 },
    ])
    expect(sankeysSay(sankeysAmong(two.pages))).toEqual(['Pages 1 and 2 are drawn as Sankeys: they were opened as shapes and connectors, as asked.'])
  })
})

describe('a draw.io file that is read with nothing asked, or with shapes not asked', () => {
  it('opens a page that is drawn as a Sankey as one, by its wide connectors or by its table, and marks none', async () => {
    for (const options of [undefined, {}, { asked: undefined }]) {
      const { pages } = await read(file(page(...works()), TABLE), options)
      expect(pages.map(({ sankey, asShapes }) => [sankey, asShapes])).toEqual([
        [{ bands: 3, barsMade: 0 }, undefined],
        [{ bands: 2 }, undefined],
      ])
    }
  })
})
