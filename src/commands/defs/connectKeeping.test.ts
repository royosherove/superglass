// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { isHoldingSelection } from '../hold'
import { getCommand, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { doc, press, resetApp, select, toasts, ui } from './testkit'

/*
 * "Connect the selected shapes" ends the keeping in AI factory, so that a person moves fast.
 * Until now the mode that keeps shapes selected (K) went on unseen after the two were joined: the
 * next Tab swapped the second shape. Now both stay selected, nothing is kept, and Tab walks on from the last one
 * alone. Basic is as it was. On the test kit's drawing: a, b and c in a row on one layer, m on the layer above.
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

beforeEach(() => {
  resetApp()
  if (isHoldingSelection()) press('Escape')
})

/** Keeps a, walks to c and joins the two: a connector from a to c that was not there. */
function keepWalkAndConnect(): void {
  select(['a'])
  press('K')
  press('Tab')
  press('Tab')
  expect(ui().selection.nodeIds).toEqual(['a', 'c'])
  expect(isHoldingSelection()).toBe(true)
  press('Shift+C')
  expect(Object.values(doc().edges).filter((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'c')).toHaveLength(1)
}

describe('"Connect the selected shapes" and the keeping', () => {
  it('in AI factory ends it: both shapes stay selected, the mode is off, and the next Tab selects one shape', () => {
    keepWalkAndConnect()
    expect(ui().selection.nodeIds).toEqual(['a', 'c'])
    expect(isHoldingSelection()).toBe(false)
    expect(getCommand('select.add')!.checked?.()).toBe(false)
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['m'])
  })

  it('in AI factory ends it also when the shapes were joined already', () => {
    keepWalkAndConnect()
    press('K')
    expect(isHoldingSelection()).toBe(true)
    press('Shift+C')
    expect(toasts().at(-1)).toBe('Those shapes are already connected in that order.')
    expect(isHoldingSelection()).toBe(false)
  })

  it('in Basic goes on, as it did: the next Tab swaps the second shape', () => {
    ui().setAppMode('basic')
    keepWalkAndConnect()
    expect(isHoldingSelection()).toBe(true)
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['a', 'm'])
  })
})
