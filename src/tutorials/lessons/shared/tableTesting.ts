import { expect, it } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { registerViewCommands } from '../../../commands/defs/factory'
import { setSingleKeysEnabled } from '../../../commands/registry'
import { useRun } from '../../../factory'
import type { RunState } from '../../../factory/runStore'
import { scenariosOf } from '../../../model/factory'
import type { Layer } from '../../../model/types'
import { parseDocument } from '../../../model/validate'
import { FACTORY_MENUS, MENUS } from '../../../ui/chrome/menuSpec'
import type { MenuEntry } from '../../../ui/chrome/menuSpec'
import { useUI } from '../../../store/uiStore'
import type { UIState } from '../../../store/uiStore'
import { bottleneckCommands } from '../../../ui/factory/bottleneck/commands'
import { buildCommands } from '../../../ui/factory/build/commands'
import { observeCommands } from '../../../ui/factory/observe/commands'
import { simulateCommands } from '../../../ui/factory/simulate/commands'
import { storyCommands } from '../../../ui/factory/story/commands'
import { shapeNamed, shapesNamed } from '../../facts'
import type { Check, Facts, Task, Tutorial } from '../../types'
import { wordsAsText } from '../../words'

/**
 * What the tests of the lessons share: a lesson's table read with no browser. Only test files import this.
 *
 * What holds for EVERY lesson alike is held once, for every row, by ../../doors.test.ts (each command against
 * the registry, each sentence short as printed, in sentence case and with no key written out, each task
 * pointing somewhere, the practice drawing named and new each time): a lesson's own test does not ask it again.
 */

/**
 * Every command the app has, for a test that asks the registry about all the lessons: the app's own, and each
 * view's, registered as the view's folder registers them when it loads.
 */
export function registerEveryCommand(): void {
  registerAllCommands()
  registerViewCommands('build', buildCommands())
  registerViewCommands('story', storyCommands())
  registerViewCommands('simulate', simulateCommands())
  registerViewCommands('observe', observeCommands())
  registerViewCommands('bottleneck', bottleneckCommands())
}

export const checksOf = (task: Task): Check[] => (Array.isArray(task.done) ? task.done : [task.done])

export function taskOf(tutorial: Tutorial, id: string): Task {
  const task = tutorial.tasks.find((one) => one.id === id)
  if (!task) throw new Error(`${tutorial.id} has no task ${id}`)
  return task
}

/** Every sentence of a lesson, with where it stands. */
export function sentencesOf(tutorial: Tutorial): Array<{ where: string; text: string }> {
  return [
    ...tutorial.tasks.flatMap((task) => [{ where: `${task.id}.say`, text: task.say }, ...(task.then ? [{ where: `${task.id}.then`, text: task.then }] : [])]),
    ...(tutorial.end ? [{ where: 'end', text: tutorial.end }] : []),
  ]
}

/** The sentences as the card prints them with single-key shortcuts off: such a key is then the palette's key and the command's title. */
export function printedWithSingleKeysOff(tutorial: Tutorial): Array<{ where: string; said: string }> {
  setSingleKeysEnabled(false)
  try {
    return sentencesOf(tutorial).map(({ where, text }) => ({ where, said: wordsAsText(text) }))
  } finally {
    setSingleKeysEnabled(true)
  }
}

/** Where a lesson first prints a word: the sentences as the card prints them, a command's title and a view's name with them. */
export function firstPrinted(tutorial: Tutorial, word: RegExp): string | undefined {
  return sentencesOf(tutorial).find(({ text }) => word.test(wordsAsText(text)))?.where
}

/**
 * The words a sentence writes with a capital inside it: names, since a capital otherwise only begins a sentence
 * (its first word, and the word after a full stop, a colon or a bracket). A key the card prints is no word.
 */
