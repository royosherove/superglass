import { describe, expect, it } from 'vitest'
import { answerOf } from './answer'
import type { Connector } from './connectors'
import { leftOutInAll, openedSays, readDrawio, sankeysAmong } from './index'
import type { DrawioAsked, DrawioRead } from './index'
import { DRAWIO_LIMITS } from './limits'
import type { Cell } from './read'
import { ofLoosePieces } from './sankey'
import type { Shape } from './shapes'
import { storesThatArePipes } from './soft'
import { NO_STYLE, styleOf } from './style'
import { arrow, box, bytesOf, drawn, file, holdsOfEveryFixture, line, mermaidPicture, page, point, read, withoutIds } from './testing/file'
import { sankeysSay } from './words'
import type { SankeyPage } from './words'

/*
 * A page that draws a Sankey of loose pieces (stretches of pipe that touch, with no band that is one thing and no
 * amount anywhere) opens as the drawing that it is, and the message says in one sentence why it is no Sankey. The
 * mark is told of the pieces of the page, their share of its shapes and the connectors that are tied to them.
 * Every drawing here is made up.
 */

/** A stretch of pipe as two long lines: its two ends are off. */
const OUTLINE = 'shape=partialRectangle;left=0;right=0;fillColor=none;html=1'
/** A stretch of pipe as a filled body: its two long sides are off, so that it meets the next with no seam. */
const BODY = 'shape=partialRectangle;top=0;bottom=0;fillColor=#cfe3f0;strokeColor=#35607a;html=1'
/** A bend as a part of a ring. */
const RING = 'shape=mxgraph.basic.partConcEllipse;startAngle=0.25;endAngle=0.5;arcWidth=0.4;fillColor=#cfe3f0;strokeColor=#35607a;html=1'
/** A hatched box that names a stage over the pipes. */
const REGION = 'fillStyle=hatch;fillColor=#e8b04a;strokeColor=none;html=1'
/** A thin curve with no head, from a corner of one piece to a corner of the next. */
const CURVE = 'curved=1;endArrow=none;strokeWidth=1;exitX=1;exitY=0;entryX=0;entryY=0'
/** A small arrow that says which way a pipe flows. */
const HEADED = 'endArrow=classic;endSize=3'

/** An arrow that is tied to nothing, between two points of the page. */
const loose = (id: string, x: number, y: number, label = ''): string => line(id, '', point('sourcePoint', x, y) + point('targetPoint', x + 40, y), HEADED, label)

/** A brewery as outline pipes: five stretches, the curves between their corners, arrows tied to nothing, two regions over them. */
const OUTLINE_PIPES = [
  box('p1', 'Wort', 0, 100, OUTLINE),
  box('p2', '', 200, 100, OUTLINE),
  box('p3', '', 400, 220, `${OUTLINE};rotation=90`),
  box('p4', 'Spent grain', 200, 340, OUTLINE),
  box('p5', '', 0, 340, OUTLINE),
  arrow('c1', 'p1', 'p2', CURVE),
  arrow('c2', 'p2', 'p3', CURVE),
  arrow('c3', 'p3', 'p4', CURVE),
  arrow('c4', 'p4', 'p5', CURVE),
  loose('d1', 20, 130),
  loose('d2', 220, 370, 'Draff'),
  box('r1', 'Mash tun', 150, 20, REGION),
  box('r2', 'Kettle', 150, 420, REGION),
]

/** The same brewery as filled pipes: stretches butted against parts of rings, no connector tied to anything. */
const FILLED_PIPES = [
  box('f1', '', 0, 0, BODY),
  box('f2', 'Wort', 120, 0, BODY),
  box('q1', '', 240, 0, RING),
  box('f3', '', 240, 60, `${BODY};rotation=90`),
  box('q2', '', 240, 120, RING),
  box('r1', 'Cellar', 0, 240, REGION),
  loose('d1', 20, 30, 'Loss'),
]

/** A flowchart of thin arrows. */
const PLAIN = [box('a', 'Ask', 0, 0), box('b', 'Answer', 240, 0), arrow('e', 'a', 'b')]

