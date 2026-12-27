import { ruleKind } from '../rule/kind'
import { kindsWithRow } from '../ways'
import { PLAN_SAYS } from './planMembers'
import type { MemberDoes, MemberPlanned } from './planMembers'

/**
 * What an install says of the views and rules that it adds: the first words of the line of a member in the
 * list before the question, by the plan of the install, and the sentence that the one question gains. It names
 * a kind by its row, so it stands apart from the card (./card.ts), which the viewer of embedded diagrams reads.
 *
 * Pure: it reads no folder and no clock.
 */

/** What an install does with a member, by what the plan answers for it. Fixed words: none says a name or an id. */
export const ADDS_SAYS = {
  add: 'Adds it, switched on.',
  change: 'Changes the one that is kept under this id: Put back brings the old one.',
  same: 'The same one is added: nothing changes.',
  left: 'Not added.',
} as const satisfies Record<MemberDoes, string>

/** The first words of the line of a member by its plan; of one that is left, with the sentence of the plan. */
export function addsSaid({ does, why }: Pick<MemberPlanned, 'does' | 'why'>): string {
  return does === 'left' ? `${ADDS_SAYS.left} ${why ?? PLAN_SAYS.unknown}` : ADDS_SAYS[does]
}

/** A member as the question counts it: its kind, and what the plan does with it. */
export interface MemberCounted {
  kind: string
  does: MemberDoes
}

/** What the question says beside the counts where a member of a kind is added or changed, by the kind's id. */
const ALSO_AT_THE_YES: Readonly<Record<string, string>> = { [ruleKind.id]: 'Each rule then flags in every drawing of the workspace.' }

/** Where a person switches one off or takes it out after the yes. */
const AFTER_THE_YES = 'File, Extensions switches one off or takes it out.'

/** How many of each kind that has a row, in the order of the rows, as "2 views and 1 rule"; '' where there is none. */
function kindsCounted(kinds: readonly string[]): string {
  const said = kindsWithRow().flatMap((row) => {
    const count = kinds.filter((kind) => kind === row.id).length
    return count === 0 ? [] : [`${count} ${(count === 1 ? row.name : row.plural).toLowerCase()}`]
  })
  return said.length < 2 ? said.join('') : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`
}

/**
 * The sentence that the one question of an install gains: how many views and rules one yes adds and changes,
 * that what is added is switched on at once, what follows for a kind, and where one is switched off or taken
 * out. Nothing where the plan adds and changes none.
 */
export function yesAdds(members: readonly MemberCounted[]): string {
  const kindsOf = (does: MemberDoes): string[] => members.filter((member) => member.does === does).map((member) => member.kind)
  const [adds, changes] = [kindsOf('add'), kindsOf('change')]
  const does = [[adds, (counts: string) => `adds ${counts}, each switched on at once`] as const, [changes, (counts: string) => `changes ${counts}`] as const].flatMap(([kinds, say]) => {
    const counts = kindsCounted(kinds)
    return counts === '' ? [] : [say(counts)]
  })
  if (does.length === 0) return ''
  const touched = new Set([...adds, ...changes])
  const also = kindsWithRow().flatMap((row) => (touched.has(row.id) && Object.hasOwn(ALSO_AT_THE_YES, row.id) ? [ALSO_AT_THE_YES[row.id]] : []))
  return [`One yes ${does.join(', and ')}.`, ...also, AFTER_THE_YES].join(' ')
}
