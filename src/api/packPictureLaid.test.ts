import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ART_LIMITS } from '../art/parse'
import { readSentSvg } from '../art/readSvg'
import { alreadyArtwork } from '../art/writtenForFormat'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { joinsLook } from '../look/joins'
import { createDocument, createNode } from '../model/defaults'
import { everyContent } from '../model/factory'
import { shapeThemeOf } from '../model/themes'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument } from '../model/validate'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace } from '../packs/shapesHere'
import { applyOps, createFromOps } from './ops'
import { MOST_LETTERS_READ, MOST_PICTURES_READ, pictureForBatch, withPackShapesLaid } from './packsForBatch'
import { judgeSentArtwork } from './sentArtwork'
import { readPackWithPictures, readShape, wayToRead } from './testing/laidPacksKit'

/**
 * A batch that places a shape of an installed pack by its id: the shape comes with the picture of its pack
 * where that picture is written in the artwork format, as its outline with one sentence for every other
 * picture, and the batch reads each picture once, by the test of the page, within its bounds, and keeps nothing after.
 */

vi.mock('../art/writtenForFormat', async (original) => {
  const real = await original<typeof import('../art/writtenForFormat')>()
  return { ...real, alreadyArtwork: vi.fn(real.alreadyArtwork) }
})
vi.mock('../art/readSvg', async (original) => {
  const real = await original<typeof import('../art/readSvg')>()
  return { ...real, readSentSvg: vi.fn(real.readSentSvg) }
})

const WICKYARD = '/srv/wickyard'
const idOf = (file: string): string => copiedShapeId('chandlery', file)!
const SNUFFER = idOf('snuffer')
const picture = (inside: string, root = ''): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"${root}>${inside}</svg>`
const BODY = '<rect data-role="body" width="120" height="80" fill="#2f6fde"/>'
/** A picture that says a marker of the format. */
const AUTHORED = picture(`${BODY}<circle cx="60" cy="40" r="20" fill="#ffd23f"/>`)
/** The picture as a drawing keeps it. */
const KEPT = (judgeSentArtwork(AUTHORED) as { artSvg: string }).artSvg

/** A picture of sixty paths that says a marker and is this many letters long, to four letters: written out, it is some 180 letters longer. */
function sixtyPaths(letters: number): string {
  const path = (nth: number, lines: number): string => `<path data-role="body" d="M0 0${'L1 1'.repeat(lines)}Z" fill="#1122${nth + 10}"/>`
  const of = (lines: number, more: number): string => picture(Array.from({ length: 60 }, (_, nth) => path(nth, nth === 0 ? lines + more : lines)).join(''))
  const each = Math.floor((letters - of(0, 0).length) / (60 * 4))
  return of(each, Math.floor((letters - of(each, 0).length) / 4))
}

const SIZE = { width: 150, depth: 90, height: 24 }
const snuffer = readShape('snuffer', { kind: 'diamond', label: 'Snuffer', size: SIZE })
/** The askings of the way to read, in their order. */
let asked: string[]

/** Names the workspace and hands one pack whose shapes all have a picture beside them: the files of `pictures`, each with its text. */
function handed(pictures: Record<string, string>, way = true): void {
  asked = []
  const files = Object.keys(pictures)
  const shapes = files.map((file) => (file === 'snuffer' ? snuffer : readShape(file, { kind: 'diamond' })))
  const texts = new Map(Object.entries(pictures).map(([file, text]) => [`chandlery/${file}`, text]))
  keepShapesOfWorkspace(WICKYARD)([readPackWithPictures('chandlery', 'The chandlery', files, ...shapes)], way ? wayToRead(texts, asked) : undefined)
}

const inWickyard = (ops: unknown[], doc: ArchDocument = createDocument()) => applyOps(doc, ops, { packsOf: WICKYARD })
const everyShape = (doc: ArchDocument): NodeItem[] => everyContent(doc).flatMap((content) => Object.values(content.nodes))
const ofPacks = (warnings: readonly string[]): string[] => warnings.filter((warning) => warning.includes('installed pack'))
const readings = (): number => vi.mocked(alreadyArtwork).mock.calls.length

