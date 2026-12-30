import type { ID } from '../model/types'
import type { Place } from '../visited/history'

/**
 * The diagrams that are open at once, each in a tab of the app, so that a person can work on several diagrams
 * and open a new tab for one more. Pure: no store and no window. Who keeps what a tab holds
 * while it is not in front, and who draws the strip, is src/ui/docTabs.
 *
 * A tab is a diagram that is open and where a person is in it: a drawing and the way into it, as a place
 * visited is. One tab is always in front: its drawing is the one on the stage.
 */

export interface Tab extends Pick<Place, 'drawing' | 'way'> {
  /** What tells this tab from every other for as long as the page lives: never shown. */
  key: string
  /**
   * Set on a pinned tab: it stands before every tab that is not pinned, and what closes several tabs passes it
   * by. The pin is the tab's and this browser's: no drawing, no file and no step of Undo holds it.
   */
  pinned?: true
}

export interface Strip {
  /** In the order they stand, left to right. Never empty. */
  tabs: readonly Tab[]
  /** The key of the tab in front. */
  front: string
  /** How many tabs were ever made: the next key's number. */
  made: number
}

/**
 * How many tabs can be open at once, those of drawings and those of diagrams inside shapes (./places.ts)
 * counted together. Each tab of a drawing costs its diagram and its Undo steps in the page's memory and a copy in the
 * browser's storage, which the list of recent diagrams keeps beyond its own places.
 */
export const MAX_TABS = 100

/**
 * How many tabs that came by themselves, for diagrams that an agent made, can stand at once before a person has
 * visited or closed one: a run of many new diagrams does not take the strip over.
 */
export const MAX_MADE_TABS = 4

/** How many tabs have a key of their own ("Go to tab 1" to "Go to tab 9"). */
export const TABS_WITH_A_KEY = 9

const keyOf = (made: number): string => `tab-${made}`

/** A tab as it is made: at the top of its drawing, pinned or not. */
const newTab = (made: number, drawing: ID, pinned: boolean): Tab => ({ key: keyOf(made), drawing, way: [], ...(pinned ? { pinned: true } : {}) })

/**
 * A tab for each of `drawings`, in their order but those of `pinned` first, with the tab of `front` in front:
 * how a session begins where tabs were open before it.
 */
export function stripWith(drawings: readonly ID[], front: ID, pinned: readonly ID[] = []): Strip {
  const pins = new Set(pinned)
  const made = drawings.map((drawing, at) => newTab(at + 1, drawing, pins.has(drawing)))
  const tabs = [...made.filter((tab) => tab.pinned), ...made.filter((tab) => !tab.pinned)]
  return { tabs, front: keyOf(drawings.indexOf(front) + 1), made: tabs.length }
}

/** One tab, showing `drawing`: how every other session begins. */
export function oneTab(drawing: ID): Strip {
  return stripWith([drawing], drawing)
}

/** The tab that shows `drawing`, if one does: a diagram that is open in a tab is never opened twice. */
export function tabOf(strip: Strip, drawing: ID): Tab | undefined {
  return strip.tabs.find((tab) => tab.drawing === drawing)
}

/** Whether every tab is taken, with `places` tabs of diagrams inside shapes beside those of the strip. */
export function isFull(strip: Strip, places: number): boolean {
  return strip.tabs.length + places >= MAX_TABS
}

/** Whether a tab is open beside the one in front: with one tab there is none to go to, and the last tab never closes. */
export function hasOtherTabs(strip: Strip): boolean {
  return strip.tabs.length > 1
}

/** How many tabs are pinned: the first ones of the strip, in the order they were pinned. */
function pinnedCount(tabs: readonly Tab[]): number {
  return tabs.filter((tab) => tab.pinned).length
}

export function isPinned(strip: Strip, key: string): boolean {
  return strip.tabs.some((tab) => tab.key === key && tab.pinned === true)
}

/**
 * A new tab for `drawing` at the place `at` of the strip, behind the one in front. Never among the pinned
 * tabs: it is then the first after them; a tab that is `pinned` itself is never after them.
 */
