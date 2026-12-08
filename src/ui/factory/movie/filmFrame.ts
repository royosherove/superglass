import type { MovieShape } from '../../../model/movie'
import { framing } from '../../../scene/movie/views'
import type { StagePart, Viewport } from '../../../scene/stage/math'

/**
 * The film's frame on the stage, and nothing else (the view's brief, rule 7): the largest rectangle of the
 * movie's shape inside the stage, as the film's own `framing` places it, and the bands of the stage that lie
 * outside it. No factor is reckoned here.
 */
export interface FrameOnStage {
  frame: StagePart
  /** What of the stage the film does not show: none, two at the sides, or one above and one below. */
  bands: StagePart[]
}

export function frameOnStage(shape: MovieShape | undefined, stage: Viewport): FrameOnStage {
  const { frame, place } = framing(shape, stage)
  const bands: StagePart[] = [
    { x: 0, y: 0, width: frame.x, height: place.height },
    { x: frame.x + frame.width, y: 0, width: place.width - frame.x - frame.width, height: place.height },
    { x: frame.x, y: 0, width: frame.width, height: frame.y },
    { x: frame.x, y: frame.y + frame.height, width: frame.width, height: place.height - frame.y - frame.height },
  ]
  return { frame, bands: bands.filter((band) => band.width >= 0.5 && band.height >= 0.5) }
}
