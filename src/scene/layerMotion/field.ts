import { clamp } from '../../model/geometry'
import type { Vec2 } from '../../model/types'
import { easeInOut } from '../../remote/glide'
import { easeOut } from '../liveChanges'

/**
 * The look of a layer that forms like a force field, as ONE course: read forwards by
 * a sheet that forms and backwards by one that leaves (./motion.ts keeps where on it each sheet is; the sheet
 * draws it, scene/stage/sheets/LayerSheet.tsx). Pure: no clock and no length, `t` is the share of the course.
 *
 * A small bright rectangle stands over the place the field opens from; its rim, drawn wide, sweeps outward to
 * the sheet's edge, and a second, fainter rim runs after it; the surface comes up behind them and beats twice;
 * then the rim narrows to the border the sheet has at rest.
 */
export const FIELD = {
  /** The share of the sheet's size the field has as it begins. */
  from: 0.06,
  /** The share of the course by which the rim stands on the sheet's edge. */
  open: 0.7,
  /** The share of the course by which the field shows at full strength. */
  whole: 0.35,
  /** Until which share of the course the rim keeps its full width; from there it narrows to the border of rest. */
  rimHolds: 0.5,
  /** How much wider than at rest the rim's lines are drawn at their widest: by this, times their own width, more. */
  rim: 1.5,
  /** How high the second beat of the surface is, against the first. */
  secondBeat: 1 / 3,
  /** How far out the rim stands when the sheet's name tab begins to come in. */
  tabFrom: 0.7,
  /** A second, fainter rim follows the first as a ripple follows a wave: this share of the course behind it, at this much of its strength. */
  echoLag: 0.16,
  echoStrength: 0.55,
} as const

export interface FieldLook {
  /** The share of the sheet's size the field has: from `FIELD.from` to 1. */
  reach: number
  /** How much of the field shows: 0 nothing, 1 all of it. */
  strength: number
  /** How much of its swell the rim has: 1 at its widest, 0 the border of rest. */
  rim: number
  /** The beat of the surface: 0 still, 1 the top of the first beat. */
  beat: number
  /** How far out the second rim stands, against the first: below 1 while it follows, 1 where the two are one. */
  echo: number
}

/** One beat: 0 at both ends and level there, 1 in the middle. */
function hump(x: number): number {
  const h = 4 * x * (1 - x)
  return h * h
}

/** How far out the rim stands at this share of the course, and before its beginning: it gathers over the place it opens from, then sweeps. */
function reachAt(t: number): number {
  const out = easeInOut(t / FIELD.open)
  return FIELD.from * (1 - out) + out
}

/** The look at the share `t` of the course: nothing at 0, and at 1 the sheet at rest. */
export function fieldAt(t: number): FieldLook {
  const u = clamp(t, 0, 1)
  const half = u * 2
  return {
    reach: reachAt(u),
    strength: easeOut(u / FIELD.whole),
    rim: 1 - easeInOut((u - FIELD.rimHolds) / (1 - FIELD.rimHolds)),
    beat: hump(half % 1) * (half < 1 ? 1 : FIELD.secondBeat),
    echo: reachAt(u - FIELD.echoLag) / reachAt(u),
  }
}

/**
 * The same look for a field that forms IN PLACE, out of an outline that stood at the sheet's size (the dashed
 * outline of a layer to be, scene/layerCarry): it has that size and shows whole all the way, so the rim lights
 * where the outline stood and narrows, the surface beats, and no second rim runs after the first.
 */
export function inPlace(look: FieldLook): FieldLook {
  return { ...look, reach: 1, strength: 1, echo: 1 }
}

/** A group of the scene, as far as a field places it. */
interface Placed {
  scale: { set(x: number, y: number, z: number): unknown }
  position: { set(x: number, y: number, z: number): unknown }
}

/**
 * Stands a group at this height and, while a field shows, at the field's reach of its size about the place the
 * field opens from: that place stays where it is, as the stage's content does when it is scaled about a point
 * (scene/StageContent.tsx). With no field the group is whole and where its parts say.
 */
export function standAbout(group: Placed, field: { origin: Vec2; reach: number } | null, height: number): void {
  const reach = field ? field.reach : 1
  group.scale.set(reach, 1, reach)
  group.position.set(field ? field.origin.x * (1 - reach) : 0, height, field ? field.origin.z * (1 - reach) : 0)
}
