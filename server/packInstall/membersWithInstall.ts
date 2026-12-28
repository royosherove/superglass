import { ADD_SAYS, addPackMembers } from '../../src/api/addPackMembers'
import type { ExtensionsPort } from '../../src/api/extensions'
import type { Extension } from '../../src/extend/format'
import { saidOnOneLine, WITHOUT_ITS_PACK } from '../../src/extend/packs/addsSaid'
import type { CardMember } from '../../src/extend/packs/card'
import { cardMember } from '../../src/extend/packs/memberOnCard'
import { PLAN_SAYS, planMembersOfInstall } from '../../src/extend/packs/planMembers'
import type { MemberDoes } from '../../src/extend/packs/planMembers'
import { heldForPlan } from './heldForPlan'
import type { MemoryPack } from './look'
import { isWritten } from './write'
import type { Planned } from './write'

/**
 * The views and rules of the packs of `POST /api/pack-install`: what its first answer shows of each, and what its
 * second request adds of them once their packs stand.
 *
 * - THE ADDING IS THAT OF THE COMMAND (`addPackMembers`), asked with no replace: one that is kept under an id is
 *   never changed here, and one that was taken out and can be put back is left.
 * - WHAT WAS SHOWN IS WHAT CAN BE ADDED. Of each member the server keeps, with the word of the plan, what the plan
 *   does with it and the SHA-256 of its file. The members come from the look of the install; each is held to the
 *   SHA-256 that was kept, so one whose file is another by then is left, and its pack stands.
 */

/** A view or a rule of a pack as a plan showed it. */
export interface MemberOfPlan {
  id: string
  kind: string
  name: string
  does: MemberDoes
  /** Of one that is left: why. */
  why?: string
  /** Of the bytes of its file. */
  sha256: string
}

/** What a plan shows of the members of its packs. */
export interface MembersOfPlan {
  /** For each pack of the look, in its order, what the answer says of its members and what is kept of them; undefined for a pack of which nothing is shown. */
  ofPack: ({ cards: CardMember[]; shown: MemberOfPlan[] } | undefined)[]
  /** What the workspace kept under the ids of those members. */
  read: Extension[]
}

/** The ids of those that a yes would add. */
export const toAdd = (shown: readonly MemberOfPlan[]): string[] => shown.flatMap(({ id, does }) => (does === 'add' ? [id] : []))

/**
 * The views and rules of each pack that an install writes, and of each that is installed as it is and has one that
 * can be added, as `superglass pack install --json` names them: made by the maker of its card, each with what the
 * workspace keeps under its id today. Undefined for any other pack and for one whose look read no folder of
 * extensions. Those packs are planned as one install, those that are written first, each in the order of the list:
 * a later one is told of an id and of a place that an earlier one takes. The shelf of the workspace is read once,
 * and not at all where no such pack has a member.
 */
export async function membersOfPlan(dir: string, packs: readonly MemoryPack[], plan: readonly Planned[]): Promise<MembersOfPlan> {
  const stands = (at: number): boolean => plan[at].does === 'same'
  const brought = packs.map((pack, at) => (stands(at) || isWritten(plan[at]) ? pack.members : undefined))
  const inOrder = [...brought.filter((_, at) => !stands(at)), ...brought.filter((_, at) => stands(at))]
  const ofInstall = inOrder.flatMap((members) => (members ? [members] : []))
  const ids = ofInstall.flatMap((members) => members.map(({ member }) => member.extension.id))
  if (ids.length === 0) return { ofPack: brought.map((members, at) => (members && !stands(at) ? { cards: [], shown: [] } : undefined)), read: [] }
  const { listing, read } = await heldForPlan(dir, ids)
  const plans = planMembersOfInstall(ofInstall.map((members) => members.map(({ member }) => member)), listing, read, false)
  const planOf = new Map(ofInstall.map((members, at) => [members, plans[at]]))
  const ofPack = brought.map((members, packAt) => {
    if (!members) return undefined
    const planned = planOf.get(members) ?? []
    if (stands(packAt) && !planned.some(({ does }) => does === 'add')) return undefined
    return {
      cards: planned.map((plan, at) => cardMember(members[at].member, plan)),
      shown: planned.map(({ does, why }, at): MemberOfPlan => {
        const { member: { extension: { id, kind, name } }, sha256 } = members[at]
        return { id, kind, name, does, ...(why !== undefined && { why }), sha256 }
      }),
    }
  })
  return { ofPack, read }
}