/** So many stretches of outline pipe in a row, with the cells that stand beside them. */
const stretches = (count: number, style = OUTLINE, parent = '1'): string[] => Array.from({ length: count }, (_, at) => box(`s${at}`, '', 160 * at, 0, style, parent))

type Read = Exclude<DrawioRead, { refused: unknown }>

/** What the reader makes of a fixture. With nothing asked it is one of the fixtures that the rows at the end of the file hold. */
async function pagesOf(fixture: string, asked?: DrawioAsked): Promise<Read> {
  const answer = asked === undefined ? await read(fixture) : await readDrawio(bytesOf(fixture), 'plan.drawio', { asked })
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  return answer
}

/** The page of a file of one page bears the mark. */
const marked = async (...cells: string[]): Promise<true | undefined> => (await pagesOf(drawn(...cells))).pages[0].loosePieces

const says = (answer: Read): string => openedSays('plan.drawio', { inFile: answer.inFile, opened: answer.pages.length, notOpened: answer.notOpened, asSankey: sankeysAmong(answer.pages) }, leftOutInAll(answer.pages))

const ofPieces = (...numbers: number[]): SankeyPage[] => numbers.map((number) => ({ number, loosePieces: true }))

const ONE = 'Page 1 is a drawing of a Sankey made of loose pieces. It holds no amounts, so it opened as a drawing.'
const TWO = 'Pages 1 and 2 are drawings of a Sankey made of loose pieces. They hold no amounts, so they opened as drawings.'

describe('the sentence of a draw.io page that draws a Sankey of loose pieces', () => {
  it('says one page, two pages and five pages, each as one entry', () => {
    expect(sankeysSay(ofPieces(1))).toEqual([ONE])
    expect(sankeysSay(ofPieces(1, 2))).toEqual([TWO])
    expect(sankeysSay(ofPieces(2, 3, 5, 8, 9))).toEqual(['Pages 2, 3, 5 and 2 more are drawings of a Sankey made of loose pieces. They hold no amounts, so they opened as drawings.'])
  })

  it('stands after the sentences of the pages that were turned down', () => {
    expect(sankeysSay([...ofPieces(2), { number: 1, turnedDown: 'ring' }])).toEqual(['Page 1 opened as shapes and connectors, not as a Sankey: its wide connectors lead round in a circle.', 'Page 2 is a drawing of a Sankey made of loose pieces. It holds no amounts, so it opened as a drawing.'])
  })

  it('stands in the message of an opened file after its first sentence and before what was not opened and what was left out', async () => {
    const answer = await pagesOf(file(page(...OUTLINE_PIPES), page(...FILLED_PIPES), page(...PLAIN), page()))
    expect(says(answer)).toBe(
      `Opened 3 of the 4 pages of “plan.drawio” as tabs. ${TWO} Not opened: page 4, which has nothing drawn. Left out in all: 8 other shapes, now plain boxes; 3 connectors that end on no shape; 2 icons, now plain boxes. The draw.io file stays as it is.`,
    )
  })

  it('is a line under its page in the answer of a command, in the words of one page, and no way to another reading is offered', async () => {
    const answer = await pagesOf(file(page(...PLAIN), page(...FILLED_PIPES)))
    const { pages, after } = answerOf(answer, 'plan.drawio', { shapes: 'add --as-shapes', sankey: 'add --as-sankey' })
    expect(pages.map(({ lines }) => lines.filter((one) => one.includes('loose pieces')))).toEqual([[], ['Page 2 is a drawing of a Sankey made of loose pieces. It holds no amounts, so it opened as a drawing.']])
    expect(after).toEqual([])
  })
})

