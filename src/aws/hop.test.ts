import { describe, expect, it } from 'vitest'
import { straightRoutes } from '../sim/testkit'
import { buildTopology } from '../sim/topology'
import { hopOn } from './hop'
import { wornBy } from './shown'
import { loadSample } from '../samples'
import { placesOf } from './binding'
import { drawing, id } from './testkit'

describe('the connector that carries a hop', () => {
  const doc = drawing({ agent: null, api: null, tool: null }, [['agent', 'api']])
  const topology = buildTopology(doc, straightRoutes(doc))
  const connector = Object.keys(doc.edges)[0]

  it('is the one drawn between the two', () => {
    expect(hopOn(doc, topology, id('agent'), id('api'))).toEqual({ connector, backwards: false })
  })

  it('is ridden backwards where it is drawn the other way', () => {
    expect(hopOn(doc, topology, id('api'), id('agent'))).toEqual({ connector, backwards: true })
  })

  it('is none where no connector joins the two, and says so', () => {
    expect(hopOn(doc, topology, id('agent'), id('tool'))).toEqual({ undrawn: 'No connector joins "agent" and "tool".' })
  })

  it('is none where the connector is hidden or carries no data: the page\'s own sentence', () => {
    const carriesNone = buildTopology(doc, straightRoutes(doc), () => false)
    expect(hopOn(doc, carriesNone, id('agent'), id('api'))).toEqual({ undrawn: 'No visible connector carries data between "n_agent" and "n_api".' })
  })
})

describe('the shown shape that wears a shape of the document', () => {
  const doc = loadSample('ai-software-factory')!
  const { shapes } = placesOf(doc)
  const inner = shapes.find((placed) => placed.holder !== null)!
  const holder = shapes.find((placed) => placed.node.id === inner.holder)!

  it('is itself in the open diagram, on a shown layer', () => {
    expect(wornBy(doc, holder.node.id, { diagram: null, hiddenLayers: [] })).toBe(holder.node.id)
    expect(wornBy(doc, inner.node.id, { diagram: inner.diagram, hiddenLayers: [] })).toBe(inner.node.id)
  })

  it('is the shape that holds it, for a shape inside a shape that is not open', () => {
    expect(wornBy(doc, inner.node.id, { diagram: null, hiddenLayers: [] })).toBe(holder.node.id)
  })

  it('is none on a hidden layer, and none for a shape that is not under the open diagram', () => {
    expect(wornBy(doc, holder.node.id, { diagram: null, hiddenLayers: [holder.node.layerId] })).toBeNull()
    expect(wornBy(doc, inner.node.id, { diagram: null, hiddenLayers: [holder.node.layerId] })).toBeNull()
    expect(wornBy(doc, holder.node.id, { diagram: inner.diagram, hiddenLayers: [] })).toBeNull()
    expect(wornBy(doc, 'no-such-shape', { diagram: null, hiddenLayers: [] })).toBeNull()
  })
})
