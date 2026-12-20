import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { noRoomForPicture, notAPictureOfNote, picturesOfNoteAtMost } from '../model/noteDocPictures'
import { JPEG, PNG } from '../model/testing/pictures'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { FULL, nested } from './testing/documents'

/*
 * `pictures`, the list of the pictures of a sticky note that reads as Markdown (src/model/noteDocPictures.ts),
 * in a file: kept on such a note alone, four at the most, each an embedded picture or a picture that is gone,
 * all inside the allowance that the pictures of explanations share. Anything else under the key is left out or
 * kept as a picture that is gone, and said. A drawing without the list is written as before the key existed.
 */

type Written = { nodes: Record<string, Record<string, unknown>>; explanations?: Record<string, unknown> }

function drawing(): ArchDocument {
  const made = createDocument('Test')
  made.layers = [createLayer('Base', 0, 'base')]
  made.groundLayerId = 'base'
  made.nodes.memo = { ...createNode({ id: 'memo', layerId: 'base', kind: 'note', x: 0, z: 0, label: '# Gate\n\n![the gate](picture 1)' }), labelAs: 'markdown' }
  made.nodes.plain = createNode({ id: 'plain', layerId: 'base', kind: 'note', x: 300, z: 0, label: 'Ask the night shift' })
  made.nodes.box = createNode({ id: 'box', layerId: 'base', kind: 'box', x: 600, z: 0, label: 'Desk' })
  made.nodes.packed = createNode({ id: 'packed', layerId: 'base', concept: 'user', kind: 'note', x: 900, z: 0, label: 'A shape of a pack' })
  return made
}

/** The drawing as it is written with the key nowhere. */
const WITHOUT = serializeDocument(drawing())

/** That drawing as a file holds it, with `value` under the key of the shape `id`, written by whoever wrote the file. */
function fileWith(id: string, value: unknown): Written {
  const written = JSON.parse(WITHOUT) as Written
  written.nodes[id].pictures = value
  return written
}

const from = (...codes: number[]) => String.fromCodePoint(...codes)
const pngOf = (characters: number, letter = 'A'): string => `data:image/png;base64,iVBORw0KGgo${letter.repeat(characters - 33)}`
const said = (...sentences: string[]) => sentences.map((sentence) => `Shape "memo": "pictures": ${sentence}`)

