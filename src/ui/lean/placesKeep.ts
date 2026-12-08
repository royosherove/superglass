import { useSyncExternalStore } from 'react'
import { windowIsNarrow } from '../../app/narrowWindow'
import { onCommandRan } from '../../commands/registry'
import { WINDOW_BACK } from '../../commands/windowBack'
import { browserKey } from '../../store/browserMemory'
import { leanInUse, onShellChange } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { sideViewTab } from '../agent/sideTabs'
import { forgetClassicBars, keptByPlace, placeNow, placeOf } from '../chrome/leanPlace'
import type { Place } from '../chrome/leanPlace'
import { factoryViewParts, onFactoryViewsChanged } from '../factory/slots'
import { laySheet, leanTookPanelBySwitch, sheetPage } from '../sidePanel/away'
import type { SheetPage } from '../sidePanel/away'

/*
 * WHO KEEPS THE PLACES of the simple UI (UI-v2). What stands at the right of the drawing there is one page, and
 * it is the PLACE's: Layers asked for in Build stands in Build, Observe is as Observe was left, and back in
 * Build Layers stands again. The chat is the window's and a visit: it stays in front through every place, lies
 * over the place's page, and when it goes that page stands again. A view whose file comes late chooses its own
 * page as it starts: that is no person's ask, and takes no page from them.
 *
 * IT LOOKS AS A TURN ENDS, at the stores as they stand, and never judges by what a listener is told: the choice
 * of interface tells its readers before the switch has taken its room, and a mode that another hand ends speaks
 * inside another change, so a keeper that laid on a listener's telling would lay under the room's take and carry
 * one place's page into another. Every change asks for ONE look in a microtask; nothing is painted before it.
 *
 * What it remembers is this page's own: after a reload a place opens with nothing at its right. WHAT A PERSON
 * ASKED TO KEEP for a place this browser keeps, under one key of the simple UI's own: a page at the right and
 * the panel under the drawing then open with their place after a reload too. Only "Keep open", the row that
 * keeps a panel and "Put the window back as it opens" write it: no close ends a keeping. The side panel's
 * keeper reads the page and lays it (`sheetPage`, `laySheet`: ../sidePanel/away.ts); the panel under the
 * drawing is the store's own and is opened by its own setter.
 */

/** A place's own page: any page but the chat. */
export type PlacePage = Exclude<SheetPage, 'agent'>

/** What a place keeps open, after a reload too: a page at the right, the panel under the drawing, or both. */
export interface KeptOpen {
  readonly side?: PlacePage
  readonly under?: true
}

const PAGES: readonly PlacePage[] = ['layers', 'properties', 'view']
const KEEPS_NOTHING: KeptOpen = {}

/** One place's kept things as the browser had them, each field taken alone; undefined where none of them is kept. */
function asKeptOpen(saved: unknown): KeptOpen | undefined {
  if (typeof saved !== 'object' || saved === null) return undefined
  const { side, under } = saved as { side?: unknown; under?: unknown }
  const page = PAGES.find((one) => one === side)
  return page === undefined && under !== true ? undefined : { ...(page !== undefined && { side: page }), ...(under === true && { under }) }
}

const kept = keptByPlace(browserKey('lean.open'), asKeptOpen)

/** What `place` keeps open. */
export function keptOpen(place: Place = placeNow()): KeptOpen {
  return kept.at(place) ?? KEEPS_NOTHING
}

function keep(place: Place, side: PlacePage | undefined, under: boolean): void {
  kept.keep(place, side === undefined && !under ? undefined : { ...(side !== undefined && { side }), ...(under && { under }) })
}

/** `place` keeps `side` at its right from now on; null: it keeps no page. */
export function keepSide(place: Place, side: PlacePage | null): void {
  keep(place, side ?? undefined, keptOpen(place).under === true)
}

/** `place` keeps its panel under the drawing open from now on, or no longer. */
export function keepUnder(place: Place, under: boolean): void {
  keep(place, keptOpen(place).side, under)
}

