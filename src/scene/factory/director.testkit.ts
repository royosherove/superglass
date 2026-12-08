import { ISO_AZIMUTH, ISO_POLAR } from '../stage/constants'
import type { Lens, ShotAngle } from './director'

/**
 * What the tests of the story's camera look through: the director's own two (director.test.ts,
 * director.numbers.test.ts) and the rim's test of a story's sight (src/scene/inside/rim.test.ts). Nothing of the
 * app reads it.
 */

/** The angle a test's story is seen from: the stage's default 3D viewpoint. */
export const ANGLE: ShotAngle = { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }

/** The three ways a stage of one size draws a pose: through the 3D lens, in the 3D view's parallel projection, and in the flat view. */
export function lensesOn(viewport: Lens['viewport']): { LENS: Lens; PARALLEL: Lens; FLAT: Lens } {
  return {
    LENS: { spatial: true, projection: 'perspective', viewport },
    PARALLEL: { spatial: true, projection: 'orthographic', viewport },
    FLAT: { spatial: false, projection: 'orthographic', viewport },
  }
}

/** The lenses of the stage the director's own tests plan for. */
export const { LENS, PARALLEL, FLAT } = lensesOn({ width: 1600, height: 1000 })
