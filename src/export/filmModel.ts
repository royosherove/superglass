import { countAt, stateAt } from '../record/take'
import type { At, Take } from '../record/take'
import type { ModelNoted } from '../record/takeModel'
import { selectedAt } from '../record/takeSelected'
import type { FilmModelLaid } from '../scene/miniature/filmModelLaid'
import { GONE_MS, POP_MS } from '../scene/miniature/measures'
import { goSize, grownPart, popSize } from '../scene/miniature/motion'
import { createRest } from '../scene/miniature/state'
import { answers } from '../scene/miniature/when'

/**
 * The small 3D model of a film of a take: for a take and a moment, over which shape it stands, how large it is
 * while it comes and goes, how far it has turned and how far it is grown in hand. When it stood is as the take
 * noted it. A take that was made before the model was noted holds what was under the pointer and where the pointer
 * was: when a model stood in it is worked out here, by the clock of the live one (`restsOf`).
 *
 * Each answer is of the millisecond alone, by the functions that move the live model (../scene/miniature/motion.ts):
 * two films of one take show the same. It turns from the moment it is whole, at an even pace, until it begins to go.
 *
 * Pure: no store, no stage and no page.
 */

type Track = ReadonlyArray<At<ModelNoted | null>>

/**
 * A take holds the place of the pointer as shares of the stage and not how large the stage was. How far a hand
 * travelled is told as on a stage of this size, in pixels.
 */
const USUAL_STAGE = { width: 1280, height: 720 } as const

/** What happened to the pointer of a take, by its time. Of one millisecond the hand comes before what it came onto. */
function happeningsOf(take: Take): Array<{ ms: number; does: 'moves' | 'hovers' | 'breaks'; at: number }> {
  const pointer = take.pointer ?? []
  const pressed = (at: number): boolean => pointer[at]?.is?.down ?? false
  return [
    ...pointer.flatMap(({ ms, is }, at) => (is ? [{ ms, does: pressed(at) || pressed(at - 1) ? ('breaks' as const) : ('moves' as const), at }] : [])),
    ...(take.hover ?? []).map(({ ms }, at) => ({ ms, does: 'hovers' as const, at })),
    ...take.poses.map(({ ms }, at) => ({ ms, does: 'breaks' as const, at })),
    ...(take.commands ?? []).flatMap(({ ms, is }, at) => (is.byKey ? [{ ms, does: 'breaks' as const, at }] : [])),
  ].sort((a, b) => a.ms - b.ms)
}

/** Whether a model may stand over this shape `ms` after the press: the rule of the live one, asked of what the take holds. */
function mayStand(take: Take, shape: string, ms: number, cameAnew: boolean): boolean {
  const { state, look } = stateAt(take, ms)
  const { nodeIds, edgeIds } = selectedAt(take, ms)
  const nothingElse = { film: false, pointer: 'mouse', presenting: false, readers: false, exporting: false, swapping: false, gesture: false, typing: false, windowOpen: false, runPlays: false, makerBroken: false } as const
  return answers({ doc: state, viewMode: look.flat ? '2d' : '3d', flat: look.flat ? 1 : 0, tool: 'select', selected: nodeIds, alone: nodeIds.length === 1 && edgeIds.length === 0 ? nodeIds[0] : null, cameAnew, ...nothingElse }, shape)
}

/**
 * The models of a take that notes none, worked out from its pointer: one comes over a shape with a diagram inside
 * once the pointer has come to rest there, and goes `GONE_MS` after the pointer left the shape. A press, a key that
 * ran a command and a camera that moves take it away at once, and another comes when the hand has moved and rested
 * anew. No model is in hand: such a take does not say that the pointer was on one.
 */
function restsOf(take: Take): Track {
  const track: Array<At<ModelNoted | null>> = []
  const rest = createRest()
  let over: string | null = null
  let goes = Number.POSITIVE_INFINITY
  /** The last that happened: a rest that is over by then is answered then. */
  let now = 0
  /** The rest on this shape was asked about and got no model: asked again when the pointer comes onto a shape or the rest is broken. */
  let refused = false
  const away = (ms: number): void => {
    if (over !== null) track.push({ ms, is: null })
    over = null
    goes = Number.POSITIVE_INFINITY
  }
  /** What came of the pointer before `ms`, nothing more having happened. */
  const until = (ms: number): void => {
    // A rest on another shape takes longer than a model takes to go.
    if (goes < ms) away(goes)
    const came = Math.max(rest.due() ?? Number.POSITIVE_INFINITY, now)
    const shape = came < ms ? rest.on(came) : null
    if (shape === null || shape === over || refused) return
    refused = !mayStand(take, shape, came, rest.cameAnew())
    if (refused) return
    over = shape
    track.push({ ms: came, is: { shape, inHand: false } })
  }
  for (const { ms, does, at } of happeningsOf(take)) {
    until(ms)
    now = ms
    if (does === 'moves') {
      const place = take.pointer?.[at].is
      if (place) rest.moves(place.x * USUAL_STAGE.width, place.y * USUAL_STAGE.height, ms)
    } else if (does === 'hovers') {
      const shape = take.hover?.[at].is.nodeId ?? null
      rest.hovers(shape, ms)
      refused = false
      if (over !== null) goes = shape === over ? Number.POSITIVE_INFINITY : Math.min(goes, ms + GONE_MS)
    } else {
      rest.breaks()
      refused = false
      away(ms)
    }
  }
  until(Number.POSITIVE_INFINITY)
  return track
}

/** The models of each take that notes none, worked out once: a film asks at each of its pictures. */
const found = new WeakMap<Take, Track>()

function modelsOf(take: Take): Track {
  if (take.model) return take.model
  const track = found.get(take) ?? restsOf(take)
  found.set(take, track)
  return track
}

/** The model that is drawn `ms` after the press on Record, one that shrinks away too; null where none is. */
export function modelAt(take: Take, ms: number): FilmModelLaid | null {
  const track = modelsOf(take)
  const last = countAt(track, ms) - 1
  if (last < 0) return null
  const goes = track[last].is === null
  const end = goes ? last - 1 : last
  const shape = track[end]?.is?.shape
  if (shape === undefined) return null
  const left = goes ? goSize(ms - track[last].ms, false) : 1
  if (left === null) return null
  let first = end
  while (track[first - 1]?.is?.shape === shape) first--
  const came = track[first].ms

  // The hand took it and let it go: each time it moves on from as far as it was grown by then.
  let growth = { from: 0, to: 0, since: came }
  for (const entry of track.slice(first, last + 1)) {
    const to = entry.is?.inHand ? 1 : 0
    if (to !== growth.to) growth = { from: grownPart(growth.from, growth.to, entry.ms - growth.since, false), to, since: entry.ms }
  }
  return {
    shape,
    came,
    ms,
    size: (popSize(ms - came, false) ?? 1) * left,
    turned: Math.max(0, (goes ? track[last].ms : ms) - came - POP_MS),
    grown: grownPart(growth.from, growth.to, ms - growth.since, false),
    inHand: !goes && growth.to === 1,
    goes,
    selected: selectedAt(take, ms).nodeIds.includes(shape),
  }
}
