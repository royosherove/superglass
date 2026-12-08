import type { FactoryView } from '../store/uiStore'
import { FACTORY_VIEW_INFO, viewHasTab } from '../ui/factory/views'
import type { Tutorial } from './types'

/**
 * The tutorials there are, in the order they are listed: what the list, the commands and the address need to
 * know of each before its lesson has loaded. A lesson is a file of ./lessons named by its id that exports
 * `tutorial`; it is loaded when it is first asked for, as a chunk of its own.
 *
 * A row whose file is not in the build is offered by nothing, and so is a row about a view that is not on the
 * strip. A test holds every row against its lesson (./doors.test.ts).
 */

export interface DoorRow {
  /** The lesson's id: its file's name, the address's `?tutorial=<id>`, the command's `help.tutorial.<id>`. */
  id: string
  /** As the lesson's. `{view:story}` is that view's name. */
  title: string
  /** One line of what the person will have done. */
  about: string
  /** How many tasks the lesson has, for "Left at 3 of 9" before the lesson has loaded. */
  tasks: number
  /** Words the palette finds it by, beside its title. Keywords: never a name typed whole, never its `about`. */
  words?: string
  app: 'factory' | 'basic'
  /** The view it is about. */
  view?: FactoryView
}

export interface Door extends DoorRow {
  /** Loads the lesson; null where its file is not in this build. */
  load: (() => Promise<Tutorial>) | null
}

/** One row a tutorial, in the order of the list. */
const ROWS: readonly DoorRow[] = [
  {
    id: 'firstSteps',
    title: 'First steps',
    about: 'You join a new shape to another, name it and watch work travel through them.',
    tasks: 9,
    app: 'factory',
  },
  {
    id: 'drawing',
    title: 'Build a drawing',
    about: 'You add a shape, join it to another, put both on a layer of their own and see how a drawing is exported.',
    tasks: 11,
    words: 'basic',
    app: 'basic',
  },
  {
    id: 'scenarios',
    title: 'Scenarios: what work arrives',
    about: 'You play a scenario, see all the work it sends, take another in hand and make one of your own.',
    tasks: 6,
    app: 'factory',
  },
  {
    id: 'factory',
    title: 'A first factory',
    about: 'You play one piece of work through a factory, open the list of what to fix and fix one thing on it.',
    tasks: 4,
    app: 'factory',
  },
  {
    id: 'story',
    title: '{view:story}: tell one piece of work',
    about: 'You step through a story, let it tell itself, add the step it still lacks and present it.',
    tasks: 6,
    app: 'factory',
    view: 'story',
  },
  {
    id: 'storyBuild',
    title: 'Build a story',
    about: 'You add a story’s steps one by one, write what each says, then play and present it.',
    tasks: 6,
    words: 'make learn',
    app: 'factory',
    view: 'story',
  },
  {
    id: 'simulate',
    title: '{view:simulate}: a verdict and a what-if',
    about: 'You see whether a factory keeps up with its load, try two what-ifs, write one into the drawing and take it back.',
    tasks: 5,
    app: 'factory',
    view: 'simulate',
  },
  {
    id: 'observe',
    title: '{view:observe}: every piece of work',
    about: 'You read what one piece of work did, then a whole load, follow one piece and find what went wrong for it.',
    tasks: 5,
    app: 'factory',
    view: 'observe',
  },
  {
    id: 'bottleneck',
    title: '{view:bottleneck}: what work waits for',
    about: 'You find the shape that sets the pace, try one thing on it, keep it and see what comes next.',
    tasks: 6,
    words: 'toc theory of constraints constraint',
    app: 'factory',
    view: 'bottleneck',
  },
  {
    id: 'layers',
    title: 'Layers and 3D',
    about: 'You put a shape on a layer of its own, look at the layers in 3D and show only the lower one.',
    tasks: 7,
    app: 'basic',
  },
  {
    id: 'factoryByKeys',
    title: 'A factory from the keyboard',
    about: 'Six shapes on two layers, joined as you go, then run. One key opens the list; Tab, Enter and Esc do the rest.',
    tasks: 11,
    // Each only BEGINS with what a person types (“keys”, “demo”): the row is then listed under the command that
    // has the word whole (the sheet of shortcuts, the examples), which keeps the first row it had.
    words: 'keystrokes fast demonstration',
    app: 'factory',
  },
]

const files = import.meta.glob<Tutorial>(['./lessons/*.ts', '!./lessons/*.test.ts'], { import: 'tutorial' })

/** A view's name where a title or a sentence says `{view:<id>}`: from the one table of names, never written out. */
export function withViewNames(text: string): string {
  return text.replace(/\{view:([a-z]+)\}/g, (whole, view: string) => (view in FACTORY_VIEW_INFO ? FACTORY_VIEW_INFO[view as FactoryView].name : whole))
}

/** Every row, as it reads now, with the way to load its lesson. */
export function doors(): Door[] {
  return ROWS.map((row) => ({ ...row, title: withViewNames(row.title), about: withViewNames(row.about), load: files[`./lessons/${row.id}.ts`] ?? null }))
}

export function doorOf(id: string): Door | null {
  return doors().find((door) => door.id === id) ?? null
}

/** How long a tutorial is, as the palette's row and the offer of a first run say it. */
export function lengthOf(door: Pick<DoorRow, 'tasks'>): string {
  return `${door.tasks} small tasks on a practice drawing`
}

/** Why a row is offered by nothing: its view is not on the strip, or its file is not in the build. Null when it is offered. */
export function whyNotListed(door: Door): 'view' | 'no file' | null {
  if (door.load === null) return 'no file'
  if (door.view !== undefined && !viewHasTab(door.view)) return 'view'
  return null
}

/** The rows that are offered, in the order of the list. */
export function listedDoors(): Door[] {
  return doors().filter((door) => whyNotListed(door) === null)
}

/** The rows as the list shows them: the ones about the open view first, then the rest, each part in the table's order. Pure. */
export function listOrder<Row extends { view?: string }>(rows: readonly Row[], view: string | null): Row[] {
  if (view === null) return [...rows]
  return [...rows.filter((row) => row.view === view), ...rows.filter((row) => row.view !== view)]
}