const REST =
  'an operation lays the picture of a pack only with addShape that sends no kind and no picture of its own, and only a picture that it reads as written in the artwork format. A person who adds'
const ONE = `1 shape of an installed pack stands as its outline, with the size, the colours, the label and the data flow of the pack, though its pack brings a picture for it: ${REST} the shape in the app gets its picture.`
const many = (count: string): string =>
  `${count} shapes of installed packs stand as their outline, with the size, the colours, the label and the data flow of the pack, though their packs bring pictures for them: ${REST} such a shape in the app gets its picture.`

beforeEach(() => {
  takePackSetsHere(() => null)
  handed({ snuffer: AUTHORED })
  vi.mocked(alreadyArtwork).mockClear()
  vi.mocked(readSentSvg).mockClear()
})

afterEach(() => takePackSetsHere(() => null))

describe('addShape with the id of a shape of an installed pack whose picture is written in the artwork format', () => {
  it('places the shape with the picture as the judge of a sent picture writes it out too, and says nothing of it', () => {
    const answer = inWickyard([{ op: 'addShape', concept: SNUFFER }])
    expect(answer.warnings).toEqual([])
    expect(everyShape(answer.doc).map(({ concept, kind, artSvg, label, size }) => ({ concept, kind, artSvg, label, size }))).toEqual([{ concept: SNUFFER, kind: 'art', artSvg: KEPT, label: 'Snuffer', size: SIZE }])
  })

  it('makes the shape that the concept, the kept picture and the size of the concept make, but for its id and its place: what a pick in the app arms', () => {
    const drawing = createDocument()
    const [placed] = everyShape(inWickyard([{ op: 'addShape', concept: SNUFFER }], drawing).doc)
    const picked = withPackShapesLaid(WICKYARD, drawing, [SNUFFER], () =>
      joinsLook(createNode({ concept: SNUFFER, artSvg: KEPT, size: SIZE, layerId: placed.layerId, theme: shapeThemeOf(drawing), drawing: drawing.settings }), drawing.settings),
    )
    expect({ ...placed, id: '', position: null }).toEqual({ ...picked, id: '', position: null })
  })

  it('takes the size that the operation sends in the place of the size of the concept', () => {
    const [placed] = everyShape(inWickyard([{ op: 'addShape', concept: SNUFFER, size: { width: 300, depth: 200, height: 40 } }]).doc)
    expect([placed.kind, placed.artSvg, placed.size]).toEqual(['art', KEPT, { width: 300, depth: 200, height: 40 }])
  })

  it('comes with add by a new drawing that is made with operations, and with a batch that is only tried: the drawing that was handed is not touched', () => {
    expect(everyShape(createFromOps('Bench', [{ op: 'addShape', concept: SNUFFER }], { packsOf: WICKYARD }).doc).map(({ artSvg }) => artSvg)).toEqual([KEPT])
    const drawing = createDocument()
    const before = JSON.stringify(drawing)
    inWickyard([{ op: 'addShape', concept: SNUFFER }], drawing)
    expect(JSON.stringify(drawing)).toBe(before)
  })

  it('gives the operation what it sends, and reads no picture, where it sends a kind, a picture or an image of its own beside the id', () => {
    const own = picture('<rect width="120" height="80" fill="#0a7d38"/>')
    const answer = inWickyard([
      { op: 'addShape', concept: SNUFFER, kind: 'box', id: 'boxed' },
      { op: 'addShape', concept: SNUFFER, artSvg: own, id: 'drawn' },
      { op: 'addShape', concept: SNUFFER, image: 'data:image/png;base64,iVBORw0KGgo=', id: 'shown' },
    ])
    const { boxed, drawn, shown } = answer.doc.nodes
    expect([boxed.kind, boxed.artSvg, drawn.artSvg, shown.artSvg]).toEqual(['box', undefined, (judgeSentArtwork(own) as { artSvg: string }).artSvg, undefined])
    expect(asked).toEqual([])
    // The two that hold no picture are counted as today: the sentence says which addShape lays one.
    expect(ofPacks(answer.warnings)).toEqual([many('2')])
  })
})