/** Whether the open place keeps `page`, for a component: drawn again when the place changes, or what is kept. */
export function useKeepsPage(page: SheetPage | null): boolean {
  const place = useUI(placeOf)
  return useSyncExternalStore(kept.onChange, () => page !== null && keptOpen(place).side === page)
}

/** What is remembered between two looks. */
export interface Remembered {
  /** The place of the last look; null where that look was quiet, and before the first. */
  readonly place: Place | null
  /** Whether the chat stood at the last look. */
  readonly chat: boolean
  /** Whether the open view had a page of its own at the last look. */
  readonly ownPage: boolean
  /** Each place's page as it was left, null where nothing stood; a place that was not open yet in this page has no entry. */
  readonly left: Readonly<Partial<Record<Place, PlacePage | null>>>
  /** The page that stood last in each place, the chat too: what "Show side panel" brings there. */
  readonly last: Readonly<Partial<Record<Place, SheetPage>>>
  /** The places whose panel under the drawing has had its turn since the simple UI came into use: a kept panel is opened once. */
  readonly under: readonly Place[]
}

/** The facts of one look. */
export interface Facts {
  /** The classic UI is in use, or a mode has the room. */
  quiet: boolean
  place: Place
  /** What stands at the right of the drawing. */
  page: SheetPage | null
  /** Whether the open view has a page of its own. */
  ownPage: boolean
  /** The quiet look is the classic UI's own. */
  classic?: boolean
  /** What the place keeps open; absent: nothing. */
  kept?: KeptOpen
  /** Whether the open view's panel under the drawing is open; absent: the view has none, or has not brought it yet. */
  panel?: boolean
  /** The keeper's first look, in a page where a switch brought the simple UI before the keeper came. */
  firstAfterSwitch?: boolean
}

export const NOTHING: Remembered = { place: null, chat: false, ownPage: false, left: {}, last: {}, under: [] }

/**
 * The rules, pure: what is remembered after a look, and what the look lays (nothing where `lay` is absent).
 *   - QUIET: nothing is noted and nothing laid; the next look finds a place that opens. Where it is the
 *     classic UI's, every kept panel has its turn again once the simple UI is back: the switch closed them all.
 *   - A PLACE OPENS (another place than at the last look, or that look was quiet): it is laid as it was left;
 *     where it was not open yet in this page, with its kept page, else with none; where the chat stands it
 *     stays in front.
 *   - A KEPT PAGE THAT IS THE PLACE'S OWN waits for its view: until that view has brought its page the place
 *     counts as not open yet, and a page a person asks for meanwhile is how the place is left.
 *   - THE PANEL UNDER THE DRAWING HAS ITS TURN ONCE, when the open view has brought it: a kept one that is
 *     closed is opened; from then on it is as the person leaves it.
 *   - THE SAME PLACE: what stands is how the place is left. The chat is never a place's page: under it the
 *     place's page stays remembered, and when the chat goes and nothing else came that page is laid again.
 *   - A VIEW THAT COMES LATE (its file after its place had opened): the place's own page stands though at the
 *     last look the view had none. Nobody can ask for a page that is not there: that is the view's start, and
 *     the place is laid as it was left.
 *   - THE FIRST LOOK AFTER A SWITCH THAT THE KEEPER DID NOT SEE (the folder was on its way): the switch closed
 *     the panel, so a page that stands was asked for since, and is how the place is left. A page that starts in
 *     the simple UI is not such a look: what stands there is the start's, and the place opens.
 *   - WHERE NOTHING STANDS, what "Show side panel" brings next is said at every look: the page that stood here
 *     last, the chat too, and so a kept page once it has stood; else the place's own page where the open view
 *     has one; else Properties.
 */
