import { describe, expect, it } from 'vitest'
import { createDocument } from './defaults'
import { SANKEY_LIMITS } from './sankey'
import { BUDGET, withSankeyOf } from './testing/sankeys'
import type { ArchDocument } from './types'
import { parseDocument, serializeDocument } from './validate'

/** The budget's shapes and bands in a document that holds no record, as an older build writes it. */
function bandsAlone(): ArchDocument {
  const doc = withSankeyOf(createDocument('Budget'), BUDGET)
  delete doc.sankeys
  return doc
}

/** The file of the document, with `laid` put on its first connector past the types. */
function fileWith(laid: Record<string, unknown>): { id: string; file: unknown } {
  const file = JSON.parse(serializeDocument(bandsAlone())) as { edges: Record<string, Record<string, unknown>> }
  const id = Object.keys(file.edges)[0]
  Object.assign(file.edges[id], laid)
  return { id, file }
}

describe('what a band says in a file', () => {
  it('goes through the writer and the reader unchanged: its amount, its Sankey and that it goes back', () => {
    const doc = bandsAlone()
    doc.edges['e-Budget-Fun'].back = true
    doc.edges['e-Budget-Food'].value = 0.1 + 0.2
    const text = serializeDocument(doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual([])
    const said = (from: ArchDocument) => Object.values(from.edges).map((edge) => [edge.id, edge.value, edge.sankey, edge.back])
    expect(said(read.doc)).toEqual(said(doc))
    expect(said(read.doc)).toContainEqual(['e-Budget-Fun', 15, 'sk1', true])
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('a connector that says none of the three has none of them', () => {
    const doc = bandsAlone()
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
  ])('an amount that is %s is not taken, and the reader says so once', (_what, value) => {
    const { id, file } = fileWith({ value })
    const read = parseDocument(file)
    expect('value' in read.doc.edges[id]).toBe(false)
    expect(read.warnings.filter((warning) => warning.includes('"value"'))).toHaveLength(1)
    expect(read.doc.edges[id].sankey).toBe('sk1')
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
    const doc = bandsAlone()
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