describe('the pictures of a sticky note in a file', () => {
  it('are kept on a note that reads as Markdown, with nothing said, and written after its word', () => {
    const read = parseDocument(fileWith('memo', [PNG, '', JPEG]))
    expect([read.doc.nodes.memo.pictures, read.warnings]).toEqual([[PNG, '', JPEG], []])
    const written = JSON.parse(serializeDocument(read.doc)) as Written
    expect(Object.keys(written.nodes.memo).slice(0, 7)).toEqual(['id', 'layerId', 'kind', 'label', 'labelAs', 'pictures', 'position'])
    expect(serializeDocument(parseDocument(written).doc)).toBe(serializeDocument(read.doc))
  })

  it.each(['plain', 'box', 'packed'])('are left out on the shape "%s", which is no such note, and said in one sentence', (id) => {
    const read = parseDocument(fileWith(id, [PNG]))
    expect('pictures' in read.doc.nodes[id]).toBe(false)
    expect(read.warnings).toEqual([`Shape "${id}": "pictures" is the list of a sticky note that reads as Markdown, which this shape is not; ignored.`])
    expect(serializeDocument(read.doc)).toBe(WITHOUT)
  })

  it.each([
    ['a picture alone', PNG, 'was a text, not a list'],
    ['a number', 4, 'was 4, not a list'],
    ['true', true, 'was true, not a list'],
    ['an object with the names of a list', { 0: PNG, length: 1 }, 'was an object, not a list'],
    ['an object with names that every object has', JSON.parse('{"__proto__": ["x"], "constructor": "x", "toString": "x", "hasOwnProperty": "x"}'), 'was an object, not a list'],
  ])('are left out with %s under the key, and said in one sentence', (_what, value, says) => {
    const read = parseDocument(fileWith('memo', value))
    expect('pictures' in read.doc.nodes.memo).toBe(false)
    expect(read.warnings).toEqual([`Shape "memo": "pictures" ${says}; ignored.`])
    expect(serializeDocument(read.doc)).toBe(WITHOUT)
  })

  it('are absent with null or a list of nothing under the key, with nothing said', () => {
    for (const value of [null, []]) {
      const read = parseDocument(fileWith('memo', value))
      expect(['pictures' in read.doc.nodes.memo, read.warnings, serializeDocument(read.doc) === WITHOUT]).toEqual([false, [], true])
    }
  })

  it.each([
    ['a drawing as text', `data:image/svg+xml;utf8,${from(60)}svg xmlns="http://www.w3.org/2000/svg"/${from(62)}`],
    ['an address', 'https://pictures.example/gate.png'],
    ['a picture of 2,000,000 characters', pngOf(2_000_000)],
    ['a number', 12],
    ['an object', { src: PNG }],
  ])('keep %s as a picture that is gone, in its place, and say which', (_what, entry) => {
    const read = parseDocument(fileWith('memo', [PNG, entry, JPEG]))
    expect(read.doc.nodes.memo.pictures).toEqual([PNG, '', JPEG])
    expect(read.warnings).toEqual(said(notAPictureOfNote(2)))
  })

  it('keep four of a longer list and say that the rest were left out', () => {
    const read = parseDocument(fileWith('memo', [PNG, JPEG, PNG, JPEG, PNG]))
    expect(read.doc.nodes.memo.pictures).toEqual([PNG, JPEG, PNG, JPEG])
    expect(read.warnings).toEqual(said(picturesOfNoteAtMost()))
  })

  it('say a hostile list in sentences of 160 characters at the most that hold none of its text', () => {
    const hostile = `${from(60)}script${from(62)}${from(0x202e)}${from(0x200b)}`
    const read = parseDocument(fileWith('memo', [hostile + 'm'.repeat(3_000_000), hostile, hostile, hostile, hostile]))
    expect(read.doc.nodes.memo.pictures).toEqual(['', '', '', ''])
    expect(read.warnings).toHaveLength(5)
    expect(read.warnings.every((one) => one.length <= 160 && !one.includes('script') && !one.includes(from(0x202e)))).toBe(true)
  })

  it('take their room from the one allowance of the drawing, after the pictures of its explanations', () => {
    const [each, smaller] = [1_500_000, 400_000]
    const written = fileWith('memo', [pngOf(each, 'B'), pngOf(smaller, 'C'), PNG])
    const inExplanations = Math.floor(LIMITS.explanationPictures / each)
    written.explanations = Object.fromEntries(
      Array.from({ length: Math.ceil(inExplanations / 4) }, (_, e) => [`e${e}`, { id: `e${e}`, blocks: Array.from({ length: Math.min(4, inExplanations - e * 4) }, () => ({ block: 'picture', src: pngOf(each), alt: 'a picture' })) }]),
    )
    // Each explanation is shown by a shape: one that nothing shows is left out of the drawing.
    for (const [n, id] of ['memo', 'plain', 'box', 'packed'].entries()) written.nodes[id].explainedBy = `e${n}`
    const left = LIMITS.explanationPictures - inExplanations * each
    expect(left).toBeGreaterThan(smaller)
    expect(left).toBeLessThan(each)
    const read = parseDocument(written)
    expect(read.doc.nodes.memo.pictures).toEqual(['', pngOf(smaller, 'C'), PNG])
    expect(read.warnings).toEqual(said(noRoomForPicture(1, LIMITS.explanationPictures)))
  })

  it('take their room from one allowance in every diagram of the drawing, the ones inside shapes too', () => {
    const each = 1_400_000
    const made = nested()
    const diagrams = [made, ...Object.values(made.diagrams ?? {})]
    for (const [n, diagram] of diagrams.entries()) {
      const memo = createNode({ id: 'n_memo', layerId: diagram.groundLayerId, kind: 'note', x: 900, z: 0, label: '# Views' })
      diagram.nodes.n_memo = { ...memo, labelAs: 'markdown', pictures: [0, 1, 2, 3].map((k) => pngOf(each, String.fromCharCode(66 + n * 4 + k))) }
    }
    const read = parseDocument(JSON.parse(serializeDocument(made)))
    const kept = [read.doc, ...Object.values(read.doc.diagrams ?? {})].flatMap((diagram) => diagram.nodes.n_memo.pictures ?? [])
    const fit = Math.floor(LIMITS.explanationPictures / each)
    expect(kept).toHaveLength(16)
    expect(kept.filter((picture) => picture !== '')).toHaveLength(fit)
    expect(read.warnings).toHaveLength(16 - fit)
    expect(read.warnings.every((one) => one.endsWith(noRoomForPicture(Number(/picture (\d)/.exec(one)![1]), LIMITS.explanationPictures)))).toBe(true)
  })

  it('are not written by a note that is plain, that became another shape, or that has a list of nothing', () => {
    const made = drawing()
    made.nodes.plain.pictures = [PNG]
    made.nodes.box.pictures = [PNG]
    made.nodes.memo.pictures = []
    expect((JSON.parse(serializeDocument(made)) as Written).nodes).toEqual((JSON.parse(WITHOUT) as Written).nodes)
  })

  it('are a file of four pictures of the largest size that is read back whole', () => {
    const four = [pngOf(1_500_000, 'A'), pngOf(1_500_000, 'B'), pngOf(1_500_000, 'C'), pngOf(1_500_000, 'D')]
    const written = JSON.stringify(fileWith('memo', four))
    expect(written.length - JSON.stringify(JSON.parse(WITHOUT)).length).toBe(6_000_000 + '"pictures":["","","",""],'.length)
    const read = parseDocument(JSON.parse(written))
    expect([read.doc.nodes.memo.pictures, read.warnings]).toEqual([four, []])
  })
})

describe('a drawing without the list', () => {
  const OLD = 'src/persistence/testing/old'
  const shipped: Array<[string, () => string]> = [
    ...SAMPLES.map(({ id }): [string, () => string] => [`the example ${id}`, () => serializeDocument(loadSample(id)!)]),
    ...readdirSync(OLD)
      .filter((name) => name.endsWith('.json'))
      .map((name): [string, () => string] => [`the old file ${name}`, () => serializeDocument(parseDocument(JSON.parse(readFileSync(`${OLD}/${name}`, 'utf8'))).doc)]),
    ['the fixture that leaves nothing out', () => serializeDocument(parseDocument(JSON.parse(JSON.stringify(FULL))).doc)],
  ]

  it('is every shipped drawing: at least fifty', () => {
    expect(shipped.length).toBeGreaterThanOrEqual(50)
  })

  it.each(shipped)('%s is written without the key, and read and written again is the same text', (_name, write) => {
    const written = write()
    expect(written.includes('"pictures"')).toBe(false)
    expect(serializeDocument(parseDocument(JSON.parse(written)).doc)).toBe(written)
  })
})