describe('a picture of a pack that does not come with the shape', () => {
  const NOT_SAID = 'zzwickmark'
  const outlines: [string, string | null][] = [
    ['says no marker and is kept by its size alone', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect id="${NOT_SAID}" width="64" height="64" fill="#2f6fde"/></svg>`],
    ['says no marker and is 24 units', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect id="${NOT_SAID}" width="24" height="24" fill="#2f6fde"/></svg>`],
    ['says a marker on a root that sets a paint', picture(BODY, ` fill="#123456" id="${NOT_SAID}"`)],
    ['says a marker and something that the strict parser has a word about', picture(`${BODY}<text x="1" y="9">${NOT_SAID}</text>`)],
    ['says a marker beside a script and a handler', picture(`<script>${NOT_SAID}()</script><rect data-role="body" onclick="${NOT_SAID}()" width="120" height="80" fill="#2f6fde"/>`)],
    ['is written out longer than a drawing keeps one picture', sixtyPaths(ART_LIMITS.text)],
    ['is no picture at all', NOT_SAID],
    ['cannot be read as the look listed it', null],
  ]

  it.each(outlines)('places the outline with the one sentence, and no word of the file, for a picture that %s', (_what, text) => {
    handed(text === null ? {} : { snuffer: text })
    if (text === null) keepShapesOfWorkspace(WICKYARD)([readPackWithPictures('chandlery', 'The chandlery', ['snuffer'], snuffer)], wayToRead(new Map(), asked))
    const answer = inWickyard([{ op: 'addShape', concept: SNUFFER }])
    expect(everyShape(answer.doc).map(({ concept, kind, artSvg, size }) => [concept, kind, artSvg, size])).toEqual([[SNUFFER, 'diamond', undefined, SIZE]])
    expect(answer.warnings).toEqual([ONE])
    expect(JSON.stringify(answer)).not.toContain(NOT_SAID)
    expect(asked).toEqual(['chandlery/snuffer'])
  })

  it('holds the longest of them to what the test says and to what the judge says of the same picture sent: authored, and refused only for its length as kept', () => {
    const long = outlines[5][1] as string
    expect([alreadyArtwork(long)?.authored, ART_LIMITS.text - long.length < 4]).toEqual([true, true])
    expect(judgeSentArtwork(long)).toEqual({ refusal: expect.stringContaining('too long as it would be kept') })
  })

  it('places the outline for a pack that was handed with no way to read', () => {
    handed({ snuffer: AUTHORED }, false)
    const answer = inWickyard([{ op: 'addShape', concept: SNUFFER }])
    expect([everyShape(answer.doc).map(({ kind, artSvg }) => [kind, artSvg]), answer.warnings]).toEqual([[['diamond', undefined]], [ONE]])
  })

  it('places the outline, reading nothing, for a shape that updateShape, the set of updateWhere or wrapShapes turns into the shape of the pack', () => {
    const drawing = applyOps(createDocument(), ['Pier', 'Quay', 'Jetty', 'Mole'].map((label) => ({ op: 'addShape', label, id: label.toLowerCase() }))).doc
    const answer = inWickyard(
      [
        { op: 'updateShape', shape: 'pier', concept: SNUFFER },
        { op: 'updateWhere', shapes: { label: 'Quay' }, set: { concept: SNUFFER } },
        { op: 'wrapShapes', shapes: ['Jetty', 'Mole'], concept: SNUFFER, label: 'Crossing' },
      ],
      drawing,
    )
    expect(everyShape(answer.doc).filter(({ concept }) => concept === SNUFFER).map(({ artSvg }) => artSvg)).toEqual([undefined, undefined, undefined])
    expect([asked, readings(), ofPacks(answer.warnings)]).toEqual([[], 0, [many('3')]])
  })
})

