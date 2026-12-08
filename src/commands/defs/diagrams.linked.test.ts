// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { openLinkOf } from '../../ui/docTabs/linked'
import './diagrams'

vi.mock('../../ui/docTabs/linked', () => ({ openLinkOf: vi.fn(async () => undefined) }))

describe('the commands of diagrams, once they are loaded', () => {
  it('have the tabs follow the link of a Diagram shape that a person opens', async () => {
    const store = useDoc.getState()
    const shape = store.addNode({ layerId: store.doc.layers[0].id, concept: LINKED_DIAGRAM_CONCEPT })

    expect(await openDiagramOf(shape)).toBe(false)

    expect(vi.mocked(openLinkOf).mock.calls).toEqual([[useDoc.getState().doc.nodes[shape]]])
  })
})
