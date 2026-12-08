// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp, select } from '../../commands/defs/testkit'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useOffers } from './store'
import { watchShapesPut } from './watch'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let stop: () => void

beforeEach(() => {
  vi.useFakeTimers()
  resetApp(createDocument())
  useOffers.setState({ put: new Set(), menu: null })
  stop = watchShapesPut()
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

const layer = (): string => useDoc.getState().doc.layers[0].id
const shape = (concept = 'agent'): NodeItem => createNode({ concept, layerId: layer(), x: 0, z: 0 })
const add = (...shapes: NodeItem[]): void =>
  useDoc.getState().apply((draft: ArchDocument) => {
    for (const one of shapes) draft.nodes[one.id] = one
  })
/** What the watch has noted once every task that was waiting has run. */
const noted = (): string[] => {
  vi.runAllTimers()
  return [...useOffers.getState().put]
}

describe('which shapes a person put', () => {
  it('notes one new shape that is the one shape selected a task later, as every door of a person leaves it', () => {
    const agent = shape()
    add(agent)
    select([agent.id])

    expect(useOffers.getState().put.size).toBe(0)
    expect(noted()).toEqual([agent.id])
  })

  it('notes a paste of one shape, and not a shape that nothing selected: an agent, a program and another tab select nothing', () => {
    const made = shape()
    add(made)
    expect(noted()).toEqual([])

    const pasted = shape()
    add(pasted)
    select([pasted.id])
    expect(noted()).toEqual([pasted.id])
  })

  it('notes none of several shapes that came at once', () => {
    const three = [shape(), shape(), shape()]
    add(...three)
    select(three.map((one) => one.id))

    expect(noted()).toEqual([])
  })

  it('notes no shape that came with others leaving, as "Wrap" makes one', () => {
    const [a, b] = [shape(), shape()]
    add(a, b)
    const wrap = shape('sandbox')
    useDoc.getState().apply((draft: ArchDocument) => {
      delete draft.nodes[a.id]
      draft.nodes[wrap.id] = wrap
    })
    select([wrap.id])

    expect(noted()).toEqual([])
  })

  it('notes no shape that a step of Undo or Redo brought back', () => {
    const agent = shape()
    add(agent)
    expect(noted()).toEqual([])
    useDoc.getState().undo()
    useDoc.getState().redo()
    select([agent.id])

    expect(noted()).toEqual([])
  })

  it('notes no shape of a drawing that was opened', () => {
    const opened = createDocument()
    const agent = createNode({ concept: 'agent', layerId: opened.layers[0].id, x: 0, z: 0 })
    opened.nodes[agent.id] = agent
    useDoc.getState().setDocument(opened)
    select([agent.id])

    expect(noted()).toEqual([])
  })
})
