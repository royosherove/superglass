import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from './defaults'
import { DEFAULT_FACTORY_DOC } from './factory'
import { notMeantToRun } from './notMeantToRun'
import type { ArchDocument } from './types'
import { parseDocument, serializeDocument } from './validate'

/*
 * Whether a drawing is quiet about running it is answered by what it holds: its shapes, what they store, its
 * kinds of work and scenarios. The key `factory.picture` that an older file may store decides nothing; such a
 * file opens with no note and is written without the key.
 */

/** Two shapes joined by one connector; `concept`: what the first shape is, absent for a plain box. */
function twoShapes(concept?: string): ArchDocument {
  const doc = createDocument('Two shapes')
  const [first, second] = ['Orders', 'Billing'].map((label, at) => createNode({ layerId: doc.groundLayerId, label, x: at * 400 }))
  const way = createEdge({ source: first.id, target: second.id })
  doc.nodes = { [first.id]: concept ? { ...first, concept } : first, [second.id]: second }
  doc.edges = { [way.id]: way }
  return doc
}

/** The text of the drawing's file as an older copy of the app wrote it: with the key first in its factory part. */
const storedWithKey = (doc: ArchDocument): string => serializeDocument({ ...doc, factory: { ...DEFAULT_FACTORY_DOC } }).replace('"factory": {', '"factory": {\n    "picture": true,')
/** The drawing as its file is read again, with no repair. */
function opened(doc: ArchDocument): ArchDocument {
  const read = parseDocument(serializeDocument(doc))
  expect(read.warnings).toEqual([])
  return read.doc
}

describe('whether a drawing is quiet about running it', () => {
  it('two plain boxes drawn by hand are quiet, with no key in their file', () => {
    const doc = twoShapes()
    expect(doc.factory).toBeUndefined()
    expect(notMeantToRun(doc)).toBe(true)
    expect(notMeantToRun(opened(doc))).toBe(true)
  })

  it('the same boxes are not quiet once one of them stores a number of a run', () => {
    const doc = twoShapes()
    Object.values(doc.nodes)[0].factory = { takes: 600 }
    expect(notMeantToRun(doc)).toBe(false)
  })

  it('a drawing of an agent is not quiet, also where its file stores the key of an older version', () => {
    expect(notMeantToRun(twoShapes('ephemeral-agent'))).toBe(false)
    expect(notMeantToRun(parseDocument(storedWithKey(twoShapes('ephemeral-agent'))).doc)).toBe(false)
  })

  it('a file that stores the key opens with no note, answers as the same drawing without it, and is written again without the key', () => {
    const stored = storedWithKey(twoShapes())
    expect(stored).toContain('"picture": true')
    const { doc: read, warnings } = parseDocument(stored)
    expect(warnings).toEqual([])
    expect(notMeantToRun(read)).toBe(notMeantToRun(twoShapes()))
    expect(serializeDocument(read)).toBe(stored.replace('\n    "picture": true,', ''))
  })
})
