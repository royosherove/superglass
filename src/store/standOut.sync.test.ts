import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from './docStore'
import { startStoreSync } from './sync'
import { useUI } from './uiStore'

/** What stands out for a while belongs to the diagram on the stage: it ends when another comes. */

const doc = () => useDoc.getState()
const ui = () => useUI.getState()
const startUi = useUI.getState()
const shape = () => doc().addNode({ layerId: doc().doc.layers[0].id })
let stop: () => void

beforeEach(() => {
  doc().newDocument('Stand out')
  stop = startStoreSync()
})
afterEach(() => {
  stop()
  useUI.setState(startUi, true)
})

describe('what stands out for a while', () => {
  it('stays through a change of the drawing', () => {
    const a = shape()
    ui().setStandOut({ nodeIds: [a], edgeIds: [] })
    shape()
    expect([...ui().standOut!.nodeIds]).toEqual([a])
  })

  it('ends when the diagram inside a shape comes onto the stage', () => {
    const a = shape()
    ui().setStandOut({ nodeIds: [a], edgeIds: [] })
    doc().createSubDiagram(a)
    doc().enterDiagram(a)
    expect(ui().standOut).toBeNull()
  })

  it('ends when another document comes', () => {
    const a = shape()
    ui().setStandOut({ nodeIds: [a], edgeIds: [] })
    doc().newDocument('Another')
    expect(ui().standOut).toBeNull()
  })
})