describe('how often a batch reads a picture', () => {
  it('reads one picture once for 300 placements of its id, and once where the batch is asked 10,000 times for the id', () => {
    const answer = inWickyard(Array.from({ length: 300 }, (_, nth) => ({ op: 'addShape', concept: SNUFFER, label: `Snuffer ${nth}` })))
    expect(everyShape(answer.doc).filter(({ artSvg }) => artSvg === KEPT)).toHaveLength(300)
    expect([asked, readings()]).toEqual([['chandlery/snuffer'], 1])
    const answers = withPackShapesLaid(WICKYARD, createDocument(), [SNUFFER], () => new Set(Array.from({ length: 10_000 }, () => pictureForBatch(SNUFFER))))
    expect([[...answers], asked, readings()]).toEqual([[KEPT], ['chandlery/snuffer', 'chandlery/snuffer'], 2])
  })

  it('reads three pictures for three ids, each once', () => {
    handed({ snuffer: AUTHORED, wick: AUTHORED, mould: AUTHORED })
    inWickyard(['snuffer', 'wick', 'mould', 'wick', 'snuffer'].map((file, nth) => ({ op: 'addShape', concept: idOf(file), label: `Shape ${nth}` })))
    expect([asked, readings()]).toEqual([['chandlery/snuffer', 'chandlery/wick', 'chandlery/mould'], 3])
  })

  it('reads nothing for a batch that names no id of a pack on a drawing that holds such a shape', () => {
    const drawing = inWickyard([{ op: 'addShape', concept: SNUFFER, id: 'old' }]).doc
    asked.length = 0
    vi.mocked(alreadyArtwork).mockClear()
    const answer = inWickyard([{ op: 'addShape', label: 'Beside' }, { op: 'connect', from: 'old', to: 'Beside' }], drawing)
    expect([asked, readings(), ofPacks(answer.warnings)]).toEqual([[], 0, []])
  })

  it('keeps nothing of a picture after a batch that was taken, after one that was only tried and after one that throws at each of its operations in turn', () => {
    inWickyard([{ op: 'addShape', concept: SNUFFER }])
    expect([pictureForBatch(SNUFFER), asked]).toEqual([undefined, ['chandlery/snuffer']])
    const ops: unknown[] = ['A', 'B', 'C'].map((label) => ({ op: 'addShape', concept: SNUFFER, label }))
    for (const at of ops.keys()) {
      expect(() => inWickyard(ops.toSpliced(at, 0, { op: 'removeShape', shapes: ['no such shape'] }))).toThrow(`ops[${at}] (removeShape)`)
      expect(pictureForBatch(SNUFFER)).toBeUndefined()
    }
    // Each batch read anew what it placed before it threw: the first placed none.
    expect(asked).toHaveLength(3)
    inWickyard([{ op: 'addShape', concept: SNUFFER }])
    expect(asked).toHaveLength(4)
  })
})

