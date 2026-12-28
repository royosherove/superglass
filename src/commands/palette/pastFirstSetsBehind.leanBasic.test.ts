// @vitest-environment jsdom
import { vi } from 'vitest'
import { everyCommandStands } from './makerPacksWalks'
import { pastFirstSetsInEveryList, pastFirstSetsStandBehind } from './pastFirstSetsCases'

// The walk of the shapes past the first set of their pack in one list of commands: the simple UI, in Basic; and the cases of no single list.

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

everyCommandStands()
pastFirstSetsStandBehind('lean', 'BASIC')
pastFirstSetsInEveryList()
