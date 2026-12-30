import { factoryOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { withKeptRunsOf } from './factory'

/**
 * `drawing` as it is laid in the place of `standing`. It gets the id of the document that stood, so a page that
 * shows that one goes on with it and with its own steps of undo. It gets the runs that were kept there too, or
 * keeps its own where none was: a kept run is a record of what was seen, which no undo takes back.
 */
export function inPlaceOf(drawing: ArchDocument, standing: ArchDocument): ArchDocument {
  const kept = factoryOf(standing).kept.length > 0 ? withKeptRunsOf(drawing, standing) : drawing
  return { ...kept, id: standing.id }
}