describe('what a batch keeps of the picture of a pack', () => {
  /** A picture that says a marker, with a group and copies of it under a prefix of their own: the format passes over such tags. */
  const prefixed = (nth: number): string =>
    picture(`<rect data-role="body" width="${100 + nth}" height="80" fill="#2f6fde"/><_:g id="p">${'<_:line x2="9"/>'.repeat(20)}</_:g><_:g fill="red" stroke="red">${'<_:use href="#p"/>'.repeat(20)}</_:g>`, ' xmlns:_="u"')
  const placing = (files: readonly string[]): unknown[] => files.map((file) => ({ op: 'addShape', concept: idOf(file), label: file }))

  it('is what the test of the page read, once each for 60 shapes, and none of them is read as SVG', () => {
    const files = Array.from({ length: 60 }, (_, nth) => `mould-${nth}`)
    handed(Object.fromEntries(files.map((file, nth) => [file, prefixed(nth)])))
    const answer = inWickyard(placing(files))
    const plain = (nth: number): string => KEPT.replace(/\n[^\n]*<circle[^\n]*/, '').replace('width="120"', `width="${100 + nth}"`)
    expect([answer.warnings, everyShape(answer.doc).map(({ artSvg }) => artSvg)]).toEqual([[], files.map((_, nth) => plain(nth))])
    expect([readings(), vi.mocked(readSentSvg).mock.calls.length]).toEqual([60, 0])
  })

  it('is, for each picture of the packs that ship and of the examples, what the judge keeps of it where it is sent', () => {
    const root = resolve(import.meta.dirname, '../..')
    const texts = globSync(['builtin/**/*.svg', 'examples/**/*.svg'], { cwd: root }).map((path) => readFileSync(resolve(root, path), 'utf8'))
    const authored = texts.filter((text) => alreadyArtwork(text)?.authored)
    expect(authored.length).toBeGreaterThan(1000)
    for (let from = 0; from < authored.length; from += 100) {
      const some = authored.slice(from, from + 100)
      const files = some.map((_, nth) => `mould-${nth}`)
      handed(Object.fromEntries(some.map((text, nth) => [files[nth], text])))
      const kept = everyShape(inWickyard(placing(files)).doc).map(({ artSvg }) => artSvg)
      expect(kept).toEqual(some.map((text) => (judgeSentArtwork(text) as { artSvg: string }).artSvg))
    }
  })
})

describe('the most that one batch reads', () => {
  const files = (count: number): string[] => Array.from({ length: count }, (_, nth) => `mould-${nth}`)
  const placing = (named: readonly string[]): unknown[] => named.map((file) => ({ op: 'addShape', concept: idOf(file), label: `Label ${file}` }))
  const pastSaid = (read: string, past: string): string => `This batch read ${read} of installed packs, which is as much as one batch reads: the shapes of ${past} stand as their outline and get their picture in a batch of their own.`

  it('reads as many different pictures as its bound, with no second sentence', () => {
    const named = files(MOST_PICTURES_READ)
    handed(Object.fromEntries(named.map((file) => [file, AUTHORED])))
    const answer = inWickyard(placing(named))
    expect([asked.length, everyShape(answer.doc).filter(({ artSvg }) => artSvg === KEPT).length, answer.warnings]).toEqual([MOST_PICTURES_READ, MOST_PICTURES_READ, []])
  })

  it('reads no picture past the bound and refuses nothing: the shapes after it stand as their outline, counted, and a second sentence says once how many were read and how many ids wait', () => {
    const named = files(MOST_PICTURES_READ + 2)
    handed(Object.fromEntries(named.map((file) => [file, AUTHORED])))
    const answer = inWickyard(placing([...named, named[MOST_PICTURES_READ], named[0]]))
    expect(asked).toHaveLength(MOST_PICTURES_READ)
    expect(everyShape(answer.doc).map(({ artSvg }) => artSvg === KEPT).filter((drawn) => !drawn)).toHaveLength(3)
    expect(ofPacks(answer.warnings)).toEqual([many('3'), pastSaid(`${MOST_PICTURES_READ} pictures`, '2 other ids')])
  })

  it('reads no further picture once it has read its bound of letters', () => {
    const heavy = ' '.repeat(MOST_LETTERS_READ / 8)
    const named = files(9)
    handed({ ...Object.fromEntries(named.map((file) => [file, heavy])), snuffer: AUTHORED })
    const answer = inWickyard(placing([...named, 'snuffer']))
    expect(asked).toHaveLength(8)
    expect(answer.warnings).toEqual([many('10'), pastSaid('8 pictures', '2 other ids')])
  })
})

