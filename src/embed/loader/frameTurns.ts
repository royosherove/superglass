/**
 * Which blocks of a page get their frames, and when: a block when it comes within one screen of the part of
 * the page that is seen, so many at a time, and so many standing at one time. A page of hundreds of diagrams
 * then holds the frames of the few that a person is near, not one for each.
 */

/** How many frames may be loading at one time. */
export const LOADING_AT_ONCE = 4

/** How long a frame holds its turn at the most, in milliseconds: a frame that goes on loading must not hold up the blocks that wait. */
export const TURN_BOUND = 10_000

/**
 * How many frames of a page may stand at one time. Each holds two graphics contexts, the stage's and the one in
 * which its letters are kept, and a browser gives the frames of a page sixteen: six leave room for a page that
 * draws on a canvas of its own.
 */
export const LIVE_AT_ONCE = 6

/**
 * Lays the frame of a block whose turn has come. It calls `giveBack` when the frame no longer loads; a second
 * call does nothing. It answers with the way to take that frame away again, after which the block waits as
 * it did before its turn; or with nothing where no frame was laid.
 */
export type LaysFrame = (giveBack: () => void) => (() => void) | undefined

export interface Turns {
  /** A block waits from here on: its frame is laid when the block is near, a turn is free and a frame may stand. */
  wait: (block: Element, lay: LaysFrame) => void
  /**
   * The frame of a block goes, and its place is free. The block waits to be laid anew; or, for good, it neither
   * stands nor waits from here on. Nothing happens for a block whose frame does not stand.
   */
  frameGoes: (block: Element, forGood?: boolean) => void
}

/** What the turns read of the window of a page: how large the seen part is. */
type View = Pick<Window, 'innerWidth' | 'innerHeight'>

/** How far a block stands from the seen part of its page, in pixels: nothing where a part of it is seen. */
function farFromSight(block: Element, view: View | null): number {
  if (!view) return 0
  const { top, bottom, left, right } = block.getBoundingClientRect()
  return Math.max(0, top - view.innerHeight, -bottom, left - view.innerWidth, -right)
}

/**
 * The turns of one page. Nearness is the browser's own word (a watcher of what crosses the seen part, widened
 * by one screen above and below); where a browser has no such watcher, every block is near. A block that went
 * far again before its turn waits until it comes near again. Among the blocks that are near, the one nearest
 * to the seen part is laid first.
 *
 * Where as many frames stand as may, a block that is near gets its frame only in the place of one that stands
 * farther from the seen part than the block itself: the farthest goes, and its block waits to be laid anew.
 * A block that the page took away gives the place and the turn of its frame back at the next walk, and is laid
 * anew if it is put back and comes near. A block out of which the page took the frame alone gives both back
 * when the loader says so (`frameGoes`), and is laid anew when it is near.
 * A second watcher says when a block enters or leaves the seen part, which is when that is asked again.
 */
export function frameTurns(view: View | null): Turns {
  const waiting = new Map<Element, LaysFrame>()
  const near = new Set<Element>()
  /** The blocks whose frames stand, each with the way to take its frame away and the way to lay it anew. */
  const live = new Map<Element, { away: () => void; lay: LaysFrame }>()
  let loading = 0

  const far = (block: Element): number => farFromSight(block, view)

  /** A block waits, and no turn is given yet. */
  const waits = (block: Element, lay: LaysFrame): void => {
    waiting.set(block, lay)
    if (nearness) nearness.observe(block)
    else near.add(block)
  }

  /** The frame of a block that stands goes, and its place is free. The block waits to be laid anew, unless it goes for good. */
  const goes = (block: Element, forGood = false): void => {
    const stood = live.get(block)
    if (stood === undefined) return
    live.delete(block)
    stood.away()
    if (!forGood) waits(block, stood.lay)
  }

  /** Whether a frame may be laid for this block: a place is free, or the farthest frame stands farther than the block and has gone. */
  const makesRoomFor = (block: Element): boolean => {
    if (live.size < LIVE_AT_ONCE) return true
    const [farthest] = [...live.keys()].sort((one, other) => far(other) - far(one))
    if (far(farthest) <= far(block)) return false
    goes(farthest)
    return true
  }

  /**
   * The frames of the blocks that are no longer in the page go. Such a block measures nothing, so it would
   * never be the farthest, and its frame would hold its place for good.
   */
  const goneFromThePage = (): void => {
    for (const block of [...live.keys()]) if (!block.isConnected) goes(block)
  }

  /** One walk over the blocks that are near, the nearest first, as far as the turns go. */
  const walk = (): void => {
    goneFromThePage()
    for (const block of [...near].sort((one, other) => far(one) - far(other))) {
      if (loading >= LOADING_AT_ONCE) return
      const lay = waiting.get(block)
      if (lay === undefined || !makesRoomFor(block)) continue
      near.delete(block)
      waiting.delete(block)
      nearness?.unobserve(block)
      loading += 1
      let held = true
      const giveBack = (): void => {
        if (!held) return
        held = false
        loading -= 1
        next()
      }
      setTimeout(giveBack, TURN_BOUND)
      const away = lay(giveBack)
      if (away) live.set(block, { away, lay })
    }
  }

  let walking = false
  let askedMeanwhile = false
  /** Gives the turns that are free. A turn that comes back in the middle of a walk is given in a walk after it. */
  const next = (): void => {
    askedMeanwhile = true
    if (walking) return
    walking = true
    try {
      while (askedMeanwhile) {
        askedMeanwhile = false
        walk()
      }
    } finally {
      walking = false
    }
  }

  const watching = typeof IntersectionObserver === 'function'
  const nearness = watching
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
  const sight = watching ? new IntersectionObserver(next) : undefined

  return {
    wait(block, lay) {
      waits(block, lay)
      sight?.observe(block)
      if (!nearness) next()
    },
    frameGoes(block, forGood = false) {
      if (!live.has(block)) return
      goes(block, forGood)
      next()
    },
  }
}
