import { useRun } from '../../factory/runStore'
import { somethingPlays } from '../../sim/pulse'
import { toasts } from './testkit'

/** True once a door of a run started something: a run stands on the stage, or something plays. */
export function startedSomething(): boolean {
  return useRun.getState().run !== null || somethingPlays()
}

/** What a door of a run came to, for a row that holds two drawings against each other: whether it started something, and what was said. */
export function cameOfDoor(): [started: boolean, said: string[]] {
  return [startedSomething(), toasts()]
}
