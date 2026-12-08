// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { isHoldingSelection } from '../hold'
import { commandHint } from '../meta'
import { installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp, sampleDocument, select, ui } from './testkit'

/*
 * Tab in AI factory, for a person to move fast: it goes where the connectors
 * go, from where work starts, whichever layer is in hand. Basic is as it was: by places, the layer in hand first.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
vi.mock('../../ui/agent/actions', () => ({
  toggleAgentChat: vi.fn(),
  stopAgent: vi.fn(),
  newAgentChat: vi.fn(),
  agentIsWorking: vi.fn(() => false),
}))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

/**
 * The reader's factory of six shapes on two layers, built the new way, with CI moved above the line:
 *
 *   base   [customer] → [triage] → [queue] → [coding] → [ci]      (ci stands above the row)
 *   mid    [reviewer], which ci leads to
 */
function factory(): ArchDocument {
  const document = sampleDocument()
  document.nodes = {}
  document.edges = {}
  const line = ['customer', 'triage', 'queue', 'coding']
  line.forEach((id, index) => (document.nodes[id] = createNode({ id, layerId: 'base', x: index * 220, z: 0 })))
  document.nodes.ci = createNode({ id: 'ci', layerId: 'base', x: 440, z: -200 })
  document.nodes.reviewer = createNode({ id: 'reviewer', layerId: 'mid', x: 880, z: 0 })
  const walk = [...line, 'ci', 'reviewer']
  walk.slice(1).forEach((target, index) => {
    const edge = createEdge({ id: `${walk[index]}-${target}`, source: walk[index], target })
    document.edges[edge.id] = edge
  })
  return document
}

const WALK = ['customer', 'triage', 'queue', 'coding', 'ci', 'reviewer']

/** The shape each of this many presses of a key selects, one after another. */
function presses(key: string, times: number): string[] {
  const seen: string[] = []
  for (let i = 0; i < times; i++) {
    press(key)
    seen.push(ui().selection.nodeIds.join('+'))
  }
  return seen
}

beforeEach(() => {
  resetApp(factory())
  if (isHoldingSelection()) press('Escape')
})

describe('Tab in AI factory goes where the connectors go', () => {
  it('walks from where work starts to where it ends, and round again, whichever layer is in hand', () => {
    for (const layer of ['mid', 'base', 'top']) {
      ui().clearSelection()
      ui().setActiveLayer(layer)
      expect(presses('Tab', 7), layer).toEqual([...WALK, 'customer'])
    }
  })

  it('makes the layer of the shape it lands on the one in hand', () => {
    presses('Tab', 6)
    expect(ui().activeLayerId).toBe('mid')
    press('Tab')
    expect(ui().activeLayerId).toBe('base')
  })

  it('walks the same way backwards, and from nothing begins at the end of the walk', () => {
    for (const layer of ['mid', 'base']) {
      ui().clearSelection()
      ui().setActiveLayer(layer)
      expect(presses('Shift+Tab', 7), layer).toEqual([...WALK].reverse().concat('reviewer'))
    }
  })

  it('does not loop at a way back', () => {
    const back = createEdge({ id: 'back', source: 'reviewer', target: 'coding' })
    resetApp({ ...factory(), edges: { ...factory().edges, back } })
    expect(presses('Tab', 7)).toEqual([...WALK, 'customer'])
  })

  it('begins where work starts for Alt and an arrow from nothing too', () => {
    ui().setActiveLayer('mid')
    press('Alt+ArrowRight')
    expect(ui().selection.nodeIds).toEqual(['customer'])
  })

  it('walks the connectors while a connector is selected, as it did', () => {
    select([], ['customer-triage'])
    press('Tab')
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui().selection.edgeIds).toHaveLength(1)
    expect(ui().selection.edgeIds).not.toEqual(['customer-triage'])
  })

  it('says so on the row of the list, in a sentence short enough to be read whole there', () => {
    expect(commandHint('select.next')).toBe('Along the connectors, from where work starts')
  })
})

describe('Tab in Basic is as it was', () => {
  beforeEach(() => ui().setAppMode('basic'))

  it('walks by places, the layer in hand first', () => {
    ui().setActiveLayer('mid')
    expect(presses('Tab', 7)).toEqual(['reviewer', 'ci', 'customer', 'triage', 'queue', 'coding', 'reviewer'])
  })

  it('walks backwards from nothing from the end of the layer in hand', () => {
    ui().setActiveLayer('base')
    press('Shift+Tab')
    expect(ui().selection.nodeIds).toEqual(['coding'])
  })

  it('says what it said on the row of the list', () => {
    expect(commandHint('select.next')).toBe('Or the next connector, while a connector is selected')
  })
})
