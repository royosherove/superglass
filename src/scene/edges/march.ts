import { runIsMoving } from '../../factory/stage'
import { isLargeDrawing } from '../../hoverFlow/large'
import { movesBy } from '../../look/dashesTravel'
import { halfShownEdges } from '../../model/halfShown'
import { visibleEdges } from '../../model/layers'
import { readSankeys } from '../../model/sankey'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { lessMotionHolds } from '../../sim/loopsPlay'
import { somethingPlays } from '../../sim/pulse'
import { flowEngine, flowStandsDown } from '../../sim/runtime'
import { useDoc } from '../../store/docStore'
import { motionIsHeld } from '../../store/motionHeld'
import { nextStepIn, turnedAfter, turnRests } from '../miniature/motion'

/**
 * The march of the dashes of a connector whose style says so (../../look/dashesTravel.ts): how long they have
 * travelled, how fast, whether they move at this moment, and the steps by which a stage that draws on demand
 * is asked for its frames. One driver takes the steps (MarchDriver.tsx) and every line reads the sum in its own
 * frame (EdgeLine.tsx). Where no driver is mounted the sum stays at nought and every line is drawn where its
 * drawing lays it. The halo of a connector whose glow breathes reads the same sum (../look/ConnectorHalo.tsx).
 */

/** How far the dashes travel in a second, in units of the drawing: a dash and its gap of a usual line in about 900 ms. */
export const MARCH_SPEED = 20
/**
 * A step is slow where its frame took more than this many milliseconds of the main thread: dashes that are drawn
 * so would move in jerks. Two slow steps in a row and the lines stand, and try again later.
 */
export const MARCH_SLOW_FRAME_MS = 20
/**
 * How long lines that stand as slow wait before they try again, in milliseconds. A try that stands again before
 * the lines have moved for as long waits twice the wait before it...
 */
export const MARCH_TRY_MS = 10_000
/** ...and never longer than this. */
export const MARCH_TRY_MOST_MS = 60_000

let marched = 0
// What the steps of the driver hold the lines by: slow steps whose wait has not run out, and a person who has
// long not touched the page.
let slow = false
let resting = false
let taken = 0
let tookLast = 0

/** How long the dashes have travelled, in milliseconds: a sum of steps, never a reading of the clock. */
export const marchedMs = (): number => marched

/**
 * A step that comes `since` milliseconds after the one before it: the sum grows by that much and by no more than
 * a slow frame takes, as the turn of the small model does, so that nothing leaps after a rest. A span that is no
 * number adds nothing.
 */
export function marchStep(since: number): void {
  if (!Number.isNaN(since)) marched = turnedAfter(marched, since)
}

/** How many steps the march has taken, and how many milliseconds the frame of the last one took. */
export const marchStepsTaken = (): number => taken
export const marchStepTook = (): number => tookLast

/** How long after a frame that took `took` milliseconds the march asks for its next step: the pace of the small model. */
export const marchStepIn = nextStepIn

/**
 * How far a line whose dash and gap are `period` long together has travelled into its pattern: always less than
 * one period, however long the drawing has been open, so that the number handed to the shader stays small.
 */
export function marchedInto(period: number): number {
  return period > 0 && Number.isFinite(period) ? ((marched * MARCH_SPEED) / 1000) % period : 0
}

/**
 * Whether the lines of this page stand for as long as it is open: its address opened it with no interface
 * (ui=0), as the page is opened that a server makes a picture of. Asked once, where the driver is mounted, and
 * never on a frame: such a page takes no step and owes its stage no drawing.
 */
export const pageHoldsStill = (): boolean => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ui') === '0'

/** The drawing as far as the march asks it: its connectors. */
type Drawing = Parameters<typeof isLargeDrawing>[0]

/**
 * Why the lines stand at a moment, each with its read, in the order in which they are said: a picture or a film
 * is being made (its loop is stepped by hand); the system asks for less motion; the person stopped what moves on
 * this page (../../store/motionHeld.ts); the page is hidden; the drawing is large; its steps were slow and the
 * lines wait to try again; something plays; packets stand on the stage where the data flow answers; nobody has
 * touched the page for a minute.
 */
