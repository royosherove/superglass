import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { exportDiagram } from './index'

/*
 * A picture the page makes names an account zone with the id of its account under its name, as the stage does.
 * The file of the document itself keeps the name and the id apart.
 */
beforeEach(() => {
  const doc = createDocument('Accounts')
  doc.nodes.account = { ...createNode({ id: 'account', layerId: doc.layers[0].id, concept: 'aws-account', label: 'Payments' }), accountId: 'acct-prod-0042' }
  useDoc.getState().setDocument(doc)
})

/** The lines of text of an SVG, each as it is written. */
const linesOf = (svg: string): string[] => [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((line) => line[1])

describe('an account zone in what the page exports', () => {
  it('is drawn in an SVG with the id of its account on a line of its own under its name', async () => {
    const lines = linesOf(await (await exportDiagram('svg', { embedFont: false })).blob.text())
    expect(lines.filter((line) => line === 'acct-prod-0042')).toHaveLength(1)
    expect(lines.indexOf('acct-prod-0042')).toBe(lines.indexOf('Payments') + 1)
  })

  it('keeps its name and its id apart in the JSON file, which is the document itself', async () => {
    const saved = JSON.parse(await (await exportDiagram('json')).blob.text()) as { nodes: Record<string, { label: string; accountId?: string }> }
    expect(saved.nodes.account).toMatchObject({ label: 'Payments', accountId: 'acct-prod-0042' })
  })
})
