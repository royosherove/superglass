import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { LINE_MEANINGS } from '../../model/lineMeaning'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { setEdgeMeaning } from './edits'

/*
 * The writer of what a connector says of its two shapes, as the panel calls it: the word of the table is laid
 * alone on the connectors that do not say it yet, and taken off by deleting the key.
 */

const WORD = LINE_MEANINGS[0]
const LINES = ['vault-keys', 'vault-audit', 'keys-audit'] as const

/** A drawing of three shapes and three connectors; the first connector says the word already. */
function cellar(): ArchDocument {
  const made = createDocument('Wine cellar')
  const layerId = made.layers[0].id
  for (const id of ['vault', 'keys', 'audit']) made.nodes[id] = createNode({ id, layerId, label: id })
  for (const id of LINES) {
    const [source, target] = id.split('-')
    made.edges[id] = createEdge({ id, source, target })
  }
  made.edges[LINES[0]].means = WORD
  return made
}

const doc = () => useDoc.getState().doc
const line = (id: ID): EdgeItem => doc().edges[id]
const steps = () => useDoc.getState().past.length
const said = (ids: readonly ID[] = LINES) => ids.map((id) => line(id).means)
/** Everything a connector holds but the word. */
const rest = (id: ID) => {
  const { means: _word, ...others } = line(id)
  return others
}

beforeEach(() => useDoc.getState().setDocument(cellar()))

describe('the writer of what a connector means', () => {
  it('lays the word on the connectors that do not say it, in one step of Undo that one Undo takes back from them alone', () => {
    const before = LINES.map(rest)
    setEdgeMeaning(LINES, WORD)
    expect(said()).toEqual([WORD, WORD, WORD])
    expect(steps()).toBe(1)
    expect(LINES.map(rest)).toEqual(before)
    useDoc.getState().undo()
    expect(said()).toEqual([WORD, undefined, undefined])
  })

  it('files no step where every connector says the word already, or says nothing while it is taken off', () => {
    const was = doc()
    setEdgeMeaning([LINES[0]], WORD)
    setEdgeMeaning(LINES.slice(1), undefined)
    setEdgeMeaning([], WORD)
    expect(doc()).toBe(was)
    expect(steps()).toBe(0)
  })

  it('takes the word off by deleting the key: the saved text is to the byte the text before the word was laid', () => {
    setEdgeMeaning([LINES[0]], undefined)
    const plain = serializeDocument(doc())
    setEdgeMeaning(LINES, WORD)
    expect(serializeDocument(doc())).not.toBe(plain)
    setEdgeMeaning(LINES, undefined)
    expect(LINES.map((id) => Object.hasOwn(line(id), 'means'))).toEqual([false, false, false])
    expect(serializeDocument(doc())).toBe(plain)
    expect(steps()).toBe(3)
  })

  it('passes over an id that names no connector, and a name of the table of every object', () => {
    setEdgeMeaning(['no-such-line', 'constructor', '__proto__', LINES[1]], WORD)
    expect(said()).toEqual([WORD, WORD, undefined])
    expect(Object.keys(doc().edges)).toEqual([...LINES])
    expect(steps()).toBe(1)
  })

  it('takes a word that the table does not know as nothing said: laying writes over it, taking off deletes the key', () => {
    const strange = (): void => useDoc.setState(({ doc: d }) => ({ doc: { ...d, edges: { ...d.edges, [LINES[1]]: { ...d.edges[LINES[1]], means: 'owes' as never } } } }))
    strange()
    setEdgeMeaning([LINES[1]], WORD)
    expect(line(LINES[1]).means).toBe(WORD)
    strange()
    setEdgeMeaning([LINES[1]], undefined)
    expect(Object.hasOwn(line(LINES[1]), 'means')).toBe(false)
  })

  it('changes 5,000 selected connectors in one change of the store and one step of Undo', () => {
    const many = createDocument('Long shelf')
    const layerId = many.layers[0].id
    for (const id of ['rack', 'crate']) many.nodes[id] = createNode({ id, layerId, label: id })
    const ids = Array.from({ length: 5000 }, (_, at) => `rope-${at}`)
    for (const id of ids) many.edges[id] = createEdge({ id, source: 'rack', target: 'crate' })
    useDoc.getState().setDocument(many)
    let heard = 0
    const stop = useDoc.subscribe((now, was) => {
      if (now.doc !== was.doc) heard += 1
    })
    setEdgeMeaning(ids, WORD)
    stop()
    expect(heard).toBe(1)
    expect(steps()).toBe(1)
    expect(new Set(said(ids))).toEqual(new Set([WORD]))
  })
})
