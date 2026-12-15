import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { freeOf } from '../../../scene/stage/freeNow'
import type { Viewport } from '../../../scene/stage/math'
import { fitPercentOfDrawing } from '../../../scene/stage/Rig'
import type { Declared } from '../../../stageRoom'
import { roomFit } from '../../../stageRoom/fit'
import { AT_FIRST_PLACE } from '../../phases/windowFrame'
import { usePhasesWindow } from '../../phases/windowKept'
import { useStagePlace } from '../../stageRoom/useStagePlace'
import type { Form, StageThing } from '../../stageRoom/useStagePlace'
import { roomIsKept } from './roomFloor'
import { useFitOfPhase } from './useFitOfPhase'
import { usePhaseClearOfWindow } from './usePhaseClearOfWindow'

/** The stage's element on the page: the window's place in it and the stage's size are read from it. */
const STAGE = '.app__stage'

/** The phases' bar as the stage's room is told it, in pixels. */
interface BarSaid {
  width: number
  /** Its height at its tallest (`saidAfter`), and its height as it stands. */
  tallest: number
  tall: number
  /** From the stage's top to the bar's. */
  above: number
}

/** The window as the page has it now, at its first place (src/ui/phases/PhaseBar.tsx). Null where none is drawn there: put away, or moved by a person. */
function barOnPage(stage: HTMLElement): BarSaid | null {
  const bar = stage.querySelector<HTMLElement>(AT_FIRST_PLACE)
  if (!bar) return null
  const at = bar.getBoundingClientRect()
  return { width: at.width, tallest: at.height, tall: at.height, above: at.top - stage.getBoundingClientRect().top }
}

/**
 * The window as it is said after `was`: its tallest is the tallest it has been while it was this wide. A row
 * comes and goes with what is said just now (the story's line, the first card, what a run is of), and a room
 * that followed every such row would frame the drawing anew a moment after each press.
 */
function saidAfter(was: BarSaid | null, now: BarSaid | null): BarSaid | null {
  return was && now && was.width === now.width ? { ...now, tallest: Math.max(was.tallest, now.tallest) } : now
}

/**
 * The window while it is OFF ITS FIRST PLACE (a person has put it away, or moved it): a thing of NO HEIGHT with
 * no gap above. It takes nothing of the stage, and it is still the view's word that a
 * fit frames the drawing itself (`fit: 'out'`): the shapes framed alone, the tools' band kept at the foot, as
 * with the window at its first place. Where a moved window stands, the room reads it from the page as one fixed
 * thing (`phases-window-moved` of src/stageRoom/ranks.ts): the tools of a selection and the names keep off it.
 */
const OFF_ITS_PLACE: BarSaid = { width: 0, tallest: 0, tall: 0, above: 0 }

const same = (a: BarSaid | null, b: BarSaid | null): boolean =>
  a === b || (a !== null && b !== null && a.width === b.width && a.tallest === b.tallest && a.tall === b.tall && a.above === b.above)

/** Shows the element below as wide and as tall as the bar is in one of its sizes. */
const sized = (width: number, height: number): Form => (element) => {
  element.style.width = `${width}px`
  element.style.height = `${height}px`
}

/** What the view says of the window in every state, but for its sizes, its gap and whether a fit keeps its room. */
const SAID = {
  id: 'phases-bar',
  kind: 'card',
  keeps: 'largest',
  pinRoom: 0,
  anchor: { at: 'edge', edge: 'above', along: 'center' },
  sides: ['below'],
  gives: [],
  pressable: true,
  fit: 'out',
  names: 'keepOff',
} as const satisfies Partial<Declared>

/**
 * The stage's size AS THE PAGE HAS IT NOW. The camera is given it a frame or more later (`betweenSizes` of
 * src/scene/stage/Rig.ts), and the panel under the drawing takes its part of the stage in the very commit that
 * mounts the window: a floor judged for the stage the camera still drew kept a room that the page's stage no
 * longer had, and the drawing was framed small, then again once the floor was next judged.
 */
