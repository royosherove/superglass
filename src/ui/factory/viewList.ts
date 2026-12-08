import { Puzzle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { FACTORY_LENSES, FACTORY_VIEWS, isAddedView, isBuiltInView, useUI } from '../../store/uiStore'
import type { AddedView, AnyView, FactoryLens } from '../../store/uiStore'
import { registerFactoryView } from './slots'
import type { FactoryViewParts } from './slots'

/**
 * The list of views (the built-in views are views of the same kind as one that is plugged in).
 * ONE registry of rows: the five built-in views are its first five rows (./views.ts registers them
 * from its table), and a view that is added while the app runs is one more row. A row is a view's IDENTITY: its
 * id, the word on its tab, what it is for, its icon, the command that opens it, how its playhead moves and the
 * lens it starts with. What a view puts in its places is the other half, `FactoryViewParts` (./slots.ts). The
 * strip, the menu, the palette, the cheat sheet and the lifecycle ask this list and know no view by name.
 *
 * The five stay the five: `FactoryView` and `FACTORY_VIEWS` (src/store/uiStore.ts) keep their five members, and
 * every table keyed by them stays whole. An added view's id begins with `x-`, which no built-in view does.
 *
 * An added view is DATA that a host turns into a row and parts (src/extend/view): no code of an extension runs
 * here. What is checked here is the row, in plain words (`rowRefusal`).
 */

/*
 * The ids are the store's (src/store/uiStore.ts): `AddedView` is `x-` and then lower-case letters, digits and
 * hyphens, 32 characters at most in all; `AnyView` is one of the five or an added one. The question whether a
 * text may be an added view's id is handed on from here, for the host that registers one (./added).
 */
export { isAddedView }

/** A view's row: what the app says of it wherever it names a view. */
export interface ViewRow {
  view: AnyView
  /** The word on its tab: 24 characters at most, and unlike every other view's, whatever the case. */
  name: string
  /** What a person does there, in one line of 120 characters at most: the tab's tooltip. */
  about: string
  icon: LucideIcon
  /** The command that opens it: `viewCommandId(view)`. */
  command: string
  /** How the playhead moves when the view opens: from beat to beat, or in time. */
  motion: 'beats' | 'time'
  /** The lens the view starts with. */
  lens: FactoryLens
  /** True for a view that is on the strip only from the moment it has registered a card (./views.ts, `viewHasTab`). */
  needsCard?: true
  /** What is told to the agent of what is in hand in this view: one sentence, or null for nothing. */
  inHand?: () => string | null
}

const OPENS_VIEW = 'factory.view.'

/** The id of the command that opens a view, one of the five or an added one: `factory.view.<id>`. */
export function viewCommandId(view: string): string {
  return `${OPENS_VIEW}${view}`
}

/** The added view a command opens, by the command's id; undefined for every other command. */
export function addedViewOfCommand(id: string): AddedView | undefined {
  const view = id.startsWith(OPENS_VIEW) ? id.slice(OPENS_VIEW.length) : undefined
  return isAddedView(view) ? view : undefined
}

/**
 * What an added view's tab says under the pointer: its name, a colon and what it is for, as the five's lines
 * are written ("Build: draw the factory..."). A line that begins so already is said as it is. A tab that has
 * lost its word (./addedTabs.css) shows the name nowhere else, so letters of the name at the line's start do
 * not stand for it ("Cost" before "Costs of each shape in a run.").
 */
export function viewTip({ name, about }: Pick<ViewRow, 'name' | 'about'>): string {
  return about.toLowerCase().startsWith(`${name.toLowerCase()}:`) ? about : `${name}: ${about}`
}

/** The longest name a tab can carry. */
export const VIEW_NAME_MAX = 24
/** The longest line of what a view is for. */
export const VIEW_ABOUT_MAX = 120

interface Entry {
  row: ViewRow
  /** One for each time a row was put on the list: what `registerViewRow` and `replaceViewRow` answered takes back this one alone. */
  token: object
}

const entries = new Map<AnyView, Entry>()
const listeners = new Set<() => void>()
/** The list as it was answered last; null after a change. */
let listed: readonly ViewRow[] | null = null

function changed(): void {
  listed = null
  for (const listener of [...listeners]) listener()
}

/** Tells when a row comes, is replaced or goes, and when a hold on added views ends (`holdViewRows`). Returns a function that stops listening. */
export function onViewRowsChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The rows: the five in their order, then the added ones in the order they came. The same array until the list changes. */
export function allViews(): readonly ViewRow[] {
  if (listed) return listed
  const builtIn: ViewRow[] = []
  for (const view of FACTORY_VIEWS) {
    const entry = entries.get(view)
    if (entry) builtIn.push(entry.row)
  }
  const added = [...entries.values()].map((entry) => entry.row).filter((row) => !isBuiltInView(row.view))
  listed = Object.freeze([...builtIn, ...added])
  return listed
}

/** A view's row; undefined for an id that has none. Asking never throws, whatever is asked. */
export function viewRow(view: unknown): ViewRow | undefined {
  return typeof view === 'string' ? entries.get(view as AnyView)?.row : undefined
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Why a row cannot join the list, in one sentence; null when it can. `others` is what it is held against: the
 * list as it stands, unless another one is given (a row that takes the place of its own id is held against the
 * rest).
 */
export function rowRefusal(row: ViewRow, others: readonly ViewRow[] = allViews()): string | null {
  const id: unknown = row?.view
  if (!isBuiltInView(id) && !isAddedView(id)) {
    if (typeof id === 'string' && id.startsWith('x-')) {
      return `A view's id is x- and then lower-case letters, digits and hyphens, 32 characters at most in all: "${id}" is not.`
    }
    return `A view's id is one of the five or begins with x-: "${String(id)}" is neither.`
  }
  if (typeof row.name !== 'string' || row.name.trim() === '') return 'A view has a name.'
  if (row.name !== row.name.trim() || /[\n\r\t]/.test(row.name)) return "A view's name is one line, with no space before or after it."
  if (row.name.length > VIEW_NAME_MAX) return `A view's name has ${VIEW_NAME_MAX} characters at most.`
  if (others.some((other) => other.view !== id && sameName(other.name, row.name))) return `The name "${row.name}" is another view's.`
  if (others.some((other) => other.view === id)) return `The view ${id} is on the list already.`
  if (typeof row.about !== 'string' || row.about.trim() === '' || /[\n\r]/.test(row.about) || row.about.length > VIEW_ABOUT_MAX) {
    return `What a view is for is said in one line of ${VIEW_ABOUT_MAX} characters at most.`
  }
  if (typeof row.icon !== 'function' && (typeof row.icon !== 'object' || row.icon === null)) return 'A view has an icon.'
  if (row.command !== viewCommandId(id)) return `The command that opens the view ${id} is ${viewCommandId(id)}.`
  if (row.motion !== 'beats' && row.motion !== 'time') return `A view's playhead moves by "beats" or by "time".`
  if (!(FACTORY_LENSES as readonly string[]).includes(row.lens)) return `A view starts with one of the lenses: "${String(row.lens)}" is none of them.`
  if (row.needsCard !== undefined && row.needsCard !== true) return 'A view either waits for its card (needsCard: true) or says nothing of it.'
  if (row.inHand !== undefined && typeof row.inHand !== 'function') return 'What a view tells the agent of what is in hand is a function that answers one sentence.'
  return null
}

/**
 * The lens each added view's last row named, for as long as the page lives: a row's lens is laid in the store
 * the first time a row of its id comes, and again when a later row of the id names another lens. Between the
 * two the lens is the person's.
 */
const lensNamed = new Map<AddedView, FactoryLens>()

function layLens(row: ViewRow): void {
  const view = row.view
  if (!isAddedView(view) || lensNamed.get(view) === row.lens) return
  lensNamed.set(view, row.lens)
  const all: Record<string, FactoryLens> = useUI.getState().lens
  if (all[view] !== row.lens) useUI.setState({ lens: { ...useUI.getState().lens, [view]: row.lens } })
}

function put(row: ViewRow): () => void {
  const token = {}
  // Kept as it is given, and frozen: a row is changed by putting another in its place (`replaceViewRow`).
  entries.set(row.view, { row: Object.freeze(row), token })
  layLens(row)
  changed()
  return () => {
    if (entries.get(row.view)?.token !== token) return
    entries.delete(row.view)
    changed()
  }
}

/**
 * Puts a row on the list: after the rows that are there, the five always first. Answers the function that takes
 * it back (it does nothing once another row has taken this one's place). Throws the sentence of `rowRefusal`
 * for a row that cannot join.
 */
export function registerViewRow(row: ViewRow): () => void {
  const refused = rowRefusal(row)
  if (refused) throw new Error(refused)
  return put(row)
}

/**
 * Puts a row in the place of the one its id has: the same place on the strip, another name, icon, lens or
 * motion. For a view that is changed while it may be the open one (src/ui/factory/lifecycle.ts: with its parts
 * registered anew it stays open). Refused as a new row is, but for being on the list already; and refused for
 * an id that has no row, and for one of the five, whose rows are the app's own. Answers the function that takes
 * the row back while it is still the row.
 */
export function replaceViewRow(row: ViewRow): () => void {
  const refused = replaceRefusal(row)
  if (refused) throw new Error(refused)
  return put(row)
}

/** Why a row cannot take the place of the one its id has, in one sentence; null when it can. */
function replaceRefusal(row: ViewRow): string | null {
  const id: unknown = row?.view
  const refused = rowRefusal(
    row,
    allViews().filter((other) => other.view !== id),
  )
  if (refused) return refused
  const before = entries.get(row.view)
  if (!before) return `The view ${row.view} is not on the list: only a view that is there can be replaced.`
  if (isBuiltInView(row.view)) return `${before.row.name} is one of the five: its row stays as it is.`
  return null
}

/* ------------------------------------------------------------- a kept view whose row may still come */

let holders = 0

/**
 * Says that rows may still come: until the promise settles, either way, an added view with no row "has not said
 * yet" (src/ui/factory/lifecycle.ts, `holdAddedViews`: a kept view is not thrown out to Build before its row
 * came). When it settles the listeners are told, and the lifecycle looks again.
 */
export function holdViewRows(until: Promise<unknown>): void {
  holders += 1
  const settled = (): void => {
    holders -= 1
    changed()
  }
  void Promise.resolve(until).then(settled, settled)
}

/** True while somebody holds (`holdViewRows`). */
export function viewRowsHeld(): boolean {
  return holders > 0
}

/* ------------------------------------------------------------- the handle for scripts */

/** A row as a script says it: the id, the name and what it is for; the rest has a start. */
type RowSaid = Pick<ViewRow, 'view' | 'name' | 'about'> & Partial<Omit<ViewRow, 'view' | 'name' | 'about'>>

function rowOf(said: RowSaid): ViewRow {
  return { icon: Puzzle, command: viewCommandId(said?.view), motion: 'beats', lens: 'none', ...said }
}

/**
 * For tests and harness scripts, `window.__arch3d.factory.views`:
 * - `register(row, parts?)` puts a view on the strip: `{ view: 'x-look', name: 'Look', about: 'A look of my own' }`
 *   is enough (the icon, the command, the motion "beats" and the lens "none" are filled in), with what it puts in
 *   its places (`{ Card: () => null }`). Answers the function that takes both back.
 * - `replace(row, parts?)` changes a view where it stands (new parts over the old, the row in its place).
 * - `list()` answers the rows; `hold(until)` is `holdViewRows`.
 * It is laid once the app's own handle is there, before the lifecycle's first look, and the page is told with
 * the event `arch3d:views` on the window: a script that must act before that first look (a row for a view this
 * browser kept, a hold) listens for it.
 */
const handle = {
  register(said: RowSaid, parts?: FactoryViewParts): () => void {
    const row = rowOf(said)
    const refused = rowRefusal(row)
    if (refused) throw new Error(refused)
    const takeParts = parts ? registerFactoryView(row.view, parts) : null
    const takeRow = registerViewRow(row)
    return () => {
      takeRow()
      takeParts?.()
    }
  },
  replace(said: RowSaid, parts?: FactoryViewParts): () => void {
    const row = rowOf(said)
    // Refused before the parts are touched: a row that cannot stand changes nothing.
    const refused = replaceRefusal(row)
    if (refused) throw new Error(refused)
    if (parts) registerFactoryView(row.view, parts)
    return replaceViewRow(row)
  },
  list: (): readonly ViewRow[] => allViews(),
  hold: holdViewRows,
}

function publish(): void {
  const debug = (globalThis as { __arch3d?: Record<string, unknown> }).__arch3d
  if (!debug) return
  debug.factory = { ...(debug.factory as object | undefined), views: handle }
  globalThis.dispatchEvent?.(new Event('arch3d:views'))
}

// The app's handle is made while the app starts (src/app/boot.ts), after this module was evaluated.
if (typeof window !== 'undefined') queueMicrotask(publish)
