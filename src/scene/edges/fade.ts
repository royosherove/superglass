import {
  AlwaysStencilFunc,
  ConstantAlphaFactor,
  CustomBlending,
  KeepStencilOp,
  NormalBlending,
  NotEqualStencilFunc,
  OneMinusConstantAlphaFactor,
  OneMinusSrcAlphaFactor,
  ReplaceStencilOp,
  SrcAlphaFactor,
} from 'three'
import type { Material } from 'three'
import { edgePresence } from './rules'
import type { EdgeLayers } from './rules'

/**
 * Fading a connector: dimmed when it is out of focus, a ghost while the camera dives through its layer, and
 * not there at all while one of its layers is waiting to be revealed (docs/ARCHITECTURE.md §4.9). In a run of
 * the AI factory interface it also steps back while something else is lit (see run.ts).
 *
 * A faded connector is truly see-through, so it never hides what is behind it (a ghost layer's connectors
 * cross in front of the layer the camera is diving to). Its own colour and the opacity chosen in its style
 * are still mixed into the colour (see look.ts); only these passing states are blended.
 */

/** At or above this a connector is drawn solid, exactly as it is when nothing fades it. */
const SOLID = 0.999

/** At or below this nothing of a connector would show: less than one step of an 8-bit colour. */
const GONE = 0.004

/** What fades a connector: its two layers (for the dive, read every frame) and how dimmed it is (focus). */
export interface EdgeFade {
  layers: EdgeLayers
  /** 1, or the opacity of a connector that is out of focus. */
  opacity: number
  /**
   * For a connector that was just removed and is on its way out (§4.15): what is left of it, 1 … 0, read
   * every frame like the dive.
   */
  presence?: () => number
  /**
   * In a run of the AI factory interface: how far the connector is stepped back because something else is
   * lit, 1 (as usual) … 0.25 (docs/design/ai-factory-core.md 5.2), read every frame like the dive. Absent,
   * the connector is drawn as usual: Basic, and a part that is the mark of a selection.
   */
  emphasis?: () => number
  /**
   * True for a connector whose style draws it under its full strength. That is mixed into its colour (look.ts)
   * and fades nothing here: it says that the connector is never laid down once (`laysOnce`).
   */
  faintByStyle?: boolean
}

/** What is left of a connector whatever is lit, 1 … 0: out of focus, the dive, on its way out. */
function standing(fade: EdgeFade): number {
  return fade.opacity * edgePresence(fade.layers) * (fade.presence ? fade.presence() : 1)
}

/** The opacity a connector is drawn at right now, 0..1. */
export function fadeNow(fade: EdgeFade): number {
  const lit = fade.emphasis ? fade.emphasis() : 1
  // `!(x > 0)` also catches a presence that is not a number: nothing is drawn rather than something wrong.
  const alpha = standing(fade) * lit
  return alpha > 0 ? Math.min(1, alpha) : 0
}

/**
 * True while the connector is stepped back because something else is lit (a run, a view's spotlight, a lens):
 * never in Basic, and never for a part that is the mark of a selection or of the pointer.
 */
export function steppedBack(fade: EdgeFade): boolean {
  return fade.emphasis !== undefined && fade.emphasis() < 1
}

/**
 * True while a stepped-back connector is laid down once (`layOnce`): stepping back is all that makes it faint.
 *
 * Where connectors that are laid once share a stretch, one of them draws it. A fainter one would draw it as
 * faint as itself, and the others would seem to begin in the air. So a connector that is fainter than stepping
 * back makes it is blended by itself, as every see-through line is: one whose style draws it under its full
 * strength, one that is out of focus, a ghost of the dive, an end in flight and a connector on its way out.
 */
export function laysOnce(fade: EdgeFade): boolean {
  return steppedBack(fade) && !fade.faintByStyle && !(standing(fade) < SOLID)
}

/**
 * Depth bias of the line and the arrowheads of a connector that has stepped back: behind those of every
 * connector that has not (theirs begin at twice this), and still in front of what lies level with it.
 *
 * A see-through line is drawn after the solid ones and over them. Where a stepped-back connector shares a
 * trunk or an end with one that is lit, it would lay a quarter of its own colour over the lit one, and two of
 * them nearly half: nobody saw that while both were in the ink of the background, but a connector in the
 * colour of its lens came out paler on the trunk it shares than on the rest of its way, and a blue one
 * halfway to the pale blue of another group. Behind the lit one, the stepped-back one is simply not drawn
 * where the two coincide.
 */
export const STEPPED_BACK_BIAS = -1

/**
 * What the line or an arrowhead of a stepped-back connector leaves in the stencil where it has drawn: a bit of its
 * own, the only one that it reads and writes. The other seven are the names by the pen's (nodes/penText.tsx): a
 * name that lies over a shared stretch takes no mark away, and the stretch stays drawn once.
 */
export const LAID_DOWN = 1

/** The mask of a material that says none: every bit of the stencil. */
const EVERY_BIT = 0xff

