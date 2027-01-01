import { CLEAREST } from './clearestView'
import type { ClearestView } from './clearestView'
import { timesOfStage } from './fittedScale'
import { NAME_FLOOR, READ_FROM } from './pictureNames'
import { inParts, largerSize, sizeForBoth } from './smallNames'
import { wordsPictured } from './smallWords'
import type { PictureTaken } from './smallWords'
import type { ArchDocument } from '../model/types'

/**
 * WHAT TO TAKE IN PLACE OF A PICTURE FROM A LOW CAMERA whose letters are too small to read, where shapes stand before
 * others: the clearest view, with the size at which its names and words can be read or, where none is large enough, in
 * parts. `better`: that view; null where it was not looked for, as in a large drawing. `closeUp`: the picture closes in
 * on some shapes, of which only the page knows how near it looks: their names are then drawn again as on its stage.
 */
export function clearestStep(view: ArchDocument, picture: PictureTaken, better: ClearestView | null, closeUp: boolean): string {
  const { width, height, stage } = picture
  const camera = `take it with the camera "${CLEAREST}"`
  // A name that is drawn again is as high as it can be read on the stage, and the file is the stage fitted into it.
  const again = NAME_FLOOR * Math.min(width / stage.width, height / stage.height)
  const times = better && !closeUp ? timesOfStage(view, picture, better.pose) : null
  const high = better && times !== null ? better.small.reduce((least, name) => (name.cutBy ? least : Math.min(least, name.high * times)), again) : again
  const words = better && !closeUp ? wordsPictured(view, { ...picture, flat: false, pose: better.pose }) : null
  const grow = high < READ_FROM ? NAME_FLOOR / high : 1
  const size = better || closeUp ? sizeForBoth(grow, words, picture) : undefined
  if (size === undefined) return `${camera} in parts ${inParts(picture)}.`
  return size === 1 ? `${camera}, where the least is hidden.` : `${camera} at ${largerSize(size, picture)}, where the least is hidden.`
}
