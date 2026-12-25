import { DID, readSpeed, refusedBecause } from '../api/view'
import { commandUnavailable } from '../commands/meta'
import { runCommand } from '../commands/registry'
import { useRun } from '../factory/runStore'
import { useUI } from '../store/uiStore'
import { heldNow } from './doneAtOnce'

/*
 * The two verbs of a `playback` action that play nothing, on the page: `speed` sets how fast the scenario plays
 * and `allWork` lets go of the piece of work that is followed. A list that holds either is judged as it arrives
 * and again as the action is obeyed (./doneAtOnce.ts): it is done at once or not at all, and the answer says
 * what the page did.
 */

/** One step of the speed is the command of the person's own key, so that its bounds and what it tells the person hold here. */
const STEP = { faster: 'run.faster', slower: 'run.slower' } as const
/** The command of Observe that goes from one piece of work back to the list. */
const ALL_WORK = 'observe.allWork'
/** A command of Observe that is greyed for three of the four reasons of `ALL_WORK`: where it is free, the fourth holds, that nothing is followed. */
const OTHER_WORK = 'observe.work.next'

/** What the two verbs answer of their own; the ends of the steps and the reasons of Observe are the words of the commands. */
export const SPEED_SAID = {
  now: (speed: number): string => `${DID.done}; the scenario plays at ${speed}× now.`,
  stands: (speed: number): string => `${DID.nothing}; the scenario plays at ${speed}× already.`,
  basic: refusedBecause('This page shows Basic, where no scenario plays. The speed of its data flow is kept in the drawing: the operation "setSettings" sets it ("sim": { "speed" }).'),
  filming: refusedBecause('A film or a picture of the stage is being made on this page and sets the speed itself: nothing was changed. Ask again after it.'),
  letGo: `${DID.done}; no piece of work is followed now.`,
  letGoInObserve: `${DID.done}; no piece of work is followed now, and the list of Observe shows all work.`,
  noneFollowed: `${DID.nothing}; no piece of work is followed.`,
  basicWork: refusedBecause('This page shows Basic, where no piece of work is followed.'),
} as const

/** Runs a command of the person; where it is greyed, the reason that it gives, and undefined where it gives none. */
export function press(id: string): true | string | undefined {
  return runCommand(id) ? true : commandUnavailable(id)
}

/**
 * Sets how fast the scenario plays: a step that the page finds in the list itself is laid by the store, and one
 * step up or down is the command of the person. The answer says the speed that the store holds afterwards.
 * False for a speed that is none.
 */
export function applySpeed(asked: unknown): string | false {
  const speed = readSpeed(asked)
  if (speed === undefined) return false
  const held = heldNow()
  if (held !== null) return held
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return SPEED_SAID.basic
  if (ui.exporting) return SPEED_SAID.filming
  const was = useRun.getState().speed
  if (typeof speed === 'string') {
    const pressed = press(STEP[speed])
    if (pressed !== true) return pressed === undefined ? false : refusedBecause(pressed)
  } else if (speed !== was) useRun.getState().setSpeed(speed)
  const now = useRun.getState().speed
  return now === was ? SPEED_SAID.stands(now) : SPEED_SAID.now(now)
}

/**
 * Lets go of the piece of work that is followed. In Observe by its command, so that the list keeps its place:
 * where that is greyed because nothing is followed there is nothing to do, and for its other reasons the answer
 * is the refusal with the reason. In another view the store lets go.
 */
export function letWorkGo(): string {
  const held = heldNow()
  if (held !== null) return held
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return SPEED_SAID.basicWork
  if (ui.factoryView === 'observe') {
    const pressed = press(ALL_WORK)
    if (pressed === true) return SPEED_SAID.letGoInObserve
    if (pressed !== undefined) return commandUnavailable(OTHER_WORK) === undefined ? `${DID.nothing}; ${pressed}` : refusedBecause(pressed)
  }
  const run = useRun.getState()
  if (run.followCase === null) return SPEED_SAID.noneFollowed
  run.follow(null)
  return SPEED_SAID.letGo
}
