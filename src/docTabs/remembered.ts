import type { ID } from '../model/types'
import { stripWith, tabOf, withTabAt } from './tabs'
import type { Strip, Tab } from './tabs'

/**
 * The open tabs as the browser remembers them beyond the page, so that a page that is loaded anew begins with
 * the tabs that were open. Pure: who writes this into the browser's storage, who reads each tab's diagram back
 * and who asks the workspace for its own, is src/ui/docTabs.
 */

export interface Remembered {
  /** The drawings of the tabs, in the strip's order. */
  drawings: readonly ID[]
  /** The drawing of the tab in front: one of them. */
  front: ID
  /** Of the drawings that are diagrams of the workspace, the id the workspace knows each by. Every other one is the browser's own. */
  workspace: Readonly<Record<ID, string>>
  /** The drawings of the pinned tabs; left out where no tab is pinned. */
  pinned?: readonly ID[]
}

/** The drawings of the pinned tabs, as the row is written: with no field where none is pinned, as a row was before tabs could be pinned. */
const pinnedField = (pinned: readonly ID[]): Pick<Remembered, 'pinned'> => (pinned.length > 0 ? { pinned } : {})

/** Whether the remembered tab of `drawing` was pinned. */
export function wasPinned(remembered: Remembered, drawing: ID): boolean {
  return remembered.pinned?.includes(drawing) ?? false
}

/**
 * The ids a workspace gives its diagrams, as its server makes them (`USABLE_ID` of server/workspace.ts, which a
 * page cannot read). A remembered place is one of these or it is nothing: what storage holds may be anybody's
 * writing, and a server is asked for nothing else.
 */
const WORKSPACE_ID = /^[a-z0-9][a-z0-9_-]{0,79}$/

const isWorkspaceId = (place: unknown): place is string => typeof place === 'string' && WORKSPACE_ID.test(place)

/** The id the workspace knows a remembered drawing by; null for one of the browser's own. */
export function placeInWorkspace(remembered: Remembered, drawing: ID): string | null {
  return Object.hasOwn(remembered.workspace, drawing) ? remembered.workspace[drawing] : null
}

/**
 * What is remembered of a strip: the tab in front, and of the others those that come back to a page loaded
 * anew. A diagram of the workspace does, from the workspace: `placeOf` gives the id the workspace knows it by,
 * and null for a diagram of the browser's own, which is remembered where it `canComeBack`. A tab with nothing to
 * read back (an empty diagram, which no browser keeps) is not remembered, so nothing is said of it when it does
 * not come back.
 */
export function rememberedOf(strip: Strip, canComeBack: (tab: Tab) => boolean, placeOf: (tab: Tab) => string | null): Remembered {
  const front = strip.tabs.findIndex((tab) => tab.key === strip.front)
  const placed = strip.tabs.map((tab) => ({ tab, place: placeOf(tab) }))
  const kept = placed.filter(({ tab, place }, at) => at === front || place !== null || canComeBack(tab))
  return {
    drawings: kept.map(({ tab }) => tab.drawing),
    front: strip.tabs[front].drawing,
    workspace: Object.fromEntries(kept.flatMap(({ tab, place }): [ID, string][] => (place === null ? [] : [[tab.drawing, place]]))),
    ...pinnedField(kept.filter(({ tab }) => tab.pinned).map(({ tab }) => tab.drawing)),
  }
}

/**
 * What storage held, read as what was remembered; null where it is nothing of the kind. A drawing whose place in
 * the workspace is not an id a workspace gives is not remembered, and only one of the row's own drawings pins a tab.
 */
export function asRemembered(held: unknown): Remembered | null {
  if (typeof held !== 'object' || held === null) return null
  const { drawings, front, workspace, pinned } = held as Record<string, unknown>
  if (!Array.isArray(drawings) || typeof front !== 'string') return null
  const places = new Map<string, unknown>(typeof workspace === 'object' && workspace !== null ? Object.entries(workspace) : [])
  const ids = [...new Set(drawings.filter((id): id is ID => typeof id === 'string' && (!places.has(id) || isWorkspaceId(places.get(id)))))]
  if (!ids.includes(front)) return null
  const inWorkspace = ids.flatMap((id): [ID, string][] => {
    const place = places.get(id)
    return isWorkspaceId(place) ? [[id, place]] : []
  })
  // A set: storage may hold a row of any length, and it is read in a time that grows with that length and no faster.
  const pins = new Set<unknown>(Array.isArray(pinned) ? pinned : [])
  return { drawings: ids, front, workspace: Object.fromEntries(inWorkspace), ...pinnedField(ids.filter((id) => pins.has(id))) }
}

