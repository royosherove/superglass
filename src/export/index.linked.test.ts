import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { LINKED_DIAGRAM_CONCEPT } from '../model/linkedDiagram'
import { useDoc } from '../store/docStore'
import { useWorkspaceNames } from '../ui/linkedDiagram/workspaceNames'
import { exportDiagram } from './index'

/*
 * A picture the page makes names a Diagram shape with the diagram it links to, as the stage does. The file of
 * the document itself keeps the shape's own name: what it links to is said by its link.
 */
beforeEach(() => {
  const doc = createDocument('Checkout')
  doc.nodes.sheet = { ...createNode({ id: 'sheet', layerId: doc.layers[0].id, concept: LINKED_DIAGRAM_CONCEPT, kind: 'note' }), linkedDiagram: 'payments.superglass.json' }
  useDoc.getState().setDocument(doc)
  useWorkspaceNames.setState({ names: new Map([['payments', 'Payments ledger']]) })
})

describe('a Diagram shape in what the page exports', () => {
  it('is drawn in an SVG with the name of the diagram it links to under its own', async () => {
    const svg = await (await exportDiagram('svg', { embedFont: false })).blob.text()
    expect(svg).toContain('Diagram')
    expect(svg).toContain('Payments ledger')
  })

  it('says "Not found" with the file in an SVG where the workspace has no such diagram', async () => {
    useWorkspaceNames.setState({ names: new Map() })
    expect(await (await exportDiagram('svg', { embedFont: false })).blob.text()).toContain('Not found: payments.superglass.json')
  })

  it('keeps its own name and its link in the JSON file, which is the document itself', async () => {
    const saved = JSON.parse(await (await exportDiagram('json')).blob.text()) as { nodes: Record<string, { label: string; linkedDiagram?: string }> }
    expect(saved.nodes.sheet).toMatchObject({ label: 'Diagram', linkedDiagram: 'payments.superglass.json' })
  })
})