const STANDS = [
  ['picture', (loop: string) => loop === 'never'],
  ['less motion', () => lessMotionHolds()],
  ['held', () => motionIsHeld()],
  ['hidden', () => typeof document !== 'undefined' && document.hidden],
  ['large', (_: string, doc: Drawing) => isLargeDrawing(doc)],
  ['slow', () => slow],
  ['plays', () => somethingPlays() || runIsMoving()],
  ['paused', () => !flowStandsDown() && !flowEngine.pristine],
  ['resting', () => resting],
] as const

export type MarchStands = (typeof STANDS)[number][0]

/**
 * Null where the lines that travel by their drawing move at this moment, on a stage whose frames are asked as
 * `loop` says; else why they stand, the first reason that holds. A line that stands keeps the place of its dashes.
 */
export function marchStands(loop: string, doc: Drawing): MarchStands | null {
  return STANDS.find(([, holds]) => holds(loop, doc))?.[0] ?? null
}

/** What the march is driven on: a stage that draws one frame when asked, a clock and a timer. */
export interface MarchStage {
  /** Asks the stage for one frame. */
  invalidate: () => void
  /** Whether the lines move at this moment. */
  moves: () => boolean
  now: () => number
  setTimer: (run: () => void, ms: number) => number
  clearTimer: (timer: number) => void
  /**
   * Whether the step of the frame that has just ended counts toward a slow drawing, asked once after each frame
   * in which the march stepped: not where the frame was heavy with work of its own (the person zoomed, the
   * drawing or the view changed since the step before). A stage that does not say counts every step.
   */
  counts?: () => boolean
  /** Whether the stage is shown to an audience: the lines never rest then. A stage that does not say is not. */
  presents?: () => boolean
}

/** What the stage tells the march, and what the march hears of the rest. */
export interface MarchSteps {
  /** A frame of the stage is being drawn: the lines of this frame read the sum after it. */
  frame: () => void
  /** A frame of the stage begins and ends: what it took sets the pace. */
  began: () => void
  ended: () => void
  /** Something that may hold the lines has changed. */
  heard: () => void
  /** The person pressed a key, pressed or moved the pointer, or turned the wheel: lines that rest move on. */
  touched: () => void
  /** Another drawing stands in place of the one that stood: it begins with no wait and no rest. */
  anew: () => void
  /** The driver goes: no timer is left. */
  end: () => void
}

/**
 * The steps of the march on a stage: while a line moves, the next frame is asked by one timer after each frame,
 * at the pace of the small model; while the lines stand no timer runs and nothing is asked, until the stage
 * hears that what held them may have ended.
 *
 * Two counted steps in a row whose frames were slow and the lines stand where they are: nothing is asked and one
 * timer waits, after which they try again with nothing pressed. The first wait is MARCH_TRY_MS; a stand that
 * comes before the lines have moved for as long since the wait before it lasts twice that wait, up to
 * MARCH_TRY_MOST_MS. Nothing stills the lines for good.
 *
 * Once nobody has touched the page for as long as the small model turns unwatched, the lines rest: nothing is
 * asked and no timer runs until the next touch. They never rest on a stage that is presented.
 */
