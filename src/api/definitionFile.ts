import type { DefinitionMap } from '../definition/map'
import { holdsSaid } from '../definition/said'
import { writeDefinition } from '../definition/write'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { flattenToRoot } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { wellFormed } from './fields'
import { quoted } from './labelSaid'

/**
 * The definition file of a drawing as the app writes it, and what is said with the file wherever it is handed
 * out. THE ONE ASKING of the writer: the save of the app and every other way out come here, so each hands out
 * the same bytes and says the same sentences.
 */

type Asked = ReturnType<typeof writeDefinition>

/**
 * The definition file of the drawing as it stands: written from its main diagram, whichever diagram is open. A
 * word of the drawing is said in quotes, and the shapes are read in reading order.
 */
export const definitionFileOf = (doc: ArchDocument, map: DefinitionMap): Asked => writeDefinition(flattenToRoot(doc), map, { say: quoted, inReadingOrder })

/**
 * The most that is said with a file: so many sentences of what is not in it, and so many letters for all lines
 * together. The letters are counted as a header of an answer carries the lines: joined by a line break, each
 * byte that is no plain letter as three letters.
 */
export const SAID_WITH_FILE = { sentences: 12, letters: 4000 } as const

const BREAK = '\n'
const NOT_IN_THE_FILE = 'Not in the file:'
const grouped = (count: number): string => count.toLocaleString('en-US')
const carried = (text: string): number => encodeURIComponent(wellFormed(text)).length

/** The last line, for the sentences that are not said: after those that are; or, where not one found room, alone. */
function restSaid(rest: number, said: number): string {
  if (said > 0) return `and ${grouped(rest)} more.`
  return rest === 1 ? '1 thing, too long to say here.' : `${grouped(rest)} things, each too long to say here.`
}

/**
 * What is said with the file, a sentence a line. Where no file is written: the one sentence of the writer.
 * Else how much the file holds; and, where something of the drawing is not in it, a head and under it the
 * sentences of the writer as they are, the first ones within `SAID_WITH_FILE`, then how many more there are.
 * A sentence is never cut: the first one that finds no room ends the list.
 */
export function saidWithFile(written: Asked): string[] {
  if ('refused' in written) return [written.refused]
  const lines = [`The definition holds ${holdsSaid(written)}.`]
  const { leftOut } = written
  if (leftOut.length === 0) return lines
  lines.push(NOT_IN_THE_FILE)
  // The last line is longest where it counts every sentence: its room is kept before the first sentence is said.
  const last = Math.max(carried(restSaid(leftOut.length, 0)), carried(restSaid(leftOut.length, 1)))
  let room = SAID_WITH_FILE.letters - carried(lines.join(BREAK)) - carried(BREAK) - last
  const most = Math.min(SAID_WITH_FILE.sentences, leftOut.length)
  let said = 0
  while (said < most) {
    const sentence = leftOut[said]
    const cost = carried(`${BREAK}${sentence}`)
    if (cost > room) break
    room -= cost
    lines.push(sentence)
    said += 1
  }
  if (said < leftOut.length) lines.push(restSaid(leftOut.length - said, said))
  return lines
}
