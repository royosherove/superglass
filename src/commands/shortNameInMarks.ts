import { nameInMarksWhole } from '../api/labelSaid'
import { NAME_ROOM_ALONE, shortName } from '../ui/phases/words'

/**
 * A name of the drawing in what a command says, its marks with it: cut to the room of the sentence, and in marks
 * that it cannot close. The cut comes first, so no mark that is written out by its number is cut in half.
 */
export const shortNameInMarks = (name: string, room = NAME_ROOM_ALONE): string => nameInMarksWhole(shortName(name, room))
