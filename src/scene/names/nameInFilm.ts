import type { ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { stageFrame } from '../factory/frame'
import { readableNameBox } from './index'

/**
 * Where the readable name of a shape stands under it in a film, in pixels of the `stage`. The names are laid out
 * in the frame of the picture (../factory/frame.ts), which holds the whole stage in its middle and has more beside
 * it, or above and below it, where the picture has another shape than the stage. For what is placed for the stage
 * alone and hangs under a name (the lower connection dot).
 */
export function nameUnderInFilm(id: ID, stage: { width: number; height: number }): Box | null {
  const box = readableNameBox(id)
  return box && { ...box, x: box.x - (stageFrame.width - stage.width) / 2, y: box.y - (stageFrame.height - stage.height) / 2 }
}
