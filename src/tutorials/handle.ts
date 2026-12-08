import { getCommand } from '../commands/registry'
import { liveChords } from '../commands/singleKeys'
import { placeTable, regionTable } from '../ui/tutorials/places'
import { capsOf, clipsOf } from './clips'
import type { ListedClip } from './clips'
import { listedDoors } from './doors'
import { leave, start } from './engine'
import { told } from './running'
import { useTutorial } from './store'
import type { Phase } from './store'
import type { Act, Place, Region, Tutorial } from './types'
import { wordsAsText } from './words'

/**
 * The rest of the handle on `window.__arch3d.tutorials`, for the browser tests and the walk of the tutorials: a
 * script cannot import the table of tasks, so it reads the same table the person is led by, from the page.
 */

export interface ListedTutorial {
  id: string
  title: string
  about: string
  app: 'factory' | 'basic'
  view: string | null
  end: string | null
  tasks: Array<{ id: string; say: string; then: string | null; keys: Act[]; point: Place }>
}

export interface TutorialNow {
  /** The tutorial in hand; null with none. */
  tutorial: string | null
  phase: Phase
  /** The task in hand: its id, and its number from 1. Null while no task is in hand. */
  task: string | null
  number: number | null
  of: number | null
  ended: boolean
  /** A ring is drawn round what the task points at. */
  ring: boolean
}

function asListed(tutorial: Tutorial): ListedTutorial {
  return {
    id: tutorial.id,
    title: tutorial.title,
    about: tutorial.about,
    app: tutorial.app,
    view: tutorial.view ?? null,
    end: tutorial.end ? wordsAsText(tutorial.end) : null,
    tasks: tutorial.tasks.map((task) => ({ id: task.id, say: wordsAsText(task.say), then: task.then ? wordsAsText(task.then) : null, keys: task.keys, point: task.point })),
  }
}

function state(): TutorialNow {
  const { tutorial, phase, task: index, ring } = useTutorial.getState()
  const inHand = phase === 'task' || phase === 'left' ? tutorial?.tasks[index] : undefined
  return {
    tutorial: tutorial?.id ?? null,
    phase,
    task: inHand?.id ?? null,
    number: inHand ? index + 1 : null,
    of: tutorial?.tasks.length ?? null,
    ended: phase === 'ended',
    ring,
  }
}

/** The chords of a command that work now, the one the card prints first. */
function keysFor(commandId: string): string[] {
  return liveChords(getCommand(commandId)?.keys)
}

/** Loads every listed lesson and answers what the whole handle adds to the small one. */
export async function wholeHandle(): Promise<{
  list: () => ListedTutorial[]
  state: () => TutorialNow
  start: (id: string, task?: number) => Promise<boolean>
  leave: () => void
  keysFor: (commandId: string) => string[]
  /** Every place a task may point at by name, with the selector that finds it on the page. */
  places: () => Record<string, string>
  /** Every part of the window a task may point at, with the selector that finds it on the page. */
  regions: () => Record<Region, string>
  /** What an agent is told of the tutorial in hand as the app stands now, line by line; null with none in hand. */
  told: () => string[] | null
  /** Every clip the listed tutorials are due: each task with its digest and its file in each theme. A tutorial that is shown without clips has none. */
  clips: () => ListedClip[]
  /** The key caps a clip draws for a chord: the same on every machine. */
  caps: (chord: string) => string[]
}> {
  const lessons = new Map<string, Tutorial>()
  await Promise.all(
    listedDoors().map(async (door) => {
      try {
        if (door.load) lessons.set(door.id, await door.load())
      } catch {
        // A lesson that cannot be loaded is listed by nothing here.
      }
    }),
  )
  /** The listed lessons that loaded, in the order of the list. */
  const loaded = (): Tutorial[] =>
    listedDoors()
      .map((door) => lessons.get(door.id))
      .filter((lesson): lesson is Tutorial => lesson !== undefined)
  return {
    // As the sentences read at this moment: a key differs by machine and with single keys off.
    list: () => loaded().map(asListed),
    state,
    start,
    leave,
    keysFor,
    places: placeTable,
    regions: regionTable,
    // What the chat is given, so the same to the letter: with the engine's word on the next tutorial.
    told: () => told()?.lines() ?? null,
    clips: () => loaded().flatMap(clipsOf),
    caps: capsOf,
  }
}
