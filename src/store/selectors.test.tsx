// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { EdgeItem, NodeItem } from '../model/types'
import { useDoc } from './docStore'
import { useSelectedEdges, useSelectedNodes } from './selectors'
import { useUI } from './uiStore'

const startUi = useUI.getState()
const startDoc = useDoc.getState()

afterEach(() => {
  useUI.setState(startUi, true)
  useDoc.setState(startDoc, true)
})

/** A drawing of two shapes and the connector between them, with `nodeIds` and `edgeIds` selected. */
function selected(nodeIds: string[], edgeIds: string[]) {
  const doc = applyOps(createDocument('Selected'), [
    { op: 'addShape', concept: 'agent', label: 'Coder' },
    { op: 'addShape', concept: 'database', label: 'Jobs' },
    { op: 'connect', from: 'Coder', to: 'Jobs' },
  ]).doc
  useDoc.setState({ doc })
  useUI.setState({ selection: { nodeIds, edgeIds } })
  return doc
}

/** What the two hooks hand to a component that reads them. */
function read(): { shapes: NodeItem[]; connectors: EdgeItem[] } {
  const seen: { shapes: NodeItem[]; connectors: EdgeItem[] } = { shapes: [], connectors: [] }
  function Reader() {
    const shapes = useSelectedNodes()
    const connectors = useSelectedEdges()
    Object.assign(seen, { shapes, connectors })
    return null
  }
  const root = createRoot(document.createElement('div'))
  act(() => root.render(<Reader />))
  act(() => root.unmount())
  return seen
}

describe('the selected shapes and connectors of the drawing', () => {
  it('are those that the drawing holds under a selected id, in the order of the selection', () => {
    const doc = selected(['n2', 'gone', 'n1'], ['e1', 'gone'])
    expect(read()).toEqual({ shapes: [doc.nodes.n2, doc.nodes.n1], connectors: [doc.edges.e1] })
  })

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'])('have none for the selected id %s, which every object answers and the drawing does not hold', (word) => {
    const doc = selected([word, 'n1'], [word])
    expect(read()).toEqual({ shapes: [doc.nodes.n1], connectors: [] })
  })
})
