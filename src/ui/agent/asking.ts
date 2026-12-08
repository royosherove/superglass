import { useSyncExternalStore } from 'react'
import { NAME } from '../../name.mjs'
import { useKeeping } from '../../persistence/status'
import type { KeepingStatus } from '../../persistence/status'
import { useUI } from '../../store/uiStore'
import { onRunningChanged, told } from '../../tutorials/running'
import type { TutorialStands } from './aboutTutorial'
import { focusAgentChat } from './actions'
import { agent, useAgent } from './agent'
import { copyText } from './copy'
import { canAnswer, harnessInUse } from './store'
import type { AgentState } from './store'
import { putInMessageBox } from './suggestions'

/**
 * Whether a question can be put to an agent now: the chat's one answer for a control outside it that hands the
 * agent a question (the Bottleneck view's "Ask the agent", which reads "Copy the question" with nobody signed
 * in: ai-factory-toc.md, T5.2 and the tenth sentence of T1, "every button works with nobody
 * signed in"). What the control then says and does is the view's; what the chat knows is said here, once.
 *
 * And the control of a tutorial's card, which asks about the tutorial in hand: its words, and what a press of it
 * does (`askAboutTutorial`), for the card's button and for the command of the same name.
 */

/**
 * True while a tutorial's practice drawing is on the stage, by persistence's published word
 * (src/persistence/status.ts). A practice drawing is never a diagram of the workspace: what can be asked there
 * is asked about the tutorial in hand, of a server that takes such a turn (`canBeAskedHere`).
 */
export function practising(keeping: Pick<KeepingStatus, 'browserCopy'>): boolean {
  return keeping.browserCopy === 'practice'
}

/** What of the chat's state the answer is read from. */
export type AskingState = Pick<AgentState, 'service' | 'harnesses' | 'harnessChoice' | 'defaultHarness'>

/** What the control on a tutorial's card says and asks (the owner's words for it), and what it says with nobody to ask. */
export const ASK_THE_AGENT = 'Ask the agent'
export const COPY_THE_QUESTION = 'Copy the question'
/** Said when the question was copied: where it goes from there. */
const QUESTION_COPIED = 'Copied the question. Paste it into any assistant.'
/** Said when the browser would not copy it: the question is on no screen, so nobody is told to select it by hand. */
export const QUESTION_NOT_COPIED = 'The browser did not let this page copy the question.'
/**
 * The three things a tutorial's chat offers to ask while the tutorial goes on; the first is what "Ask the agent"
 * puts in the message box.
 */
const WHAT_NOW = 'What do I do now?'
const ASKS_GOING: readonly string[] = [WHAT_NOW, 'Walk me through this tutorial, task by task.', 'What will I have learned at the end?']
/** The first thing to ask once the app has said that the person did a task themselves, until they have written. */
const DID_IT = 'I did it. What next?'
/** What it offers of a tutorial that was left (its card has "Continue"), and of one that is finished. */
const ASKS_LEFT: readonly string[] = ['How do I go on with this tutorial?', 'What will I have learned at the end?']
const ASKS_FINISHED: readonly string[] = ['What did I learn in this tutorial?', 'What should I try next?']
/** What the card's control will do, said before it is pressed (its tooltip): with somebody to ask, and with nobody. */
export const ASK_THE_AGENT_DOES = `Opens a chat about this tutorial with “${WHAT_NOW}” ready. Nothing is sent until you press Enter.`
export const COPY_THE_QUESTION_DOES = `Copies “${WHAT_NOW}” with what this tutorial has shown so far, to paste into any assistant.`

/**
 * The things to ask under the message box of a tutorial's chat, as the tutorial stands. While it goes on, the
 * first reads "I did it. What next?" where the app's last line says that the person did a task themselves
 * (`personDid`). A tutorial that was left, or is finished, has no task in hand to ask about.
 */
export function tutorialAsks(stands: TutorialStands | null, personDid: boolean): readonly string[] {
  if (stands === 'finished') return ASKS_FINISHED
  if (stands === 'left') return ASKS_LEFT
  return personDid ? [DID_IT, ...ASKS_GOING.slice(1)] : ASKS_GOING
}

/**
 * True when a question put in the message box can be sent to an agent as things stand, or when the chat cannot
 * tell yet.
 *
 * - The chat has not looked for its server yet, or is looking (`unknown`, `checking`): true. The question goes
 *   into the box, the Agent tab comes forward, and the tab says what is missing, if anything is: a first press
 *   always does something.
 * - No server behind the page, a server with no agent chat, or one that could not say which agents it has
 *   (`absent`, `unavailable`, `failed`): false. There is nobody to ask.
 * - The server is there (`ready`): whether the agent a message would go to can answer: it is on this computer,
 *   and does not say that nobody is signed in to it (`canAnswer` of `harnessInUse`). False when the server
 *   offers no agent at all.
 */
