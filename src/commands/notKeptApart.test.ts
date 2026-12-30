import { beforeEach, describe, expect, it } from 'vitest'
import { bakeryStack } from '../model/testing/bakeryStack'
import { useDoc } from '../store/docStore'
import { LAYERS_APART_SAYS } from '../store/layersApartSays'
import { useUI } from '../store/uiStore'
import { arrangeShapes } from '../ui/connectors/arrange/commands'
import { putIn } from '../ui/putIn/make'
import { duplicateSelection } from './clipboard'
import { addConnectedShape } from './connectedShape'
import { dropArmedShape } from './place'

/** What a person has in hand after a command that would make a shape, while the flat view draws the layers apart and the store keeps none. */
const inHand = () => {
  const { selection, editing, toasts } = useUI.getState()
  return { nodeIds: selection.nodeIds, editing, said: toasts.map((toast) => toast.message), shapes: Object.keys(useDoc.getState().doc.nodes).length, undo: useDoc.getState().past.length }
}

beforeEach(() => {
  useUI.setState({ toasts: [], editing: null, tool: 'select', placing: null, viewMode: '2d', activeLayerId: 'Kitchen' })
  useDoc.getState().setDocument(bakeryStack())
  useUI.getState().select({ nodeIds: ['Kitchen1'] })
})

describe('a shape that a command would make where the flat view draws the layers apart', () => {
  it.each<[string, () => unknown, string[]]>([
    ['a copy in place', duplicateSelection, ['Kitchen1']],
    ['a connected shape', () => addConnectedShape('right'), ['Kitchen1']],
    [
      'the shape in the hand, joined to the one that is selected',
      () => {
        useUI.getState().startPlacing({ kind: 'box' })
        return dropArmedShape()
      },
      ['Kitchen1'],
    ],
    [
      'the shape in the hand, on its own',
      () => {
        useUI.getState().startPlacing({ kind: 'text' })
        useUI.getState().clearSelection()
        return dropArmedShape()
      },
      [],
    ],
    ['a zone round the selected shape', () => putIn({ concept: null }), ['Kitchen1']],
  ])('%s: none is made, the sentence is said once, and what was selected stays', (_, make, nodeIds) => {
    make()
    expect(inHand()).toEqual({ nodeIds, editing: null, said: [LAYERS_APART_SAYS], shapes: 12, undo: 0 })
  })

  it('arranging the selected shapes: none moves, the sentence is said once, and nothing says that they were arranged', () => {
    const shapes = ['Kitchen1', 'Kitchen2', 'Kitchen3', 'Kitchen4']
    useUI.getState().select({ nodeIds: shapes })
    const stood = useDoc.getState().doc
    arrangeShapes('right')
    expect(useDoc.getState().doc).toBe(stood)
    expect(inHand()).toMatchObject({ nodeIds: shapes, said: [LAYERS_APART_SAYS], undo: 0 })
  })
})
