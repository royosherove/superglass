// @vitest-environment jsdom
import { vi } from 'vitest'
import { everyCommandStands, theListOfCommandsLeads } from './makerPacksWalks'

// The walk of the makers’ packs in one list of commands: the simple UI, in AI factory.

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

everyCommandStands()
theListOfCommandsLeads('lean', 'B0')
