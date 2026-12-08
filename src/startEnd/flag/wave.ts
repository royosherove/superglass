import type { Motion } from './choice'

/**
 * How a start or an end flag moves: which of its four painted pictures it shows at a moment. A flag is never
 * drawn at every frame of the browser: it steps, a picture every `STEP_MS`, and only while there is a reason:
 * it newly stands (a flutter of `FLUTTER_MS`), the stage stirs anyway (the view moves, a run plays), or the
 * person chose "Keeps waving". At every other moment it shows picture one and the clock is not read, so the
 * stage rests.
 */

/** How many pictures of the cloth are painted. */
export const FRAMES = 4
/** How long a flag shows one picture while it waves. */
export const STEP_MS = 160
/** How long a flag flutters from the moment it newly stands. */
export const FLUTTER_MS = 2000

/** The picture a flag stands on at rest. */
export const STILL_FRAME = 0

/** A flag's own place in the wave, from its shape's id: neighbours do not wave as one. */
export function phaseOf(id: string): number {
  let sum = 0
  for (let i = 0; i < id.length; i++) sum = (sum * 31 + id.charCodeAt(i)) >>> 0
  return sum % FRAMES
}

/**
 * The motion in use: the person's choice, unless the system asks for less motion or a picture or a film is
 * being made: then every flag stands still.
 */
export function motionInUse(chosen: Motion, lessAsked: boolean, pictured: boolean): Motion {
  return lessAsked || pictured ? 'still' : chosen
}

/**
 * Whether a flag waves at a moment. `since`: when it newly stood, by the same clock as `now` (null: it stood
 * before). `stirring`: the stage is drawn anyway (the view moves, a run plays, Basic's data flow runs).
 */
export function waves(now: number, motion: Motion, since: number | null, stirring: boolean): boolean {
  if (motion === 'still') return false
  if (motion === 'always') return true
  return stirring || (since !== null && now - since < FLUTTER_MS)
}

/** The picture a flag shows at a moment, 0 to `FRAMES` - 1: picture one unless it waves. */
export function frameAt(now: number, phase: number, motion: Motion, since: number | null, stirring: boolean): number {
  if (!waves(now, motion, since, stirring)) return STILL_FRAME
  return (Math.floor(now / STEP_MS) + phase) % FRAMES
}

/** How long until the wave's next step, in milliseconds: what a flag that waves by itself waits before it asks for one drawing. */
export function untilNextStep(now: number): number {
  return STEP_MS - (now % STEP_MS)
}

/**
 * How far down the cloth hangs at a point along it, as a share of the wave's reach (-1 up to 1 down), in a
 * picture: nothing at the pole, most at the free edge, one whole wave along the cloth, a quarter of a turn
 * further in each picture. So the free edge travels the wave's whole reach between pictures two and four, and
 * the outline differs in all four.
 */
export function clothHangs(along: number, frame: number): number {
  return along * Math.sin(2 * Math.PI * along - (frame * Math.PI) / 2)
}

/** The wave's reach either way, as a share of a cloth's height: the free edge travels twice this, a quarter of the height. */
export const WAVE_REACH = 1 / 8
