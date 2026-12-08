import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { contentOf, newSubDiagram, trailOf } from '../model/diagrams'
import type { ArchDocument, ID, SubDiagram } from '../model/types'
import { otherDrawings } from './drawings'
import { SAID } from './testkit'

/** The other drawings of a document as the finder reads them: which, by which way, and as they are now. */

/** A diagram inside, of the shapes named: each a shape's id, with the diagram it opens after ">" where it opens one. */
function diagram(id: ID, name: string, ...shapes: string[]): SubDiagram {
  const sub = newSubDiagram(name, id)
  for (const shape of shapes) {
    const [node, opens] = shape.split('>')
    sub.nodes[node] = createNode({ id: node, layerId: sub.groundLayerId, label: node })
    if (opens) sub.nodes[node].explodesTo = opens
  }
  return sub
}

/** A document "Factory" whose top drawing holds the shapes named, with these diagrams inside. */
function documentOf(shapes: string[], ...inside: SubDiagram[]): ArchDocument {
  const doc = createDocument('Factory')
  doc.layers = [createLayer('Layer one', 0, 'one')]
  doc.nodes = diagram('top', '', ...shapes).nodes
  for (const node of Object.values(doc.nodes)) node.layerId = 'one'
  doc.diagrams = Object.fromEntries(inside.map((sub) => [sub.id, sub]))
  return doc
}

/** The document with the diagram at the end of a way open, as the store holds it: that diagram's content at the top, the drawings above it in the trail. */
function opened(doc: ArchDocument, way: ID[]): ArchDocument {
  let at = doc
  for (const via of way) {
    const inner = at.diagrams![at.nodes[via].explodesTo!]
    at = { ...at, ...contentOf(inner), openDiagramId: inner.id, trail: [...trailOf(at), { ...contentOf(at), diagramId: at.openDiagramId ?? null, viaNodeId: via }] }
  }
  return at
}

const ways = (doc: ArchDocument, order = SAID.order): string[] => otherDrawings(doc, order).map(({ where }) => `${where.name}: ${where.way.join('/') || 'the top'}`)

const FACTORY = (): ArchDocument =>
  documentOf(['plain', 'second>agent', 'first>agent', 'deep>loop'], diagram('agent', 'Inside an agent', 'guardrail', 'tools>loop', 'memory>store'), diagram('loop', 'Agent loop', 'step'), diagram('store', 'Memory store', 'row'), diagram('orphan', 'Nobody opens this', 'lost'))

describe('the other drawings of a document, from its top drawing', () => {
  it('are the diagrams a way of shapes leads to, each once, the nearest first: never one that no shape opens', () => {
    expect(ways(FACTORY())).toEqual(['Inside an agent: second', 'Agent loop: deep', 'Memory store: second/memory'])
  })

  it('enter a diagram that several shapes open through the first of them in the order a person reads', () => {
    const backwards: typeof SAID.order = (content, ids) => SAID.order(content, ids).reverse()
    expect(ways(FACTORY(), backwards)).toEqual(['Agent loop: deep', 'Inside an agent: first', 'Memory store: first/memory'])
  })

  it('are none for a document with no diagram inside', () => {
    expect(ways(documentOf(['plain']))).toEqual([])
  })
})

describe('the other drawings of a document, from a diagram inside', () => {
  it('are every drawing but the open one: the top drawing by the document’s name, the drawings above by the road the person took', () => {
    expect(ways(opened(FACTORY(), ['first']))).toEqual(['Factory: the top', 'Agent loop: deep', 'Memory store: first/memory'])
    expect(ways(opened(FACTORY(), ['first', 'memory']))).toEqual(['Factory: the top', 'Inside an agent: first', 'Agent loop: deep'])
  })

  it('reach a diagram that only the open drawing leads to by going on from the person’s road', () => {
    const doc = documentOf(['a>agent', 'b>agent'], diagram('agent', 'Inside an agent', 'tools>loop'), diagram('loop', 'Agent loop', 'step>deeper'), diagram('deeper', 'Deeper', 'core'))
    expect(ways(opened(doc, ['b', 'tools']))).toEqual(['Factory: the top', 'Inside an agent: b', 'Deeper: b/tools/step'])
  })

  it('are read as they are NOW: a shape made in a drawing above while a diagram inside it is open, which that drawing’s own entry does not hold yet', () => {
    const inside = opened(FACTORY(), ['first', 'memory'])
    const above = inside.trail![1]
    above.nodes = { ...above.nodes, fresh: createNode({ id: 'fresh', layerId: above.groundLayerId, label: 'fresh' }) }
    expect(Object.keys(inside.diagrams!.agent.nodes)).not.toContain('fresh')
    const agent = otherDrawings(inside, SAID.order).find(({ where }) => where.diagram === 'agent')!
    expect(Object.keys(agent.content.nodes)).toContain('fresh')
  })
})
