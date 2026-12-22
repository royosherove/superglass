import { FRAME_ATTRIBUTE } from './loaderStates.ts'

/**
 * Which blocks of a page get their frames, and when: a block when it comes within one screen of the part of
 * the page that is seen, a few at a time, and so many standing at one time. A page of hundreds of diagrams
 * then holds the frames of the few that a person is near, not one for each. While one of the frames has the
 * whole screen, nobody sees the rest of the page, and the turns rest.
 */

/**
 * How many frames may be loading at one time, at the most. The frames of a page share one thread, the page's
 * own or one of a process apart: while the script of one frame is read there, a frame that has just loaded
 * cannot say its token, and a frame may stay silent only so long. So the frames that load beside a frame must
 * be read within a share of that silence (`READING_SHARE`): this many where the thread reads a frame quickly,
 * fewer where it is slow, and one where it is too slow for two or has not been timed (`TIMED_ALONE`).
 *
 * A frame that has said its token is handed its text and makes its stage of it, which may hold the thread for
 * longer than a frame may stay silent: a large diagram takes that long on a slow device. So no frame is read
 * while another makes its stage: none is laid beside a frame that has said its token until that frame's turn
 * ends, and a text is handed only when the frames beside its frame have said a load. A frame that has said
 * its load has been read, and its token is the answer to a port that the page posted before that text.
 */
export const LOADING_AT_ONCE = 4

/** Of the silence that a loaded frame may keep, the share that the reading of the frames beside it may take up: the rest is spare. */
export const READING_SHARE = 2 / 3

/**
 * How many frames in a row must have loaded alone and been timed before more than one loads at a time: the
 * slowest of them counts. The first frame of a page may be read more quickly than those after it.
 */
export const TIMED_ALONE = 2

/** How long a frame holds its turn at the most, in milliseconds: a frame that goes on loading must not hold up the blocks that wait. */
export const TURN_BOUND = 10_000

/**
 * How many frames of a page may stand at one time. Each holds two graphics contexts, the stage's and the one in
 * which its letters are kept, and a browser gives the frames of a page sixteen: six leave room for a page that
 * draws on a canvas of its own.
 */
export const LIVE_AT_ONCE = 6

/** The turn of one frame among those that load. */
export interface Turn {
  /** The frame no longer loads: its turn is free. A second call does nothing. */
  giveBack: () => void
  /** The frame has said a load: the thread of the frames has read what stands in it, and no text waits for it from here on. It frees no turn and times nothing. */
  saidItsLoad: () => void
  /**
   * The frame has said the token of its own page. Its text is handed (`hand`) once no frame beside it is still
   * to be read, at once where none is; or when the time in which the frames beside one are read has passed,
   * after which no text waits for those frames again. A frame that says its token anew before that has the
   * newer way to hand its text kept, and the older one dropped.
   */
  saidItsToken: (hand: () => void) => void
}

/**
 * Lays the frame of a block whose turn has come, and says over the turn what becomes of the frame. It answers
 * with the way to take that frame away again, after which the block waits as it did before its turn; or with
 * nothing where no frame was laid.
 */
export type LaysFrame = (turn: Turn) => (() => void) | undefined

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

/** Reads what the kind of a thing says under a name, past the thing itself: a page may name an element like a property of its document. */
export type ReadsKind = <Thing extends object, Name extends keyof Thing & string>(thing: Thing, name: Name) => Thing[Name]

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
 * How many load at one time is measured: a frame that is laid while no frame holds a turn is timed from its
 * laying to its token, which only the page of a frame can say. That is how long the thread takes over one
 * frame, or longer where a frame whose turn ended by its bound is still read beside it. As many frames then
 * load beside one as are read in the share of `silence`, the time that a loaded frame may stay silent. One
 * frame loads at a time until so many have been timed, and again after a frame was lost (`frameGoes`): the
 * thread may have become slower than it was timed.
 *
 * The frames that load are read first and make their stages after: while one of them has said neither a load
 * nor its token, the text of another waits, and while one that has said its token holds its turn, no other is
 * laid. A text waits for the share of the silence at the most, in which the frames beside one are read: a
 * frame that has said no load by then holds the texts of those laid with it that long, once, and no text
 * after that.
 *
 * Where as many frames stand as may, a block that is near gets its frame only in the place of one that stands
 * farther from the seen part than the block itself: the farthest goes, and its block waits to be laid anew.
 * A block that the page took away gives the place and the turn of its frame back at the next walk, and is laid
 * anew if it is put back and comes near. A block out of which the page took the frame alone gives both back
 * when the loader says so (`frameGoes`), and is laid anew when it is near.
 * A second watcher says when a block enters or leaves the seen part, which is when that is asked again.
 *
 * While a frame of the loader has the whole screen of the page, no frame is laid and none is taken away; a
 * frame that loads then finishes, and a frame that the loader says is lost goes. The turns walk once when the
 * document says that the screen changed hands: one listener on the document, for as long as the turns last,
 * hears that and nothing else. Another element of the page that has the screen changes nothing, and neither
 * does a browser that knows no whole screen.
 */
