import type { ID, Seconds, StationId } from '../model/types'
import { pieceInHand } from '../runDebug/inHand'
import { afterRing, afterShare, arrivingAt, atWork, beatAt, lastShownAtWork, ownShapes, restBeat, ringGone, shownAtWork, workedSince, workingLook } from '../runDebug/working'
import type { WorkingLook } from '../runDebug/working'
import { useDoc } from '../store/docStore'
import type { RunFrame, RunReader, StationNow } from './engine'
import { stationIdOf } from './engine/stationId'
import { playbackInternals } from './playback'
import { runInternals, useRun } from './runStore'

/**
 * What the stage remembers so that a shape at work wears its ring (the rules are src/runDebug/working.ts).
 *
 * A picture is of one moment, and at the pace a load plays at a visit of a minute is over between two pictures:
 * the truth of one moment would flicker, and short work would never show. So while the clock plays in time the
 * stage notes, with every picture, which shapes are at work and at which a visit that worked has just ended, and
 * such a shape keeps a faint ring for a moment after; and a shape that a picture showed at work is shown at work
 * for one whole beat (`shownAtWork`). Only what the clock was seen to pass is noted: a seek, a
 * step by hand and a run worked out again only say where things stand, and at rest the picture says its one
 * moment and nothing of the moments before it.
 *
 * A live event from outside is no work of a run, and its shape wears the same faint ring for the same moment
 * (`noteLive`): the light of a live event and the ring of work are one look.
 *
 * It also keeps the one beat every ring on the stage goes by (`workBeat`).
 */

/** The record and the diagram that what is remembered belongs to, and the moment of the picture before. */
let seen: { reader: RunReader; scope: StationId; time: Seconds } | null = null
/** How many visits had ended at each shape in the picture before. */
const finished = new Map<ID, number>()
/** When each shape was last at work under the clock, in seconds of watching while the scenario played. */
const lastAtWork = new Map<ID, number>()
/** When the work a picture last showed at each shape began under the clock, in the same seconds: the first of the pictures that showed it. */
const workBegan = new Map<ID, number>()
/** The shapes the picture before showed at work. */
let atWorkBefore: ReadonlySet<ID> = new Set()
/** Until when a ring is left of the work noted so far, whole or fading, in the same seconds: reckoned with each picture (`ringGone`). */
let ringsUntil = Number.NEGATIVE_INFINITY
/** When a live event last came to each shape, in seconds of watching (`playbackInternals.watch`). */
const lastLive = new Map<ID, number>()
/** The shapes at which the piece of work in hand is worked on in the picture in hand. */
let own: ReadonlySet<ID> = new Set()
/** A piece of work is in hand in that picture. */
let inHand = false
/** The wall-clock moment the picture came to rest; null while the scenario plays. */
let restedAt: number | null = null
/** Set while a single picture is taken: the beat stands at its top in it. */
let single = false

/**
 * Notes what a new picture says of the work: called once for each picture, before any look is made from it.
 * `watched`: the clock itself carried the playhead to this picture, in time.
 */
export function noteWork(frame: RunFrame, reader: RunReader, scope: StationId, watched: boolean): void {
  const state = useRun.getState()
  const piece = pieceInHand(state.followCase, state.part, state.run)
  own = ownIn(frame, piece, reader, scope, state.motion === 'time')
  inHand = piece !== null
  // A picture that is new at rest is a new thing to look at: its rings play their beats from here.
  restedAt = state.playing ? null : performance.now()
  const before = seen !== null && seen.reader === reader && seen.scope === scope ? seen.time : null
  seen = { reader, scope, time: frame.time }
  if (before === null) finished.clear()
  if (before === null || !watched) {
    lastAtWork.clear()
    workBegan.clear()
  }
  const played = playbackInternals.played()
  const atWorkNow = new Set<ID>()
  ringsUntil = Number.NEGATIVE_INFINITY
  for (const [id, now] of frame.stations) {
    const working = atWork(now)
    if (working) atWorkNow.add(id)
    const ended = finished.get(id)
    finished.set(id, now.finished)
    if (before === null || !watched) continue
    const visitEnded = ended !== undefined && now.finished > ended
    if (working || (visitEnded && workEnded(reader, stationIdOf(id, scope), before, frame.time))) lastAtWork.set(id, played)
    // Work this picture is the first to show: the beat it is shown for begins here.
    if (working && !atWorkBefore.has(id)) workBegan.set(id, played)
    ringsUntil = Math.max(ringsUntil, ringGone(lastAtWork.get(id), workBegan.get(id)))
  }
  atWorkBefore = atWorkNow
}

/**
 * Whether any shape of the picture in hand is shown at work, whole or fading: answered from what `noteWork`
 * reckoned as it walked the shapes of that picture, so asking costs no walk. At rest the picture says its own
 * moment alone, as its rings do.
 */
export function workShows(): boolean {
  return atWorkBefore.size > 0 || (useRun.getState().playing && playbackInternals.played() < ringsUntil)
}

/**
 * The shapes at which the piece of work in hand is being worked on in a picture: where it is drawn at work, and
 * where the engine counts it at work while its tile is still drawn on its way there. At the pace a load plays
 * at, most work is over before the tile has landed, so a ring that waited for the tile would seldom be its own.
 *
 * What the picture does not say of a tile that is still arriving, the record does: its picture of the same
 * moment with every piece where the record has it (no glide), asked only while a tile of the piece in hand is on
 * its way to a shape at work. While the clock goes by time that picture is the whole answer. In steps the
 * picture is of a hop being shown, and the clock is past what the step tells where a shape takes no time or a
 * call is answered within the step: there the shape a tile of the piece glides into is its own unless the
 * record has the piece standing there with none of it at work, in line or held.
 */