describe('a drawing that holds the picture of a pack', () => {
  it('is read back by the reader of a file as it was written, in a process that is handed no pack', () => {
    const { doc } = inWickyard([{ op: 'addShape', concept: SNUFFER }])
    keepShapesOfWorkspace('/srv/elsewhere')([])
    const back = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect([back.warnings, back.repairs]).toEqual([[], 0])
    expect(everyShape(back.doc).map(({ concept, kind, artSvg, size }) => ({ concept, kind, artSvg, size }))).toEqual([{ concept: SNUFFER, kind: 'art', artSvg: KEPT, size: SIZE }])
  })

  it('grows by the picture with each placement: the largest picture that a drawing keeps is taken 300 times, and 400 times meet the standing refusal of a drawing that is written too long', () => {
    handed({ snuffer: sixtyPaths(ART_LIMITS.text - 400) })
    const placing = (count: number): unknown[] => Array.from({ length: count }, (_, nth) => ({ op: 'addShape', concept: SNUFFER, label: `Snuffer ${nth}`, position: { x: nth * 200, z: 0 } }))
    expect(everyShape(inWickyard(placing(300)).doc).filter(({ artSvg }) => (artSvg?.length ?? 0) > ART_LIMITS.text - 400)).toHaveLength(300)
    expect(() => inWickyard(placing(400))).toThrow('a drawing file holds 104,857,600 at the most')
    expect(asked).toEqual(['chandlery/snuffer', 'chandlery/snuffer'])
  })
})

describe('a batch that places a pictured shape and names it again', () => {
  const place = { op: 'addShape', concept: SNUFFER, id: 's' }
  const after = (...more: unknown[]) => inWickyard([place, ...more])

  it('is taken as it was while the shape was its outline, and the shape keeps the picture: a style, a size, a label, a connector, a copy', () => {
    for (const more of [{ style: { fill: '#aa0000' } }, { size: { width: 200 } }, { label: 'Other' }]) expect(after({ op: 'updateShape', shape: 's', ...more }).doc.nodes.s.artSvg).toBe(KEPT)
    expect(Object.keys(after({ op: 'addShape', label: 'B', id: 'b' }, { op: 'connect', from: 's', to: 'b' }).doc.edges)).toHaveLength(1)
    expect(everyShape(after({ op: 'copyShapes', shapes: ['s'] }).doc).map(({ artSvg }) => artSvg)).toEqual([KEPT, KEPT])
  })

  it('is taken where the shape goes inside a wrap or is removed again, and says nothing of a pack', () => {
    const wrapped = after({ op: 'addShape', label: 'B', id: 'b' }, { op: 'wrapShapes', shapes: ['s', 'b'], label: 'Around' })
    expect(everyShape(wrapped.doc).filter(({ concept }) => concept === SNUFFER).map(({ artSvg }) => artSvg)).toEqual([KEPT])
    expect([ofPacks(wrapped.warnings), after({ op: 'removeShape', shapes: ['s'] }).warnings]).toEqual([[], []])
  })

  it('takes the picture off with a kind or a concept that updateShape sends, and counts the shape where it is the shape of the pack again', () => {
    const boxed = after({ op: 'updateShape', shape: 's', kind: 'box' })
    expect([boxed.doc.nodes.s.kind, boxed.doc.nodes.s.artSvg, ofPacks(boxed.warnings)]).toEqual(['box', undefined, [ONE]])
    const again = after({ op: 'updateShape', shape: 's', concept: SNUFFER })
    expect([again.doc.nodes.s.kind, again.doc.nodes.s.artSvg, ofPacks(again.warnings)]).toEqual(['diamond', undefined, [ONE]])
    const other = after({ op: 'updateShape', shape: 's', concept: 'agent' })
    expect([other.doc.nodes.s.concept, other.doc.nodes.s.artSvg, ofPacks(other.warnings)]).toEqual(['agent', undefined, []])
  })

  it('takes a new picture that updateShape sends for it, as for any shape that is artwork', () => {
    const own = picture('<rect width="120" height="80" fill="#0a7d38"/>')
    expect(after({ op: 'updateShape', shape: 's', artSvg: own }).doc.nodes.s.artSvg).toBe((judgeSentArtwork(own) as { artSvg: string }).artSvg)
  })
})
