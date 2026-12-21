import { expect, it } from 'vitest'
import { saidAlone } from '../../drop/words'
import { parseDocument } from '../../model/validate'
import { leftOutInAll, readDrawio, sankeysAmong } from '../index'
import type { DrawioRead } from '../index'
import { LEFT_OUT_KINDS } from '../kinds'
import type { LeftOutKind } from '../kinds'
import { openedSays, refusedSays } from '../words'
import type { PagesOpened } from '../words'
import { NO_THREAT_MODEL, THREAT_FIGURES } from './threatFigures'

/** A cell with the elements inside it. */
export const cell = (attributes: string, inside = ''): string => `<mxCell ${attributes}>${inside}</mxCell>`

export const geometry = (x: number | string, y: number | string, width: number | string = 120, height: number | string = 60): string =>
  `<mxGeometry x="${x}" y="${y}" width="${width}" height="${height}" as="geometry"/>`

/** A shape of a style at a place, under the first layer unless a parent is named. */
export const box = (id: string, label: string, x: number, y: number, style = '', parent = '1'): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="${parent}"`, geometry(x, y))

/** A connector between two cells. */
export const arrow = (id: string, source: string, target: string, style = '', label = ''): string =>
  cell(`id="${id}" value="${label}" style="${style}" edge="1" parent="1" source="${source}" target="${target}"`, '<mxGeometry relative="1" as="geometry"/>')

/** An element that wraps one cell which carries a link or details: `UserObject` or `object`, with the id and the label of the cell. */
export const wrapped = (name: string, attributes: string, inside = ''): string => `<${name} ${attributes}>${inside}</${name}>`

/** A text as the value of an attribute. */
export const written = (text: string): string => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/\n/g, '&#10;')

/** A picture as draw.io draws one of a Mermaid text: its wrapper carries what the text was kept as, and its cell the picture. */
export const mermaidPicture = (id: string, kept: string, y = 0, name = 'UserObject'): string =>
  wrapped(name, `label="" mermaidData="${written(kept)}" id="${id}"`, cell('style="shape=image;image=data:image/svg+xml,PHN2Zy8+" vertex="1" parent="1"', geometry(0, y, 600, 400)))

/** A shape whose label is written with two placeholders, and the label that a diagram keeps of it. */
export const FILLED = {
  shape: wrapped('object', 'label="%team% api&#10;[%tier%]" placeholders="1" team="Payments" tier="Gold" id="u"', cell('vertex="1" parent="1"', geometry(0, 0))),
  label: 'Payments api\n[Gold]',
}

/** A point of a geometry that is an end of its connector. */
export const point = (as: 'sourcePoint' | 'targetPoint', x: number, y: number): string => `<mxPoint x="${x}" y="${y}" as="${as}"/>`

/** A connector that is tied as its attributes say, with the points of its free ends. */
export const line = (id: string, ties: string, points: string, style: string, label = ''): string =>
  cell(`id="${id}" value="${label}" style="${style}" edge="1" parent="1" ${ties}`, `<mxGeometry relative="1" as="geometry">${points}</mxGeometry>`)

/** A thin dark bar. */
export const bar = (id: string, label: string, x: number, y: number, width: number, height: number): string =>
  cell(`id="${id}" value="${label}" style="fillColor=#1f2933;strokeColor=none" vertex="1" parent="1"`, geometry(x, y, width, height))

/** The style of a connector that is drawn as a body in its fill, of a width where one is said. */
export const ribbon = (width?: number): string => `shape=filledEdge;fillColor=#cfe8d8;strokeColor=#3f7f5a;endArrow=none;edgeStyle=entityRelationEdgeStyle${width === undefined ? '' : `;strokeWidth=${width}`}`

