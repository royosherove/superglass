/**
 * Stands in the viewer for the engine of the runs (src/factory/engine/simulate.ts). The app works out a run
 * with it and tells the story of a scenario to check it. A still drawing is laid under the Basic interface,
 * which looks at no scenario and makes no run, also where its reader plays it (../viewer/playOfTheBar.ts): every function here says so where it is called. The limits of
 * a run and the laps of a single piece of work are tables that the readers of a drawing take: they stand here
 * as the engine itself writes them, and a row holds them to it.
 */
import type * as App from '../../factory/engine/simulate'
import type { EngineLimits } from '../../factory/engine/types'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('work out a run or tell the story of a scenario')

export const ENGINE_LIMITS: EngineLimits = { items: 400_000, spans: 1_500_000, events: 5_000_000, alive: 125_000, held: 250_000, depth: 3, placed: 100_000, seconds: 366 * 86_400 }
export const SINGLE_LAPS = 3
export const isSingle: typeof App.isSingle = cannot
export const startSimulation: typeof App.startSimulation = cannot
export const simulate: typeof App.simulate = cannot
export const tellStory: typeof App.tellStory = cannot
