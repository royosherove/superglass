import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { homeLoopsOf } from '../../model/homeLoop'
import { homeLoopsNotCopiedSentence } from '../../model/homeLoopTravel'
import { withManyHomeLoops } from '../../model/testing/homeLoops'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'

/**
 * Stack bottom to top: cellar, attic. In the attic, the layer in hand, a trunk, a lamp and a clock, with a loop
 * from the trunk to the lamp and one from the lamp to the clock; the cellar holds `more` loops of its own.
 */
function house(more: number): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Cellar', 0, 'cellar'), createLayer('Attic', 1, 'attic')]
  doc.groundLayerId = 'cellar'
  for (const [at, id] of ['trunk', 'lamp', 'clock'].entries()) doc.nodes[id] = createNode({ id, layerId: 'attic', x: at * 200, z: 0 })
  doc.loops = { y1: { id: 'y1', home: 'trunk', end: 'lamp', color: '#ff9d5c' }, y2: { id: 'y2', home: 'lamp', end: 'clock', color: '#41e0ff' } }
  return withManyHomeLoops(doc, more)
}

const store = () => useDoc.getState()
const said = () => useUI.getState().toasts.map((toast) => toast.message)
/** The loops of the copy that Duplicate layer made: those whose home stands on the layer in hand after it. */
const loopsOfTheCopy = () => homeLoopsOf(store().doc).filter((loop) => store().doc.nodes[loop.home].layerId === useUI.getState().activeLayerId)
const open = (doc: ArchDocument) => {
  store().setDocument(doc)
  useUI.setState({ activeLayerId: 'attic', viewMode: '3d', selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
}

beforeAll(() => registerAllCommands())
beforeEach(() => open(house(0)))

describe('Duplicate layer', () => {
  it('brings the loops between the shapes of the layer, and says nothing of loops', () => {
    runCommand('layer.duplicate')
    expect(useUI.getState().activeLayerId).not.toBe('attic')
    expect(loopsOfTheCopy().map((loop) => loop.color)).toEqual(['#ff9d5c', '#41e0ff'])
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^Duplicated /)
  })

  it('says once how many loops found no room, beside its own sentence', () => {
    open(house(LIMITS.loops - 3))
    runCommand('layer.duplicate')
    expect(loopsOfTheCopy().map((loop) => loop.color)).toEqual(['#ff9d5c'])
    expect(said().filter((sentence) => !/^Duplicated /.test(sentence))).toEqual([homeLoopsNotCopiedSentence(1)])
    expect(said()).toHaveLength(2)
  })
})
