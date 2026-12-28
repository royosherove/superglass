import { NAME } from '../../name.mjs'
import { ruleKind } from '../rule/kind'
import { kindsWithRow } from '../ways'
import { idSaid, memberLine } from './card'
import { addFromAFile, LEFT_SAYS, was } from './leftSays'
import { PACK_LIMITS } from './manifest'
import { PLAN_SAYS } from './planMembers'
import type { MemberDoes } from './planMembers'

/**
 * What an install says of the views and rules that it adds: a line for each before the question, by the plan of
 * the install, the question itself, and a line for each after the answer. It names a kind by its row, so it
 * stands apart from the card (./card.ts), which the viewer of embedded diagrams reads.
 *
 * Pure: it reads no folder and no clock.
 */

/** What an install does with a member, in fixed words: none says a name or an id. */
export const ADDS_SAYS = {
  add: 'Adds it, switched on.',
  takenOut: 'One of this id was taken out: that one is then gone for good.',
  change: 'Changes the one that is kept under this id.',
  staysOn: 'It stays switched on.',
  staysOff: 'It stays switched off.',
  offerOn: 'Changes the one that is offered under this id and adds it, switched on.',
  offerOff: 'Changes the one that is offered under this id and adds it, switched off.',
  left: 'Not added.',
} as const

/** A member as the person is shown it: what it is, what the plan does with it, and the switch of the one that is kept under its id. */
export interface MemberShown {
  id: string
  kind: string
  name: string
  does: MemberDoes
  /** Of one that is left: why. */
  why?: string
  /** Of one that is changed: false where the kept one is switched off. */
  on?: boolean
  /** Of one that is changed: true where the kept one is an offer that waits, so that the yes adds it. */
  offered?: boolean
  /** Of one that is added: true where one of its id was taken out. */
  takenOut?: boolean
}

/** What the line of a member says that the install does with it; null for one that is the same as the one that is added. */
function doesSaid({ does, why, on, offered, takenOut }: Pick<MemberShown, 'does' | 'why' | 'on' | 'offered' | 'takenOut'>): string | null {
  if (does === 'same') return null
  if (does === 'add') return takenOut ? `${ADDS_SAYS.add} ${ADDS_SAYS.takenOut}` : ADDS_SAYS.add
  if (does === 'change' && offered) return on === false ? ADDS_SAYS.offerOff : ADDS_SAYS.offerOn
  if (does === 'change') return `${ADDS_SAYS.change} ${on === false ? ADDS_SAYS.staysOff : ADDS_SAYS.staysOn}`
  return `${ADDS_SAYS.left} ${why ?? PLAN_SAYS.unknown}`
}

/** What the question says beside the counts where a member of a kind is added, or is changed and switched on, by the kind's id; `alone` where the yes is about one member. */
const ALSO_AT_THE_YES: Readonly<Record<string, (alone: boolean) => string>> = { [ruleKind.id]: (alone) => `${alone ? 'It' : 'Each rule'} then flags in every drawing of the workspace.` }

/** Where a person switches one off or takes it out after the yes. */
const afterTheYes = (alone: boolean): string => `File, Extensions switches ${alone ? 'it' : 'one'} off or takes it out.`

