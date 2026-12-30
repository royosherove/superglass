import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject, WheelEvent } from 'react'

/**
 * The row of tabs where they do not all fit: it rolls sideways, by the wheel too, and the lit tab is brought
 * into sight whichever way it came to be lit. What the strip shows of it is said here: whether the tabs fit,
 * and at which ends more of them lie.
 */

export interface Rolled {
  /** The tabs do not all fit beside "+". */
  overflows: boolean
  /** More tabs lie before the first in sight. */
  before: boolean
  /** More tabs lie after the last in sight. */
  after: boolean
}

const ALL_IN_SIGHT: Rolled = { overflows: false, before: false, after: false }

/** A row's sizes are whole pixels of a width that is none: a difference of one is no tab out of sight. */
const ROUNDED = 1

/** How far a wheel that counts in lines rolls the row for one line, in pixels. */
const LINE = 32

/**
 * What a row shows of its tabs. `besideIt` is the button that stands beside the row only while the tabs do not
 * fit: its room is counted as the row's, so that it cannot be the reason why it is there.
 */
export function rolledOf(row: HTMLElement, besideIt: HTMLElement | null): Rolled {
  const gap = besideIt ? Number.parseFloat(getComputedStyle(besideIt.parentElement ?? besideIt).columnGap) || 0 : 0
  const room = row.clientWidth + (besideIt ? besideIt.offsetWidth + gap : 0)
  if (row.scrollWidth <= room + ROUNDED) return ALL_IN_SIGHT
  return { overflows: true, before: row.scrollLeft > ROUNDED, after: row.scrollLeft + row.clientWidth < row.scrollWidth - ROUNDED }
}

const same = (one: Rolled, other: Rolled): boolean => one.overflows === other.overflows && one.before === other.before && one.after === other.after

/**
 * @param lit what tells the lit tab and its place on the row: at every change of it that tab is brought into sight
 * @param besideIt the button that stands beside the row only while the tabs do not fit
 */
export function useRolling(lit: string, besideIt: RefObject<HTMLElement | null>) {
  const row = useRef<HTMLDivElement>(null)
  const [rolled, setRolled] = useState(ALL_IN_SIGHT)
  /** What was said last: React runs the strip's body once more to find that a state it is given is the one it has. */
  const said = useRef(ALL_IN_SIGHT)

  const look = useCallback((): void => {
    if (!row.current) return
    const now = rolledOf(row.current, besideIt.current)
    if (same(said.current, now)) return
    said.current = now
    setRolled(now)
  }, [besideIt])

  const intoSight = useCallback((): void => {
    row.current?.querySelector('[data-front]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [])

  // After every drawing of the strip: a tab came, went or changed its name.
  useLayoutEffect(look)

  // Once more as the row begins to roll: the button that comes then takes its room from the row.
  useLayoutEffect(intoSight, [intoSight, lit, rolled.overflows])

  useEffect(() => {
    if (!row.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      intoSight()
      look()
    })
    observer.observe(row.current)
    return () => observer.disconnect()
  }, [intoSight, look])

  /** A wheel turned up or down rolls the row; one turned sideways does by itself, and with Ctrl it is the browser's zoom. */
  const onWheel = (event: WheelEvent<HTMLElement>): void => {
    if (!row.current || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
    row.current.scrollLeft += event.deltaY * (event.deltaMode === event.nativeEvent.DOM_DELTA_LINE ? LINE : 1)
  }

  return { row, rolled, onScroll: look, onWheel }
}
