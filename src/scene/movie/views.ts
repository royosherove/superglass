import { MOVIE_DEFAULTS } from '../../model/movie'
import type { MovieShape } from '../../model/movie'
import type { CameraPose } from '../../model/types'
import { poseToView, viewToPose } from '../stage/math'
import type { StagePart, Viewport } from '../stage/math'

/**
 * What the picture of a film is. A film is PLANNED for one picture of its shape,
 * wherever it is drawn, so that the page's Play and the file ask for the same poses; `framing` says where that
 * picture lies in the place at hand (the stage, or a capture), and `poseOnStage` and `poseForFilm` take a pose
 * from the one to the other. A pose is read against the height of what it is drawn on (`poseToView`): the factor
 * its zoom takes between a stage and the film's picture is reckoned here and nowhere else.
 */

/** The picture a film of each shape is planned for, in the pixels a stage counts. */
const PICTURES: Record<MovieShape, Viewport> = {
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
}

export interface FilmFraming {
  /** The film's picture as it is planned, the same in every place: the `picture` of `planPath`'s facts. */
  picture: Viewport
  /** The place the film is drawn in: the stage, or the picture of a capture. */
  place: Viewport
  /** The film's frame in that place: the largest rectangle of the film's shape, in its middle. */
  frame: StagePart
}

/** The picture a film of this shape is planned for (absent: the usual shape). */
export function pictureOf(shape: MovieShape | undefined): Viewport {
  return PICTURES[shape ?? MOVIE_DEFAULTS.shape]
}

/** The picture of a film of this shape, and its frame in a place of this size. */
export function framing(shape: MovieShape | undefined, place: Viewport): FilmFraming {
  const picture = pictureOf(shape)
  const side = (n: number): number => (Number.isFinite(n) && n >= 1 ? n : 1)
  const room = { width: side(place.width), height: side(place.height) }
  const fit = Math.min(room.width / picture.width, room.height / picture.height)
  const width = picture.width * fit
  const height = picture.height * fit
  return { picture, place: room, frame: { x: (room.width - width) / 2, y: (room.height - height) / 2, width, height } }
}

/** A pose read against one height and written for another, showing `factor` times as large. */
function refit(pose: CameraPose, from: number, to: number, factor: number): CameraPose {
  const view = poseToView(pose, from)
  return viewToPose({ ...view, scale: view.scale * factor, perspective: 0, flat: 0 }, pose.projection, to)
}

/** A pose of the film (a camera mark's, `cameraAt`'s), as the pose to place on the stage so that the frame shows it. */
export function poseOnStage(pose: CameraPose, { picture, place, frame }: FilmFraming): CameraPose {
  return refit(pose, picture.height, place.height, frame.height / picture.height)
}

/** A pose taken on the stage (`camera.getPose()`), as the pose of the film that shows what the frame shows there. */
export function poseForFilm(pose: CameraPose, { picture, place, frame }: FilmFraming): CameraPose {
  return refit(pose, place.height, picture.height, picture.height / frame.height)
}
