import type { RunState } from '../factory/runStore'
import type { ArchDocument, Scenario } from '../model/types'
import type { FactoryLens, FactoryView, UIState, ViewMode } from '../store/uiStore'

/**
 * What a tutorial is: a table. A person is led through one feature in the real app by doing it, on a practice
 * drawing, one small thing at a time; the app sees each thing done and goes on. Everything a tutorial says and
 * asks for is data of these shapes: the engine (./engine.ts) reads it, the card draws it, and the walk of the
 * tutorials reads the same table from the page.
 *
 * The app's word is "tutorial". Its parts are tasks; "step" stays the scenario's.
 */

/** A key that is no command where a task asks for it: sent to whatever has the keyboard. */
export type PlainKey = 'Enter' | 'Escape' | 'Tab' | 'Space' | 'Backspace' | 'Delete' | 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

/**
 * One thing the keyboard does for a task, in order: a command run, the shapes of these names selected and no
 * other, text typed into the name being edited or the field that has the keyboard, a key that is no command.
 */
export type Act = { run: string } | { select: string | string[] } | { type: string } | { press: PlainKey }

/** A part of the window, for a task that is done all over it. */
export type Region = 'stage' | 'side' | 'dock' | 'strip' | 'rail' | 'top'

/**
 * Where a task is done, for the ring: the first visible control of a command, a place by name
 * (src/ui/tutorials/places.ts), the shape with this written on it, a part of the window, or a row of a menu:
 * the menu's own button on the menu bar while the menu is closed, the row that runs the command once it is open.
 * A shape a person may name their own way says its `kind` of the catalogue too: it is then found by that kind,
 * whatever is written on it, and `shape` is the name the lesson's own keys leave on it.
 */
export type Place = { command: string } | { place: string } | { shape: string; kind?: string } | { region: Region } | { menu: string; row: string }

/** The app as a task's `done` reads it. */
export interface Facts {
  /** The document on the stage. */
  doc: ArchDocument
  /** How many changes Undo can take back, and how many Redo can bring again. */
  undo: number
  redo: number
  ui: UIState
  run: RunState
  /** The scenario in hand, as it is played. */
  scenario: Scenario
  /** What the tutorial's own `facts` answered at this moment: how a lesson reads a view's own store. */
  own: unknown
  /** Whether the page shows something a store does not hold: an element that matches is there and can be seen. */
  shows(selector: string): boolean
}

/** Whether a task is done: `now` as the app is, `began` as it was when the task began ("one shape more"). */
export type Check = (now: Facts, began: Facts) => boolean

export interface Task {
  /** A name of its own in its tutorial, camelCase. */
  id: string
  /**
   * The one thing to do, in one sentence of 120 characters at the most. `{command.id}` prints that command's
   * key, `{title:command.id}` its title, `{view:story}` a view's name, `{key:Enter}` a key that is no command.
   */
  say: string
  /** What to look at once it is done: shown, with a tick, above the next task. */
  then?: string
  /** Where it is done: the ring stands round it. Every task has one, and it is on the page as the task begins. */
  point: Place
  /** How the keyboard alone does it on the practice drawing as the tasks before left it. */
  keys: Act[]
  /** What tells it done: one check, or several that must hold one after another since the task began. */
  done: Check | Check[]
  /**
   * For a task whose key may change nothing the app's state shows (the view already stands as "Zoom to fit"
   * leaves it, so `done` sees no change): what the task asks of the app as it stands. The task is ALSO done
   * once a command its `keys` name has run since the task began, the moment this holds: as the command has run,
   * or at any moment after (a fit glides: a shape that was off the stage is still off it as the command has
   * run). Never before that command ran. Most tasks need none: their `done` sees the change.
   */
  ran?: Check
  /** Where the task is done, for a task that can only be done in one view or one mode. Most need none. */
  where?: { view?: FactoryView; mode?: ViewMode }
  /**
   * What the task builds on, for a task whose keys only do it on the drawing as the tasks before left it (a new
   * shape is joined to the marked one): `holds` from the moment the task begins, through everything its own keys
   * do, until it is done. While it does not hold, the card says `say` and offers "Put it back". Most need none.
   */
  ground?: { holds: Check; say: string }
}

export interface Tutorial {
  /** camelCase: the address's (`?tutorial=<id>`) and the command's. */
  id: string
  title: string
  /** One line of what the person will have done. */
  about: string
  /** The interface it runs in. */
  app: 'factory' | 'basic'
  /** The view it is ABOUT, for "Learn this view" and the list. Where it opens is `opens.view`. */
  view?: FactoryView
  /** Builds the practice drawing anew each time, named "Practice: …", with an id of its own. */
  drawing: () => ArchDocument
  /** How the stage is set as it opens, where that differs from Build, flat, as a browser that remembers nothing has it. */
  opens?: { view?: FactoryView; mode?: ViewMode; scenario?: string; lens?: FactoryLens; dock?: boolean; waits?: boolean }
  /** What `Facts.own` is: asked each time the facts are read. */
  facts?: () => unknown
  tasks: Task[]
  /** What the card says after the last task. */
  end?: string
}
