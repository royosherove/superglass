import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { ID } from '../../model/types'
import { dropStackIndex, landingTop, nearestSlot } from './layerMath'

/** A row on its way to a new place in the stack. Indexes are in panel order (top layer first). */
export interface RowDrag {
  /** The layer being dragged. */
  id: ID
  /** The place the row came from. */
  from: number
  /** The place it would land in if it were dropped now. The rows in between step aside: see `stepAside`. */
  to: number
  /** How far the row has been carried from its resting place, in px (kept inside the list). */
  offset: number
  /** Distance from one row to the next, in px: how far a row that steps aside moves. */
  pitch: number
  /** The landing place, in px from the top of the list's content: where the drop indicator is drawn. */
  slotTop: number
  slotHeight: number
}

/** Rows mark themselves with this attribute (its value is the layer id) so the hook can find and measure them. */
const ROW_ATTRIBUTE = 'data-layer-row'
/**
 * The hook marks the row in hand with this attribute from the moment it is picked up until it is put down. What
 * hangs under that row in its place goes out of the list with it (layers.css takes the line of its sheet out).
 */
const CARRIED_ATTRIBUTE = 'data-carried'
/** Pointer travel before a press on a row becomes a drag: below it, the press is just a click. */
const DRAG_THRESHOLD = 4
/** Within this many px of the list's top or bottom edge the list scrolls under a dragged row. */
const SCROLL_EDGE = 28
const SCROLL_MAX_STEP = 14

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Where a row's place ends: its own bottom edge, or that of what hangs under it in the flow before the next row. */
function placeEnd(row: HTMLElement): number {
  let end = row.offsetTop + row.offsetHeight
  for (let el = row.nextElementSibling; el instanceof HTMLElement && !el.hasAttribute(ROW_ATTRIBUTE); el = el.nextElementSibling) {
    if (el.offsetHeight > 0 && getComputedStyle(el).position !== 'absolute') end = Math.max(end, el.offsetTop + el.offsetHeight)
  }
  return end
}

/**
 * Pointer-driven reordering of the rows in a (possibly scrolling) list.
 *
 * Call `onRowPointerDown` from a row's pointer-down handler. Once the pointer has travelled a few pixels
 * the row follows it and `drag` says which place it is over; releasing calls `onDrop(id, stackIndex)`
 * with the bottom → top index to move the layer to (not at all when it is dropped on its own place).
 * Escape, a lost pointer or a window blur abandon the drag, and so does `abandon()`: a press that became a
 * hold of the layer is no drag any more, however the pointer moves from then on.
 *
 * The list element must be the rows' offset parent (`position: relative`); each row carries
 * `data-layer-row="<layer id>"`, the rows appear in panel order and are all the same height. A row may have
 * something hanging under it before the next row (the line of its sheet): that is part of its place. The rows
 * are measured when the row in hand has left its place and taken what hangs under it along, so the places are
 * the ones a person sees while the row is carried; a row that steps aside moves by the row in hand alone.
 */
