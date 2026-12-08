import { useEffect, useRef, useSyncExternalStore } from 'react'
import { onRunningChanged, told } from '../../tutorials/running'
import type { Told } from '../../tutorials/running'
import { agent } from './agent'

/**
 * How a chat that is about a tutorial follows the tutorial in hand (a practice tab, a server that takes such a
 * turn): its title for the chat's header, and the app's own line when the task in hand changes. The agent is told
 * the card's words and what the app shows with every message (src/tutorials/told.ts), never the practice
 * drawing, and it does not see a task done until the person writes again: so the chat says that itself.
 */

const titleNow = (): string | null => told()?.title ?? null
/** Where the tutorial stands as one word: which tutorial's task is in hand, by its number, or that it is finished. Null while neither. */
const standsNow = (): string | null => {
  const now = told()
  if (now?.finished) return `${now.title}: finished`
  return now?.task ? `${now.title}: ${now.task.number}` : null
}
const none = (): null => null

/** The title of the tutorial in hand; null with none (and until the tutorials' engine has loaded). */
export function useTutorialTitle(): string | null {
  return useSyncExternalStore(onRunningChanged, titleNow, none)
}

/** How the tutorial in hand stands, for what the chat offers to ask: it goes on, it was left, or it is finished. */
export type TutorialStands = 'going' | 'left' | 'finished'

const howItStands = (): TutorialStands | null => {
  const now = told()
  if (now === null) return null
  return now.finished ? 'finished' : now.left ? 'left' : 'going'
}

/** The same for a component; null with no tutorial in hand (and until the tutorials' engine has loaded). */
export function useTutorialStands(): TutorialStands | null {
  return useSyncExternalStore(onRunningChanged, howItStands, none)
}

/** What the chat's header says in the place of the diagram's name. */
export function aboutTutorial(title: string): string {
  return `About the tutorial “${title}”. The agent reads the card's words and what the app shows, not your drawing.`
}

/** The app's own line for a task that came into hand. */
function taskLine(task: NonNullable<Told['task']>): string {
  return `Task ${task.number} of ${task.of}: ${task.say}`
}

/** The app's own line for a tutorial whose last task is done. */
function finishedLine(title: string): string {
  return `The tutorial “${title}” is finished.`
}

/**
 * While the chat is in front (`active`), a task that comes into hand in the place of another is said in the
 * conversation as a line of the app's own: the next one, the one before after "Back", the first of the next
 * tutorial; and so is the tutorial's end, once. A task's line carries the engine's word on whether the person
 * did the one before it themselves. Nothing is said of the task that was in hand as the chat came forward, nor
 * of one that changed while another tab was in front: the card says those.
 *
 * No task is in hand while the drawing is put back and while the card carries a task's keys out ("Back", "Do it
 * for me", "Put it back"): the one that was in hand before is remembered through that moment, so the same task
 * in hand again says nothing and another is said.
 */
export function useTaskLine(active: boolean): void {
  const stands = useSyncExternalStore(onRunningChanged, standsNow, none)
  const seen = useRef(stands)
  useEffect(() => {
    if (stands === null) return
    const before = seen.current
    seen.current = stands
    if (!active || before === null || before === stands) return
    const now = told()
    if (now?.finished) agent.appSays(finishedLine(now.title))
    else if (now?.task) agent.appSays(taskLine(now.task), now.task.byPerson)
  }, [active, stands])
}
