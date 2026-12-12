import { movieDrives } from '../factory/movie/driving'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../geometry/homeLoopLayout'
import type { ArchDocument, ID } from '../model/types'
import { HOME_LOOP_LOOK } from '../scene/homeLoops/drawn'
import { prefersReducedMotion } from '../scene/stage/sheets/pulse'
import { getDoc } from '../store/docStore'
import { drawsHomeLoops } from '../store/drawsHomeLoops'
import { shapesShownIn } from '../store/selectors'
import { useUI } from '../store/uiStore'

/*
 * WHETHER A LOOP WOULD TRAVEL ON THE STAGE NOW: what Play asks where nothing else would play. While it plays,
 * small arrowheads travel round each loop that the 2D view draws (../scene/homeLoops/HomeLoopsView.tsx), so a
 * drawing of loops and no connector plays too. This file asks what the scene asks, so that Play takes exactly
 * where an arrowhead would be seen.
 */

/**
 * Whether what travels is held back: the system asks for less motion. A picture or a clip that is being made is
 * not watched and a movie that drives was chosen to be played: they move as always.
 */
export const lessMotionHolds = (): boolean => prefersReducedMotion() && !useUI.getState().exporting && !movieDrives()

let kept: { doc: ArchDocument; shown: ReadonlySet<ID>; laid: ReadonlyMap<ID, LaidHomeLoop> } | null = null

const sameIds = (one: ReadonlySet<ID>, other: ReadonlySet<ID>): boolean => one === other || (one.size === other.size && [...one].every((id) => other.has(id)))

/**
 * The loops of a drawing as they lie among the shapes that are shown (../geometry/homeLoopLayout.ts). The last
 * answer is kept, so the scene and Play lay one drawing out once between them, however many loops it has.
 */
export function laidHomeLoops(doc: ArchDocument, shown: ReadonlySet<ID>): ReadonlyMap<ID, LaidHomeLoop> {
  if (!kept || kept.doc !== doc || !sameIds(kept.shown, shown)) kept = { doc, shown, laid: layoutHomeLoops(doc, { shown }) }
  return kept.laid
}

/** Why no arrowhead would travel round a loop: no loop that carries one is drawn, the 3D view draws none, or less motion is asked. */
export type NoLoopTravels = 'none' | 'view3d' | 'lessMotion'

/**
 * Why no arrowhead would travel round a loop on the stage now; null where one would. A loop counts while the 2D
 * view would draw it and it is long enough for arrowheads: a shorter one is drawn and carries none.
 */
export function whyNoLoopTravels(): NoLoopTravels | null {
  const doc = getDoc()
  const { viewMode, shownNodeIds } = useUI.getState()
  const carries = (loop: LaidHomeLoop): boolean => !loop.unseen && loop.rx >= HOME_LOOP_LOOK.leastHeadRx
  if (![...laidHomeLoops(doc, shapesShownIn(doc, shownNodeIds)).values()].some(carries)) return 'none'
  if (!drawsHomeLoops(viewMode)) return 'view3d'
  return lessMotionHolds() ? 'lessMotion' : null
}
