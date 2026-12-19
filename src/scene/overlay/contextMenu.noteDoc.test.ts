// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { MenuItem } from '../../ui/kit'
import { NOTE_DOC, NOTE_EDIT, noteDocCommands } from '../../ui/noteDoc/noteDocCommands'
import { buildContextMenu } from './contextMenu'
import { actions, everyRow, rowsUnder } from './menuTestkit'
import { EXPLAIN_AND_PLAY } from './shapeMenuWords'

/**
 * A sticky note's own row of the stage's right-click menu: the real command of src/ui/noteDoc, on a drawing of a
 * sticky note, a shape of a pack that wears a note's outline, a text and a box. A shape's menu is short at its
 * first level, so the row stands one level down, the first under "Explain and play".
 */

const AT = { x: 400, y: 300 }
const ui = () => useUI.getState()
let note = ''
let ofPack = ''
let text = ''
let box = ''

/** The menu of a right click on shapes: what is right-clicked is selected first, as the stage does. */
function shapeMenu(...ids: string[]): MenuItem[] {
  ui().select({ nodeIds: ids })
  return buildContextMenu({ type: 'node', id: ids[0] }, AT)
}
const noteRows = (items: MenuItem[]) => everyRow(items).filter((row) => row.id === NOTE_EDIT)

beforeEach(() => {
  useDoc.getState().newDocument('Test')
  const layerId = useDoc.getState().doc.layers[0].id
  const add = (x: number, more: object = {}): string => useDoc.getState().addNode({ layerId, x, z: 0, ...more })
  note = add(0, { kind: 'note' })
  // A shape of a pack in the look that wears a note's outline: its concept names it.
  ofPack = add(300, { kind: 'note' })
  useDoc.getState().updateNode(ofPack, { concept: 'spec' })
  text = add(600, { kind: 'text' })
  box = add(900)
  useUI.setState({ appMode: 'basic', dialog: null, selection: { nodeIds: [], edgeIds: [] }, presenting: false, toasts: [] })
  registerCommands(splitDefs(noteDocCommands()))
})

afterEach(() => {
  unregisterCommands([NOTE_EDIT])
  forgetCommandMeta([NOTE_EDIT])
})

describe('a right click on a sticky note', () => {
  it('has the row of its command, in the command’s words, the first under “Explain and play”, and a press opens the dialog', () => {
    const [first] = actions(rowsUnder(shapeMenu(note), EXPLAIN_AND_PLAY))
    expect(first).toMatchObject({ id: NOTE_EDIT, label: getCommand(NOTE_EDIT)!.title, disabled: false })
    expect(noteRows(shapeMenu(note))).toHaveLength(1)
    first.onSelect?.()
    expect(ui().dialog).toBe(NOTE_DOC)
  })

  it('is a row of a sticky note alone: not of a shape of a pack that wears a note’s outline, a text, another shape, or two notes', () => {
    expect(useDoc.getState().doc.nodes[ofPack]).toMatchObject({ kind: 'note', concept: 'spec' })
    const second = useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, x: 0, z: 300, kind: 'note' })
    for (const ids of [[ofPack], [text], [box], [note, second]]) expect(noteRows(shapeMenu(...ids)), ids.join()).toEqual([])
  })
})
