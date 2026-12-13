import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

/*
 * WHETHER THE NAMES' COLUMN OF THE LIST OF SHAPES HAS ROOM for the names that roll and for what stands under
 * them (./ShapeList.tsx, lean.css). The names keep a floor, which the sheet declares as the least height of
 * their list. Where the column cannot hold that floor and the area under the names, the area gives way: the
 * column rolls, and the area ends what rolls. This one answer says which box rolls, which shows the soft edge
 * (./cutEdges.ts) and where a lit name is brought into sight.
 */

/** Heights of the names' column, in px: the column, what stands under the names with its margin, and the names' floor. */
export interface NamesRoom {
  column: number
  under: number
  floor: number
}

/** The area under the names gives way where the column is short of it and of the names' floor. */
export const areaGivesWay = ({ column, under, floor }: NamesRoom): boolean => column < under + floor

const px = (length: string): number => Number.parseFloat(length) || 0

/** What the page measures of the column of `list`, the names that roll. None of the three moves with the answer. */
function roomOf(list: HTMLElement): NamesRoom {
  const under = list.nextElementSibling instanceof HTMLElement ? list.nextElementSibling : null
  return {
    column: list.parentElement?.clientHeight ?? 0,
    under: under ? under.offsetHeight + px(getComputedStyle(under).marginTop) : 0,
    floor: px(getComputedStyle(list).minHeight),
  }
}

/**
 * Whether the area under the names of `listRef` gives way: asked before the first paint, and again when the
 * column or what stands under the names changes its size (a lower window, another text size, a maker more).
 */
export function useAreaGivesWay(listRef: RefObject<HTMLElement | null>): boolean {
  const [givesWay, setGivesWay] = useState(false)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const ask = (): void => setGivesWay(areaGivesWay(roomOf(list)))
    ask()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(ask)
    for (const box of [list.parentElement, list.nextElementSibling]) if (box) observer.observe(box)
    return () => observer.disconnect()
  }, [listRef])
  return givesWay
}
