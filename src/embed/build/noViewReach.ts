/**
 * Stands in the viewer for the reach of a person and of an agent into the view (src/remote/viewReach.ts). The
 * stage of the app calls it from the menu of the layers, from a command and from a drag of a layer's name; a
 * still drawing has none of them and shows the layers that its block shows: every function here says so where
 * it is called. A value that no file on the road of the viewer takes stands empty, and a row holds that none
 * is taken.
 */
import type * as App from '../../remote/viewReach'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('move the view or put a layer aside for a person or an agent')

export const zoomView: typeof App.zoomView = cannot
export const panView: typeof App.panView = cannot
export const stepsBegin: typeof App.stepsBegin = cannot
export const orbitView: typeof App.orbitView = cannot
export const shapesNotAside: typeof App.shapesNotAside = cannot
export const shapesOfArea: typeof App.shapesOfArea = cannot
export const layersOnStage: typeof App.layersOnStage = cannot
export const setLayersAside: typeof App.setLayersAside = cannot
export const layCut: typeof App.layCut = cannot
export const hiddenByPersonNamed: typeof App.hiddenByPersonNamed = cannot
export const hideLayersAsPerson: typeof App.hideLayersAsPerson = cannot
export const bringLayerBack: typeof App.bringLayerBack = cannot
export const bringLayersBack: typeof App.bringLayersBack = cannot
export const viewpointOf: typeof App.viewpointOf = cannot
export const viewSeen: typeof App.viewSeen = cannot
export const keepWindow: typeof App.keepWindow = cannot
export const letWindowGo: typeof App.letWindowGo = cannot
export const withWindowKept: typeof App.withWindowKept = cannot
export const viewSettled: typeof App.viewSettled = cannot
export const MOVE_BEGINS_MS = 0
export const viewMayMove: typeof App.viewMayMove = cannot
export const onViewRest: typeof App.onViewRest = cannot
