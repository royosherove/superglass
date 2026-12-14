import { beforeEach, describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { parseDocument, serializeDocument } from '../model/validate'
import { asKept, asOpened, drawingKeeping, MIXED_FILES } from '../testing/keptFolders'
import { useDoc } from './docStore'

const s = () => useDoc.getState()

beforeEach(() => {
  const doc = drawingKeeping()
  doc.nodes.a = createNode({ id: 'a', kind: 'box', x: 0, z: 0, layerId: doc.layers[0].id })
  s().setDocument(parseDocument(serializeDocument(doc)).doc)
})

describe('the page keeps the files of a factory folder', () => {
  it('through a change, its undo and its redo, with the very same key in hand', () => {
    const key = s().doc.factoryFolder
    s().updateNode('a', { position: { x: 40 } })
    expect(s().doc.nodes.a.position.x).toBe(40)
    for (const step of [() => s().undo(), () => s().redo()]) {
      expect(s().doc.factoryFolder).toBe(key)
      step()
    }
    expect(s().doc.factoryFolder).toBe(key)
    expect(asKept(s().doc)).toEqual(asOpened(MIXED_FILES))
  })
})