/** One page: the first cell, the first layer and the cells of a row. */
export const page = (...cells: string[]): string => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel>`

/** A file of pages. */
export const file = (...pages: string[]): string => `<mxfile>${pages.map((one) => `<diagram>${one}</diagram>`).join('')}</mxfile>`

/** A file of one page with these cells. */
export const drawn = (...cells: string[]): string => file(page(...cells))

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

/** Bytes as a raw deflate stream, made by the platform. */
export async function deflated(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  void writer.write(new Uint8Array(bytes))
  void writer.close()
  const reader = stream.readable.getReader()
  const pieces: Uint8Array[] = []
  for (let next = await reader.read(); !next.done; next = await reader.read()) pieces.push(next.value)
  const all = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  pieces.reduce((at, piece) => (all.set(piece, at), at + piece.length), 0)
  return all
}

/** Bytes in base64. */
export function base64Of(bytes: Uint8Array): string {
  let letters = ''
  for (const byte of bytes) letters += String.fromCharCode(byte)
  return btoa(letters)
}

/** The words of a page in the compressed form: its text in percent-encoding, as a raw deflate stream, in base64. */
export const packed = async (text: string): Promise<string> => base64Of(await deflated(bytesOf(encodeURIComponent(text))))

/** A file of one page, opened. */
export const ONE_PAGE: PagesOpened = { inFile: 1, opened: 1, notOpened: [] }

interface Seen {
  bytes: Uint8Array
  name: string
  read: DrawioRead
}

/** Every fixture that the rows of one file read. */
const seen: Seen[] = []

/** What the face says of a fixture, which the rows at the end of the file then hold too. */
export async function read(fixture: string | Uint8Array, name = 'plan.drawio'): Promise<DrawioRead> {
  const bytes = typeof fixture === 'string' ? bytesOf(fixture) : fixture
  const answer = await readDrawio(bytes, name)
  seen.push({ bytes, name, read: answer })
  return answer
}

/** A fixture that is read into diagrams: the first page that is one, with how many pages the file has, and every page. */
export async function opened(fixture: string | Uint8Array, name?: string) {
  const answer = await read(fixture, name)
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  const [first] = answer.pages
  const nodes = Object.values(first.doc.nodes)
  const edges = Object.values(first.doc.edges)
  const count = (kind: LeftOutKind): number => first.leftOut.find((one) => one.kind === kind)?.count ?? 0
  return { ...answer, ...first, counts: { ...first.counts, pages: answer.inFile }, nodes, edges, labels: nodes.map((node) => node.label), count }
}

/** Why a fixture is refused. */
export async function refused(fixture: string | Uint8Array, name?: string) {
  const answer = await read(fixture, name)
  if (!('refused' in answer)) throw new Error('read into a diagram')
  return answer.refused
}

const said = ({ name, read: answer }: Seen): string =>
  'refused' in answer ? refusedSays(name, answer.refused, 'opened') : openedSays(name, { inFile: answer.inFile, opened: answer.pages.length, notOpened: answer.notOpened, asSankey: sankeysAmong(answer.pages) }, leftOutInAll(answer.pages))

/** An answer with the ids of its diagrams taken out: every reading gives a diagram an id of its own. */
export const withoutIds = (answer: DrawioRead): unknown => ('refused' in answer ? answer : { ...answer, pages: answer.pages.map((page) => ({ ...page, doc: { ...page.doc, id: '' } })) })

/** The words that a fixture writes as a label, an id, a link or a tooltip, three letters or more. */
function wordsOf(bytes: Uint8Array): string[] {
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, 100_000))
  return [...text.matchAll(/\b(?:value|id|label|link|tooltip)="([^"]*)"/g)].flatMap(([, written]) => written.match(/[A-Za-z_]{3,}/g) ?? [])
}

/**
 * The pages of the fixtures of a file that are threat models, and how many shapes of each shape of the pack and of
 * each kind they hold together, in the order of the names.
 */
function threatFigures(): string {
  const models = seen
    .flatMap(({ read: answer }) => ('refused' in answer ? [] : answer.pages))
    .filter(({ doc }) => Object.values(doc.nodes).some(({ concept }) => concept?.startsWith('threat-')))
  if (models.length === 0) return NO_THREAT_MODEL
  const counts = new Map<string, number>()
  for (const { doc } of models) {
    for (const { kind, concept } of Object.values(doc.nodes)) counts.set(concept ?? kind, (counts.get(concept ?? kind) ?? 0) + 1)
  }
  const shapes = [...counts].sort(([one], [other]) => (one < other ? -1 : 1)).map(([name, count]) => `${name} ${count}`)
  return `${models.length} pages: ${shapes.join(', ')}`
}

/**
 * The rows that hold of every fixture of a file. They stand last in it. `sankeyPages`: how many pages of its
 * fixtures the file writes to open as a Sankey. `loosePages`: how many it writes to draw one of loose pieces.
 */
export function holdsOfEveryFixture(sankeyPages = 0, loosePages = 0): void {
  it(`opens ${sankeyPages === 0 ? 'no page' : `${sankeyPages} pages`} of its fixtures as a Sankey`, () => {
    const pages = seen.flatMap(({ read: answer }) => ('refused' in answer ? [] : answer.pages))
    expect(pages.filter((one) => one.sankey).length).toBe(sankeyPages)
  })

  it(`tells ${loosePages === 0 ? 'no page' : `${loosePages} pages`} of its fixtures as a drawing of a Sankey made of loose pieces`, () => {
    const pages = seen.flatMap(({ read: answer }) => ('refused' in answer ? [] : answer.pages))
    expect(pages.filter((one) => one.loosePieces).length).toBe(loosePages)
  })

  it('reads the threat models of its fixtures to the shapes and the kinds that the table of the figures holds', () => {
    const file = expect.getState().testPath?.split('/').pop() ?? ''
    expect(threatFigures()).toBe(THREAT_FIGURES[file] ?? NO_THREAT_MODEL)
  })

  it('makes of every fixture a refusal or a diagram that is read back as it is, with no repair and no warning', { timeout: 120_000 }, () => {
    expect(seen.length).toBeGreaterThan(0)
    for (const { read: answer } of seen) {
      if ('refused' in answer) continue
      for (const { doc } of answer.pages) {
        const back = parseDocument(JSON.parse(JSON.stringify(doc)))
        expect({ repairs: back.repairs, warnings: back.warnings, kept: back.kept }).toEqual({ repairs: 0, warnings: [], kept: [] })
        expect(back.doc).toEqual(JSON.parse(JSON.stringify(doc)))
      }
    }
  })

  it('makes the same diagram of the same bytes twice, its own id aside', { timeout: 120_000 }, async () => {
    for (const { bytes, name, read: answer } of seen) {
      expect(withoutIds(await readDrawio(bytes, name))).toEqual(withoutIds(answer))
    }
  })

  it('counts what is left out of every fixture under the kinds of the list alone', () => {
    for (const { read: answer } of seen) {
      if ('refused' in answer) continue
      for (const { kind, count } of leftOutInAll(answer.pages)) {
        expect(LEFT_OUT_KINDS).toContain(kind)
        expect(count).toBeGreaterThan(0)
      }
    }
  })

  it('says of every fixture one sentence that holds no word of the file but its name', () => {
    for (const one of seen) {
      const sentence = said(one).replace(saidAlone(one.name, ''), '')
      const inName = one.name.toLowerCase()
      for (const word of wordsOf(one.bytes)) {
        if (!inName.includes(word.toLowerCase())) expect(sentence.toLowerCase()).not.toContain(word.toLowerCase())
      }
    }
  })
}
