/**
 * Which blocks of a page get their frames, and when: a block when it comes within one screen of the part of
 * the page that is seen, and so many at a time. A page of hundreds of diagrams then holds the frames of those
 * that a person came near, not one for each.
 */

/** How many frames may be loading at one time. */
export const LOADING_AT_ONCE = 4

/** How long a frame holds its turn at the most, in milliseconds: a frame that goes on loading must not hold up the blocks that wait. */
export const TURN_BOUND = 10_000

/** Lays the frame of a block whose turn has come. It calls `giveBack` when the frame no longer loads; a second call does nothing. */
export type LaysFrame = (giveBack: () => void) => void

export interface Turns {
  /** A block waits from here on: its frame is laid when the block is near and a turn is free. */
  wait: (block: Element, lay: LaysFrame) => void
}

/**
 * The turns of one page. Nearness is the browser's own word (a watcher of what crosses the seen part, widened
 * by one screen above and below); where a browser has no such watcher, every block is near. A block that went
 * far again before its turn waits until it comes near again.
 */
export function frameTurns(): Turns {
  const waiting = new Map<Element, LaysFrame>()
  const near = new Set<Element>()
  let loading = 0

  const next = (): void => {
    while (loading < LOADING_AT_ONCE) {
      const [block] = near
      const lay = waiting.get(block)
      if (lay === undefined) return
      near.delete(block)
      waiting.delete(block)
      watcher?.unobserve(block)
      loading += 1
      let held = true
      const giveBack = (): void => {
        if (!held) return
        held = false
        loading -= 1
        next()
      }
      setTimeout(giveBack, TURN_BOUND)
      lay(giveBack)
    }
  }

  const watcher =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries) => {
            for (const { target, isIntersecting } of entries) {
              if (isIntersecting && waiting.has(target)) near.add(target)
              else near.delete(target)
            }
            next()
          },
          { rootMargin: '100% 0px' },
        )
      : undefined

  return {
    wait(block, lay) {
      waiting.set(block, lay)
      if (watcher) return watcher.observe(block)
      near.add(block)
      next()
    },
  }
}
