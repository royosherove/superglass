import { aboutReader } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { recordLines } from '../../model/decisionsText'
import type { ArchDocument } from '../../model/types'

/**
 * The records that hold every word typed, in any of their parts (the tag, the state, the title, why, what was
 * considered, what follows, what it is about, who and when), whatever the case. Pure. No word typed: all.
 */
export function narrowed(doc: ArchDocument, records: readonly Decision[], typed: string): Decision[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...records]
  const read = aboutReader(doc)
  return records.filter((record) => {
    const said = recordLines(doc, record, record.about.map(read)).join('\n').toLowerCase()
    return words.every((word) => said.includes(word))
  })
}
