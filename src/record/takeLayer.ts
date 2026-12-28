import type { ID } from '../model/types'
import { countAt, TAKE_GAP_MS, TAKE_POINTER_MOST } from './take'
import type { At, Take } from './take'

/**
 * The layer in hand of a take: the id of the layer that new shapes went on, at the press and at each change
 * (the track `layer` of ./take.ts, which the recorder notes). A film of the take reads it; a replay on the
 * canvas does not, since the layer in hand there is the person's own. The track holds the layer at the press
 * even where it never changes: a take without the track was made before it was noted, and nobody knows which
 * layer was in hand in it. Pure.
 */

/** At the most this many entries of the layer in hand are in one take: as many as the track of the pointer may hold. */
export const TAKE_LAYER_MOST = TAKE_POINTER_MOST

/**
 * The layer that was in hand `ms` after the press: between two entries the earlier one, after the last one the
 * last, and none before the first or in a take that holds no track. `looked` is told of every entry that is read.
 */
export function layerAt(take: Take, ms: number, looked?: () => void): ID | null {
  const track = take.layer ?? []
  const count = countAt(track, ms, looked)
  return count === 0 ? null : track[count - 1].is
}

/** The track of one take while it is made. */
export interface LayerNoted {
  /** In the order of their time, in whole milliseconds. */
  readonly track: ReadonlyArray<At<ID>>
  /**
   * The recorder looked `ms` after the press and this layer was in hand. It is noted where it differs from the
   * last that was noted and a whole gap of the pace of a take has passed; `last`, the look at Stop, is noted
   * however short the gap.
   */
  looked: (ms: number, layer: ID, last: boolean) => void
}

/** Begins the track: the layer in hand at the press is its first entry, at nought. */
export function noteLayer(atPress: ID): LayerNoted {
  const track: Array<At<ID>> = []
  let noted: ID = ''
  let notedAt = -TAKE_GAP_MS
  const looked = (ms: number, layer: ID, last: boolean): void => {
    // The store says that no layer is in hand by an empty id.
    if (layer === '' || layer === noted || track.length >= TAKE_LAYER_MOST) return
    if (!last && ms - notedAt < TAKE_GAP_MS) return
    track.push({ ms: Math.floor(ms), is: layer })
    noted = layer
    notedAt = ms
  }
  looked(0, atPress, false)
  return { track, looked }
}