export function useRowDrag(
  listRef: RefObject<HTMLElement | null>,
  onDrop: (id: ID, stackIndex: number) => void,
): { drag: RowDrag | null; onRowPointerDown: (e: ReactPointerEvent<HTMLElement>, id: ID) => void; abandon: () => void } {
  const [drag, setDrag] = useState<RowDrag | null>(null)
  const abandon = useRef<(() => void) | null>(null)
  const latestDrop = useRef(onDrop)
  useEffect(() => {
    latestDrop.current = onDrop
  })
  useEffect(() => () => abandon.current?.(), [])

  const onRowPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, id: ID) => {
      const list = listRef.current
      if (e.button !== 0 || !list || abandon.current) return

      const pointerId = e.pointerId
      const startY = e.clientY
      const startScroll = list.scrollTop
      let lastY = startY
      let dragging = false
      let from = -1
      let to = -1
      let tops: number[] = []
      let centres: number[] = []
      let ends: number[] = []
      let height = 0
      let pitch = 0
      let gap = 0
      let frame = 0
      let carried: HTMLElement | null = null

      const measure = () => {
        const rows = [...list.querySelectorAll<HTMLElement>(`[${ROW_ATTRIBUTE}]`)]
        from = rows.findIndex((row) => row.getAttribute(ROW_ATTRIBUTE) === id)
        // The row leaves its place before the rows are measured. What hangs under it there goes out with it and
        // every row below closes up: measured before that, the places under the pointer would be a line too low.
        carried = rows[from] ?? null
        carried?.setAttribute(CARRIED_ATTRIBUTE, '')
        tops = rows.map((row) => row.offsetTop)
        centres = rows.map((row) => row.offsetTop + row.offsetHeight / 2)
        ends = rows.map(placeEnd)
        height = rows[from]?.offsetHeight ?? 0
        gap = parseFloat(getComputedStyle(list).rowGap) || 0
        // A row steps aside by the row in hand, its own height and the gap, whatever hangs under the other rows.
        pitch = height + gap
      }

      const update = () => {
        // The row goes where the pointer goes (and where the list scrolls), but never out of the column of rows.
        const travelled = lastY - startY + (list.scrollTop - startScroll)
        const lowest = landingTop(tops, ends, from, tops.length - 1, pitch, gap)
        const offset = clamp(travelled, tops[0] - tops[from], lowest - tops[from])
        to = nearestSlot(centres, centres[from] + offset)
        setDrag({ id, from, to, offset, pitch, slotTop: landingTop(tops, ends, from, to, pitch, gap), slotHeight: height })
      }

      // Runs every frame while the pointer rests near an edge, so the list keeps scrolling under a still pointer.
      const autoScroll = () => {
        frame = 0
        const rect = list.getBoundingClientRect()
        const past =
          lastY < rect.top + SCROLL_EDGE
            ? lastY - (rect.top + SCROLL_EDGE)
            : lastY > rect.bottom - SCROLL_EDGE
              ? lastY - (rect.bottom - SCROLL_EDGE)
              : 0
        if (past === 0) return
        const before = list.scrollTop
        list.scrollTop += clamp(past * 0.35, -SCROLL_MAX_STEP, SCROLL_MAX_STEP)
        if (list.scrollTop === before) return
        update()
        frame = requestAnimationFrame(autoScroll)
      }

      const finish = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onLost)
        window.removeEventListener('keydown', onKey, true)
        window.removeEventListener('blur', finish)
        if (frame) cancelAnimationFrame(frame)
        if (list.hasPointerCapture(pointerId)) list.releasePointerCapture(pointerId)
        carried?.removeAttribute(CARRIED_ATTRIBUTE)
        carried = null
        abandon.current = null
        setDrag(null)
      }

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        lastY = ev.clientY
        if (!dragging) {
          if (Math.abs(lastY - startY) < DRAG_THRESHOLD) return
          measure()
          if (from < 0 || tops.length < 2) {
            finish()
            return
          }
          dragging = true
          // Keeps the grabbing cursor and the events coming while the pointer wanders off the list.
          list.setPointerCapture(pointerId)
        }
        update()
        if (!frame) frame = requestAnimationFrame(autoScroll)
      }

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        const target = dragging ? dropStackIndex(tops.length, from, to) : null
        finish()
        if (target !== null) latestDrop.current(id, target)
      }

      const onLost = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) finish()
      }

      const onKey = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape' || !dragging) return
        // Escape belongs to the drag: it must not also cancel a tool or clear the selection.
        ev.preventDefault()
        ev.stopPropagation()
        finish()
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onLost)
      window.addEventListener('keydown', onKey, true)
      window.addEventListener('blur', finish)
      abandon.current = finish
    },
    [listRef],
  )

  const abandonNow = useCallback(() => abandon.current?.(), [])

  return { drag, onRowPointerDown, abandon: abandonNow }
}