describe('the mark of a draw.io page that draws a Sankey of loose pieces', () => {
  it('is borne by outline pipes: stretches with their two long sides drawn, thin curves with no head between them, arrows tied to nothing, regions over them', async () => {
    expect(await marked(...OUTLINE_PIPES)).toBe(true)
  })

  it('is borne by filled pipes: stretches butted against parts of rings, with no connector tied', async () => {
    expect(await marked(...FILLED_PIPES)).toBe(true)
  })

  it('is borne by pieces that lie in a group, which makes no shape', async () => {
    expect(await marked(box('g', '', 0, 0, 'group'), ...stretches(3, OUTLINE, 'g'))).toBe(true)
  })

  it('is borne where an arrow with a head joins two shapes that are no pieces', async () => {
    expect(await marked(...OUTLINE_PIPES, arrow('h', 'r1', 'r2', HEADED))).toBe(true)
  })

  it('is not borne by two pieces', async () => {
    expect(await marked(...stretches(2))).toBeUndefined()
  })

  it('is not borne where the pieces are fewer than half of the shapes', async () => {
    const plain = Array.from({ length: 4 }, (_, at) => box(`b${at}`, `Vat ${at}`, 160 * at, 200))
    expect(await marked(...stretches(3), ...plain)).toBeUndefined()
    expect(await marked(...stretches(3), ...plain.slice(1))).toBe(true)
  })

  it.each([
    ['at its end', arrow('h', 'r1', 'p1', HEADED)],
    ['at its start', arrow('h', 'p1', 'r1', 'startArrow=block;endArrow=none')],
    ['and one free end', line('h', 'target="p1"', point('sourcePoint', 0, 0), HEADED)],
  ])('is not borne where one connector that is tied to a piece has a head %s', async (_where, headed) => {
    expect(await marked(...OUTLINE_PIPES, headed)).toBeUndefined()
  })

  it('is not borne by the rows of a table, which have three sides off or four', async () => {
    expect(await marked(...stretches(3, 'shape=partialRectangle;top=0;left=0;bottom=0;html=1'))).toBeUndefined()
    expect(await marked(...stretches(3, 'shape=partialRectangle;top=0;left=0;bottom=0;right=0;html=1'))).toBeUndefined()
  })

  it('is not borne by an outline with one side off, or with two sides off that meet at a corner', async () => {
    expect(await marked(...stretches(3, 'shape=partialRectangle;left=0;html=1'))).toBeUndefined()
    expect(await marked(...stretches(3, 'shape=partialRectangle;left=0;top=0;html=1'))).toBeUndefined()
  })

  it('is not borne by pieces that stand on a shape', async () => {
    expect(await marked(box('t', 'Rack', 0, 0), ...stretches(3, OUTLINE, 't'))).toBeUndefined()
  })

  it('is not borne by pieces whose style was cut', async () => {
    const cut = `${OUTLINE};pad=${'p'.repeat(DRAWIO_LIMITS.styleBytes)}`
    expect(await marked(...stretches(3, cut))).toBeUndefined()
  })

  it('is not borne by pieces that are pictures', async () => {
    expect(await marked(...stretches(3, `${OUTLINE};image=data:image/svg+xml,PHN2Zy8+`))).toBeUndefined()
  })

  it('leaves a page that keeps the table of a Sankey its own sentence', async () => {
    const answer = await pagesOf(drawn(...stretches(3), mermaidPicture('m', JSON.stringify({ data: 'sankey-beta\nMalt,Wort,5\nWort,Beer,4' }), 200)))
    expect([answer.pages[0].loosePieces, answer.pages[0].sankey]).toEqual([undefined, { bands: 2 }])
    expect(says(answer)).toBe('Opened “plan.drawio” as a new diagram. Page 1 is a Sankey from the table in the file: 2 bands. Left out: 3 other things that were not read. The draw.io file stays as it is.')
  })

  it('leaves a page with enough wide connectors its own sentence', async () => {
    const thick = (width: number): string => `strokeWidth=${width};endArrow=none`
    const answer = await pagesOf(drawn(...stretches(4), arrow('w1', 's0', 's1', thick(50)), arrow('w2', 's1', 's2', thick(30)), arrow('w3', 's1', 's3', thick(20))))
    expect([answer.pages[0].loosePieces, answer.pages[0].sankey]).toEqual([undefined, { bands: 3, barsMade: 0 }])
    expect(says(answer)).not.toContain('loose pieces')
  })
})

