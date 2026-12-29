import type { ID } from '../model/types'
import type { LayerStrength, StrengthsNow } from '../scene/layerDive'
import { easedStrength } from '../scene/layerEase'
import { countAt, TAKE_GAP_MS, TAKE_POINTER_MOST } from './take'
import type { At, Take } from './take'

/**
 * How strong each layer was drawn while a take was made (the track `strengths` of ./take.ts, which the recorder
 * notes): a zoom fades the layers that it goes through, and a layer can stay out of sight until the view has come
 * near enough. An entry holds each layer that was not simply whole, with where its two strengths were easing to: the
 * stage eases by one rule (../scene/layerEase.ts), so one entry says a whole easing. Pure.
 *
 * WHEN AN ENTRY IS MADE: where the stage differs from what the entries say by more than `SLACK`, or has come to rest
 * at other numbers, and a whole gap of the pace of a take has passed.
 */

/** At the most this many entries are in one take: as many as the track of the pointer may hold. */
export const TAKE_STRENGTHS_MOST = TAKE_POINTER_MOST
/** At the most this many layers are named in all the entries of one take: four in each picture of the longest take. */
export const TAKE_STRENGTH_LAYERS_MOST = 4 * TAKE_POINTER_MOST

/** By so much a strength may differ from what the entries say before another entry is made. */
const SLACK = 0.02
/** A strength is kept to this many steps. */
const STEPS = 1000

const stepOf = (value: number): number => Math.round(value * STEPS) / STEPS
const noted = ({ layer, fade, fadeTo, shown, shownTo }: LayerStrength): LayerStrength => ({ layer, fade: stepOf(fade), fadeTo: stepOf(fadeTo), shown: stepOf(shown), shownTo: stepOf(shownTo) })

/** An entry as it stands `ms` after its time. */
const after = (layers: readonly LayerStrength[], ms: number): LayerStrength[] =>
  layers.map((one) => ({ ...one, fade: easedStrength(one.fade, one.fadeTo, ms / 1000), shown: easedStrength(one.shown, one.shownTo, ms / 1000) }))

/**
 * How strong the layers were `ms` after the press, with none named that was whole; null for a take that does not say
 * it. It is worked out from the entry alone, so a moment that is pulled to is the same as one that is played to.
 */
export function strengthsAt(take: Take, ms: number): readonly LayerStrength[] | null {
  const track = take.strengths
  if (!track || track.length === 0) return null
  const count = countAt(track, ms)
  return count === 0 ? [] : after(track[count - 1].is, ms - track[count - 1].ms)
}

const WHOLE = { fade: 1, fadeTo: 1, shown: 1, shownTo: 1 }

/** Whether two lists of layers differ in one of these numbers by more than `slack`. A layer that one of them does not name is whole there. */
function differ(a: readonly LayerStrength[], b: readonly LayerStrength[], numbers: ReadonlyArray<keyof typeof WHOLE>, slack: number): boolean {
  const [these, those] = [a, b].map((all) => new Map<ID, typeof WHOLE>(all.map((one) => [one.layer, one])))
  return [...new Set([...these.keys(), ...those.keys()])].some((layer) => numbers.some((number) => Math.abs((these.get(layer) ?? WHOLE)[number] - (those.get(layer) ?? WHOLE)[number]) > slack))
}

/** The track of one take while it is made. */
export interface StrengthsNoted {
  /** In the order of their time, in whole milliseconds; empty where the take met a bound: its last entry would stand to the end of the take. */
  track: () => ReadonlyArray<At<readonly LayerStrength[]>>
  /**
   * The recorder looked `ms` after the press, and the layers stood so since `now.at`, in milliseconds of the take.
   * Null: a drawing came to the stage and was not drawn yet; how its layers stand is noted from here on once it is.
   * `last`, the look at Stop, is noted however short the gap.
   */
  looked: (ms: number, now: StrengthsNow | null, last: boolean) => void
}

/** Begins the track. How the layers stand at the press is its first entry, at nought, where every one is whole too. */
export function noteStrengths(): StrengthsNoted {
  const track: Array<At<readonly LayerStrength[]>> = []
  let named = 0
  let full = false
  let cameAt: number | null = 0
  /** When the last entry was made: the track holds whole milliseconds, and its pace is held by the clock. */
  let notedAt = 0
  return {
    track: () => (full ? [] : track),
    looked(ms, now, last) {
      if (full) return
      if (!now) return void (cameAt ??= ms)
      const layers = now.strengths.map(noted)
      const before = track.at(-1)
      const at = cameAt ?? Math.min(ms, Math.max(now.at, notedAt))
      if (before) {
        if (cameAt === null && !last && at - notedAt < TAKE_GAP_MS) return
        const rests = layers.every((one) => one.fade === one.fadeTo && one.shown === one.shownTo)
        const says = differ(layers, after(before.is, at - before.ms), ['fade', 'shown'], SLACK) || (rests && differ(layers, before.is, ['fadeTo', 'shownTo'], 0))
        if (!says) return void (cameAt = null)
      }
      cameAt = null
      named += layers.length
      full = track.length >= TAKE_STRENGTHS_MOST || named > TAKE_STRENGTH_LAYERS_MOST
      if (!full) track.push({ ms: Math.floor(at), is: layers })
      notedAt = at
    },
  }
}