function ownIn(frame: RunFrame, piece: number | null, reader: RunReader, scope: StationId, inTime: boolean): ReadonlySet<ID> {
  const drawn = ownShapes(frame.resting, piece)
  const { edges } = useDoc.getState().doc
  const endOf = (edgeId: ID, back: boolean): ID | undefined => (back ? edges[edgeId]?.source.nodeId : edges[edgeId]?.target.nodeId)
  const onItsWay = arrivingAt(frame.moving, piece, endOf).filter((shape) => atWork(frame.stations.get(shape) ?? null))
  if (piece === null || onItsWay.length === 0) return drawn
  const record = reader.frameAt({ at: 'time', time: frame.time, glide: 0 }, { scope, follow: piece }).resting
  const atWorkThere = ownShapes(record, piece)
  if (inTime) return atWorkThere
  const standsAt = (shape: ID): boolean => record.some((item) => item.case === piece && item.nodeId === shape)
  return new Set([...drawn, ...onItsWay.filter((shape) => atWorkThere.has(shape) || !standsAt(shape))])
}

/**
 * Whether work was done at a shape between two moments, asked while a picture is being made: a record whose
 * totals the reader cannot tell at this moment says no, as it says nothing to the lines under the shapes, and
 * the picture is drawn all the same.
 */
function workEnded(reader: RunReader, station: StationId, from: Seconds, to: Seconds): boolean {
  try {
    return workedSince(reader, station, from, to)
  } catch {
    return false
  }
}

/**
 * Notes that a live event from outside came to a shape now: the door of the live feed (`liveStir` of stage.ts).
 * The shape wears the faint ring of work that has just ended, for as long as that takes to fade.
 */
export function noteLive(nodeId: ID): void {
  lastLive.set(nodeId, playbackInternals.watch())
}

/**
 * What is left of the ring a shape wears after a live event. It goes by the clock that event's pulse goes by,
 * with a run on the stage or without one and at rest too, and only while the stage still draws such a pulse
 * out: so the frames it fades through are drawn without it asking for any, and nothing is left of it once the
 * run it was seen in has gone (`playbackInternals.forget`).
 */
function liveRing(nodeId: ID): number {
  const came = lastLive.get(nodeId)
  return came === undefined || !playbackInternals.isFading() ? 0 : afterRing(playbackInternals.watch() - came)
}

/**
 * The ring of a shape in the picture in hand, where `now` is what that picture says of the shape (null where no
 * picture has it, as with no run on the stage); none where it is not shown at work.
 */
export function workingAt(nodeId: ID, now: StationNow | null): WorkingLook | undefined {
  const { shown, since } = workNoted(nodeId)
  const after = Math.max(since === undefined ? 0 : afterRing(since), liveRing(nodeId))
  return workingLook(shown && !atWork(now) ? SHOWN_AT_WORK : now, after, own.has(nodeId), inHand)
}

/**
 * How far a shape is at work in the picture in hand, 0 to 1, where `now` is what that picture says of it: 1 for
 * as long as its ring of work is shown whole, then evenly down to 0 through the moment in which the ring after
 * its work fades. A live event from outside is no work of a run and counts for nothing here.
 */
export function workShare(nodeId: ID, now: StationNow | null): number {
  const { shown, since } = workNoted(nodeId)
  if (shown || atWork(now)) return 1
  return since === undefined ? 0 : afterShare(since)
}

/**
 * What the pictures under the clock noted of the work at a shape, at this moment: whether work that a picture
 * showed is still shown for its beat, and the seconds of watching since the shape was last shown at work
 * (undefined: never).
 */
function workNoted(nodeId: ID): { shown: boolean; since: number | undefined } {
  const { playing } = useRun.getState()
  const played = playbackInternals.played()
  // At rest the picture says its own moment alone: nothing is left there of the work shown before, whole or fading.
  const began = playing ? workBegan.get(nodeId) : undefined
  const last = lastShownAtWork(playing ? lastAtWork.get(nodeId) : undefined, began, played)
  return { shown: shownAtWork(began, played), since: last === undefined ? undefined : played - last }
}

/** What a picture says of a shape that is at work: for the shape whose work is over and still shown (`shownAtWork`). */
const SHOWN_AT_WORK = { working: 1 }

/**
 * How full the beat is that every ring on the stage goes by, 0 at its foot to 1 at its top.
 *
 * While the scenario plays it goes by the watching done (`played`), so a film has it frame for frame and
 * nothing moves it at a pause. At rest it plays its beats by the wall clock from the moment the picture came
 * to rest and then stands at 1; it is under 1 for as long as it still plays, so a ring that reads less than 1
 * asks for its own next frame and the stage sleeps once the beats are over. It stands at 1 at once where less
 * motion is asked for and in a single picture, which shows every ring at its fullest.
 */
export function workBeat(): number {
  if (beatStands()) return 1
  if (useRun.getState().playing) return beatAt(playbackInternals.played())
  // The clock may have stopped by itself with no new picture: the rest begins where it is first asked about.
  restedAt ??= performance.now()
  return restBeat((performance.now() - restedAt) / 1000)
}

/**
 * True where no ring beats and each stands at its fullest: less motion is asked of the system, or a single
 * picture is being taken. The run's beat and the beat of Basic's data flow (sim/dwell.ts) read this one answer.
 */
export function beatStands(): boolean {
  return single || runInternals.reducedMotion()
}

/** For an exporter's single picture, with the stage's `stillPicture`: while it is set every ring stands at its fullest. */
export function workStill(on: boolean): void {
  single = on
}

/** True while an exporter takes a single picture (`workStill`): for what a picture alone does, whatever motion is asked for. */
export function pictureIsSingle(): boolean {
  return single
}
