import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/*
 * `picture` in the factory part of a file: a key that an older copy of the app wrote. The reader looks at it once
 * and keeps nothing of it, whatever stands under it; its answer says where the key stood as true, in a field that
 * is absent everywhere else. The drawing is written without the key.
 */

/** A drawing of two shapes with a factory part of its own: its office hours were set. */
function bakery(): ArchDocument {
  const doc = createDocument('Bakery at dawn')
  doc.nodes.oven = createNode({ id: 'oven', kind: 'box', layerId: doc.groundLayerId, x: 0, z: 0, label: 'Oven' })
  doc.nodes.counter = createNode({ id: 'counter', kind: 'box', layerId: doc.groundLayerId, x: 320, z: 0, label: 'Counter' })
  doc.factory = { scenarios: [], kinds: [], office: { from: 5, to: 13, weekends: true }, kept: [] }
  return doc
}

/** The text of a file with the key laid first in its factory part, once for each value: `values` are JSON texts. */
function withKey(file: string, ...values: string[]): string {
  const laid = file.replace('"factory": {', `"factory": {\n${values.map((value) => `    "picture": ${value},\n`).join('')}`)
  expect(laid).not.toBe(file)
  return laid
}

/** The value as JSON text, nested in so many objects. */
const deep = (levels: number): string => '{"inner":'.repeat(levels) + 'true' + '}'.repeat(levels)

describe('a file whose factory part carries the key of an older copy of the app', () => {
  it('as true: no warning, no repair, no kept name and no such property; the answer says that it stood, and the drawing is written as the same drawing without the key', () => {
    const file = serializeDocument(bakery())
    const read = parseDocument(withKey(file, 'true'))
    expect([read.warnings, read.repairs, read.kept]).toEqual([[], 0, []])
    expect(read.doc.factory).not.toHaveProperty('picture')
    expect(read.oldQuietKey).toBe(true)
    expect(read.doc).toEqual(parseDocument(file).doc)
    expect(serializeDocument(read.doc)).toBe(file)
  })

  it.each([
    ['false', 'false'],
    ['null', 'null'],
    ['a text', '"true"'],
    ['a number', '1'],
    ['a list', '[true]'],
    ['an object five deep', deep(5)],
    ['a text of a million letters', JSON.stringify('m'.repeat(1_000_000))],
  ])('as %s: the answer of the file without the key, whole, and no field more', (_name, value) => {
    const file = serializeDocument(bakery())
    const read = parseDocument(withKey(file, value))
    expect(read).toEqual(parseDocument(file))
    expect(Object.keys(read).sort()).toEqual(['doc', 'kept', 'repairs', 'warnings'])
    expect(serializeDocument(read.doc)).toBe(file)
  })

  it('written twice in the text: the one that a reader of JSON keeps is the one looked at', () => {
    const file = serializeDocument(bakery())
    const lastTrue = parseDocument(withKey(file, 'false', 'true'))
    expect([lastTrue.oldQuietKey, lastTrue.warnings, serializeDocument(lastTrue.doc) === file]).toEqual([true, [], true])
    expect(parseDocument(withKey(file, 'true', 'false'))).toEqual(parseDocument(file))
  })

  it('costs one look: nothing under the key is read, however much stands there', () => {
    let reads = 0
    const counted = <T extends object>(value: T): T =>
      new Proxy(value, {
        get: (target, key, receiver) => (reads++, Reflect.get(target, key, receiver)),
        has: (target, key) => (reads++, Reflect.has(target, key)),
        ownKeys: (target) => (reads++, Reflect.ownKeys(target)),
        getOwnPropertyDescriptor: (target, key) => (reads++, Reflect.getOwnPropertyDescriptor(target, key)),
      })
    const file = serializeDocument(bakery())
    const raw = JSON.parse(file)
    raw.factory.picture = counted({ rows: Array.from({ length: 5000 }, (_, at) => ({ at })) })
    const read = parseDocument(raw)
    expect(reads).toBe(0)
    expect(read).toEqual(parseDocument(file))
  })

  it('a document in memory that carries the key is written without it', () => {
    const doc = bakery()
    const carries = { ...doc, factory: { ...doc.factory, picture: true } } as ArchDocument
    expect(serializeDocument(carries)).toBe(serializeDocument(doc))
  })
})
