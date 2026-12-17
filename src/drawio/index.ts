/**
 * WHAT A draw.io FILE BECOMES: a diagram of its first page's boxes and arrows, with what was left out counted by
 * its kind, or the reason why it is not read. Pure: the same answer in a browser and in Node. The file is read and
 * never written or kept; of its words the diagram keeps the labels, the names of the layers and the file's name
 * without its ending.
 */
import type { ArchDocument } from '../model/types'
import { XmlWalk } from '../solid/model/xml'
import { connectorsOf } from './connectors'
import { documentOf } from './draw'
import { leftOutOf } from './kinds'
import type { LeftOut } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { soFar, stepOf, teller } from './progress'
import type { DrawioListener } from './progress'
import { Reading } from './read'
import { shapesOf } from './shapes'
import type { Refused } from './words'

export type { LeftOut } from './kinds'
export type { DrawioListener, DrawioProgress } from './progress'
export { convertingSays, openedSays, refusedSays } from './words'
export type { Refused } from './words'

/** What was read of a file: the diagram, how many pages the file has and how many shapes and connectors were made, and what was left out; or why it is not read. */
export type DrawioRead = { refused: Refused } | { doc: ArchDocument; counts: { pages: number; shapes: number; connectors: number }; leftOut: LeftOut[] }

/** Why what the walk met is no diagram, or nothing. `whole`: the bytes are XML from their first to their last. */
function refusedBy(reading: Reading, whole: boolean): Refused | null {
  if (reading.compressed) return { kind: 'compressed' }
  if (!reading.began) return { kind: 'notDrawio' }
  if (!whole) return { kind: 'damaged' }
  if (Math.max(reading.others, reading.connectors) > DRAWIO_LIMITS.ofEach) return { kind: 'tooMany', shapes: reading.others, connectors: reading.connectors }
  return null
}

/** The refusal of a file of so many bytes, where they are more than a file may have; else nothing. A door asks it before it reads a file. */
export const tooLargeFor = (bytes: number): Refused | null => (bytes > DRAWIO_LIMITS.fileBytes ? { kind: 'tooLarge' } : null)

/**
 * Reads the bytes of a draw.io file into a diagram named as the file. It answers for any bytes: a file that it does
 * not read is refused with its reason, and no text of the whole file is ever made.
 *
 * `progress`: told how far the reading is and waited for (`teller` of progress.ts says when). With none the
 * reading never waits.
 */
export async function readDrawio(bytes: Uint8Array, fileName: string, { progress }: { progress?: DrawioListener } = {}): Promise<DrawioRead> {
  const tooLarge = tooLargeFor(bytes.length)
  if (tooLarge) return { refused: tooLarge }
  const reading = new Reading()
  const walk = new XmlWalk(reading, { valueBytes: Math.max(DRAWIO_LIMITS.labelBytes, DRAWIO_LIMITS.styleBytes), numbered: true })
  const tell = progress ? teller(progress, bytes.length) : null
  const step = tell ? stepOf(bytes.length) : DRAWIO_LIMITS.slice
  if (tell) await tell(0, soFar(0, 0))
  let taken = true
  for (let at = 0; taken && at < bytes.length; at += step) {
    taken = walk.take(bytes.subarray(at, at + step))
    if (tell && taken && at + step < bytes.length) await tell(at + step, soFar(reading.others, reading.connectors))
  }
  const refused = refusedBy(reading, taken && walk.whole())
  if (refused) return { refused }
  const placed = shapesOf(reading)
  if (placed.shapes.length === 0) return { refused: { kind: 'nothingDrawn' } }
  const connectors = connectorsOf(reading, placed)
  const counts = { pages: reading.pages, shapes: placed.shapes.length, connectors: connectors.length }
  const read = { doc: documentOf(fileName, placed, connectors), counts, leftOut: leftOutOf(reading.tally) }
  if (tell) await tell(bytes.length, soFar(counts.shapes, counts.connectors), true)
  return read
}
