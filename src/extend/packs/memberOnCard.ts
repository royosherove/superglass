import { ruleKind } from '../rule/kind'
import type { CardMember } from './card'
import type { PackMember } from './packExtensions'
import { PLAN_SAYS } from './planMembers'
import type { MemberPlanned } from './planMembers'

/**
 * What the card of a pack says of a view or a rule that the pack brings. It stands apart from the card
 * (./card.ts) because it names a kind by its row: the viewer of embedded diagrams draws with files that read
 * the card, and it holds no kind. A check and an install of a pack ask it; nothing that draws does.
 */

/** What the card says of a member beyond the sentence of its kind, by the kind's id: a rule is asked of every drawing. */
const ALSO_SAID: Readonly<Record<string, string>> = { [ruleKind.id]: 'It checks every drawing of the workspace.' }

/**
 * The first words of what a card says of a member: a check and the window that installs packs add none, and
 * the command adds one only after its own question (./addsSaid.ts). So the sentence of the kind, which says
 * what the member does where it is added, stands behind them.
 */
const NOT_ADDED_FIRST = 'In this pack, not added. Once you add it:'

/**
 * The first words of what a card says of a member where a workspace was asked: what follows is of that workspace
 * on this day, and no more a thing that the member does once it is added.
 */
const IN_WORKSPACE_FIRST = 'In this workspace today:'

/** What the workspace keeps under the id of a member that the plan of an install would add, and of one that it finds the same. */
const KEPT_SAYS = { add: 'Nothing is kept under this id.', same: 'The same one is added.' } as const

/**
 * What a card says of a member by the plan of an install (`planMembers`): what the workspace keeps under its
 * id, then the note of the plan. Of one that is left it is the sentence of the plan; an answer with no sentence
 * of this day is said as a workspace that could not be read.
 */
function keptSaid({ does, why, note }: MemberPlanned): string[] {
  const kept = does === 'add' || does === 'same' ? KEPT_SAYS[does] : (why ?? PLAN_SAYS.unknown)
  return [`${IN_WORKSPACE_FIRST} ${kept}`, ...(note === undefined ? [] : [note])]
}

/**
 * A member of a pack for its card: its id, kind and name as the door made them, and all that the card says of
 * it: first that it is not added, then what it does once a person adds it; and where the plan of an install is
 * handed, what the workspace keeps under its id.
 */
export function cardMember({ extension: { id, kind, name }, says }: PackMember, planned?: MemberPlanned): CardMember {
  const once = Object.hasOwn(ALSO_SAID, kind) ? `${says} ${ALSO_SAID[kind]}` : says
  return { id, kind, name, says: [`${NOT_ADDED_FIRST} ${once}`, ...(planned ? keptSaid(planned) : [])].join(' ') }
}
