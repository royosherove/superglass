import type { Told } from '../drop/tell'
import { toldByName } from '../drop/tell'
import { isPicture } from '../files/kinds'
import type { FileType } from '../files/kinds'
import type { DocFile } from '../files/table'

/**
 * Whether a file can be handed to an agent as text: `offer` (it can), `notText` (a file that is neither plain
 * text nor anything a shape is drawn from: said in one line), `none` (a picture, a 3D model, an empty file:
 * nothing is said).
 */
export type Readable = 'offer' | 'notText' | 'none'

/**
 * THE ONE JUDGEMENT of "can be handed over", by the one teller's word (src/drop/tell.ts) and the table's type
 * (`typeOfBytes`): it has no rule over bytes of its own. The page asks it of an entry (`readableEntry`), the
 * server of the bytes it read.
 */
export function readable(type: FileType, told: Told): Readable {
  // A draw.io file is XML, which no shape is drawn from here: it is said as any file that is no plain text.
  if (told === 'drawio') return 'notText'
  if (told !== 'unknown') return 'none'
  if (type === 'text/plain') return 'offer'
  return isPicture(type) ? 'none' : 'notText'
}

/** The same of an entry of a drawing's table, which holds no byte: the name's half of the teller speaks. */
export function readableEntry(entry: Pick<DocFile, 'name' | 'type' | 'bytes'>): Readable {
  return readable(entry.type, entry.bytes === 0 ? 'empty' : toldByName(entry.name))
}
