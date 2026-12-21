import { FACTORY_LIMITS } from '../../model/validate'
import type { Importer } from '../result'

/**
 * What a reader says of a sequence diagram that neither the drawing nor its story shows: each kind once, for
 * every format. `untold` is counted where the story is laid on the drawing; `blocks`, `created`, `destroyed`,
 * `groups` and `dividers` where the drawing is made (a divider that a story is to tell: where the story is laid); `activations`, `numbering` and `arrowKinds` by the reader
 * that walks the file.
 */
const LAST_TOLD = `${FACTORY_LIMITS.steps}th`

export const SEQUENCE_SAYS = {
  leftOut: {
    untold: { one: `1 message after the ${LAST_TOLD} step, not in the story`, several: (n: string) => `${n} messages after the ${LAST_TOLD} step, not in the story` },
    activations: { one: '1 activation', several: (n: string) => `${n} activations` },
    blocks: { one: '1 block, read as one run of messages', several: (n: string) => `${n} blocks, read as one run of messages` },
    numbering: { one: 'the numbers of the messages', several: () => 'the numbers of the messages' },
    arrowKinds: { one: 'the kind of 1 arrowhead', several: (n: string) => `the kinds of ${n} arrowheads` },
    created: { one: '1 participant that is created on the way, drawn from the start', several: (n: string) => `${n} participants that are created on the way, drawn from the start` },
    destroyed: { one: '1 participant that is destroyed on the way, drawn to the end', several: (n: string) => `${n} participants that are destroyed on the way, drawn to the end` },
    groups: { one: '1 group of participants', several: (n: string) => `${n} groups of participants` },
    dividers: { one: '1 divider', several: (n: string) => `${n} dividers` },
  },
} as const satisfies Pick<Importer, 'leftOut'>

/** A kind of what is left out of a sequence diagram that is worded here. */
export type SequenceKind = keyof typeof SEQUENCE_SAYS.leftOut

/** The kind that a note is counted under: each reader words it already, for its other diagrams too. */
export const NOTES = 'notes'