function stageOnPageNow(): Viewport | null {
  const laid = document.querySelector(STAGE)?.getBoundingClientRect()
  return laid && laid.width >= 1 && laid.height >= 1 ? { width: laid.width, height: laid.height } : null
}

/**
 * The per cent the drawing would stand at, ALL PHASES AT ONCE, fitted with the room kept for this bar and for the
 * tools' band: the room's own sum for the bar, asked of the stage for the drawing itself (whatever phase is in
 * hand). Null where there is no stage or no shape to judge by. `pageChanged`: the page has just laid the stage
 * out anew, so the bars' boxes are read from it now: the ones last kept are of the stage as it was.
 */
function percentWithRoom(bar: BarSaid, pageChanged: boolean): number | null {
  const stage = stageOnPageNow()
  if (!stage) return null
  const free = freeOf(stage, pageChanged) ?? { x: 0, y: 0, width: stage.width, height: stage.height }
  const kept: Declared = { ...SAID, gap: bar.above, sizes: [{ width: bar.width, height: bar.tallest }] }
  return fitPercentOfDrawing(roomFit(stage, free, [kept], null))
}

/** How often the room is judged again, in ms: the drawing, the angle and what floats on the stage change with no word to this view (the rig looks at its free part the same way, `watchFree`). */
const JUDGED_EVERY = 400

/**
 * WHETHER THE VIEW KEEPS ITS ROOM (./roomFloor.ts). Judged for the drawing, the stage and
 * the window (`judgedBy`: as it was last at its first place) on all phases at once: never by the phase in hand,
 * nor by whether the window is put away or moved, so no press on a phase, no x and no move changes which way the
 * view is. Kept until it is judged otherwise: the moment the window is measured or the page gives the stage
 * another size (`stageSized`: how many times it has), so that the view's first word is the one the stage is
 * framed by, and every `JUDGED_EVERY` after.
 */
function useRoomKept(judgedBy: BarSaid | null, stageSized: number): boolean {
  const [kept, setKept] = useState(true)
  useLayoutEffect(() => {
    if (!judgedBy) return
    const judge = (pageChanged: boolean) => {
      const percent = percentWithRoom(judgedBy, pageChanged)
      if (percent !== null) setKept(roomIsKept(percent))
    }
    judge(true)
    const watch = setInterval(() => judge(false), JUDGED_EVERY)
    return () => clearInterval(watch)
  }, [judgedBy, stageSized])
  return kept
}

/** What a window says that keeps no room: a fit still frames the drawing itself, into the free part whole. */
const NO_ROOM = { room: 'none' } as const

/**
 * The declaration. The room's hook measures a thing by showing each of
 * its sizes, and the window's tallest is a row it held a moment ago (the story's line, the first card): no form can
 * show it on the window. So the hook stands on an element of this view that draws nothing and takes no press, shown as wide and
 * as tall as the bar at its tallest and as it stands. The room gives a card no place: nothing here is moved; it
 * tells the thing so at the first pass that has it in its sum, and that is how the view knows (`heard`).
 */
function Said({ bar, roomKept, heard }: { bar: BarSaid; roomKept: boolean; heard: () => void }) {
  const stand = useRef<HTMLDivElement>(null)
  const thing = useMemo<StageThing>(
    () => ({ ...SAID, forms: [sized(bar.width, bar.tallest), sized(bar.width, bar.tall)], gap: bar.above, ...(roomKept ? {} : NO_ROOM) }),
    [bar, roomKept],
  )
  useStagePlace(stand, thing, heard)
  return <div ref={stand} className="phv-bar-said" aria-hidden="true" data-testid="phases-bar-said" data-view-room={roomKept ? 'kept' : 'none'} />
}

