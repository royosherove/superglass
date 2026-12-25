import { movieDrives } from '../../factory/movie/driving'
import { canvasToolsFilmed } from '../../store/canvasToolsHidden'
import type { UIState } from '../../store/uiStore'
import { handedToTheStage, stageIsAReaders } from '../readersStage'

/** A movie plays with the interface hidden: the page is the film then, to the picture, and what no picture shows is off the stage. */
export function pageIsFilm(ui: Pick<UIState, 'showUI'>): boolean {
  return movieDrives() && !ui.showUI
}

/**
 * Whether the view cube is on the stage: in the 3D view, and never in a picture. Not while one is made, and
 * not while someone presents, whose stage shows frame for frame what an exported video shows (the AI factory
 * specification, 2.8 and 9.2). Basic never presents and keeps its cube. Nor while a movie
 * plays with the interface hidden: the page is the film then, to the picture. The stage of a reader of an
 * embedded diagram presents for as long as it stands, and its reader turns the view: it has the cube.
 */
export function cubeShown(ui: Pick<UIState, 'viewMode' | 'exporting' | 'presenting' | 'showUI'>): boolean {
  return ui.viewMode === '3d' && !ui.exporting && (!ui.presenting || stageIsAReaders()) && !pageIsFilm(ui)
}

/**
 * Whether the view cube is drawn now: at work where it is on the stage (`cubeShown`); in the film of a recording
 * that asked to show the tools of the canvas, in every picture of the 3D view; in no other capture. The cube
 * itself asks this. Whoever keeps room for the cube asks `cubeShown`, so a film moves no fit and no card.
 */
export function cubeDrawn(ui: Pick<UIState, 'viewMode' | 'exporting' | 'filmShowsTools' | 'presenting' | 'showUI'>): boolean {
  return canvasToolsFilmed(ui) ? ui.viewMode === '3d' : cubeShown(ui)
}

/**
 * A film has the shape of the stage where the height of the stage, at the scale of the film's width, is within
 * this many pixels of the film's height: a recording is saved with even sides, which takes a pixel off either.
 */
const SAME_SHAPE_WITHIN = 2

/** Whether a film of this size has the shape of this stage. */
export function filmHasShapeOfStage(stage: { width: number; height: number }, film: { width: number; height: number }): boolean {
  if (!(stage.width > 0 && stage.height > 0 && film.width > 0 && film.height > 0)) return false
  return Math.abs((stage.height * film.width) / stage.width - film.height) < SAME_SHAPE_WITHIN
}

/** The pass that draws the cube as the helper lays it: not squeezed. */
const AS_LAID = { x: 1, y: 1 }

/**
 * How the pass that draws the cube is squeezed for a film of this size, in normalised device coordinates. The
 * pass spans the stage as it stands on the screen, and a film of another shape holds all of the stage in its
 * middle, as a capture lays the camera of the stage: squeezed so, the pass spans that box of the stage and not
 * the film, and the cube stands in the corner of the stage inside the film, as large beside the drawing as on
 * the screen, and is not stretched. A film of the shape of the stage, and one of no size, is not squeezed.
 */
export function cubePassInFilm(stage: { width: number; height: number }, film: { width: number; height: number }): { x: number; y: number } {
  if (filmHasShapeOfStage(stage, film) || !(stage.width > 0 && stage.height > 0 && film.width > 0 && film.height > 0)) return AS_LAID
  const [stageAspect, filmAspect] = [stage.width / stage.height, film.width / film.height]
  return filmAspect >= stageAspect ? { x: stageAspect / filmAspect, y: 1 } : { x: 1, y: filmAspect / stageAspect }
}

/** The middle of the cube stands this far in from the top and from the right edge of the stage, in pixels. */
export const CUBE_MARGIN = 68

/**
 * How far in from the right edge of the stage and down from its top the cube reaches at the most, in pixels: it
 * is drawn 60 px across (ViewCube.tsx), so turned onto a corner it reaches half its longest diagonal from its
 * middle, 52 px. What stands in that corner of the stage in the 3D view stands under this.
 */
export const CUBE_CORNER = CUBE_MARGIN + 52

/** Where the cube stands on a stage. */
export interface CubeStands {
  /** The corner of the stage. */
  corner: 'top-right' | 'bottom-right'
  /** How far its middle stands in from the two edges of that corner, in pixels. */
  margin: number
  /** Its size, as a share of the 60 px that it is drawn across in the app. */
  scale: number
  /** How far it reaches in from the two edges at the most, in pixels. */
  reach: number
}

/** The cube of the app: at the top on the right. */
const IN_THE_APP: CubeStands = { corner: 'top-right', margin: CUBE_MARGIN, scale: 1, reach: CUBE_CORNER }
/**
 * The cube of a reader stands at the foot on the right: the bar of the reader has the top of the frame, from
 * side to side in a small one, and the plate that says where the reader is the top left. In a small frame it is
 * smaller, and nearer to the edges.
 */
const FOR_A_READER: CubeStands = { corner: 'bottom-right', margin: 60, scale: 1, reach: 112 }
const IN_A_SMALL_FRAME: CubeStands = { corner: 'bottom-right', margin: 42, scale: 0.7, reach: 79 }

/** A frame under this is a small one for the cube, in pixels. */
const SMALL_FRAME = { width: 480, height: 360 }
/** The least frame of a reader that has a cube: under it the cube would stand on the bar, which has two rows in a narrow frame, or on most of the drawing. */
export const LEAST_FRAME_FOR_CUBE = { width: 280, height: 180 }

/** Where the cube stands on a stage of this size; null where the frame of a reader has no room for it, or is shown for a phone: a finger turns the view there. */
export function cubeStands({ width, height }: { width: number; height: number }): CubeStands | null {
  if (!stageIsAReaders()) return IN_THE_APP
  if (handedToTheStage().forAPhone) return null
  if (width < LEAST_FRAME_FOR_CUBE.width || height < LEAST_FRAME_FOR_CUBE.height) return null
  return width < SMALL_FRAME.width || height < SMALL_FRAME.height ? IN_A_SMALL_FRAME : FOR_A_READER
}

/** The corner that the cube keeps on a stage of this size, in pixels from the stage's top left-hand corner; null where the stage has no room for it. */
export function cubeCorner(stage: { width: number; height: number }): { x: number; y: number; width: number; height: number } | null {
  const cube = cubeStands(stage)
  return cube && { x: stage.width - cube.reach, y: cube.corner === 'top-right' ? 0 : stage.height - cube.reach, width: cube.reach, height: cube.reach }
}
