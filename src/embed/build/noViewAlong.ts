/**
 * Stands in the viewer for the view that goes along with a shape in hand (src/scene/viewGoesAlong.ts). The camera
 * begins to follow with every stage, and in a still drawing nothing is ever moved: it follows nothing, quietly.
 */
import type * as App from '../../scene/viewGoesAlong'

export const viewGoesAlong: typeof App.viewGoesAlong = () => () => {}
