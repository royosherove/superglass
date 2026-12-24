import { runIsMoving } from '../../factory/stage'
import { isLargeDrawing } from '../../hoverFlow/large'
import { standsByDrawing } from '../../look/dashesTravel'
import { halfShownEdges } from '../../model/halfShown'
import { visibleEdges } from '../../model/layers'
import { readSankeys } from '../../model/sankey'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { lessMotionHolds } from '../../sim/loopsPlay'
import { somethingPlays } from '../../sim/pulse'
import { flowEngine, flowStandsDown } from '../../sim/runtime'
import { nextStepIn, turnedAfter } from '../miniature/motion'

/**
 * The march of the dashes of a connector whose style says so (../../look/dashesTravel.ts): how long they have
 * travelled, how fast, whether they move at this moment, and the steps by which a stage that draws on demand
 * is asked for its frames. One driver takes the steps (MarchDriver.tsx) and every line reads the sum in its own
 * frame (EdgeLine.tsx). Where no driver is mounted the sum stays at nought and every line is drawn where its
 * drawing lays it.
 */

/** How far the dashes travel in a second, in units of the drawing: a dash and its gap of a usual line in about 900 ms. */
export const MARCH_SPEED = 20

let marched = 0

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
 * is being made (its loop is stepped by hand); the system asks for less motion; the page is hidden; the drawing
 * is large; something plays; packets stand on the stage where the data flow answers.
 */
const STANDS = [
  ['picture', (loop: string) => loop === 'never'],
  ['less motion', () => lessMotionHolds()],
  ['hidden', () => typeof document !== 'undefined' && document.hidden],
  ['large', (_: string, doc: Drawing) => isLargeDrawing(doc)],
  ['plays', () => somethingPlays() || runIsMoving()],
  ['paused', () => !flowStandsDown() && !flowEngine.pristine],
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
  /** The driver goes: no timer is left. */
  end: () => void
}

/**
 * The steps of the march on a stage: while a line moves, the next frame is asked by one timer after each frame,
 * at the pace of the small model; while the lines stand no timer runs and nothing is asked, until the stage
 * hears that what held them may have ended.
 */
export function marchSteps(stage: MarchStage): MarchSteps {
  let steppedAt: number | null = null
  let stepped = false
  let frameBegan = 0
  let timer: number | null = null
  // A frame that was asked and has not been drawn yet is not asked a second time.
  let owed = false
  const ask = () => {
    if (owed) return
    owed = true
    stage.invalidate()
  }
  const rest = () => {
    if (timer !== null) stage.clearTimer(timer)
    timer = null
  }
  return {
    frame() {
      owed = false
      if (!stage.moves()) {
        // A line that stands keeps its place: the time it stood is not travelled afterwards.
        steppedAt = null
        return
      }
      const now = stage.now()
      marchStep(steppedAt === null ? 0 : now - steppedAt)
      steppedAt = now
      stepped = true
    },
    began() {
      frameBegan = stage.now()
    },
    ended() {
      rest()
      if (stepped) {
        stepped = false
        timer = stage.setTimer(() => {
          timer = null
          ask()
        }, marchStepIn(stage.now() - frameBegan))
        // What held the lines while this frame was drawn may have ended in it, with nothing to hear.
      } else if (stage.moves()) ask()
    },
    heard() {
      if (timer === null && stage.moves()) ask()
    },
    end: rest,
  }
}

/**
 * Whether a connector that the stage draws says a word that this build draws on a line with dashes: whole or
 * with one end shown, as EdgesView.tsx asks which connectors it draws; a band of a Sankey is no line.
 */
export function someLineTravels(doc: ArchDocument, away: ReadonlySet<ID>): boolean {
  const travels = (edge: EdgeItem) => standsByDrawing(edge.style) === null
  if (!Object.values(doc.edges).some(travels)) return false
  const sankeys = readSankeys(doc)
  const halves = halfShownEdges(doc, (layer) => layer.visible && !away.has(layer.id)).map((half) => half.edge)
  return [...visibleEdges(doc), ...halves].some((edge) => travels(edge) && !sankeys.isBand(edge))
}