/**
 * THE PHASES' BAR, SAID TO THE STAGE'S ROOM: the ONE thing this view says of what floats on its stage. The stage
 * is framed for each phase here, so the bar says that a fit keeps out of it (`fit: 'out'`), at its tallest
 * (`keeps: 'largest'`: a row that comes for a moment moves nothing of the drawing; a selection adds none: its row
 * stands in the news' place), and with NO room of a selection's pin under it (with the
 * window one height a pin's room stood under the room's ceiling and was kept, and the drawing came out smaller
 * than under the bar the window came from: at a laptop's size by a seventh, at 1920 x 1080 in 3D by a point; so
 * the pin of a shape at the stage's top may stand under the window, as it stood under that bar). What the fit
 * then is, and where the tools of a selection stand, is the room's one function (src/stageRoom: its sum keeps the
 * band of the tools at the stage's foot too); no line of this view makes one thing keep off another. The same word
 * is said wherever a phase holds the stage (src/ui/phases/hold.ts): in this view by its card, in another through
 * the window's seat (./index.ts), where `fitsEachPhase` is false: another phase there is asked no fit, only the
 * least move that keeps its shapes clear of the window (./usePhaseClearOfWindow.ts), while the room is kept.
 *
 * THE ONE DECLARATION STANDS IN EVERY STATE OF THE WINDOW: at its first place it is the window at its tallest;
 * put away or moved it is the same thing with no height (`OFF_ITS_PLACE`), so the fit stays the room's sum, and
 * the drawing takes the room the window left. The stage frames anew by its own rule when that word changes: as
 * a move ENDS off the first place or back on it, never in the middle of one (the window's place is told once).
 *
 * ONCE THE ROOM HAS THAT WORD IN ITS SUM THE VIEW ASKS THE PHASE'S OWN FIT (./useFitOfPhase.ts),
 * and not before: a fit asked sooner frames the layers' sheets, and what it gives is the size the stage
 * comes back to by itself for as long as nothing else is asked.
 *
 * THE ROOM HAS A FLOOR (`useRoomKept`): on a drawing that would stand under it with the room kept, the same
 * thing gives its room up (`NO_ROOM`) in every state: the view still frames the drawing itself, into the free
 * part whole, and the window lies over the drawing's top at its own sizes, so the tools of a selection and the
 * names keep off it; a shape under it is reached after its x.
 *
 * Measured whenever the bar tells the stage its height (`--ph-h` on the stage's element: the bar's own telling)
 * and whenever the stage changes size.
 */
export function BarInRoom({ fitsEachPhase }: { fitsEachPhase: boolean }) {
  const offItsPlace = usePhasesWindow((s) => s.away || s.at !== null)
  const [{ bar, seen }, setBars] = useState<{ bar: BarSaid | null; seen: BarSaid | null }>({ bar: null, seen: null })
  const [stageSized, setStageSized] = useState(0)
  useLayoutEffect(() => {
    const stage = document.querySelector<HTMLElement>(STAGE)
    if (!stage || typeof ResizeObserver === 'undefined') return
    const measure = () => setBars((was) => {
      const now = saidAfter(was.bar, barOnPage(stage))
      return same(was.bar, now) ? was : { bar: now, seen: now ?? was.seen }
    })
    const told = new MutationObserver(measure)
    told.observe(stage, { attributes: true, attributeFilter: ['style'] })
    const sizedAnew = new ResizeObserver(() => {
      measure()
      setStageSized((times) => times + 1)
    })
    sizedAnew.observe(stage)
    measure()
    return () => {
      told.disconnect()
      sizedAnew.disconnect()
    }
  }, [])
  const said = offItsPlace ? OFF_ITS_PLACE : bar
  const roomKept = useRoomKept(offItsPlace ? (seen ?? OFF_ITS_PLACE) : bar, stageSized)
  const [inRoom, setInRoom] = useState(false)
  const heard = useCallback(() => setInRoom(true), [])
  useFitOfPhase(inRoom && fitsEachPhase)
  usePhaseClearOfWindow(inRoom && !fitsEachPhase && roomKept)
  return said && <Said bar={said} roomKept={roomKept} heard={heard} />
}
