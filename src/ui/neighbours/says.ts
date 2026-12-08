import { kindName } from '../../factory/words/format'
import { outcomeTone } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { Neighbour } from '../../model/neighbours'
import type { ArchDocument, LinkRole } from '../../model/types'
import { sayOf } from '../inside/ends'
import { count } from '../wrap/words'

/**
 * What the line between a shape and a neighbour says on the neighbour's tile (shown rather than told, and
 * briefly): at most two things. A plain hand-off says nothing: the side it stands on
 * says it.
 */

/** One thing a line says, in the tone of the outcome its hand-off waits for. */
export interface Said {
  words: string
  tone: Tone
}

/**
 * What a connector IS where it is no hand-off, seen from the shape at that end of it. Bare words: on a tile the
 * neighbour's name stands above them (`wayWords` of src/ui/inside/words.ts says the same with the name in it).
 */
const WHAT_IT_IS: Record<Neighbour['end'], Record<LinkRole, string>> = {
  source: { flow: '', call: 'calls', uses: 'uses', link: 'relation' },
  target: { flow: '', call: 'called by', uses: 'used by', link: 'relation' },
}

/**
 * What one connector says: first what it is, where it is no hand-off; then its own text, else the outcome its
 * hand-off waits for, else the kind of work it was set to carry.
 */
function saidBy(doc: ArchDocument, { connector, end, says }: Neighbour): Said[] {
  const then = sayOf(doc, connector) || (says.carries === '' ? '' : `carries ${kindName(doc, says.carries, 2)}`)
  const tone = says.role === 'flow' && says.on !== '' ? outcomeTone(says.on) : 'plain'
  return [WHAT_IT_IS[end][says.role], then].filter((words) => words !== '').map((words) => ({ words, tone }))
}

/**
 * What a tile's small line says of the connectors that join its neighbour to the shape one way, in the open
 * diagram: one connector says its own things; two say both where each says one thing; otherwise how many
 * connectors they are. Nothing for one plain hand-off.
 */
export function lineSays(doc: ArchDocument, joined: readonly Neighbour[]): Said[] {
  const each = joined.map((one) => saidBy(doc, one))
  if (each.length === 1) return each[0]
  if (each.length === 2 && each.every((said) => said.length === 1)) return each.flat()
  return [{ words: count(joined.length, 'connector'), tone: 'plain' }]
}
