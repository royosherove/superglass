import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { FULL } from './testing/documents'

/*
 * `labelAs`, the word by which a sticky note says that its label is a small document (src/model/noteDoc.ts), in a
 * file: kept on a sticky note alone and with its one value; anything else under the key is left out and said in
 * one short sentence. A drawing that holds no such note is written as it was before the key existed.
 */

type Written = { nodes: Record<string, Record<string, unknown>> }

function drawing(): ArchDocument {
  const made = createDocument('Test')
  made.layers = [createLayer('Base', 0, 'base')]
  made.groundLayerId = 'base'
  made.nodes.memo = createNode({ id: 'memo', layerId: 'base', kind: 'note', x: 0, z: 0, label: '# Rota\n\n- Mon: Ada' })
  made.nodes.box = createNode({ id: 'box', layerId: 'base', kind: 'box', x: 300, z: 0, label: 'Desk' })
  made.nodes.words = createNode({ id: 'words', layerId: 'base', kind: 'text', x: 600, z: 0, label: 'Free text' })
  made.nodes.packed = createNode({ id: 'packed', layerId: 'base', concept: 'user', kind: 'note', x: 900, z: 0, label: 'A shape of a pack' })
  return made
}

/** The drawing as it is written with the key nowhere. */
const PLAIN = serializeDocument(drawing())

/** That drawing as a file holds it, with `value` under the key of the shape `id`, written by whoever wrote the file. */
function fileWith(id: string, value: unknown): Written {
  const written = JSON.parse(PLAIN) as Written
  written.nodes[id].labelAs = value
  return written
}

const about = (warnings: readonly string[]) => warnings.filter((one) => one.includes('labelAs'))
const from = (...codes: number[]) => String.fromCodePoint(...codes)

describe('the word of a sticky note in a file', () => {
  it('is kept on a sticky note, with nothing said, and is written after the label', () => {
    const read = parseDocument(fileWith('memo', 'markdown'))
    expect([read.doc.nodes.memo.labelAs, read.warnings]).toEqual(['markdown', []])
    const written = JSON.parse(serializeDocument(read.doc)) as Written
    expect(Object.keys(written.nodes.memo).slice(0, 6)).toEqual(['id', 'layerId', 'kind', 'label', 'labelAs', 'position'])
    expect(serializeDocument(parseDocument(written).doc)).toBe(serializeDocument(read.doc))
  })

  it('is absent from a sticky note that does not say it: the note is written with the keys it had', () => {
    const written = JSON.parse(PLAIN) as Written
    expect(Object.keys(written.nodes.memo)).toEqual(['id', 'layerId', 'kind', 'label', 'position', 'lift', 'size', 'rotation', 'style'])
  })

  it.each(['box', 'words', 'packed'])('is left out on the shape "%s", which is no sticky note, and said in one sentence', (id) => {
    const read = parseDocument(fileWith(id, 'markdown'))
    expect('labelAs' in read.doc.nodes[id]).toBe(false)
    expect(read.warnings).toEqual([`Shape "${id}": "labelAs" is the word of a sticky note, which this shape is not; ignored.`])
    expect(serializeDocument(read.doc)).toBe(PLAIN)
  })

  it.each([
    ['another word', 'html', 'was "html", which is not allowed'],
    ['the word with a capital', 'Markdown', 'was "Markdown", which is not allowed'],
    ['no letters', '', 'was "", which is not allowed'],
    ['true', true, 'was true, which is not allowed'],
    ['a number', 1, 'was 1, which is not allowed'],
    ['a list', ['markdown'], 'was a list, which is not allowed'],
    ['an object', { as: 'markdown' }, 'was an object, which is not allowed'],
  ])('is left out with %s under the key, and said in one sentence', (_what, value, says) => {
    const read = parseDocument(fileWith('memo', value))
    expect('labelAs' in read.doc.nodes.memo).toBe(false)
    expect(read.warnings).toEqual([`Shape "memo": "labelAs" ${says}; ignored.`])
    expect(serializeDocument(read.doc)).toBe(PLAIN)
  })

  it('is left out with null under the key, as a key that is not there', () => {
    const read = parseDocument(fileWith('memo', null))
    expect(['labelAs' in read.doc.nodes.memo, read.warnings, serializeDocument(read.doc) === PLAIN]).toEqual([false, [], true])
  })

  it('says a text of 5,000,000 characters under the key in a sentence of 120 characters at the most, with none of its unseen marks', () => {
    // Markup, a mark that turns the reading direction and a mark of no width, each from its number.
    const hostile = `${from(60)}script${from(62)}${from(0x202e)}${from(0x200b)}`
    const read = parseDocument(fileWith('memo', hostile + 'm'.repeat(5_000_000)))
    expect('labelAs' in read.doc.nodes.memo).toBe(false)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0].length).toBeLessThanOrEqual(120)
    expect([read.warnings[0].includes(from(0x202e)), read.warnings[0].includes(from(0x200b))]).toEqual([false, false])
  })

  it('reads the key on as many shapes as a drawing holds: kept on every sticky note, left out on every box, the sentences bounded', () => {
    const made = drawing()
    const written = JSON.parse(serializeDocument(made)) as Written
    const [memo, box] = [written.nodes.memo, written.nodes.box]
    written.nodes = {}
    for (let i = 0; i < LIMITS.nodes; i++) written.nodes[`n${i}`] = { ...(i % 2 === 0 ? memo : box), id: `n${i}`, labelAs: 'markdown' }
    const read = parseDocument(written)
    const shapes = Object.values(read.doc.nodes)
    expect(shapes).toHaveLength(LIMITS.nodes)
    expect(shapes.filter((one) => one.labelAs === 'markdown')).toHaveLength(LIMITS.nodes / 2)
    expect(shapes.filter((one) => one.kind === 'box' && 'labelAs' in one)).toHaveLength(0)
    expect(read.warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
  })

  it('is not written by a note that became another shape, or took the concept of a pack, while a drawing was open', () => {
    const made = drawing()
    made.nodes.memo.labelAs = 'markdown'
    made.nodes.memo.kind = 'box'
    made.nodes.box.kind = 'note'
    made.nodes.box.concept = 'user'
    made.nodes.box.labelAs = 'markdown'
    const written = JSON.parse(serializeDocument(made)) as Written
    expect(['labelAs' in written.nodes.memo, 'labelAs' in written.nodes.box]).toEqual([false, false])
    expect(about(parseDocument(written).warnings)).toEqual([])
  })
})

describe('a drawing of before the key', () => {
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
    expect(written.includes('labelAs')).toBe(false)
    const again = parseDocument(JSON.parse(written))
    expect(about(again.warnings)).toEqual([])
    expect(serializeDocument(again.doc)).toBe(written)
  })
})
