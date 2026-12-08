import { beforeEach, describe, expect, it } from 'vitest'
import type { NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { nameOf } from './ends'
import { cameThrough, openCrumbWords } from './through'

const s = () => useDoc.getState()
const shape = (label: string): NodeItem => Object.values(s().doc.nodes).find((node) => nameOf(node) === label)!

describe('through which shape a person came into a shared diagram', () => {
  beforeEach(() => s().setDocument(loadSample('ai-software-factory')!))

  it('nothing at the root, and nothing inside a diagram one shape alone opens', () => {
    expect(cameThrough(s().doc)).toBeNull()
    s().enterDiagram(shape('CI pipeline').id)
    expect(cameThrough(s().doc)).toBeNull()
    expect(openCrumbWords('Inside CI', cameThrough(s().doc))).toBe('Rename this diagram')
  })

  it('the shape that was opened, where several shapes open the diagram', () => {
    s().enterDiagram(shape('Coding agent').id)
    expect(cameThrough(s().doc)).toBe('Coding agent')
    expect(openCrumbWords('Inside an agent', cameThrough(s().doc))).toBe('Inside an agent, through Coding agent. Rename this diagram')
    s().exitDiagram()
    s().enterDiagram(shape('Review agent').id)
    expect(cameThrough(s().doc)).toBe('Review agent')
  })
})

describe('what the status bar says of one selected connector that says a shape', () => {
  beforeEach(() => s().setDocument(loadSample('ai-software-factory')!))

  it('the sentence of its end mark, and nothing for every other selection', async () => {
    const { insideHint } = await import('./insideHint')
    const { setEndInside } = await import('./setEndInside')
    const ci = shape('CI pipeline').id
    const coding = shape('Coding agent').id
    const back = Object.values(s().doc.edges).find((edge) => edge.source.nodeId === ci && edge.target.nodeId === coding)!
    const one = { nodeIds: [], edgeIds: [back.id] }
    expect(insideHint(s().doc, one, true)).toBeNull()
    const failed = Object.values(s().doc.diagrams!.g_inside_ci.nodes).find((node) => nameOf(node) === 'Failed build')!.id
    setEndInside(back.id, 'source', failed)
    expect(insideHint(s().doc, one, true)).toBe('Comes out of Failed build, inside CI pipeline.')
    expect(insideHint(s().doc, { nodeIds: [ci], edgeIds: [back.id] }, true)).toBeNull()
    expect(insideHint(s().doc, { nodeIds: [], edgeIds: [] }, true)).toBeNull()
    const other = Object.values(s().doc.edges).find((edge) => edge.id !== back.id)!
    expect(insideHint(s().doc, { nodeIds: [], edgeIds: [back.id, other.id] }, true)).toBeNull()
  })
})