describe('a draw.io file with pages that draw a Sankey of loose pieces', () => {
  const THREE = file(page(...OUTLINE_PIPES), page(...FILLED_PIPES), page(...PLAIN))

  it('makes the diagrams that it makes with shapes asked, which says no mark', async () => {
    const answer = await pagesOf(THREE)
    const asShapes = await pagesOf(THREE, 'shapes')
    expect(answer.pages.map(({ loosePieces }) => loosePieces)).toEqual([true, true, undefined])
    expect(asShapes.pages.map(({ loosePieces }) => loosePieces)).toEqual([undefined, undefined, undefined])
    expect(withoutIds({ ...answer, pages: answer.pages.map(({ loosePieces: _mark, ...made }) => made) })).toEqual(withoutIds(asShapes))
    expect(sankeysSay(sankeysAmong(asShapes.pages))).toEqual([])
  })

  it('makes of each page plain boxes and the connectors that are tied, and counts each stretch and each bend with the other shapes', async () => {
    const { pages } = await pagesOf(THREE)
    const kinds = ({ doc }: (typeof pages)[number]): string => Object.values(doc.nodes).map(({ kind, concept }) => concept ?? kind).join(' ')
    expect(pages.map((one) => [one.counts, kinds(one), one.leftOut])).toEqual([
      [{ shapes: 7, connectors: 4 }, 'box box box box box box box', [{ kind: 'otherShapes', count: 5 }, { kind: 'looseConnectors', count: 2 }]],
      [{ shapes: 6, connectors: 0 }, 'box box box box box box', [{ kind: 'otherShapes', count: 3 }, { kind: 'icons', count: 2 }, { kind: 'looseConnectors', count: 1 }]],
      [{ shapes: 2, connectors: 1 }, 'box box', []],
    ])
  })

  it('says of a Sankey asked in vain what it said before, and no mark', async () => {
    const asSankey = await pagesOf(THREE, 'sankey')
    expect(asSankey.pages.map(({ loosePieces, noSankey }) => [loosePieces, noSankey])).toEqual([[undefined, 'noBands'], [undefined, 'noBands'], [undefined, 'noBands']])
    expect(sankeysSay(sankeysAmong(asSankey.pages))).toEqual(['Pages 1, 2 and 3 have no wide connectors that make a Sankey: they were opened as shapes and connectors.'])
  })
})

describe('a draw.io page whose pipes are drawn as outlines', () => {
  /** What the first page of a drawing is made of: the shape of the catalogue or else the kind of each shape, and whether it bears the mark. */
  const madeOf = async (...cells: string[]): Promise<{ shapes: string[]; mark: true | undefined }> => {
    const [first] = (await pagesOf(drawn(...cells))).pages
    return { shapes: Object.values(first.doc.nodes).map(({ kind, concept }) => concept ?? kind), mark: first.loosePieces }
  }

  /** Three stretches that touch, each drawn as the store of a data flow drawing is. */
  const STORES = Array.from({ length: 3 }, (_, at) => box(`t${at}`, '', 120 * at, 0, OUTLINE))
  const AS_STORES = ['threat-data-store', 'threat-data-store', 'threat-data-store']

  it('opens as plain boxes with no shape of the pack Threat modelling among them, and says the sentence', async () => {
    const answer = await pagesOf(drawn(...OUTLINE_PIPES))
    expect(Object.values(answer.pages[0].doc.nodes).map(({ kind, concept }) => concept ?? kind)).toEqual(Array.from({ length: 7 }, () => 'box'))
    expect(says(answer)).toContain(ONE)
  })

  it('draws a stretch with its ends off as it draws a stretch with its long sides off, and counts it so', async () => {
    const withoutEnds = await pagesOf(drawn(...stretches(3)))
    const withoutSides = await pagesOf(drawn(...stretches(3, 'shape=partialRectangle;top=0;bottom=0;fillColor=none;html=1')))
    expect(withoutIds(withoutEnds)).toEqual(withoutIds(withoutSides))
    expect(withoutEnds.pages[0].leftOut).toEqual([{ kind: 'otherShapes', count: 3 }])
  })

  it.each([
    ['a process', [box('o', 'Mash', 0, 200, 'ellipse')], 'threat-process'],
    ['a flow with a head that ends on a store', [box('o', 'Malt', 0, 200), arrow('h', 'o', 't0', HEADED)], 'threat-external-entity'],
    ['a trust boundary', [box('z', '', 0, 200, 'dashed=1;fillColor=none')], 'threat-trust-boundary'],
    ['a trust line', [box('l', '', 0, 200, 'shape=requiredInterface;dashed=1')], 'threat-trust-line'],
    ['a store that its style names', [box('d', 'Orders', 0, 200, 'shape=mxgraph.dfd.dataStoreID')], 'threat-data-store'],
  ])('stays a threat model, and bears no mark, where three stores touch and the page also has %s', async (_what, more, readAs) => {
    expect(await madeOf(...STORES, ...more)).toEqual({ shapes: [...AS_STORES, readAs], mark: undefined })
  })

  it('stays a threat model where its stores are fewer than three, or fewer than half of its shapes', async () => {
    const plain = Array.from({ length: 4 }, (_, at) => box(`b${at}`, `Vat ${at}`, 160 * at, 200))
    expect((await madeOf(...STORES.slice(1))).shapes).toEqual(AS_STORES.slice(1))
    expect((await madeOf(...STORES, ...plain)).shapes).toEqual([...AS_STORES, ...plain.map(() => 'threat-external-entity')])
  })
})

