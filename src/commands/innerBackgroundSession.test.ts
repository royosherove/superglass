// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { backgroundOf } from '../model/backgroundOf'
import { createDocument, createNode } from '../model/defaults'
import { flattenToRoot, newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { layDrawingLook } from '../ui/look/drawingLook'
import { wrapShapes } from '../ui/wrap/commands'
import { copySelection, duplicateSelection, pasteText } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * The background that a diagram inside a shape says stands on the entry of that diagram and nowhere else: every
 * write of a session is walked, and after each the words of the file are read.
 */

const LINEN = '#f4f1e8'
const COAL = '#101418'
const SAND = '#efe6d2'

/** A light drawing with a dark diagram inside its foundry and a light one inside its yard, and a shed that opens none. */
function works(): ArchDocument {
  const made = createDocument('Works')
  made.settings.background = LINEN
  const layerId = made.layers[0].id
  made.diagrams = {}
  for (const [id, x, background] of [['foundry', 0, COAL], ['yard', 300, SAND]] as const) {
    made.nodes[id] = { ...createNode({ id, layerId, label: id, x }), explodesTo: `g_${id}` }
    const inside = newSubDiagram(`Inside the ${id}`, `g_${id}`)
    inside.nodes[`${id}_door`] = createNode({ id: `${id}_door`, layerId: inside.layers[0].id, label: 'Door' })
    made.diagrams[inside.id] = { ...inside, background }
  }
  made.nodes.shed = createNode({ id: 'shed', layerId, label: 'shed', x: 600 })
  return parseDocument(serializeDocument(made)).doc
}

const file = (): string => serializeDocument(doc())
/** Every background that the file says: that of the settings, the one kept under a look, and that of each entry by the name of its diagram. */
function words(): Record<string, unknown> {
  const { settings, diagrams } = JSON.parse(file()) as ArchDocument
  return { document: settings.background, ...(settings.paletteOver && { over: settings.paletteOver }), ...Object.fromEntries(Object.values(diagrams ?? {}).map((entry) => [entry.name, entry.background])) }
}
const AS_MADE = { document: LINEN, 'Inside the foundry': COAL, 'Inside the yard': SAND }
const store = () => useDoc.getState()

beforeEach(() => void resetApp(works()))

describe('the background of a diagram inside a shape through a session', () => {
  it('stands where the file said it, byte for byte, after the diagram was opened and left', () => {
    const before = file()
    for (const shape of ['foundry', 'yard']) {
      store().enterDiagram(shape)
      expect(file()).toBe(before)
      store().exitDiagram()
      expect(file()).toBe(before)
    }
  })

  it('stays through a change inside, its undo, its redo, a save and an opening of the saved file', () => {
    const before = file()
    store().enterDiagram('foundry')
    store().addNode({ layerId: doc().layers[0].id, label: 'Ladle' })
    expect(words()).toEqual(AS_MADE)
    const changed = file()
    expect(changed).not.toBe(before)
    store().undo()
    expect(file()).toBe(before)
    store().redo()
    expect(file()).toBe(changed)
    store().exitDiagram()
    store().setDocument(parseDocument(file()).doc)
    expect(file()).toBe(changed)
    store().enterDiagram('foundry')
    expect(backgroundOf(doc())).toBe(COAL)
  })

  it('stays under a look laid inside and as drawn again: the look keeps the background of the document for the way back', () => {
    store().enterDiagram('foundry')
    const before = words()
    for (const look of ['dark', 'neon'] as const) {
      layDrawingLook(look)
      expect(words()).toMatchObject({ over: LINEN, 'Inside the foundry': COAL, 'Inside the yard': SAND })
      expect(backgroundOf(doc())).toBe(doc().settings.background)
      expect(backgroundOf(doc())).not.toBe(COAL)
    }
    layDrawingLook('none')
    expect(words()).toEqual(before)
    expect(backgroundOf(doc())).toBe(COAL)
  })

  it('stays when the background of the document is set from inside: the word that was set is the one of the document', () => {
    store().enterDiagram('foundry')
    store().updateSettings({ background: '#204060' })
    expect(words()).toEqual({ ...AS_MADE, document: '#204060' })
    store().undo()
    expect(words()).toEqual(AS_MADE)
  })

  it('goes along with a shape that opens it: doubled here, and pasted into another drawing', () => {
    select(['foundry'])
    expect(duplicateSelection()).toBe(true)
    expect(words()).toEqual(AS_MADE)
    const copied = copySelection()!
    store().newDocument('Elsewhere')
    const here = words().document
    pasteText(copied)
    expect(words()).toEqual({ document: here, 'Inside the foundry': COAL })
  })

  it('is said by no diagram that a wrap makes, at the root and inside a diagram that says one', () => {
    expect(wrapShapes(['shed', 'yard'], { kind: 'roundedBox', label: 'Lean-to' })).not.toBeNull()
    store().enterDiagram('foundry')
    store().addNode({ layerId: doc().layers[0].id, label: 'Ladle' })
    expect(wrapShapes(Object.keys(doc().nodes), { kind: 'roundedBox', label: 'Gate' })).not.toBeNull()
    expect(words()).toEqual({ ...AS_MADE, 'Inside Lean-to': undefined, 'Inside Gate': undefined })
  })

  it('goes with its diagram alone: the document made of the whole drawing is the one that the stage began with', () => {
    store().enterDiagram('foundry')
    expect(flattenToRoot(doc()).diagrams?.g_foundry.background).toBe(COAL)
    expect(flattenToRoot(doc()).settings.background).toBe(LINEN)
  })
})