export function canBeAsked(state: AskingState): boolean {
  if (state.service === 'unknown' || state.service === 'checking') return true
  if (state.service !== 'ready') return false
  const harness = harnessInUse(state)
  return harness !== null && canAnswer(harness)
}

/**
 * Whether a question can be put to an agent HERE. On a diagram: `canBeAsked`. In a tutorial's practice tab the
 * chat has a message box only while a tutorial is in hand and the server has said that it takes a turn about
 * one: nothing is guessed there before the chat has looked (a question put into a tab with no box would be
 * shown nowhere, so the control copies it instead).
 */
export function canBeAskedHere(state: AskingState & Pick<AgentState, 'tutorials'>, practice: boolean, tutorialInHand: boolean): boolean {
  if (!practice) return canBeAsked(state)
  return tutorialInHand && state.service === 'ready' && state.tutorials && canBeAsked(state)
}

/**
 * The same of the app's own chat, as it stands now and here.
 *
 * Whoever reads it has the chat keep it true: once what the chat's last look found is old, it looks again (a
 * moment later, never during this call, which a component may make while it is drawn), and whoever follows the
 * chat's store is told when the answer changes. Somebody who signs the agent out in a terminal while the page is
 * open then reads "Copy the question" on the button, not "Ask the agent" until the next reload (check 13 of the
 * chapter's T12). Nothing is looked for before the chat's first look: that is `lookForAgent`'s, or its tab's.
 */
export function agentCanBeAsked(): boolean {
  agent.lookAgain()
  return canBeAskedNow()
}

const tutorialInHand = (): boolean => told() !== null

/** The answer as the chat, the drawing on the stage and the tutorials stand at this moment: nothing is looked for. */
function canBeAskedNow(): boolean {
  return canBeAskedHere(agent.store.getState(), practising(useKeeping.getState()), tutorialInHand())
}

/** The same for a component: it is drawn again when the answer changes, and only then. */
export function useAgentCanBeAsked(): boolean {
  const practice = useKeeping(practising)
  const inHand = useSyncExternalStore(onRunningChanged, tutorialInHand, () => false)
  return useAgent((state) => canBeAskedHere(state, practice, inHand))
}

/**
 * The same for what is no component (a command's title, a view's own set of listeners): the listener is told when
 * the answer changes, and only then, whoever changed it: the chat's store, a tutorial's practice drawing that comes
 * onto the stage or leaves it, a tutorial that is taken in hand or let go. Returns the way to stop.
 */
export function onCanBeAskedChanged(listener: () => void): () => void {
  let was = canBeAskedNow()
  const heard = (): void => {
    const now = canBeAskedNow()
    if (now === was) return
    was = now
    listener()
  }
  const stops = [agent.store.subscribe(heard), useKeeping.subscribe(heard), onRunningChanged(heard)]
  return () => {
    for (const stop of stops) stop()
  }
}

/**
 * Has the chat look for its server and its agents: at once if it has not looked yet (it looks by itself only the
 * first time its own tab is shown, and a view whose button depends on the answer wants it before that), and
 * again once what it found is old, or soon when it found no server though the app is in touch with one (a look
 * that was lost while the page was busy). It asks nothing of a page that may not ask a server (the chat then
 * knows that there is nobody to ask), and never fails: what it finds is in the chat's state.
 */
export function lookForAgent(): void {
  if (agent.store.getState().service === 'unknown') void agent.check().catch(() => {})
  else agent.lookAgain()
}

/** What is copied for a person with nobody to ask: what an agent would be told of the tutorial, and the question. */
export function questionToCopy(lines: readonly string[]): string {
  return [`I am doing a tutorial of the app ${NAME.display}.`, ...lines, `My question: ${WHAT_NOW}`].join('\n')
}

/**
 * "Ask the agent" on a tutorial's card, and the command of the same name: the Agent tab comes forward with
 * "What do I do now?" in its message box (unless something is typed there) and the keyboard in the box. Nothing
 * is sent: the person reads it and sends it themselves. Where nobody can be asked here the question is copied
 * with what an agent would be told ("Copy the question"), to paste into any assistant, and the app says so.
 * False when no tutorial is in hand.
 */
export function askAboutTutorial(): boolean {
  const tutorial = told()
  if (tutorial === null) return false
  const ui = useUI.getState()
  if (!agentCanBeAsked()) {
    void copyText(questionToCopy(tutorial.lines()), QUESTION_NOT_COPIED).then((copied) => {
      if (copied) ui.toast(QUESTION_COPIED, 'success')
    })
    return true
  }
  if (!ui.showUI) ui.setShowUI(true)
  ui.setSidePanel('agent')
  if (agent.currentDraft().trim() === '') putInMessageBox(WHAT_NOW)
  else focusAgentChat()
  return true
}
