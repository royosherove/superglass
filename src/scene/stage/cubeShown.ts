import { movieDrives } from '../../factory/movie/driving'
import type { UIState } from '../../store/uiStore'

/** A movie plays with the interface hidden: the page is the film then, to the picture, and what no picture shows is off the stage. */
export function pageIsFilm(ui: Pick<UIState, 'showUI'>): boolean {
  return movieDrives() && !ui.showUI
}

/**
 * Whether the view cube is on the stage: in the 3D view, and never in a picture. Not while one is made, and
 * not while someone presents, whose stage shows frame for frame what an exported video shows (the AI factory
 * specification, 2.8 and 9.2). Basic never presents and keeps its cube. Nor while a movie
 * plays with the interface hidden: the page is the film then, to the picture.
 */
export function cubeShown(ui: Pick<UIState, 'viewMode' | 'exporting' | 'presenting' | 'showUI'>): boolean {
  return ui.viewMode === '3d' && !ui.exporting && !ui.presenting && !pageIsFilm(ui)
}
