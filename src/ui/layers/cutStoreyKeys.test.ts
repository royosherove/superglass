// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { press, resetApp, ui } from '../../commands/defs/testkit'
import { getCommand, installHotkeys, isEnabled } from '../../commands/registry'
import { stackOf } from '../../model/testing/storeyStack'
import { pinCut } from '../../scene/stage/sheets/layerCut'
import { activateEndLayer } from './layerOps'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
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

/** Bottom → top: a cellar, a storey of three (yard, barn, shed) and a loft. */
beforeEach(() => {
  resetApp(stackOf(['cellar', 'yard', 'barn+', 'shed+', 'loft']))
  ui().setLayerCut(null)
  ui().holdLayerCut(null)
})

describe('the layer keys under a cut at a layer that shares its storey', () => {
  it('step onto the layers of that storey and stop at the last of them, and the cut stays where it is pinned', () => {
    ui().setActiveLayer('yard')
    pinCut('yard')
    press(']')
    expect(ui().activeLayerId).toBe('barn')
    press(']')
    expect(ui().activeLayerId).toBe('shed')
    expect(isEnabled(getCommand('layer.up')!)).toBe(false)
    press(']')
    expect(ui().activeLayerId).toBe('shed')
    expect(ui().layerCutId).toBe('yard')
  })

  it('have the last layer of that storey as the top of the stack, whichever of its layers the cut is at', () => {
    for (const at of ['yard', 'barn', 'shed']) {
      pinCut(at)
      ui().setActiveLayer('cellar')
      activateEndLayer('top')
      expect(ui().activeLayerId).toBe('shed')
      expect(ui().layerCutId).toBe(at)
    }
  })
})
