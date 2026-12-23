import type { ArchDocument } from '../model/types'
import { readOrNot } from './bound'
import { checkThreatModel } from './check'
import type { ThreatCheck } from './check'
import { kindsLines } from './kindsTold'
import { threatCheckLines } from './text'

/**
 * What a door answers when it is asked for the threat model of a drawing: the list, and the same as one text.
 * A drawing whose reading passed its bound has no list: `notRead` is the one sentence that says so, and `text`
 * is that sentence. `kinds` are the lines about the STRIDE kinds, only where a STRIDE mark stands.
 */
export type ThreatModelTold = (ThreatCheck & { kinds?: string[]; text: string }) | { notRead: string; text: string }

/** The lines of an answer as one text, with the lines about the kinds before the last line. */
const textOf = (lines: readonly string[], kinds: readonly string[] = []): string => `${[...lines.slice(0, -1), ...kinds, ...lines.slice(-1)].join('\n')}\n`

export function threatModelTold(doc: ArchDocument): ThreatModelTold {
  const check = readOrNot(() => checkThreatModel(doc))
  if ('notRead' in check) return { notRead: check.notRead, text: `${check.notRead}\n` }
  const kinds = kindsLines(doc)
  return { ...check.read, ...(kinds.length === 0 ? {} : { kinds }), text: textOf(threatCheckLines(check.read), kinds) }
}

/** The parts of the answer that can be asked for alone. */
export const THREAT_PARTS = ['crossings', 'findings'] as const

export type ThreatPart = (typeof THREAT_PARTS)[number]

/** The one line of an answer whose lists are cut to hold its letters: how many entries of each list are not shown, and how one list is asked for alone. */
const cutSaid = (flows: number, rows: number): string =>
  `Cut to keep the answer short: ${flows} of the flows that cross and ${rows} of the rows to look at are not shown. Ask with ${THREAT_PARTS.map((part) => `only "${part}"`).join(' or ')} for one list.`

/**
 * The text of an answer for a reader with little room: each list at `most` entries, and with `only` the other
 * list at none. The one writer counts what is left out, so a part that is not listed is never said to be empty.
 * Where nothing is cut, and for a drawing that was not read, it is the answer's own text.
 *
 * With `letters`, a text that is longer keeps as many whole entries as fit, the same number of both lists, and
 * one line counts what is not shown. What was read, the lines about the kinds and the last line always stand.
 */
export function threatModelCut(told: ThreatModelTold, { only, most, letters = Infinity }: { only?: ThreatPart; most: number; letters?: number }): string {
  if ('notRead' in told) return told.text
  const cutAt = (entries: number, byLetters: boolean): string => {
    const crossings = told.crossings.slice(0, only === 'findings' ? 0 : entries)
    const rows = told.rows.slice(0, only === 'crossings' ? 0 : entries)
    if (crossings.length === told.crossings.length && rows.length === told.rows.length) return told.text
    const unlisted = told.unlisted + told.rows.length - rows.length
    return textOf(threatCheckLines({ read: told.read, crossings, rows, unlisted }, byLetters ? cutSaid(told.read.crossing - crossings.length, unlisted) : undefined), told.kinds)
  }
  const byEntries = cutAt(most, false)
  if (byEntries.length <= letters) return byEntries
  let entries = Math.max(0, Math.min(most, Math.max(told.crossings.length, told.rows.length)) - 1)
  while (entries > 0 && cutAt(entries, true).length > letters) entries -= 1
  return cutAt(entries, true)
}
