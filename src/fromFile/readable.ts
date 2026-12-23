import { isOtherProgram, LISTS, toldByNameAmong } from '../drop/tell'
import type { Lists, Told } from '../drop/tell'
import { isPicture } from '../files/kinds'
import type { FileType } from '../files/kinds'
import type { DocFile } from '../files/table'
import { isNeverRead } from '../import/neverRead'

/**
 * Whether a file can be handed to an agent as text: `offer` (it can), `notText` (a file that is neither plain
 * text nor anything a shape is drawn from: said in one line), `none` (a picture, a 3D model, an empty file:
 * nothing is said).
 */
export type Readable = 'offer' | 'notText' | 'none'

/**
 * THE ONE JUDGEMENT of "can be handed over", by the one teller's word (src/drop/tell.ts) and the table's type
 * (`typeOfBytes`): it has no rule over bytes of its own. The page asks it of an entry (`readableEntry`), the
 * server of the bytes it read. `lists`: the formats of other diagram tools and the files that are never read.
 */
export function readable(type: FileType, told: Told, lists: Lists = LISTS): Readable {
  // A file of another diagram tool is handed over where its format is plain text and its bytes are; any other
  // (a draw.io file is XML, which no shape is drawn from here) is said as any file that is no plain text.
  const format = lists.formats.find((row) => row.word === told)
  if (format !== undefined) return format.plainText && type === 'text/plain' ? 'offer' : 'notText'
  if (isNeverRead(told, lists.neverRead)) return 'notText'
  // Such a file that its reader did not open and that was kept is the file it was before it was told, and a file
  // of another 3D program is told by its name alone: each is judged by its type, as a file that nothing told.
  if (told !== 'unknown' && told !== 'import-kept' && !isOtherProgram(told)) return 'none'
  if (type === 'text/plain') return 'offer'
  return isPicture(type) ? 'none' : 'notText'
}

/** The same of an entry of a drawing's table, which holds no byte: the name's half of the teller speaks. */
export function readableEntry(entry: Pick<DocFile, 'name' | 'type' | 'bytes'>, lists: Lists = LISTS): Readable {
  return readable(entry.type, entry.bytes === 0 ? 'empty' : toldByNameAmong(entry.name, lists), lists)
}
