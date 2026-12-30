import { changedInCopy } from '../model/copyNote'
import type { ChangedHere } from '../model/copyNote'
import type { ArchDocument, SubDiagram } from '../model/types'
import { idToCopy } from './fields'
import { count, inWords } from './insertDiagram'
import { quotedWhole } from './labelSaid'

/**
 * What the outline and the list of changes say of a diagram inside a shape that is a copy of a diagram of the
 * workspace. Whether the original has moved on is not said here: the document alone does not know it.
 */

/** How many of each kind, in words; undefined where there is none. */
export function changedInWords({ shapes, connectors, others }: ChangedHere): string | undefined {
  const parts = [shapes > 0 && count(shapes, 'shape'), connectors > 0 && count(connectors, 'connector'), others > 0 && count(others, 'other thing')].filter((part) => part !== false)
  return parts.length === 0 ? undefined : inWords(parts)
}

/** `, a copy of bakery (set to follow it)`; nothing for a diagram that is no copy. Whether the workspace was asked for that too, its check says. */
export function copyOfSaid({ copyOf, copyPhase, copyLive }: SubDiagram): string {
  if (copyOf === undefined) return ''
  return `, a copy of ${idToCopy(copyOf)}${copyPhase === undefined ? '' : ` as of its phase ${quotedWhole(copyPhase)}`}${copyLive ? ' (set to follow it)' : ''}`
}

/** The same, with what was changed in the copy since it was made or last brought up to date. */
export function copySaid(doc: ArchDocument, diagram: SubDiagram): string {
  if (diagram.copyOf === undefined) return ''
  const changed = changedInCopy(doc, diagram)
  const what = changed && changedInWords(changed)
  return `${copyOfSaid(diagram)}${what === undefined ? '' : `, changed here (${what})`}`
}

/** What became of the note of a copy; undefined where it says what it said. */
export function copyTurnedSaid(was: SubDiagram, is: SubDiagram): string | undefined {
  if (was.copyOf !== is.copyOf || was.copyPhase !== is.copyPhase) return is.copyOf === undefined ? `is no longer kept as a copy of ${idToCopy(was.copyOf ?? '')}` : `is now kept as${copyOfSaid(is).slice(1)}`
  if (is.copyOf === undefined) return undefined
  const said = [was.copyPrint !== is.copyPrint && 'brought up to date with its original', was.copyLive !== is.copyLive && (is.copyLive ? 'set to follow its original' : 'no longer set to follow its original')].filter((one) => one !== false)
  return said.length === 0 ? undefined : said.join(', ')
}
