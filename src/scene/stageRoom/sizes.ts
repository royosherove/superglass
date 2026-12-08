import type { RoomSize } from '../../stageRoom/types'

/**
 * THE ONE OBSERVER OF SIZES FOR THE STAGE'S ROOM. A size is had before a pass needs it: the stage's, a fixed
 * bar's and a declared thing's each come from here, as the browser tells them after its own layout, so the pass
 * never asks the page for one (`offsetWidth` there would lay the page out again in the middle of a frame).
 */
const hearers = new Map<Element, (size: RoomSize) => void>()
let observer: ResizeObserver | null = null

function told(entries: readonly ResizeObserverEntry[]): void {
  for (const entry of entries) {
    const [box] = entry.borderBoxSize
    hearers.get(entry.target)?.({ width: box.inlineSize, height: box.blockSize })
  }
}

/** Tells `hear` the element's size, borders and all, now and whenever it changes. Returns how to stop. One hearer an element. */
export function watchSize(element: Element, hear: (size: RoomSize) => void): () => void {
  // A page that tells no sizes (one without a layout: a unit case's) is read by the readings underneath alone.
  if (typeof ResizeObserver === 'undefined') return () => {}
  observer ??= new ResizeObserver(told)
  hearers.set(element, hear)
  observer.observe(element)
  return () => {
    hearers.delete(element)
    observer?.unobserve(element)
  }
}
