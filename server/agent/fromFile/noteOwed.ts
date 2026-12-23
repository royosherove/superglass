import { readNote } from '../../../src/fromFile/note'
import type { ArchDocument } from '../../../src/model/types'

/**
 * WHETHER A TURN OF THE CHAT OWES THE LINE THAT NO NOTE STANDS ON THE NEW DRAWING: the turn was told how to draw
 * the one text file of its message (./chat.ts), it made a diagram, and no diagram that it made holds the line
 * of the app that names the file. Nothing here lays or mends a note: the answer is a line of the chat alone.
 */

/** How many of the diagrams that a turn made are read at its end, at the most: the last made first. */
export const MOST_READ = 4

/** A diagram by its id, as the workspace holds it now; it throws where the diagram is gone. */
export type ReadsDiagram = (id: string) => Promise<Pick<ArchDocument, 'nodes'>>

/**
 * `name`: the name that the block said (`drawnName`), null where no block was told. `made`: the ids of the
 * diagrams that the turn made, in the order it made them. Owed where at least one of them still stands and
 * none that stands holds the line "Drawn from <name>." to the letter. Where no block was told or no diagram
 * was made it answers false at once and reads nothing: such a turn has nothing to wait for. It never throws.
 */
export function noteOwed(name: string | null, made: readonly string[], read: ReadsDiagram): false | Promise<boolean> {
  return name === null || made.length === 0 ? false : noneHolds(name, made, read)
}

/** Whether a made diagram still stands and none that stands holds the line of the app for `name`. A diagram that cannot be read is not counted. */
async function noneHolds(name: string, made: readonly string[], read: ReadsDiagram): Promise<boolean> {
  let stands = false
  for (const id of [...new Set(made.toReversed())].slice(0, MOST_READ)) {
    try {
      if (readNote(await read(id), name)?.own.drawnFrom === true) return false
      stands = true
    } catch {
      // A diagram that went since the turn made it, or that cannot be read.
    }
  }
  return stands
}
