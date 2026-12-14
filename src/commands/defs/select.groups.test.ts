// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { group } from '../../model/group'
import { useDoc } from '../../store/docStore'
import { installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp, select, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())
beforeEach(() => {
  resetApp()
})

describe('Tab and a group', () => {
  it('from a group selected whole Tab steps to one shape', () => {
    useDoc.getState().apply((d) => void group(d, ['a', 'b', 'c'], 'u1'))
    select(['a', 'b', 'c'])
    press('Tab')
    const [first, ...rest] = ui().selection.nodeIds
    expect(rest).toEqual([])
    press('Tab')
    expect(ui().selection.nodeIds).toHaveLength(1)
    expect(ui().selection.nodeIds).not.toEqual([first])
  })
})
