import { ruleKind } from '../rule/kind'
import type { CardMember } from './card'
import type { PackMember } from './packExtensions'

/**
 * What the card of a pack says of a view or a rule that the pack brings. It stands apart from the card
 * (./card.ts) because it names a kind by its row: the viewer of embedded diagrams draws with files that read
 * the card, and it holds no kind. A check and an install of a pack ask it; nothing that draws does.
 */

/** What the card says of a member beyond the sentence of its kind, by the kind's id: a rule is asked of every drawing. */
const ALSO_SAID: Readonly<Record<string, string>> = { [ruleKind.id]: 'It checks every drawing of the workspace.' }

/**
 * The first words of what a card says of a member: a check and an install read the file and add nothing, so the
 * sentence of the kind, which says what the member does where it is added, stands behind them.
 */
const NOT_ADDED_FIRST = 'In this pack, not added. Once you add it:'

/**
 * A member of a pack for its card: its id, kind and name as the door made them, and all that the card says of
 * it: first that it is not added, then what it does once a person adds it.
 */
export function cardMember({ extension: { id, kind, name }, says }: PackMember): CardMember {
  return { id, kind, name, says: `${NOT_ADDED_FIRST} ${Object.hasOwn(ALSO_SAID, kind) ? `${says} ${ALSO_SAID[kind]}` : says}` }
}
