/**
 * Lanes (pure: the model, the geometry and the ranking of src/api/layout.ts; never the window). `planLanes`
 * plans, `applyLanes` carries out, `putBack` is the way back, `lanesOf` reads whether a drawing stands in
 * lanes. Here: what the page and the stage read.
 */
export { applyLanes, keepFirst, placesOf, putBack, standsAsPut } from './apply'
export type { Places } from './apply'
export { planLanes } from './plan'
export type { Lane, LaneOf, LanesRefusal } from './plan'
export { lanesOf } from './stand'
export type { Standing } from './stand'
