import type { RoutedEdge } from '../../geometry/routeTypes'
import type { ID } from '../../model/types'
import { worldToScreen } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { SidePanelTab, UIState } from '../../store/uiStore'
import type { Place, Region } from '../../tutorials/types'
import { screenBounds, selectionWorldPoints } from '../inspector/anchor'

/**
 * Where a task points, found on the page. A control is found by what it runs (`data-command`), a place by a name
 * of this file, a shape by what is written on it, a part of the window by its own element, a menu's button and
 * its rows by the marks the kit writes on them (`data-menu`, `data-menu-command`). A place is named by a
 * test id, a `data-rail`, a tab of a named list or a class of the chrome: never by a toolbar's label, never by a
 * tile's position on the rail, never by the words on a menu.
 */

/** A box in the window's own pixels. */
export interface PageBox {
  left: number
  top: number
  right: number
  bottom: number
  /** The box is a row of an open menu: the ring stands over that menu, where it otherwise stands under one. */
  inMenu?: true
}

/** The open view's card on the page. */
export const VIEW_CARD = '[data-testid="stage-card"]'

const PLACES: Readonly<Record<string, string>> = {
  'rail.select': '[data-rail="select"]',
  'rail.connect': '[data-rail="connect"]',
  'rail.palette': '[data-rail="palette"]',
  /** The side of the 2D and 3D switch of the top bar that is not on: the one a task asks for, so the ring's middle is what is pressed. */
  'top.mode': '.chrome-mode [role="radio"][aria-checked="false"]',
  'strip.scenario': '[data-testid="scenario-picker"]',
  'strip.chip': '[data-testid="run-chip"]',
  /** The words at the end of the run chip ("3 worth fixing"): a button while something is worth fixing. */
  'strip.fix': '[data-testid="run-chip-after"]',
  /** The open view's card, as a whole. */
  'stage.card': VIEW_CARD,
  legend: '[data-testid="legend"]',
  /** The legend's own picker, "Shapes show: …": it opens the list of what the shapes can show. */
  'legend.lens': '[data-testid="legend"] button[aria-haspopup="menu"]',
  /** The eye in the legend that hides and shows what work waits for. */
  'legend.waits': '[data-testid="legend"] button[data-eye]',
  /** In the list of what is worth fixing, under the drawing in Build: the words of the first thing that is not in hand. A press on them goes to it. */
  'dock.thing': '[data-testid="build-fixlist"] [data-finding-row]:not([data-open]) .build-fix__main',
  /** The fix that list offers for the thing in hand. */
  'dock.fix': '[data-testid="build-fixlist"] [data-open] [data-control="fix"]',
  /** The side that is not on of the switch "One piece of work | All the work" in Observe's own tab of the side panel, under "Reading": the one a task asks for. */
  'side.reading': '[data-testid="observe-reading"] [role="radio"][aria-checked="false"]',
  /** The button "Add layer above" over the list of layers, in the Design tab of the side panel. */
  'side.addLayer': '[data-layers="add-above"]',
  /** In that list, the row of the layer under the one in hand: the row a press goes to, not the slider of the layer in hand that stands between the two. */
  'side.layerBelow': '.layers__list [data-layer-row][aria-current="true"] ~ [data-layer-row]',
  /** The button that adds a step, at the end of the list of steps in Story's own tab of the side panel. */
  'story.add': '[data-story-place="add"]',
  /** In that tab, the box for the caption of the step in hand. */
  'story.caption': '[data-story-place="caption"]',
  ...Object.fromEntries(FACTORY_VIEWS.map((view) => [`views.${view}`, `.factory-tabs [role="tab"][id$="-tab-${view}"]`])),
}

const REGIONS: Readonly<Record<Region, string>> = {
  stage: '.app__stage',
  side: '.app__side',
  dock: '.app__dock',
  strip: '.app__strip',
  rail: '.app__rail',
  top: '.app__top',
}

/** A part of the Design tab that is opened and closed by itself. */
export type DesignPart = keyof UIState['panels']

/**
 * The places that are in ONE tab of the side panel, each with that tab and, in the Design tab, the part of it:
 * the place is on the page only while the panel shows that tab with that part open.
 */
const SIDE_TABS: Readonly<Record<string, { tab: SidePanelTab; part?: DesignPart }>> = {
  'side.reading': { tab: 'view' },
  'side.addLayer': { tab: 'design', part: 'layers' },
  'side.layerBelow': { tab: 'design', part: 'layers' },
  'story.add': { tab: 'view' },
  'story.caption': { tab: 'view' },
}

/**
 * Where a place of one tab is found while that tab is not on the page (the person brought the chat forward, or
 * put the panel away, after the task began): the control on the stage that does the same thing. The view's card
 * offers the first step of a story; once the story has steps it offers none, and nothing is ringed.
 */
const ELSE_ON_STAGE: Readonly<Record<string, string>> = {
  'story.add': '[data-testid="work-card"] button[data-command="story.addStep"]',
}

/** The tab of the side panel a task's place is in; null for a place that is in none of them. */
export function sideTabOf(place: Place): SidePanelTab | null {
  return 'place' in place ? (SIDE_TABS[place.place]?.tab ?? null) : null
}

/** The part of the Design tab a task's place is in; null for a place that is in none. */
export function designPartOf(place: Place): DesignPart | null {
  return 'place' in place ? (SIDE_TABS[place.place]?.part ?? null) : null
}

