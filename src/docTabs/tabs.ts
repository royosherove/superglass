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
 * How many tabs can be open at once. Each costs its diagram and its Undo steps in the page's memory and a copy
 * in the browser's storage, which the list of recent diagrams keeps beyond its own places; and each needs room
 * on the strip for a name that can be read: eight at their narrowest stand with "+" in a window 1,024 px wide.
 */
export const MAX_TABS = 8

/** How many tabs have a key of their own ("Go to tab 1" to "Go to tab 9"). */
export const TABS_WITH_A_KEY = 9

const keyOf = (made: number): string => `tab-${made}`

/** A tab for each of `drawings`, in their order, with the tab of `front` in front: how a session begins where tabs were open before it. */
export function stripWith(drawings: readonly ID[], front: ID): Strip {
  const tabs = drawings.map((drawing, at) => ({ key: keyOf(at + 1), drawing, way: [] }))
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

export function isFull(strip: Strip): boolean {
  return strip.tabs.length >= MAX_TABS
}

/** Whether a tab is open beside the one in front: with one tab there is none to go to, and the last tab never closes. */
export function hasOtherTabs(strip: Strip): boolean {
  return strip.tabs.length > 1
}

/** A new tab for `drawing` at the place `at` of the strip, behind the one in front. */
export function withTabAt(strip: Strip, drawing: ID, at: number): Strip {
  const made = strip.made + 1
  const tab: Tab = { key: keyOf(made), drawing, way: [] }
  return { ...strip, tabs: [...strip.tabs.slice(0, at), tab, ...strip.tabs.slice(at)], made }
}

/** A new tab for `drawing`, directly right of the one in front, and in front itself. */
export function withNewTab(strip: Strip, drawing: ID): Strip {
  const at = strip.tabs.findIndex((candidate) => candidate.key === strip.front) + 1
  const laid = withTabAt(strip, drawing, at)
  return { ...laid, front: laid.tabs[at].key }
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