/** How many of each kind that has a row, in the order of the rows, as "2 views and 1 rule"; '' where there is none. */
function kindsCounted(kinds: readonly string[]): string {
  const said = kindsWithRow().flatMap((row) => {
    const count = kinds.filter((kind) => kind === row.id).length
    return count === 0 ? [] : [`${count} ${(count === 1 ? row.name : row.plural).toLowerCase()}`]
  })
  return said.length < 2 ? said.join('') : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`
}

/** Whether the yes adds this one. An offer that is on begins to show with the yes, as one that is added does; one that is off shows nowhere yet. */
const isAdded = ({ does, on, offered }: MemberShown): boolean => does === 'add' || (does === 'change' && offered === true && on !== false)
/** Whether the yes changes this one that is added already, or an offer that is off. */
const isChanged = (member: MemberShown): boolean => member.does === 'change' && !isAdded(member)

/**
 * The sentence that the one question of an install gains: how many views and rules one yes adds and changes,
 * that what is added is switched on at once, what follows for a kind where one of it is then switched on, and
 * where one is switched off or taken out. Nothing where the plan adds and changes none.
 */
function yesAdds(members: readonly MemberShown[]): string {
  const kindsOf = (which: (member: MemberShown) => boolean): string[] => members.filter(which).map(({ kind }) => kind)
  const [adds, changes] = [kindsOf(isAdded), kindsOf(isChanged)]
  const does = [[adds, (counts: string) => `adds ${counts}, ${adds.length === 1 ? '' : 'each '}switched on at once`] as const, [changes, (counts: string) => `changes ${counts}`] as const].flatMap(([kinds, say]) => {
    const counts = kindsCounted(kinds)
    return counts === '' ? [] : [say(counts)]
  })
  if (does.length === 0) return ''
  const alone = adds.length + changes.length === 1
  const working = new Set(members.filter(({ does, on }) => does === 'add' || (does === 'change' && on !== false)).map(({ kind }) => kind))
  const also = kindsWithRow().flatMap((row) => (working.has(row.id) && Object.hasOwn(ALSO_AT_THE_YES, row.id) ? [ALSO_AT_THE_YES[row.id](alone)] : []))
  return [`One yes ${does.join(', and ')}.`, ...also, afterTheYes(alone)].join(' ')
}

/** What the install does with the members: a line for each but one that is the same, then what one yes does. Nothing where it adds and changes none: then there is nothing to ask. */
export function addsList(members: readonly MemberShown[]): string[] {
  const yes = yesAdds(members)
  if (yes === '') return []
  const lines = members.flatMap((member) => {
    const says = doesSaid(member)
    return says === null ? [] : [memberLine({ ...member, says })]
  })
  return [...lines, yes]
}

/** What is said over the views and rules of packs that are installed already, by their ids: nothing of the packs themselves is written. */
export const standSaid = (ids: readonly string[]): string => `${ids.map((id) => idSaid(id)).join(', ')} ${ids.length === 1 ? 'is installed already: its files stay as they are.' : 'are installed already: their files stay as they are.'}`

/** The question for the views and rules of packs of which so many are written: the list, and what a y and any other answer do. */
export const addsQuestion = (members: readonly MemberShown[], written: number): string => {
  const otherwise = written === 0 ? 'nothing is added or changed' : `${written === 1 ? 'the pack is' : 'the packs are'} installed without them`
  return [...addsList(members), `Type y and Enter (anything else: ${otherwise}).`].join('\n')
}

/** What the card of a check says under the views and rules that were read, by their kinds: how many there are, and that a person is asked before one is added. */
export const askedAtInstall = (kinds: readonly string[]): string => `${kindsCounted(kinds)}. ${NAME.command} pack install asks before it adds ${kinds.length === 1 ? 'it' : 'them'}.`

/** The line of a member that was not added, after the answer. */
export const notAddedLine = (member: Pick<MemberShown, 'id' | 'kind' | 'name'>, says: string): string => memberLine({ ...member, says: `${ADDS_SAYS.left} ${says}` })

/** Why a member was not added where its pack was not written. */
export const WITHOUT_ITS_PACK = 'Its pack was not installed, so this was not tried.'

/** A sentence that the shelf may answer in several lines, on one. */
export const saidOnOneLine = (says: string): string => says.replaceAll(/\s*\n\s*/g, ' ')

/** The line of a list that says how each file is added by hand, with the files that it counts: for as many as a pack brings. */
const BY_HAND: ReadonlyMap<string, number> = new Map(Array.from({ length: PACK_LIMITS.extensionFiles }, (_, at) => [LEFT_SAYS.extensionsNotAdded(at + 1), at + 1]))

/** What was left out of a pack, with that line said of the files alone that are not among `others`: those that are added already, or every one where a yes for them comes after the list. */
export const byHandWithout = (left: readonly string[], others: number): string[] =>
  left.flatMap((line) => {
    const files = BY_HAND.get(line)
    if (files === undefined) return [line]
    return files > others ? [LEFT_SAYS.extensionsNotAdded(files - others)] : []
  })

/** What is said last where nothing was done with the members that the install would add or change, with the two ways to do it later; `asked` is false where no person could be asked. */
export function withoutThem(members: readonly MemberShown[], asked: boolean): string {
  const [adds, changes] = [isAdded, isChanged].map((which) => members.filter(which).map(({ kind }) => kind))
  const said = ([[adds, 'added'], [changes, 'changed']] as const).flatMap(([kinds, done]) => (kinds.length === 0 ? [] : [`${kindsCounted(kinds)} ${was(kinds.length)} not ${done}`]))
  const byHand = addFromAFile(adds.length + changes.length, adds.length === 0 ? 'change' : 'add')
  return `${said.join(' and ')}: ${asked ? `run the command again to be asked again, or ${byHand}` : `no person could be asked. A person can run the command at a terminal, or ${byHand}`}`
}
