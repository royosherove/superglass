import { nameInMarksWhole } from '../../api/labelSaid'
import { NAME_ROOM_ALONE, shortName } from '../phases/words'

/** A name as a line of these windows shows it: cut where it is long. */
export const cutName = (name: string): string => shortName(name.trim(), NAME_ROOM_ALONE)

/** The same in marks, as a sentence says it: a mark of its own closes nothing, and one that is not seen is written out. */
export const inMarks = (name: string): string => nameInMarksWhole(cutName(name))