describe('the rule that tells a page of loose pieces', () => {
  /** A thing whose cell counts each look at it. */
  const watched = <T extends { cell: Cell }>(thing: T, seen: { looks: number }): T =>
    Object.defineProperty({ ...thing }, 'cell', { enumerable: true, get: () => (seen.looks++, thing.cell) })

  /** A cell of a style: a shape, or else a connector. */
  const cell = (style: string, vertex: boolean): Cell => ({ ...({ id: '', parent: '1', source: '', target: '', hidden: false, value: '', x: 0, y: 0, width: 120, height: 60, bends: false, sourceAt: null, targetAt: null }), vertex, edge: !vertex, style: styleOf(style, true) })

  it('looks at each of 1,000 pieces and of 1,000 connectors that are tied to them once, and at no pair of them', () => {
    const shapes = { looks: 0 }
    const connectors = { looks: 0 }
    const parents = { looks: 0 }
    const pieces = Array.from({ length: 1_000 }, (_, row): Shape => watched({ cell: cell(OUTLINE, true), row, kind: 'box', x: 0, z: 0, width: 120, depth: 60 }, shapes))
    const joined = pieces.map((source, at): Connector => watched({ cell: cell(CURVE, false), source, target: pieces[(at + 1) % pieces.length], label: '' }, connectors))
    const onShape = (): boolean => (parents.looks++, false)
    expect(ofLoosePieces({ sankey: 'no' }, { joined, free: [] }, pieces, onShape)).toBe(true)
    expect([shapes.looks, connectors.looks, parents.looks]).toEqual([1_000, 1_000, 1_000])
  })

  it('looks at twice the shapes and the cells of a page twice as often: no shape is held against another', () => {
    const looksAt = (count: number): number => {
      const seen = { looks: 0 }
      const made = new Map<string, Shape>()
      const stores = Array.from({ length: count }, (_, row): Shape => watched({ cell: cell(OUTLINE, true), row, kind: 'box', concept: 'threat-data-store', x: 0, z: 0, width: 120, depth: 60 }, seen))
      stores.forEach((store, at) => made.set(`s${at}`, store))
      const seams = stores.map((_, at): Cell => ({ ...cell(CURVE, false), source: `s${at}`, target: `s${(at + 1) % count}` }))
      const asked = (id: string): Shape | undefined => (seen.looks++, made.get(id))
      expect(storesThatArePipes(stores, seams, () => false, asked)).toHaveLength(count)
      return seen.looks
    }
    expect(looksAt(2_000)).toBe(2 * looksAt(1_000))
  })

  it('looks at nothing of a page that is told as a Sankey', () => {
    const never = (): boolean => {
      throw new Error('looked')
    }
    const piece: Shape = { cell: { ...({} as Cell), style: { ...NO_STYLE } }, row: 0, kind: 'box', x: 0, z: 0, width: 1, depth: 1 }
    expect(ofLoosePieces({ sankey: 'table', text: '' }, { joined: [], free: [] }, [piece, piece, piece], never)).toBe(false)
  })
})

holdsOfEveryFixture(2, 15)
