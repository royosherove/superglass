import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'
import { SANKEY_LIMITS } from './sankey'
import { band, budget, withSankeyOf } from './testing/sankeys'
import type { ArchDocument } from './types'
import { parseDocument, serializeDocument } from './validate'

/** The file of the document, with `laid` put on its first connector past the types. */
function fileWith(laid: Record<string, unknown>): { id: string; file: unknown } {
  const file = JSON.parse(serializeDocument(budget())) as { edges: Record<string, Record<string, unknown>> }
  const id = Object.keys(file.edges)[0]
  Object.assign(file.edges[id], laid)
  return { id, file }
}

describe('what a band says in a file', () => {
  it('goes through the writer and the reader unchanged: its amount, its Sankey and that it goes back', () => {
    const doc = budget()
    // What is left of the rent goes back to the salary: a band goes back only where it closes a ring.
    doc.edges.back = { ...band('sk1', ['Rent', 'Salary', 5], 'back'), back: true }
    doc.edges['e-Budget-Food'].value = 0.1 + 0.2
    const text = serializeDocument(doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual([])
    const said = (from: ArchDocument) => Object.values(from.edges).map((edge) => [edge.id, edge.value, edge.sankey, edge.back])
    expect(said(read.doc)).toEqual(said(doc))
    expect(said(read.doc)).toContainEqual(['back', 5, 'sk1', true])
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('a connector that says none of the three has none of them', () => {
    const doc = budget()
    const { value: _value, sankey: _sankey, ...plain } = doc.edges['e-Budget-Fun']
    doc.edges['e-Budget-Fun'] = plain
    const edge = parseDocument(JSON.parse(serializeDocument(doc))).doc.edges['e-Budget-Fun']
    expect(Object.keys(edge).filter((key) => ['value', 'sankey', 'back'].includes(key))).toEqual([])
  })

  it.each<[string, unknown]>([
    ['a number below nought', -5],
    ['no number', Number.NaN],
    ['a number without end', Number.POSITIVE_INFINITY],
    ['a text', 'ten'],
    ['a number written as a text', '12'],
    ['a number above the bound', SANKEY_LIMITS.amount * 10],
    ['true', true],
    ['a list', [5]],
  ])('an amount that is %s is not taken on a connector that names no Sankey, and the reader says so once', (_what, value) => {
    const { id, file } = fileWith({ sankey: undefined, value })
    const read = parseDocument(file)
    expect('value' in read.doc.edges[id]).toBe(false)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain('"value"')
  })

  it('an amount without a Sankey is kept', () => {
    const { id, file } = fileWith({ sankey: undefined, value: 7 })
    const read = parseDocument(file)
    expect([read.doc.edges[id].value, 'sankey' in read.doc.edges[id], read.warnings]).toEqual([7, false, []])
  })

  it('that a band goes back is never stored false', () => {
    const { id, file } = fileWith({ back: false })
    const read = parseDocument(file)
    expect(['back' in read.doc.edges[id], read.warnings]).toEqual([false, []])
    const doc = budget()
    doc.edges['e-Budget-Fun'].back = false as unknown as true
    expect(serializeDocument(doc)).not.toContain('"back"')
  })

  it.each<[string, unknown]>([['a text', 'yes'], ['a number', 1], ['a list', [true]]])('that a band goes back is not taken from %s', (_what, back) => {
    const { id, file } = fileWith({ back })
    const read = parseDocument(file)
    expect('back' in read.doc.edges[id]).toBe(false)
    expect(read.warnings.filter((warning) => warning.includes('"back"'))).toHaveLength(1)
  })

  it.each<[string, unknown]>([
    ['a number', 7],
    ['an empty text', ''],
    ['a text that turns the line round', `sk${String.fromCodePoint(0x202e)}1`],
    ['a text of two lines', `sk${String.fromCodePoint(10)}1`],
    ['a text with a blank in it', 'sk 1'],
    ['a name that every object has', 'constructor'],
    ['a text of eighty-one letters', 's'.repeat(81)],
    ['an object', { id: 'sk1' }],
  ])('a Sankey named by %s is not taken, and the reader says so once', (_what, sankey) => {
    const { id, file } = fileWith({ sankey })
    const read = parseDocument(file)
    expect('sankey' in read.doc.edges[id]).toBe(false)
    expect(read.warnings.filter((warning) => warning.includes('"sankey"'))).toHaveLength(1)
    expect(read.doc.edges[id].value).toBe(80)
  })
})

describe('the bend of a band in a file', () => {
  const FARTHEST = SANKEY_LIMITS.frameMost
  const LEAST = SANKEY_LIMITS.bowLeast
  const NO_BEND = `not a number from ${LEAST} to ${FARTHEST} either way; ignored.`

  /** The bend of every connector of a document that says one, by its id. */
  const bends = (from: ArchDocument) => Object.fromEntries(Object.values(from.edges).flatMap((edge) => ('bow' in edge ? [[edge.id, edge.bow]] : [])))

  /** What a file says when it is read. */
  const readOf = (doc: ArchDocument) => parseDocument(JSON.parse(serializeDocument(doc)))

  it('goes through the writer and the reader unchanged, written after what else the band says: the file is the same bytes again', () => {
    const doc = budget()
    doc.edges.back = { ...band('sk1', ['Rent', 'Salary', 5], 'back'), back: true, bow: -62.5 }
    doc.edges['e-Budget-Food'].bow = 0.1 + 0.2
    const text = serializeDocument(doc)
    const read = parseDocument(JSON.parse(text))
    expect([read.warnings, read.kept]).toEqual([[], []])
    expect(bends(read.doc)).toEqual({ back: -62.5, 'e-Budget-Food': 0.1 + 0.2 })
    const keys = Object.keys((JSON.parse(text) as { edges: Record<string, object> }).edges.back)
    expect(keys.slice(keys.indexOf('value'), keys.indexOf('bow') + 1)).toEqual(['value', 'sankey', 'back', 'bow'])
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('a drawing in which no band says a bend writes no "bow" and reads none', () => {
    const text = serializeDocument(budget())
    expect(text).not.toContain('"bow"')
    expect(bends(parseDocument(JSON.parse(text)).doc)).toEqual({})
  })

  it.each([FARTHEST, -FARTHEST, LEAST, -LEAST])('a bend of %s is read as it is written', (bow) => {
    const { id, file } = fileWith({ bow })
    const read = parseDocument(file)
    expect([read.doc.edges[id].bow, read.warnings]).toEqual([bow, []])
  })

  it.each<[string, unknown, string]>([
    ['nought', 0, '0'],
    ['nought below nought', -0, '0'],
    ['a number nearer nought than a hundredth', 0.005, '0.005'],
    ['such a number below nought', -0.005, '-0.005'],
    ['the least number above nought', Number.MIN_VALUE, '5e-324'],
    ['a number past the bound', FARTHEST + 0.01, '40000.01'],
    ['a number past the bound the other way', -FARTHEST - 0.01, '-40000.01'],
    ['no number', Number.NaN, 'NaN'],
    ['a number without end', Number.POSITIVE_INFINITY, 'Infinity'],
    ['a number without end the other way', Number.NEGATIVE_INFINITY, '-Infinity'],
    ['a text', 'far', '"far"'],
    ['a number written as a text', '40', '"40"'],
    ['true', true, 'true'],
    ['a list', [40], 'a list'],
    ['an object', { by: 40 }, 'an object'],
  ])('a bend that is %s is left out, never held to the bound, and the reader says so once', (_what, bow, was) => {
    const { id, file } = fileWith({ bow })
    const read = parseDocument(file)
    expect(read.warnings).toEqual([`Connector "${id}": "bow" was ${was}, ${NO_BEND}`])
    expect(read.doc.edges[id]).toEqual(parseDocument(fileWith({}).file).doc.edges[id])
    expect(readOf(read.doc).warnings).toEqual([])
  })

  it('a bend of null says none, as a key that is left out', () => {
    const { id, file } = fileWith({ bow: null })
    const read = parseDocument(file)
    expect(['bow' in read.doc.edges[id], read.warnings]).toEqual([false, []])
  })

  it('a bend on a connector that names no Sankey is left out with one sentence, and its amount stays', () => {
    const { id, file } = fileWith({ sankey: undefined, bow: 40 })
    const read = parseDocument(file)
    expect(['bow' in read.doc.edges[id], read.doc.edges[id].value]).toEqual([false, 80])
    expect(read.warnings).toEqual([`Connector "${id}": "bow" was said by a connector that names no Sankey; ignored.`])
  })

  it('what is no bend on a connector that names no Sankey is said once, as no bend', () => {
    const read = parseDocument(fileWith({ sankey: undefined, bow: 'far' }).file)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain(NO_BEND)
  })

  it('a band that says no amount that can be used stays a band and keeps its bend', () => {
    const { id, file } = fileWith({ value: 'much', bow: 40 })
    const read = parseDocument(file)
    expect([read.doc.edges[id].value, read.doc.edges[id].sankey, read.doc.edges[id].bow]).toEqual([0, 'sk1', 40])
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).not.toContain('"bow"')
  })

  it('a connector from a shape to itself that names a Sankey is a plain connector without its bend: the repair says its one sentence', () => {
    const doc = budget()
    doc.edges.round = { ...createEdge({ id: 'round', source: 'Budget', target: 'Budget' }), value: 4, sankey: 'sk1', bow: 40 }
    const read = readOf(doc)
    expect(read.warnings).toEqual(['Connector "round" named a Sankey, and a band joins two different shapes; made it a plain connector.'])
    expect(bends(read.doc)).toEqual({})
  })

  it('a band that reaches a bar of a Sankey made before its own is a plain connector without its bend, and the band beside it keeps its own', () => {
    const doc = withSankeyOf(budget(), [['Rent', 'Landlord', 3], ['Landlord', 'Bank', 2]], 'sk2')
    doc.edges['e-Rent-Landlord'].bow = 40
    doc.edges['e-Landlord-Bank'].bow = -40
    const read = readOf(doc)
    expect(read.warnings).toEqual(['Sankey "sk2": 1 connector of it reached a bar of a Sankey made before it; made it a plain connector.'])
    expect(bends(read.doc)).toEqual({ 'e-Landlord-Bank': -40 })
  })

  it('a file without its records, as a build that knows no Sankey writes it, keeps every bend', () => {
    const doc = budget()
    doc.edges['e-Budget-Food'].bow = 40
    const file = JSON.parse(serializeDocument(doc)) as { sankeys?: unknown }
    delete file.sankeys
    expect(bends(parseDocument(file).doc)).toEqual({ 'e-Budget-Food': 40 })
  })

  it('the writer writes no bend that the reader would not take', () => {
    const doc = budget()
    const [nought, far, none, plain, small] = Object.keys(doc.edges)
    doc.edges[nought].bow = 0
    doc.edges[small].bow = LEAST / 2
    doc.edges[far].bow = FARTHEST + 1
    doc.edges[none].bow = Number.NaN
    const { sankey: _sankey, ...rest } = doc.edges[plain]
    doc.edges[plain] = { ...rest, bow: 40 }
    expect(serializeDocument(doc)).not.toContain('"bow"')
  })
})