export function withTabAt(strip: Strip, drawing: ID, at: number, pinned = false): Strip {
  const made = strip.made + 1
  const first = pinnedCount(strip.tabs)
  const place = pinned ? Math.min(at, first) : Math.max(at, first)
  return { ...strip, tabs: [...strip.tabs.slice(0, place), newTab(made, drawing, pinned), ...strip.tabs.slice(place)], made }
}

/** A new tab for `drawing`, directly right of the one in front (after the pinned tabs where that one is pinned), and in front itself. */
export function withNewTab(strip: Strip, drawing: ID): Strip {
  const laid = withTabAt(strip, drawing, strip.tabs.findIndex((candidate) => candidate.key === strip.front) + 1)
  return { ...laid, front: keyOf(laid.made) }
}

/**
 * The tab `key` pinned, or no longer: pinned it moves to the end of the pinned tabs, let go it is the first of
 * the tabs that are not. Who is in front does not change.
 */
export function withPin(strip: Strip, key: string, pinned: boolean): Strip {
  const tab = strip.tabs.find((candidate) => candidate.key === key)
  if (!tab || (tab.pinned === true) === pinned) return strip
  const others = strip.tabs.filter((candidate) => candidate !== tab)
  const first = pinnedCount(others)
  const moved: Tab = { key: tab.key, drawing: tab.drawing, way: tab.way, ...(pinned ? { pinned: true } : {}) }
  return { ...strip, tabs: [...others.slice(0, first), moved, ...others.slice(first)] }
}

/** The tab in front shows another drawing from here on: an opening took its place. */
export function withDrawingInFront(strip: Strip, drawing: ID): Strip {
  return { ...strip, tabs: strip.tabs.map((tab) => (tab.key === strip.front ? { ...tab, drawing, way: [] } : tab)) }
}

/** The tab `key` in front; the strip as it is where there is no such tab. */
export function withFront(strip: Strip, key: string): Strip {
  return strip.tabs.some((tab) => tab.key === key) ? { ...strip, front: key } : strip
}

/** The key of the tab that comes to the front when `key` closes: its right neighbour, else its left; null for the last tab. */
export function afterClosing(strip: Strip, key: string): string | null {
  const at = strip.tabs.findIndex((tab) => tab.key === key)
  if (at < 0) return null
  return (strip.tabs[at + 1] ?? strip.tabs[at - 1])?.key ?? null
}

/**
 * The strip without the tab `key`. Where that one was in front, its right neighbour comes to the front, else
 * its left. The last tab never closes: the strip is given back as it is.
 */
export function withoutTab(strip: Strip, key: string): Strip {
  const next = afterClosing(strip, key)
  if (next === null) return strip
  return { ...strip, tabs: strip.tabs.filter((tab) => tab.key !== key), front: strip.front === key ? next : strip.front }
}

/** Which tabs one press closes beside the tab it is asked of: every other one, or those to its right. */
export type Several = 'others' | 'right'

/** The keys of the tabs that closing `which` of the tab `key` closes, left to right: never a pinned one; none where there is no such tab. */
export function closedWith(strip: Strip, key: string, which: Several): string[] {
  const at = strip.tabs.findIndex((tab) => tab.key === key)
  if (at < 0) return []
  return strip.tabs.filter((tab, place) => !tab.pinned && (which === 'right' ? place > at : place !== at)).map((tab) => tab.key)
}

/** The key of the tab `by` places from the one in front, round the ends. */
export function tabBeside(strip: Strip, by: 1 | -1): string {
  const at = strip.tabs.findIndex((tab) => tab.key === strip.front)
  const count = strip.tabs.length
  return strip.tabs[(at + by + count) % count].key
}

/**
 * What each tab is called on the strip, in the strip's order: the diagram's own name, and where several tabs
 * have one name a number after the second and every later one ("Untitled diagram 2"), so that no two are
 * alike. On the strip alone: the document keeps its name.
 */
export function namesOnStrip(names: readonly string[]): string[] {
  const taken = new Set(names)
  const said = new Set<string>()
  return names.map((name) => {
    let shown = name
    for (let n = 2; said.has(shown); n++) {
      const numbered = `${name} ${n}`
      // A number that is another diagram's own name would make two alike again.
      if (!taken.has(numbered) && !said.has(numbered)) shown = numbered
    }
    said.add(shown)
    return shown
  })
}
