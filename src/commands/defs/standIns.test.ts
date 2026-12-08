// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { getCommand } from '../registry'
import { registerAllCommands } from './index'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

// Every test file that reads the stand-in starts from these answers and changes one with `vi.mocked`. A test
// there that never asks for an answer would not notice it turn, so the state they all start from is held here.
describe('the file commands on the stand-in for persistence, before a test sets an answer of its own', () => {
  it.each([
    ['file.reopenPrevious', 'no diagram was open before this one'],
    ['file.recent.1', 'no diagram is recent'],
    ['file.recent.all', 'no diagram is recent'],
    ['file.downloadSetAside', 'no copy that could not be opened is waiting'],
    ['file.downloadAsFound', 'no copy from before repairs was kept'],
    ['file.repairs', 'nothing was repaired'],
  ])('%s is greyed: %s', (id) => {
    // Asked of the command itself: the registry reads a throw as greyed, so a name the stand-in lacked would
    // pass there for an answer.
    expect(getCommand(id)!.enabled?.()).toBe(false)
  })
})