/** What became of one member, as `superglass pack install --json` says it. */
interface MemberJson {
  pack: string
  id: string
  kind: string
  name: string
  says: string
}

/** Two lists: each member that was added, and each that was not or of which it is not known. One that was the same as what stood when it was shown, and is, is in neither. */
export interface MembersBecame {
  added: MemberJson[]
  notAdded: MemberJson[]
}

export interface MembersAsk {
  dir: string
  /** The shelf that this server holds. */
  port: Pick<ExtensionsPort, 'put'>
  /** The packs whose members are added, in the order of the install, each with what the plan showed of them. */
  packs: readonly { pack: MemoryPack; shown: readonly MemberOfPlan[] }[]
  /** The ids of the packs that stand: those that the install wrote, and those that were installed already. */
  standing: readonly string[]
  /** What the workspace kept when that was shown. */
  read: readonly Extension[]
}

/** Why one that was shown as left is not added: what the plan said of it. */
const whyLeft = ({ why }: MemberOfPlan): string => why ?? PLAN_SAYS.unknown

/** Adds the members of the packs that stand, as they were shown; those of a pack that was not written are said as not tried. */
export async function addMembersShown({ dir, port, packs, standing: stands, read }: MembersAsk): Promise<MembersBecame> {
  const standing = packs.filter(({ pack }) => stands.includes(pack.row.id)).map(({ pack, shown }) => ({ pack, shown, members: pack.members ?? [] }))
  const shownOf = (at: number, id: string): MemberOfPlan | undefined => standing[at].shown.find((one) => one.id === id)
  const became = await addPackMembers({
    port,
    held: (ids) => heldForPlan(dir, ids),
    packs: standing.map(({ members }, at) => members.map(({ member }) => ({ member, sha256: shownOf(at, member.extension.id)?.sha256 ?? '' }))),
    shown: standing.map(({ members }, at) => members.map(({ member }) => shownOf(at, member.extension.id)?.does ?? 'left')),
    asShown: read,
    readAgain: async ({ pack, id }) => standing[pack].pack.memberAgain?.(id),
    replace: false,
  })
  const added: MemberJson[] = []
  const notAdded: MemberJson[] = []
  const json = (pack: MemoryPack, { id, kind, name }: Pick<MemberJson, 'id' | 'kind' | 'name'>, says: string): MemberJson => ({ pack: pack.row.id, id, kind, name, says: saidOnOneLine(says) })
  for (const [at, { pack, shown, members }] of standing.entries()) {
    for (const one of became.packs[at]) {
      const was = shownOf(at, one.id)
      if (one.became === 'added' || one.became === 'changed') added.push(json(pack, one, one.says))
      // One that came to stand while the person read the list is no more to be added: that is said of it.
      else if (one.became !== 'same' || was?.does === 'add') notAdded.push(json(pack, one, was?.does === 'left' ? whyLeft(was) : one.says))
    }
    // One that was shown and that the pack brings no more under its id.
    for (const gone of shown) if (gone.does !== 'same' && !members.some(({ member }) => member.extension.id === gone.id)) notAdded.push(json(pack, gone, gone.does === 'left' ? whyLeft(gone) : ADD_SAYS.readAgain))
  }
  for (const { pack, shown } of packs) {
    if (stands.includes(pack.row.id)) continue
    for (const one of shown) if (one.does !== 'same') notAdded.push(json(pack, one, one.does === 'left' ? whyLeft(one) : WITHOUT_ITS_PACK))
  }
  return { added, notAdded }
}