export function frameTurns(view: View | null, silence: number, page: Document, ofItsKind: ReadsKind): Turns {
  const waiting = new Map<Element, LaysFrame>()
  const near = new Set<Element>()
  /** The blocks whose frames stand, each with the way to take its frame away and the way to lay it anew. */
  const live = new Map<Element, { away: () => void; lay: LaysFrame }>()
  let loading = 0
  /** In how long the frames beside a frame must be read, in milliseconds: it says how many load at one time, and how long a text waits for them. */
  const readBeside = silence * READING_SHARE
  /** How long the thread took over each of the last frames that were timed, in milliseconds, the newest last. */
  let readings: number[] = []
  /** The laying that is being timed: the one that was made while no frame held a turn. */
  let timed: Turn | undefined
  /** The turns of the frames that have said neither a load nor their tokens and that a text waits for: the thread has them to read still. */
  const unread = new Set<Turn>()
  /** The turns of the frames that have said their tokens: each makes its stage, or will once it is handed its text. */
  const read = new Set<Turn>()
  /** The texts that wait for the frames that are unread, each with the way to hand it and the timer that ends its wait. */
  const texts = new Map<Turn, { hand: () => void; waitEnds: ReturnType<typeof setTimeout> }>()

  /** The texts that wait are handed, once no frame is unread. */
  const handTexts = (): void => {
    if (unread.size > 0) return
    const handed = [...texts.values()]
    texts.clear()
    for (const { hand, waitEnds } of handed) {
      clearTimeout(waitEnds)
      hand()
    }
  }

  /** A text has waited as long as one waits: the frames that are unread still were not read in that time, and no text waits for them from here on. */
  const waitedOut = (): void => {
    unread.clear()
    handTexts()
  }

  /** How many frames may be loading now: one, and as many beside it as are read in the share of the silence. A time that is no time, as of a clock that was set back, leaves one. */
  const atOnce = (): number => {
    if (readings.length < TIMED_ALONE) return 1
    const beside = Math.floor(readBeside / Math.max(...readings))
    return beside >= 1 ? Math.min(LOADING_AT_ONCE, 1 + beside) : 1
  }

  const far = (block: Element): number => farFromSight(block, view)

  /** Whether a frame of the loader has the whole screen: the element that the document says has it bears the mark of the loader's frames. Asked anew at each walk, and kept nowhere. */
  const underTheScreen = (): boolean => {
    try {
      const has = ofItsKind(page, 'fullscreenElement')
      if (!has) return false
      const bears = ofItsKind(has, 'hasAttribute')
      return typeof bears === 'function' && bears(FRAME_ATTRIBUTE)
    } catch {
      // A page whose things throw when they are read: nothing is known to have the screen, and the turns go on.
      return false
    }
  }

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
    if (underTheScreen()) return
    goneFromThePage()
    for (const block of [...near].sort((one, other) => far(one) - far(other))) {
      if (loading >= atOnce() || read.size > 0) return
      const lay = waiting.get(block)
      if (lay === undefined || !makesRoomFor(block)) continue
      near.delete(block)
      waiting.delete(block)
      nearness?.unobserve(block)
      const laidAt = Date.now()
      let held = true
      const turn: Turn = {
        giveBack() {
          if (!held) return
          held = false
          loading -= 1
          unread.delete(turn)
          read.delete(turn)
          handTexts()
          next()
        },
        saidItsLoad() {
          unread.delete(turn)
          handTexts()
        },
        saidItsToken(hand) {
          if (timed === turn) {
            timed = undefined
            readings = [...readings, Date.now() - laidAt].slice(-TIMED_ALONE)
          }
          unread.delete(turn)
          if (held) read.add(turn)
          texts.set(turn, { hand, waitEnds: texts.get(turn)?.waitEnds ?? setTimeout(waitedOut, readBeside) })
          handTexts()
          next()
        },
      }
      timed = loading === 0 ? turn : undefined
      loading += 1
      unread.add(turn)
      setTimeout(turn.giveBack, TURN_BOUND)
      const away = lay(turn)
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
  // Heard on the way down to the element that the change is about, so that a page that stops the word there does not stop the walk.
  try {
    if (ofItsKind(page, 'fullscreenElement') !== undefined) ofItsKind(page, 'addEventListener')('fullscreenchange', next, true)
  } catch {
    // A page that does not let the word be heard: the next scroll walks, and its blocks are laid as before.
  }

  return {
    wait(block, lay) {
      waits(block, lay)
      sight?.observe(block)
      if (!nearness) next()
    },
    frameGoes(block, forGood = false) {
      if (!live.has(block)) return
      readings = []
      goes(block, forGood)
      next()
    },
  }
}
