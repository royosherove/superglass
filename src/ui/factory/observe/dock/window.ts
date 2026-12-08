/**
 * The measures of the Trace dock (docs/design/ai-factory-observe.md, 3.4 "Anatomy" and "Columns"): which rows of
 * a long list are in the page, where to scroll so that a row is in view, and how wide each column is. Pure
 * arithmetic: no React, no DOM.
 */

/** The heights of the dock's three parts, in px. */
export const TOOLBAR_HEIGHT = 32
export const HEADER_HEIGHT = 22
export const ROW_HEIGHT = 24

/** Rows drawn above and below those in view, so that a fast scroll never shows a gap. */
export const OVERSCAN = 6

export interface RowWindow {
  /** The first row that is in the page. */
  first: number
  /** How many rows are in the page, from `first` on. */
  count: number
}

export interface ListView {
  /** How many rows the list has. */
  total: number
  rowHeight: number
  /** How far the list is scrolled, in px. */
  scrollTop: number
  /** The height of the part of the list that can be seen, in px. */
  viewHeight: number
}

function whole(value: number): number {
  return Number.isFinite(value) ? value : 0
}

/** The furthest a list can be scrolled. */
export function maxScroll(view: Pick<ListView, 'total' | 'rowHeight' | 'viewHeight'>): number {
  return Math.max(0, Math.max(0, whole(view.total)) * view.rowHeight - Math.max(0, whole(view.viewHeight)))
}

/**
 * The rows that are in the page: every row of which any part is in view, and `overscan` more on each side.
 * Nothing for an empty list; a list that has not been measured yet (a view of no height) has its first rows.
 */
export function rowWindow(view: ListView, overscan = 0): RowWindow {
  const total = Math.max(0, Math.floor(whole(view.total)))
  if (total === 0 || !(view.rowHeight > 0)) return { first: 0, count: 0 }
  const height = Math.max(0, whole(view.viewHeight))
  // A scroll past either end (a rubber band) shows the rows at that end.
  const top = Math.min(Math.max(0, whole(view.scrollTop)), maxScroll({ ...view, total }))
  const firstInView = Math.min(total - 1, Math.floor(top / view.rowHeight))
  const lastInView = Math.max(firstInView, Math.ceil((top + height) / view.rowHeight) - 1)
  const more = Math.max(0, Math.floor(whole(overscan)))
  const first = Math.max(0, firstInView - more)
  const last = Math.min(total - 1, lastInView + more)
  return { first, count: last - first + 1 }
}

/** True when a row is one of those in the page. */
export function inWindow(index: number, page: RowWindow): boolean {
  return index >= page.first && index < page.first + page.count
}

/**
 * The rows to have in the page, in the list's order: those of the window, and one more that is always there
 * wherever the list is scrolled to (the row with the keyboard; -1 for none), before them when it is above the
 * window and after them when it is below. Always in order, so that as the list scrolls rows only come and go at
 * the ends and none changes places with another.
 */
export function pageRows(page: RowWindow, keep = -1): number[] {
  const rows: number[] = []
  const index = Math.floor(whole(keep))
  if (index >= 0 && index < page.first) rows.push(index)
  for (let at = page.first; at < page.first + page.count; at++) rows.push(at)
  if (index >= page.first + page.count) rows.push(index)
  return rows
}

/**
 * How far to scroll so that a row is whole in view, moving as little as possible: the same place when it already
 * is, else the row at the top edge (it was above) or at the bottom edge (it was below).
 */
export function scrollToShow(index: number, view: ListView): number {
  const limit = maxScroll(view)
  const now = Math.min(Math.max(0, whole(view.scrollTop)), limit)
  if (!(view.total > 0) || index < 0 || index >= view.total) return now
  const top = index * view.rowHeight
  const bottom = top + view.rowHeight
  if (top < now) return Math.min(top, limit)
  if (bottom > now + view.viewHeight) return Math.min(Math.max(0, bottom - view.viewHeight), limit)
  return now
}