export function marchSteps(stage: MarchStage): MarchSteps {
  let steppedAt: number | null = null
  let stepped = false
  let frameBegan = 0
  let timer: number | null = null
  // A frame that was asked and has not been drawn yet is not asked a second time.
  let owed = false
  // The wait of lines that stand as slow: its timer, its length, and how long the lines have moved since it ran out.
  let trying: number | null = null
  let wait = 0
  let movedFor = 0
  let slowBefore = false
  let touchedAt = stage.now()
  let presented = false
  slow = false
  resting = false
  const ask = () => {
    if (owed) return
    owed = true
    stage.invalidate()
  }
  const unpaced = () => {
    if (timer !== null) stage.clearTimer(timer)
    timer = null
  }
  const untried = () => {
    if (trying !== null) stage.clearTimer(trying)
    trying = null
    slow = false
  }
  const moving = () => !slow && !resting && stage.moves()
  /** While the stage is presented every moment is a touch: the rest comes a minute after the presenting at the soonest. */
  const presents = () => {
    const now = stage.presents?.() ?? false
    if (now || presented) touchedAt = stage.now()
    presented = now
    return now
  }
  // The rest is this one line: `const rests = () => false` takes it out.
  const rests = () => !presents() && turnRests(stage.now() - touchedAt)
  /** What held the lines may have ended: a frame is asked where they move now. */
  const on = () => {
    if (moving()) ask()
  }
  /** The time of a timer of the march has come: its next step is asked, unless the lines begin to rest. */
  const next = () => {
    if (!moving()) return
    if (rests()) {
      resting = true
      steppedAt = null
    } else ask()
  }
  const stand = () => {
    slow = true
    slowBefore = false
    // The time the lines stand is not travelled afterwards, and it is no time that they moved.
    steppedAt = null
    wait = wait === 0 || movedFor >= MARCH_TRY_MS ? MARCH_TRY_MS : Math.min(2 * wait, MARCH_TRY_MOST_MS)
    trying = stage.setTimer(() => {
      trying = null
      slow = false
      movedFor = 0
      next()
    }, wait)
  }
  return {
    frame() {
      owed = false
      if (!moving()) {
        // A line that stands keeps its place: the time it stood is not travelled afterwards.
        steppedAt = null
        return
      }
      const now = stage.now()
      const since = steppedAt === null ? 0 : now - steppedAt
      marchStep(since)
      if (since > 0) movedFor += since
      steppedAt = now
      stepped = true
    },
    began() {
      frameBegan = stage.now()
    },
    ended() {
      unpaced()
      // What held the lines while this frame was drawn may have ended in it, with nothing to hear.
      if (!stepped) return on()
      stepped = false
      tookLast = stage.now() - frameBegan
      taken++
      // A step that does not count is as if it had not been: it is no slow step and parts no two slow steps.
      if (stage.counts?.() ?? true) {
        const slowNow = tookLast > MARCH_SLOW_FRAME_MS
        if (slowNow && slowBefore) return stand()
        slowBefore = slowNow
      }
      timer = stage.setTimer(() => {
        timer = null
        next()
      }, marchStepIn(tookLast))
    },
    heard() {
      if (presents()) resting = false
      if (timer === null) on()
    },
    touched() {
      touchedAt = stage.now()
      if (!resting) return
      resting = false
      on()
    },
    anew() {
      untried()
      resting = false
      wait = 0
      movedFor = 0
      slowBefore = false
      touchedAt = stage.now()
    },
    end() {
      unpaced()
      untried()
      resting = false
    },
  }
}

/**
 * Whether a connector that the stage draws says the word that makes dashes travel on a line with dashes: whole
 * or with one end shown, as EdgesView.tsx asks which connectors it draws; a band of a Sankey is no line.
 */
export function someLineTravels(doc: ArchDocument, away: ReadonlySet<ID>): boolean {
  const travels = (edge: EdgeItem) => movesBy(edge.style) === 'march'
  if (!Object.values(doc.edges).some(travels)) return false
  const sankeys = readSankeys(doc)
  const halves = halfShownEdges(doc, (layer) => layer.visible && !away.has(layer.id)).map((half) => half.edge)
  return [...visibleEdges(doc), ...halves].some((edge) => travels(edge) && !sankeys.isBand(edge))
}

/**
 * Whether a connector that the stage draws whole wears a halo that breathes: its style says the word that makes
 * a glow breathe and has a glow, it is one of `worn`, the connectors that wear their halo at this moment
 * (../look/wearers.ts), and both its shapes stand on layers that are on the stage. A connector of which one end
 * is shown wears no halo, and a band of a Sankey is no line.
 */
export function someHaloBreathes(doc: ArchDocument, away: ReadonlySet<ID>, worn: ReadonlySet<ID>): boolean {
  const breathes = (edge: EdgeItem) => worn.has(edge.id) && movesBy(edge.style) === 'pulse'
  if (!Object.values(doc.edges).some(breathes)) return false
  const sankeys = readSankeys(doc)
  const onStage = new Set(doc.layers.filter((layer) => layer.visible && !away.has(layer.id)).map((layer) => layer.id))
  const drawn = (edge: EdgeItem) => onStage.has(doc.nodes[edge.source.nodeId]?.layerId) && onStage.has(doc.nodes[edge.target.nodeId]?.layerId)
  return Object.values(doc.edges).some((edge) => breathes(edge) && drawn(edge) && !sankeys.isBand(edge))
}

let largeNow: { of: ArchDocument['edges']; large: boolean } | null = null

/**
 * Whether the open drawing is large, so that none of its lines moves (`isLargeDrawing`): its connectors are
 * counted once for each change of them, so a halo may ask at every frame.
 */
export function openDrawingIsLarge(): boolean {
  const { edges } = useDoc.getState().doc
  if (largeNow?.of !== edges) largeNow = { of: edges, large: isLargeDrawing({ edges }) }
  return largeNow.large
}