/**
 * By the place each remembered tab had, in their order: the key of the tab that stands for it, or null where
 * none stands: one that is left out, or a diagram of the workspace that has not come yet.
 */
export type Standing = readonly (string | null)[]

/** A remembered tab that shows a diagram of the workspace: the workspace is asked for it. */
export interface Asked {
  drawing: ID
  /** The place its tab had among the remembered ones. */
  at: number
  /** The id the workspace knows the diagram by. */
  place: string
}

export interface StandingAgain {
  /** The tabs a page begins with at once: those remembered whose diagram the browser has, in their order, the stage's in front. */
  strip: Strip
  /** The drawings whose tab is left out and said to be: their diagram can no longer be read. */
  leftOut: readonly ID[]
  /** The diagrams of the workspace among the remembered tabs: each stands when the workspace has answered for it (`withTabAtItsPlace`). */
  asked: readonly Asked[]
  standing: Standing
}

/**
 * The tabs that stand again as a page begins with the drawing `stage` on its stage. That one is in front: at
 * its own place where it had a tab, else at the place of the tab that was in front (a page begins on another
 * diagram where the one in front was never kept, as an empty one, or is a diagram of the workspace, which its
 * link brings), pinned where that tab was. Every other tab of the browser's own stands again where its diagram `canBeRead`, and a diagram
 * of the workspace is asked of the workspace: a copy the browser may hold of it never stands for it. Nothing is
 * said of the tab that was in front: the page shows what it began on instead.
 */
export function standingAgain(remembered: Remembered, stage: ID, canBeRead: (drawing: ID) => boolean): StandingAgain {
  const hadATab = remembered.drawings.includes(stage)
  const places = remembered.drawings.map((drawing) => (drawing === remembered.front && !hadATab ? stage : drawing))
  const asked = places.flatMap((drawing, at): Asked[] => {
    const place = placeInWorkspace(remembered, drawing)
    return drawing === stage || place === null ? [] : [{ drawing, at, place }]
  })
  const isAsked = (drawing: ID): boolean => asked.some((tab) => tab.drawing === drawing)
  const gone = places.filter((drawing) => drawing !== stage && !isAsked(drawing) && !canBeRead(drawing))
  const pins = new Set(remembered.pinned)
  const pinned = places.filter((_, at) => pins.has(remembered.drawings[at]))
  const strip = stripWith(places.filter((drawing) => !gone.includes(drawing) && !isAsked(drawing)), stage, pinned)
  return {
    strip,
    leftOut: gone.filter((drawing) => drawing !== remembered.front),
    asked,
    standing: places.map((drawing) => tabOf(strip, drawing)?.key ?? null),
  }
}

/**
 * The strip with a tab for `drawing` at the place `at` it had among the remembered tabs, behind the one in
 * front: right of the nearest tab that stood before it and still stands, or first on the strip where none does;
 * among the pinned tabs where it was `pinned`, else after them. Given back with the new tab's key and with the
 * tabs that stand for the remembered places from here on.
 */
export function withTabAtItsPlace(strip: Strip, standing: Standing, at: number, drawing: ID, pinned = false): { strip: Strip; standing: Standing; key: string } {
  const before = standing.slice(0, at).findLast((key) => strip.tabs.some((tab) => tab.key === key))
  const laid = withTabAt(strip, drawing, strip.tabs.findIndex((tab) => tab.key === before) + 1, pinned)
  const key = laid.tabs.find((tab) => !strip.tabs.includes(tab))?.key ?? ''
  return { strip: laid, standing: standing.map((stands, place) => (place === at ? key : stands)), key }
}