export function looked(was: Remembered, now: Facts): { remembered: Remembered; lay?: { page: SheetPage | null; brings: SheetPage }; opens?: true } {
  if (now.quiet) {
    const under = now.classic && was.under.length > 0 ? [] : was.under
    return { remembered: was.place === null && under === was.under ? was : { ...was, place: null, under } }
  }
  const { place, page, kept: keeps = KEEPS_NOTHING } = now
  const openedHere = Object.hasOwn(was.left, place)
  const cameLate = was.place === place && !was.ownPage && page === 'view'
  const asked = now.firstAfterSwitch === true && page !== null
  const asLeft = page === 'agent' || (!asked && (was.place !== place || (was.chat && page === null) || cameLate || (!openedHere && page === null)))
  const wanted: PlacePage | null = openedHere ? (was.left[place] ?? null) : (keeps.side ?? null)
  const owed = asLeft && wanted === 'view' && !now.ownPage
  const own: PlacePage | null = !asLeft ? page : owed ? null : wanted
  const stands = page === 'agent' ? page : own
  const last = stands === null ? was.last : { ...was.last, [place]: stands }
  const turn = now.panel !== undefined && !was.under.includes(place)
  const remembered = { place, chat: page === 'agent', ownPage: now.ownPage, left: owed ? was.left : { ...was.left, [place]: own }, last, under: turn ? [...was.under, place] : was.under }
  const opens = turn && keeps.under === true && !now.panel
  if (stands !== null && stands === page) return { remembered, ...(opens && { opens }) }
  return { remembered, lay: { page: stands, brings: last[place] ?? (now.ownPage ? 'view' : 'properties') }, ...(opens && { opens }) }
}

/** Whether a mode has the room, and gives back what it took. */
function modeHasRoom(ui: UIState): boolean {
  return !ui.showUI || ui.buildOnly || ui.presenting || ui.exporting || windowIsNarrow()
}

/** Whether the open view's panel under the drawing is open; undefined where the view has none, or has not brought it yet. */
function panelOf(ui: UIState): boolean | undefined {
  return ui.appMode === 'factory' && factoryViewParts(ui.factoryView).Dock !== undefined ? ui.dock[ui.factoryView].open : undefined
}

let remembered = NOTHING
let asked = false
let keeping = false

function look(first = false): void {
  asked = false
  if (!keeping) return
  const ui = useUI.getState()
  const [classic, place] = [!leanInUse(), placeOf(ui)]
  const next = looked(remembered, { quiet: classic || modeHasRoom(ui), classic, place, page: sheetPage(ui), ownPage: sideViewTab(ui) !== null, kept: keptOpen(place), panel: panelOf(ui), firstAfterSwitch: first && leanTookPanelBySwitch() })
  remembered = next.remembered
  if (next.lay) laySheet(next.lay.page, next.lay.brings)
  if (next.opens) ui.setDock({ open: true })
}

/** One look as the turn ends, however many changes asked for it. */
function lookAsTheTurnEnds(): void {
  if (asked) return
  asked = true
  queueMicrotask(look)
}

/** "Put the window back as it opens" has run in the simple UI: nothing is remembered, no place keeps anything, and none has classic bars. */
function forgetAfterWindowBack(command: string): void {
  if (command !== WINDOW_BACK || !leanInUse()) return
  remembered = NOTHING
  kept.forget()
  forgetClassicBars()
  lookAsTheTurnEnds()
}

/**
 * Started once, as the folder's file loads: it looks at once, and from then on as every turn ends in which the
 * interface's store, the choice of interface or what a view registered changed. That first look alone is told
 * whether a switch in this page brought the simple UI before the folder came: what a person asked for meanwhile
 * stands. A view registers in a turn of its own and the views' lifecycle gives it its start a microtask later
 * (../factory/lifecycle.ts): the look that a registering asks for is asked one microtask later still, so that
 * it finds the view as it starts. Returns what stops it and forgets everything (for tests).
 */
export function startPlacesKeep(): () => void {
  keeping = true
  const stops = [useUI.subscribe(lookAsTheTurnEnds), onShellChange(lookAsTheTurnEnds), onFactoryViewsChanged(() => queueMicrotask(lookAsTheTurnEnds)), onCommandRan(forgetAfterWindowBack)]
  look(true)
  return () => {
    for (const stop of stops) stop()
    keeping = false
    remembered = NOTHING
  }
}