/**
 * Lays the line or an arrowhead of a stepped-back connector down once (`once`), or draws it as ever.
 *
 * Every see-through line is blended by itself, so stepped-back connectors that share a trunk add up there: two
 * at a quarter read 44%, three 58%, and the six that leave one side of a shape together three quarters and
 * more: the strongest line on a stage where everything but what is lit is meant to be at a quarter
 * (docs/design/ai-factory-core.md 5.3). So a part that has stepped back marks the stencil where it draws and
 * draws nothing where another has: a shared trunk, a crossing and two arrowheads at one point are a quarter,
 * as each connector is by itself, over whatever lies behind them. The names by the pen mark other bits and read none of these.
 * Which of them draws a stretch they share is said by the turn they take (`laidOrder`).
 *
 * It takes a stencil buffer behind the picture. Where there is none the test always passes and nothing is
 * marked, so the picture is exactly what it is without this. Never in Basic: nothing steps back there.
 */
export function layOnce(material: Material, once: boolean): void {
  if (material.stencilWrite === once) return
  material.stencilWrite = once
  material.stencilFunc = once ? NotEqualStencilFunc : AlwaysStencilFunc
  material.stencilRef = once ? LAID_DOWN : 0
  material.stencilZPass = once ? ReplaceStencilOp : KeepStencilOp
  material.stencilFuncMask = once ? LAID_DOWN : EVERY_BIT
  material.stencilWriteMask = once ? LAID_DOWN : EVERY_BIT
}

/**
 * True when a connector at this opacity must not be drawn at all: a layer that has not been revealed yet
 * leaves no trace. Drawing it "at nothing" would not do: an arrowhead holds the depth buffer while it is
 * see-through, and an invisible one would still cut its shape out of whatever is drawn after it.
 */
export function fadedOut(alpha: number): boolean {
  return !(alpha > GONE)
}

/**
 * See-through parts are drawn after the rest of the scene's see-through content, in this order: the halo of a
 * glow (glow.ts), which lies under everything of every connector; arrowheads (which hold the depth buffer, so
 * the line running into a head is not drawn a second time under it), the line, then the label's plate and its
 * text.
 */
export const FADED_ORDER = { halo: 9, head: 10, line: 11, plate: 12, text: 13 } as const

/**
 * The turn of a see-through line or arrowhead among those of its kind (`kind` is its number in `FADED_ORDER`).
 *
 * One that is blended by itself has the number of its kind. Those that are laid down once (`layOnce`) come
 * after it and before the next kind, the nearest depth bias first: the first to draw a stretch that several
 * share is the only one that draws it, so the stretch belongs to the connector that lies on top when nothing
 * is stepped back, in its colour. One that is blended by itself is under them all: over it a stretch is still
 * as strong as the line that is laid there. Two of one depth bias take the turns the renderer gives them.
 */
export function laidOrder(kind: number, depthBias: number, once: boolean): number {
  return once ? kind + 1 / (2 + Math.max(0, -depthBias)) : kind
}

const FADED = 'arch3dEdgeFaded'

/**
 * Makes a material see-through by `alpha`, or solid again at 1. Returns true while it is see-through.
 *
 * The blend factor is a constant of the draw rather than the alpha the shader writes. That keeps the fat
 * line's alpha free for what it is used for (soft edges through the multisampled canvas), and it needs no
 * recompile of any material: this runs every frame of a fade.
 *
 * `holdDepth` keeps the material writing depth while it is see-through, for a part that must mask another.
 */
export function fadeMaterial(material: Material, alpha: number, holdDepth = false): boolean {
  if (!(alpha < SOLID)) {
    if (material.userData[FADED]) {
      material.userData[FADED] = false
      material.transparent = false
      material.blending = NormalBlending
      material.blendSrc = SrcAlphaFactor
      material.blendDst = OneMinusSrcAlphaFactor
      material.depthWrite = true
    }
    return false
  }
  material.userData[FADED] = true
  material.transparent = true
  material.blending = CustomBlending
  material.blendSrc = ConstantAlphaFactor
  material.blendDst = OneMinusConstantAlphaFactor
  material.blendAlpha = Math.max(0, alpha)
  material.depthWrite = holdDepth
  return true
}

const RAMPED = 'arch3dEdgeRamped'

/**
 * Fades a line that fades along its length (lineMaterial.ts, correction 7) by `alpha`: there and, with null,
 * back. Returns true while the line is blended this way.
 *
 * Such a line is see-through whatever `alpha` is, and its fade is in the alpha its shader writes: so it is
 * blended by that alpha, where `fadeMaterial` blends by a constant of the draw, and the one number of the
 * whole draw goes into the material's own opacity, which that shader multiplies in. With null the line fades
 * along its length no more: the material is whole again, for `fadeMaterial` to say the rest.
 */
export function fadeRamp(material: Material, alpha: number | null): boolean {
  if (alpha === null) {
    if (material.userData[RAMPED]) {
      material.userData[RAMPED] = false
      material.transparent = false
      material.depthWrite = true
      material.opacity = 1
    }
    return false
  }
  material.userData[RAMPED] = true
  material.transparent = true
  material.blending = NormalBlending
  material.depthWrite = false
  material.opacity = Math.max(0, alpha)
  return true
}