/** The names a task may point at with `{ place }`. */
export function placeNames(): string[] {
  return Object.keys(PLACES)
}

/** Every place by its name, with the selector that finds it: what the walk of the tutorials holds a ring against. */
export function placeTable(): Record<string, string> {
  return { ...PLACES }
}

/** Every part of the window a task may point at with `{ region }`, with the selector that finds it: read by the walk, as the places are. */
export function regionTable(): Record<Region, string> {
  return { ...REGIONS }
}

function seen(el: Element): boolean {
  const box = el.getBoundingClientRect()
  return box.width > 0 && box.height > 0
}

function firstSeen(selector: string, within: ParentNode = document): Element | null {
  for (const el of within.querySelectorAll(selector)) if (seen(el)) return el
  return null
}

/**
 * The first visible control that runs a command. The bars on the stage come before the rest of the window: a
 * sentence says "the Play button under the drawing", and the top bar has one too. A row of the palette or of a
 * menu is no place to point at: it is gone with its list.
 */
function controlOf(command: string): Element | null {
  const selector = `button[data-command="${CSS.escape(command)}"]`
  for (const stage of document.querySelectorAll('.app__stage .app__overlay')) {
    const el = firstSeen(selector, stage)
    if (el) return el
  }
  for (const el of document.querySelectorAll(selector)) {
    if (seen(el) && el.closest('[role="dialog"], [role="menu"], [role="listbox"]') === null) return el
  }
  return null
}

/**
 * Where a task that names a menu is done at this moment. While the menu is closed: its button on the menu bar
 * (in a narrow window, the one button the bar folds into, which names every menu). Once an open menu shows the
 * row that runs the command: that row. In between, the row of the submenu that holds it, until that opens.
 */
function inMenu(menu: string, command: string): Element | null {
  const rows = [...document.querySelectorAll(`[role="menu"] [data-menu-command~="${CSS.escape(command)}"]`)].filter(seen)
  const runs = rows.find((row) => !row.hasAttribute('aria-haspopup'))
  const leads = rows.findLast((row) => row.getAttribute('aria-expanded') !== 'true')
  return runs ?? leads ?? firstSeen(`[data-menu~="${CSS.escape(menu)}"]`)
}

/** The element a task points at; null for a shape (it has none), and where it is not on the page. */
export function elementOf(place: Place): Element | null {
  if (typeof document === 'undefined' || 'shape' in place) return null
  if ('command' in place) return controlOf(place.command)
  if ('menu' in place) return inMenu(place.menu, place.row)
  if ('place' in place) {
    const selector = PLACES[place.place]
    const onStage = ELSE_ON_STAGE[place.place]
    return (selector ? firstSeen(selector) : null) ?? (onStage ? firstSeen(onStage) : null)
  }
  return firstSeen(REGIONS[place.region])
}

const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()

/** The box of one shape's corners on screen now, with the name that lies under it where it has one there; null where the camera cannot see it. */
function shapeBox(id: ID): PageBox | null {
  return screenBounds(selectionWorldPoints(useDoc.getState().doc, [id], [], NO_ROUTES), worldToScreen)
}

/** Where the shapes of the drawing are in the window now: every one, and those in hand. None where there is no page. */
export function shapesInWindow(): { all: PageBox[]; inHand: PageBox[] } {
  if (typeof document === 'undefined') return { all: [], inHand: [] }
  const { nodes } = useDoc.getState().doc
  const seenOf = (ids: readonly ID[]): PageBox[] => ids.filter((id) => nodes[id] !== undefined).flatMap((id) => shapeBox(id) ?? [])
  return { all: seenOf(Object.keys(nodes)), inHand: seenOf(useUI.getState().selection.nodeIds) }
}

/** The box of every shape's corners on screen now; null where there is no page, no shape or no camera to ask. */
export function drawingBox(): PageBox | null {
  if (typeof document === 'undefined') return null
  const { doc } = useDoc.getState()
  const ids = Object.keys(doc.nodes)
  return ids.length === 0 ? null : screenBounds(selectionWorldPoints(doc, ids, [], NO_ROUTES), worldToScreen)
}

/**
 * Whether the stage shows the whole drawing now: the box of every shape's corners on screen lies inside it.
 * False where there is no page, no shape or no camera to ask.
 */
export function drawingOnStage(): boolean {
  if (typeof document === 'undefined') return false
  const stage = document.querySelector('.app__stage')?.getBoundingClientRect()
  const box = stage ? drawingBox() : null
  return !!stage && box !== null && box.left >= stage.left - 1 && box.top >= stage.top - 1 && box.right <= stage.right + 1 && box.bottom <= stage.bottom + 1
}

/**
 * Where what a task points at is in the window now; null where it is not on the page, or the camera cannot see
 * it. `held` is the shape a task holds since it began: what is written on it may be what the task changes, so
 * a shape is never found by its name here. Null: it is gone, or the task points at no shape.
 */
export function boxOf(place: Place, held: ID | null = null): PageBox | null {
  if ('shape' in place) {
    if (held === null || useDoc.getState().doc.nodes[held] === undefined) return null
    return shapeBox(held)
  }
  const el = elementOf(place)
  if (!el) return null
  const { left, top, right, bottom } = el.getBoundingClientRect()
  return el.closest('[role="menu"]') === null ? { left, top, right, bottom } : { left, top, right, bottom, inMenu: true }
}
