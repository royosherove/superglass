import type { ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { onStageOf } from '../factory/frame'
import { readableNameBox } from './index'

/**
 * Where the readable name of a shape stands under it in a film, in pixels of the `stage`: the names are laid out
 * in the frame of the picture. For what is placed for the stage alone and hangs under a name (the lower
 * connection dot).
 */
export function nameUnderInFilm(id: ID, stage: { width: number; height: number }): Box | null {
  const box = readableNameBox(id)
  return box && onStageOf(box, stage)
}
