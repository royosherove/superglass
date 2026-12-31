import type { ArchDocument, CameraPose } from '../model/types'
import { said as nameSaid } from './clearestView'
import { timesOfStage } from './fittedScale'
import type { FittedPicture } from './fittedScale'
import { NAME_FLOOR, tooSmall } from './pictureNames'
import type { SmallName } from './pictureNames'

/** THE NAMES OF SHAPES THAT A 3D PICTURE DRAWS TOO SMALL TO READ, said with the picture and in the notes of the check. */

export interface NamesPictured extends FittedPicture {
  /** The largest side that a picture may be asked with. */
  most: number
  /** The options that take the picture in parts, as whoever hands the sentence on names them. */
  parts?: string
}

/** What makes letters large enough that would have to be so many times as large: a larger picture, or parts of the drawing where none is large enough. */
export function largerOrInParts(grow: number, picture: Pick<NamesPictured, 'width' | 'height' | 'most' | 'parts'>): string {
  const [wide, high] = [picture.width, picture.height].map((side) => Math.ceil((side * grow) / 100) * 100)
  return Math.max(wide, high) <= picture.most ? `a picture of ${wide} x ${high} px makes them ${NAME_FLOOR} px.` : `take the picture in parts (${picture.parts ?? '"shapes" or "layer"'}).`
}

/** The small names of a picture as they were looked at on its stage, and the camera that looked. */
export interface NamesTaken {
  small: readonly SmallName[]
  pose: CameraPose | null
}

/** How many of them are said by name. */
const NAMED = 3

/**
 * One sentence on the names of shapes that a 3D picture draws too small to read, with no plate that shows them:
 * how many, the first three, how high they are and what makes them large enough. Null where there is none, and where
 * it is not known how large the picture draws them. `of`: a name as the sentence has it.
 */
export function smallNamesSaid(view: ArchDocument, { small, pose }: NamesTaken, picture: NamesPictured, where = 'in this picture', of: (name: SmallName) => string = ({ node }) => nameSaid(node.label, node.id)): { message: string; names: SmallName[] } | null {
  const times = small.length > 0 && pose ? timesOfStage(view, picture, pose) : null
  const names = times === null ? [] : tooSmall(small, times)
  if (times === null || names.length === 0) return null
  const least = names.reduce((all, { high }) => Math.min(all, high * times), Infinity)
  const more = names.length > NAMED ? ` and ${names.length - NAMED} more` : ''
  const message = `${names.length === 1 ? 'The name of 1 shape is' : `The names of ${names.length} shapes are`} too small to read ${where} (about ${Math.max(1, Math.round(least))} px high): ${names.slice(0, NAMED).map(of).join(', ')}${more}. ${sentence(largerOrInParts(NAME_FLOOR / least, picture))}`
  return { message, names }
}

const sentence = (words: string): string => `${words[0].toUpperCase()}${words.slice(1)}`
