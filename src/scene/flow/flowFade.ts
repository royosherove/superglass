import { GHOST_OPACITY } from '../layerDive'

/**
 * How the data flow is drawn on a layer, as plain numbers (docs/ARCHITECTURE.md §4.2 and §4.9).
 *
 * What is right for a packet, layer state by layer state:
 * - solid and in focus: drawn in full;
 * - a ghost under a diving camera: a ghost too, smaller and see-through but plainly there, so the audience
 *   still sees data moving on the layer the camera went through;
 * - not revealed yet, or out of focus: not drawn at all. A dot at a fifth of its strength is a smudge, not
 *   information; the flow bar says how many packets are out of view instead (`sim/bar/readout.ts`);
 * - hidden: there is no flow on it to begin with (`sim/topology.ts`).
 * A packet between two layers takes its look from where it is on the way (`packetBuffers.ts`).
 * `layerFade.ts` reads the live state of the layers and feeds it to this.
 */

/** How to draw a piece of the flow (a packet, the counter of a shape). */
export interface FlowFade {
  /** Opacity, 0..1: 1 in full, less on a layer that is fading or out of focus, 0 when it is not drawn. */
  strength: number
  /** Size, 0..1: below 1 on a layer that is turning into a ghost. */
  scale: number
}

/** How the packets of a connector are drawn at each of its two ends; in between they blend from one to the other. */
export interface ConnectorFade {
  /** Where the connector starts: on the layer of its source shape. */
  from: FlowFade
  /** Where it ends: on the layer of its target shape. */
  to: FlowFade
}

export function createConnectorFade(): ConnectorFade {
  return { from: { strength: 1, scale: 1 }, to: { strength: 1, scale: 1 } }
}

/** Strength of a counter on a layer that is out of focus, matching how the rest of such a layer is drawn. */
export const OUT_OF_FOCUS_STRENGTH = 0.22
/**
 * Opacity of a packet on a layer that is fully a ghost. Well above the 10% of the layer's shapes: those are
 * large and keep their outline at any opacity, while a packet is a few pixels across and has to be found.
 */
export const GHOST_STRENGTH = 0.34
/** Size of a packet on a layer that is fully a ghost. */
export const GHOST_SCALE = 0.8
/** A packet fainter than this is not worth a sphere: it counts as not drawn. */
export const FAINTEST = 0.02

function unit(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x
}

/**
 * How far a layer has been revealed (1 shown … 0 not there), from its presence and the opacity of its content.
 * `scene/layerDive.ts` publishes the two combined: presence = solid × revealed and
 * opacity = (ghost + (1 − ghost) × solid) × revealed, which leaves revealed = (opacity − (1 − ghost) × presence) / ghost.
 */
export function revealedAmount(presence: number, opacity: number): number {
  return settled(unit((opacity - (1 - GHOST_OPACITY) * presence) / GHOST_OPACITY))
}

/** Takes the rounding out of a fraction worked out from others: all but 0 is 0, all but 1 is 1. */
function settled(x: number): number {
  return x < 1e-6 ? 0 : x > 1 - 1e-6 ? 1 : x
}

/**
 * How to draw the packets on a layer, from whether it is out of focus, its presence (1 solid … 0 ghost or
 * not revealed) and the opacity content has at that presence. Writes into `out`; a strength of 0 means: not drawn.
 */
export function packetFade(outOfFocus: boolean, presence: number, opacity: number, out: FlowFade): void {
  const revealed = revealedAmount(presence, opacity)
  if (outOfFocus || revealed === 0) {
    out.strength = 0
    out.scale = 0
    return
  }
  const ghost = 1 - settled(unit(presence / revealed))
  // Written so that a solid, revealed layer gives exactly 1: only then is a packet drawn as an ordinary solid.
  out.strength = (1 - (1 - GHOST_STRENGTH) * ghost) * revealed
  out.scale = 1 - (1 - GHOST_SCALE) * ghost
}

/**
 * How to draw a shape's counter: it is see-through where a packet is solid, so it simply follows its layer,
 * faint when the layer is out of focus and fading with it under a diving camera. Writes into `out`.
 */
export function counterFade(outOfFocus: boolean, opacity: number, out: FlowFade): void {
  out.strength = (outOfFocus ? OUT_OF_FOCUS_STRENGTH : 1) * unit(opacity)
  out.scale = 1
}