/** How many whole rows fit in a view: what one press of Page Down moves by. Never less than one. */
export function rowsInView(viewHeight: number, rowHeight: number): number {
  if (!(rowHeight > 0)) return 1
  return Math.max(1, Math.floor(Math.max(0, whole(viewHeight)) / rowHeight))
}

/* ------------------------------------------------------------------- the columns */

/** Under this width of dock the Name column is the narrow one. */
export const NARROW_DOCK = 1000
/** From this width of dock on, the Tokens column is there. */
export const TOKENS_FROM = 1100
/** The bars are never narrower than this: a dock that is narrower still scrolls sideways. */
export const BARS_MIN = 240
/**
 * How it ended, in a trace: 84 px at the least, and where the bars have room over their own least, wide enough
 * for the longest outcome's words, "sent back with changes" (117 px of words at the dock's type, and the cell's
 * padding), and for a fold's "7 done, 1 failed".
 */
export const ENDED_ONE_LEAST = 84
export const ENDED_ONE = 144
/**
 * In the list of all work it also says where ("failed, CI pipeline"): 170 px. A dock too narrow for that and the
 * bars' least takes the difference from this column first, down to 120 px, before it scrolls sideways.
 */
export const ENDED_ALL_LEAST = 120
export const ENDED_ALL = 170

export interface DockColumns {
  /** The Name column, the gutter and the indent included. */
  name: number
  /** How it ended; in the list of all work it also says where. */
  ended: number
  took: number
  cost: number
  /** 0 when the dock is too narrow for it. */
  tokens: number
  /** What is left for the bars, and never less than `BARS_MIN`. */
  bars: number
  /** Where the bars' column begins: the sum of the columns before it. */
  left: number
  /** The width all the columns need together: more than the dock's when the dock is very narrow. */
  width: number
  /**
   * The least the dock can be drawn in: the columns before the bars with Ended at its least, and the bars at
   * theirs. This, and not `width`, is what the dock may ask of its place: `width` is the room it was given
   * whenever that is enough, and a dock that asked for the room it has could never be given less.
   */
  least: number
}

/**
 * How wide each column is in a dock of that width (3.4, "Columns"), for the list of all work or for one trace.
 * Ended is the one column that gives and takes: between its least and its full width it has what the dock has
 * over the other columns and the bars' least, so that the bars keep their least and the words of an outcome are
 * whole wherever there is room for both.
 */
export function dockColumns(dockWidth: number, scope: 'all' | 'one'): DockColumns {
  const room = Math.max(0, Math.floor(whole(dockWidth)))
  const name = room < NARROW_DOCK ? 232 : 280
  const took = 64
  const cost = 64
  const tokens = room >= TOKENS_FROM ? 64 : 0
  const others = name + took + cost + tokens
  const endedLeast = scope === 'all' ? ENDED_ALL_LEAST : ENDED_ONE_LEAST
  const endedFull = scope === 'all' ? ENDED_ALL : ENDED_ONE
  const ended = Math.min(endedFull, Math.max(endedLeast, room - others - BARS_MIN))
  const left = others + ended
  const bars = Math.max(BARS_MIN, room - left)
  return { name, ended, took, cost, tokens, bars, left, width: left + bars, least: others + endedLeast + BARS_MIN }
}

/* ------------------------------------------------------ stepping among marked rows */

/**
 * The next or the previous of some rows of the list, from where the picked row is: `places` are their places in
 * the list, in order, and `from` the picked row's place (-1 for none). Past either end it goes round. -1 when
 * there are none.
 */
export function stepAmong(places: readonly number[], from: number, by: 1 | -1): number {
  if (places.length === 0) return -1
  if (by === 1) return places.find((place) => place > from) ?? places[0]
  for (let at = places.length - 1; at >= 0; at--) if (places[at] < from) return places[at]
  // Nothing picked, or the picked row is above them all: the last one.
  return places[places.length - 1]
}
