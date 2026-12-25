import { DID, refusedBecause } from '../api/view'
import { commandUnavailable } from '../commands/meta'
import { runCommand } from '../commands/registry'
import { ASKED_WORK_IN_RUN, sendOneAsked, useRun } from '../factory/runStore'
import { basicIsAway } from '../sim/runtime'
import { BASIC_ONLY, flowEngine } from '../sim/simStore'
import { useUI } from '../store/uiStore'
import { useStory } from '../ui/factory/story/store'
import { sendHeldNow } from './doneAtOnce'

/*
 * What a person sends with one key and the one switch of Story that nothing keeps, asked by an action of the
 * view: the verb `burst` of a `flow` sends a burst of the data flow of Basic; the verb `sendOne` of a
 * `playback` sends one piece of work into the run, and its verbs `route` and `stepOnly` light everything that
 * the story told so far, or only its step. Each goes by the command of the person, so that every bound and
 * every sentence of that command holds here, and nothing is written into the drawing. A list that holds one is
 * judged as it arrives and again as the action is obeyed (./doneAtOnce.ts): it is done at once or not at all,
 * and the answer says what the page did.
 */

/** The command of the key of the person that sends a burst. */
const BURST = 'flow.burst'
/** The command of the same key in AI factory, which sends one piece of work into the run. */
const SEND_ONE = 'run.sendOne'
/** The command of Story that turns between the route so far and the step alone. */
const ROUTE = 'story.route'

/** What the verb answers of its own; why no packet left is the sentence that the page says to the person. */
export const SEND_SAID = {
  burst: (packets: number): string => `${DID.done}; ${packets === 1 ? '1 packet went on its way' : `${packets} packets went on their way`}`,
  noPacket: 'No packet went on its way: nothing sends data from there, or the diagram is at its packet limit.',
  filming: refusedBecause('A film or a picture of the stage is being made on this page, and this would show in it: nothing was done. Ask again after it.'),
  sent: `${DID.done}; one piece of work was sent, and the run is worked out again with it.`,
  sentIntoNewRun: `${DID.done}; no run stood, so one was made; one piece of work was sent, and the run is worked out again with it.`,
  basicWork: refusedBecause('This page shows Basic, where no run takes a piece of work. Its data flow takes a burst: a "flow" action with "burst".'),
  notSent: 'No piece of work was sent: no run could be made on this page, or no shape of the drawing starts work.',
  full: refusedBecause(`${ASKED_WORK_IN_RUN} pieces of work that a program sent are in this run, which is the most for one run. They stay in it however it is played: tell the person that another scenario or a reload makes room.`),
  routeLit: `${DID.done}; everything that the story told so far is lit.`,
  stepLit: `${DID.done}; only the step of the story is lit.`,
  routeStands: `${DID.nothing}; everything that the story told so far is lit already.`,
  stepStands: `${DID.nothing}; only the step of the story is lit already.`,
  notStory: refusedBecause('The route of a story is lit in the Story view of AI factory, and this page shows another view. A "factory" action with "view": "story" goes there.'),
} as const

/** Runs a command of the person; where it is greyed, the reason that it gives, and undefined where it gives none. */
function press(id: string): true | string | undefined {
  return runCommand(id) ? true : commandUnavailable(id)
}

/**
 * Sends a burst of the data flow, from the selected shapes or from every source, as the key of the person does.
 * The answer counts the packets that the engine of the flow sent for it. Where none left, it is the refusal with
 * the sentence that the command said to the person, or one of its own where those words stood on the page
 * already. False where the command is not there.
 */
export function applyBurst(): string | false {
  const held = sendHeldNow()
  if (held !== null) return held
  if (basicIsAway()) return refusedBecause(BASIC_ONLY)
  if (useUI.getState().exporting) return SEND_SAID.filming
  const [emitted, toasts] = [flowEngine.stats.emitted, useUI.getState().toasts]
  const pressed = press(BURST)
  if (pressed !== true) return pressed === undefined ? false : refusedBecause(pressed)
  const packets = flowEngine.stats.emitted - emitted
  return packets > 0 ? SEND_SAID.burst(packets) : refusedBecause(newlySaid(toasts) ?? SEND_SAID.noPacket)
}

/** The sentence that a command laid on the page for the person; undefined where it laid none. `before`: the sentences that stood. */
function newlySaid(before: readonly unknown[]): string | undefined {
  return useUI.getState().toasts.find((toast) => !before.includes(toast))?.message
}

/**
 * Sends one piece of work into the run now, by the command of the person: where no run stands that command
 * makes one first, as Play does. The answer is done only where the store of the run says that it took the
 * piece, and it names no shape. A program sends a bounded number of pieces into one run: past it the piece
 * is refused and nothing is pressed. False where the command is not there.
 */
export function applySendOne(): string | false {
  const held = sendHeldNow()
  if (held !== null) return held
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return SEND_SAID.basicWork
  if (ui.exporting) return SEND_SAID.filming
  const stood = useRun.getState().run !== null
  const became = sendOneAsked(() => runCommand(SEND_ONE))
  if (became === 'full') return SEND_SAID.full
  if (became === 'taken') return stood ? SEND_SAID.sent : SEND_SAID.sentIntoNewRun
  if (became === 'notTaken') return refusedBecause(newlySaid(ui.toasts) ?? SEND_SAID.notSent)
  const why = commandUnavailable(SEND_ONE)
  return why === undefined ? false : refusedBecause(why)
}

/**
 * Lights everything that the story told so far (`whole`), or only its step again. The command of the person
 * turns with what stands: where the switch stands as asked already it is not run, and the answer says what is
 * lit. Outside the Story view it is refused. False where the command is not there.
 */
export function applyRoute(whole: boolean): string | false {
  const held = sendHeldNow()
  if (held !== null) return held
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || ui.factoryView !== 'story') return SEND_SAID.notStory
  if (ui.exporting) return SEND_SAID.filming
  if (useStory.getState().route === whole) return whole ? SEND_SAID.routeStands : SEND_SAID.stepStands
  const pressed = press(ROUTE)
  if (pressed !== true) return pressed === undefined ? false : refusedBecause(pressed)
  return whole ? SEND_SAID.routeLit : SEND_SAID.stepLit
}
