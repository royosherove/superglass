import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { commandUnavailable, splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { NOTE_DOC, NOTE_EDIT, noteDocCommands } from './noteDocCommands'
import { EDIT_TITLE, SELECT_ONE_NOTE } from './noteDocWords'

beforeAll(() => registerCommands(splitDefs(noteDocCommands())))
afterAll(() => unregisterCommands([NOTE_EDIT]))

beforeEach(() => {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  doc.nodes.note = createNode({ layerId, id: 'note', kind: 'note' })
  doc.nodes.second = createNode({ layerId, id: 'second', kind: 'note' })
  // A shape of a pack that wears a note's outline: its concept names it.
  doc.nodes.ofPack = { ...createNode({ layerId, id: 'ofPack', kind: 'note' }), concept: 'spec' }
  doc.nodes.words = createNode({ layerId, id: 'words', kind: 'text' })
  doc.nodes.box = createNode({ layerId, id: 'box' })
  doc.edges.line = createEdge({ id: 'line', source: 'note', target: 'box' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ dialog: null, selection: { nodeIds: [], edgeIds: [] } })
})

const select = (nodeIds: string[], edgeIds: string[] = []) => useUI.getState().select({ nodeIds, edgeIds })
const canRun = () => getCommand(NOTE_EDIT)!.enabled?.() ?? true

describe('the command "Edit with a preview…"', () => {
  it('opens the dialog of the one selected sticky note', () => {
    select(['note'])
    expect([getCommand(NOTE_EDIT)!.title, canRun()]).toEqual([EDIT_TITLE, true])
    runCommand(NOTE_EDIT)
    expect(useUI.getState().dialog).toBe(NOTE_DOC)
  })

  it.each([
    ['nothing', [], []],
    ['a note of a pack', ['ofPack'], []],
    ['a text', ['words'], []],
    ['another shape', ['box'], []],
    ['two sticky notes', ['note', 'second'], []],
    ['a sticky note and a connector', ['note'], ['line']],
  ] as const)('is greyed with %s selected, says why, and opens nothing', (_, nodeIds, edgeIds) => {
    select([...nodeIds], [...edgeIds])
    expect([canRun(), commandUnavailable(NOTE_EDIT)]).toEqual([false, SELECT_ONE_NOTE])
    runCommand(NOTE_EDIT)
    expect(useUI.getState().dialog).toBeNull()
  })
})