export function namesSaid(text: string): string[] {
  const words = text.replace(/\{[^{}]+\}/g, 'key').split(/\s+/)
  return words.map((word) => word.replace(/[^A-Za-z0-9]/g, '')).filter((bare, i) => i > 0 && /^[A-Z][a-z]/.test(bare) && !/[.:(]$/.test(words[i - 1]))
}

/**
 * The words with a capital on the menu bar's buttons and on the rows that open a submenu, in either interface:
 * a sentence that names a menu writes them as they stand there, so each is a name of the app's own.
 */
export function menuWords(): string[] {
  const opened = (entries: MenuEntry[]): string[] => entries.flatMap((entry) => (entry.type === 'submenu' ? [entry.label, ...opened(entry.entries)] : []))
  const labels = [...MENUS, ...FACTORY_MENUS].flatMap((menu) => [menu.label, ...opened(menu.entries)])
  return [...new Set(labels.flatMap((label) => label.split(/\s+/)).filter((word) => /^[A-Z][a-z]/.test(word)))]
}

/** What is written on the shapes of a lesson's practice drawing. */
export function shapeNames(tutorial: Tutorial): Set<string> {
  return new Set(Object.values(tutorial.drawing().nodes).map((shape) => shape.label))
}

/** The names of the shapes a lesson's keys select and its tasks point at. */
export function shapesAsked(tutorial: Tutorial): string[] {
  const names = tutorial.tasks.flatMap((task) => [
    ...('shape' in task.point ? [task.point.shape] : []),
    ...task.keys.flatMap((act) => ('select' in act ? [act.select].flat() : [])),
  ])
  return [...new Set(names)]
}

/** How many shapes of a lesson's practice drawing have each of these names written on them. */
export function shapesFound(tutorial: Tutorial, names: readonly string[]): number[] {
  const doc = tutorial.drawing()
  return names.map((name) => shapesNamed({ doc }, name).length)
}

/**
 * The facts as a lesson's first task begins: its practice drawing in its interface, in Build, flat, as a browser
 * that remembers nothing has it: no run, nothing selected, no cut, the lowest layer active, and in hand the
 * scenario `opens` names (else the drawing's first).
 */
export function factsAsItOpens(tutorial: Tutorial): Facts {
  const doc = tutorial.drawing()
  const ui = {
    ...useUI.getState(),
    appMode: tutorial.app,
    factoryView: tutorial.opens?.view ?? 'build',
    viewMode: tutorial.opens?.mode ?? '2d',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: doc.layers[0].id,
    layerCutId: null,
    layerCutHeldId: null,
    presenting: false,
  } as UIState
  const run: RunState = { ...useRun.getState(), run: null, status: 'none', part: 'lead', beat: -1, playing: false, whatIf: null, followCase: null, caption: null }
  const scenarios = scenariosOf(doc)
  const scenario = scenarios.find((one) => one.name === tutorial.opens?.scenario) ?? scenarios[0]
  return { doc, undo: 0, redo: 0, ui, run, scenario, own: null, shows: () => false }
}

export const withUi = (facts: Facts, ui: Partial<UIState>): Facts => ({ ...facts, ui: { ...facts.ui, ...ui } })
export const withRun = (facts: Facts, run: Partial<RunState>): Facts => ({ ...facts, run: { ...facts.run, ...run } })

/** The id of the shape with this written on it: a test that names a shape the drawing lacks is wrong, and says so. */
export function shapeId(facts: Pick<Facts, 'doc'>, name: string): string {
  const shape = shapeNamed(facts, name)
  if (!shape) throw new Error(`The drawing has no shape named ${name}`)
  return shape.id
}

/** The facts with the shapes of these names selected, in this order, and no connector. */
export const selecting = (facts: Facts, names: readonly string[]): Facts => withUi(facts, { selection: { nodeIds: names.map((name) => shapeId(facts, name)), edgeIds: [] } })

/** A layer more, above or beneath the active one, as the app adds it: named by its number, and the active one from then on. */
export function withLayerAdded(facts: Facts, id: string, where: 'above' | 'below' = 'above'): Facts {
  const added: Layer = { ...facts.doc.layers[0], id, name: `Layer ${facts.doc.layers.length + 1}` }
  const at = facts.doc.layers.findIndex((layer) => layer.id === facts.ui.activeLayerId) + (where === 'above' ? 1 : 0)
  const layers = [...facts.doc.layers.slice(0, at), added, ...facts.doc.layers.slice(at)]
  return withUi({ ...facts, doc: { ...facts.doc, layers } }, { activeLayerId: id })
}

/** What a person's keys do to the app's state at each task, one move for each of the task's checks, as it was seen in the app. */
export type Moves = Record<string, Array<(facts: Facts) => Facts>>

export interface Walked {
  task: Task
  /** The facts as the task began. */
  began: Facts
  /** The facts after each move of the task, in order. */
  after: Facts[]
}

/** The table walked from its opening by a person's moves: the facts as each task began and after each of its moves. */
export function walked(tutorial: Tutorial, moves: Moves, opens: Facts = factsAsItOpens(tutorial)): Walked[] {
  let now = opens
  return tutorial.tasks.map((task) => {
    const began = now
    const after = (moves[task.id] ?? []).map((move) => (now = move(now)))
    return { task, began, after }
  })
}

/**
 * The two questions asked of every task of a lesson, as two tests of the `describe` that calls this: its first
 * check is false as the task begins, and each of its checks is true after its own move.
 */
export function itIsDoneByItsMoves(tutorial: Tutorial, moves: Moves, opens?: () => Facts): void {
  it('is false as the task begins', () => {
    for (const { task, began } of walked(tutorial, moves, opens?.())) expect(checksOf(task)[0](began, began), task.id).toBe(false)
  })

  it('is true once its thing is done, each check after its own move', () => {
    for (const { task, began, after } of walked(tutorial, moves, opens?.())) {
      expect(after, `${task.id}: one move a check`).toHaveLength(checksOf(task).length)
      checksOf(task).forEach((check, i) => expect(check(after[i], began), `${task.id}, check ${i + 1}`).toBe(true))
    }
  })
}

/** What reading a lesson's practice drawing as a document says of it: nothing, where nothing had to be repaired. */
export function readAsDocument(tutorial: Tutorial): { warnings: string[]; repairs: number } {
  const { warnings, repairs } = parseDocument(JSON.parse(JSON.stringify(tutorial.drawing())))
  return { warnings, repairs }
}

/** The facts as a task begins, with the tasks before it done by their moves. */
export function asItBegins(tutorial: Tutorial, moves: Moves, id: string, opens?: Facts): Facts {
  const at = walked(tutorial, moves, opens).find((one) => one.task.id === id)
  if (!at) throw new Error(`${tutorial.id} has no task ${id}`)
  return at.began
}
