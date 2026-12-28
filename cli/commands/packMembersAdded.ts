import { heldForPlan } from '../../server/packInstall/heldForPlan'
import type { HeldForPlan } from '../../server/packInstall/heldForPlan'
import type { MemberRead } from '../../server/packInstall/packMembers'
import type { ShownPack } from '../../server/packInstall/write'
import { addPackMembers, takenOutRow } from '../../src/api/addPackMembers'
import { routesPort } from '../../src/api/extensions'
import type { ExtensionsPort, Refused } from '../../src/api/extensions'
import { addsList, notAddedLine } from '../../src/extend/packs/addsSaid'
import type { MemberShown } from '../../src/extend/packs/addsSaid'
import { memberLine } from '../../src/extend/packs/card'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { PLAN_SAYS, planMembersOfInstall } from '../../src/extend/packs/planMembers'
import { sameFolder } from '../files'
import type { Where } from '../where'
import { portOf } from './extend'

/**
 * The views and rules of the packs that `superglass pack install` writes, and of those that it finds installed
 * already: what one yes adds and changes of them, and the adding once the packs stand. The command asks (./pack.ts); nothing here asks or prints.
 *
 * A pack that the look read hands a way to read a member of it again: of a folder, through the folder that the
 * look holds; of an address, from the bytes of the one download.
 */

/** A pack whose views and rules an install can add: it brings one or more, and hands a way to read each again. */
type Bringing = ShownPack & { members: MemberRead[]; memberAgain: (id: string) => MemberRead | null }

export const bringsMembers = (pack: ShownPack): pack is Bringing => pack.members !== undefined && pack.members.length > 0 && pack.memberAgain !== undefined

/** What an install does with each view and rule of a pack, in the order of the pack. */
export type MembersShown = ReadonlyMap<ShownPack, readonly MemberShown[]>

/**
 * What an install that writes these packs, in this order, does with each of their views and rules, by what the
 * workspace was found to hold. `asks` is whether a person answers a question about them: one that was taken out
 * is added only then, since that ends the way to put it back.
 */
export function membersShown(packs: readonly ShownPack[], held: HeldForPlan | null, replace: boolean, asks: boolean): MembersShown {
  const bringing = held === null ? [] : packs.filter(bringsMembers)
  if (held === null || bringing.length === 0) return new Map()
  const plans = planMembersOfInstall(bringing.map(({ members }) => members.map(({ member }) => member)), held.listing, held.read, replace, () => asks)
  const shown = ({ member: { extension } }: MemberRead, planned: (typeof plans)[number][number]): MemberShown => {
    const stands = held.read.find(({ id }) => id === extension.id)
    return {
      id: extension.id,
      kind: extension.kind,
      name: extension.name,
      does: planned.does,
      ...(planned.why !== undefined && { why: planned.why }),
      ...(planned.takenOut && { takenOut: true }),
      ...(planned.does === 'change' && { on: stands?.on !== false, offered: stands?.accepted === false }),
    }
  }
  return new Map(bringing.map((pack, at) => [pack, pack.members.map((one, member) => shown(one, plans[at][member]))]))
}

/** Whether a yes would add or change one of these. */
export const addsAny = (shown: MembersShown): boolean => addsList([...shown.values()].flat()).length > 0

/** Of packs that are installed already: those with a view or a rule that a yes would add, or change where what stands is replaced. Each is planned alone. */
export const standWithout = (packs: readonly ShownPack[], held: HeldForPlan | null, replace: boolean, asks: boolean): ShownPack[] => packs.filter((pack) => addsAny(membersShown([pack], held, replace, asks)))

/** The line of a list that says how each file is added by hand, with the files that it counts: for as many as a pack brings. */
const BY_HAND: ReadonlyMap<string, number> = new Map(Array.from({ length: PACK_LIMITS.extensionFiles }, (_, at) => [LEFT_SAYS.extensionsNotAdded(at + 1), at + 1]))

/** What was left out of a pack, with that line said of the files alone that are not among `others`: those that are added already, or every one where a question for them comes after the list. */
export const byHandWithout = (left: readonly string[], others: number): string[] =>
  left.flatMap((line) => {
    const files = BY_HAND.get(line)
    if (files === undefined) return [line]
    return files > others ? [LEFT_SAYS.extensionsNotAdded(files - others)] : []
  })

/** Why a view or a rule was not added, where it was not tried. */
export const NOT_ADDED_SAYS = {
  packNotInstalled: 'Its pack was not installed, so this was not tried.',
  nobodyAsked: 'No person could be asked.',
  otherWorkspace: 'The server at this address now serves another workspace than the one you were shown, so nothing was sent to it.',
  noHealth: 'The server did not say which workspace it serves now, so nothing was sent to it.',
} as const

/** What became of one member, as `--json` says it. */
export interface MemberJson {
  pack: string
  id: string
  kind: string
  name: string
  says: string
}

const jsonOf = (pack: ShownPack, { id, kind, name }: Pick<MemberShown, 'id' | 'kind' | 'name'>, says: string): MemberJson => ({ pack: pack.row.id, id, kind, name, says })

/** The members that are not added where nothing is asked of the shelf: one that would be added or changed with `why`, one that is left with its own sentence, and none that is the same as what stands. */
export function noneAdded(shown: MembersShown, why: string | null): MemberJson[] {
  return [...shown].flatMap(([pack, members]) =>
    members.flatMap((member) => {
      if (member.does === 'left') return [jsonOf(pack, member, member.why ?? PLAN_SAYS.unknown)]
      return member.does === 'same' || why === null ? [] : [jsonOf(pack, member, why)]
    }),
  )
}

export interface MembersAdded {
  added: MemberJson[]
  notAdded: MemberJson[]
  /** A line for each: added, changed, not added with why, or that it is not known; none for one that is the same as what stands. */
  lines: string[]
  /** Whether each member that was shown as added or changed was. */
  every: boolean
}

export interface AddMembersAsk {
  /** The place of the workspace as the command resolved it, and its folder. */
  where: Where
  workspace: string
  /** What was shown before the yes, for each pack that was chosen. */
  shown: MembersShown
  /** What the workspace held when that was shown. */
  held: HeldForPlan | null
  /** The packs that stand by now. */
  standing: ReadonlySet<ShownPack>
  replace: boolean
}

/** A sentence that the shelf may answer in several lines, on one. */
const onOneLine = (says: string): string => says.replaceAll(/\s*\n\s*/g, ' ')

/** How long the answer of one put is waited for, in ms. */
const PUT_WITHIN = 30_000
/** The most bytes of that answer that are read. An honest one holds the extension: as many letters as its file may have, six bytes each where every one is written by its number, with room for what is said beside it. */
const PUT_MOST = 8 * PACK_LIMITS.extensionBytes

/** The shelf that the members are put on. The place is opened at the first put: a workspace where nothing is put is not opened to write. */
function shelfOf(where: Where, workspace: string): Pick<ExtensionsPort, 'put'> {
  let port: Promise<ExtensionsPort> | undefined
  const opened = async (): Promise<ExtensionsPort> => (where.kind === 'server' ? routesPort((method, path, body) => where.client.request(method, path, body, PUT_WITHIN, PUT_MOST)) : portOf(where))
  const refused = (error: string): Refused => ({ ok: false, status: 409, error })
  return {
    put: async (...handed) => {
      if (where.kind === 'server') {
        // Asked before each put: it goes to the workspace that was shown and to no other.
        const now = await where.client.health()
        if (now === null) return refused(NOT_ADDED_SAYS.noHealth)
        if (!(await sameFolder(now.workspace, workspace))) return refused(NOT_ADDED_SAYS.otherWorkspace)
      }
      return (await (port ??= opened())).put(...handed)
    },
  }
}

/** Adds the views and rules of the packs that stand, as they were shown, through the port of `superglass extension`; those of a pack that does not stand are said as not tried. */
export async function membersAdded({ where, workspace, shown, held, standing, replace }: AddMembersAsk): Promise<MembersAdded> {
  const packs = [...shown.keys()].filter(bringsMembers).filter((pack) => standing.has(pack))
  const shownOf = (pack: ShownPack): readonly MemberShown[] => shown.get(pack) ?? []
  const became = await addPackMembers({
    port: shelfOf(where, workspace),
    held: (ids) => heldForPlan(workspace, ids),
    packs: packs.map(({ members }) => members),
    shown: packs.map((pack) => shownOf(pack).map(({ does }) => does)),
    takenOutShown: new Map(packs.flatMap((pack) => shownOf(pack).flatMap(({ id, takenOut }) => (takenOut ? [[id, takenOutRow(held?.listing, id)] as const] : [])))),
    asShown: held?.read,
    readAgain: async ({ pack, id }) => packs[pack].memberAgain(id),
    replace,
  })
  // One that the question said as left keeps the sentence of the question.
  const says = (one: { says: string }, member: MemberShown): string => onOneLine(member.does === 'left' ? (member.why ?? PLAN_SAYS.unknown) : one.says)
  const said = became.packs.flatMap((members, at) => members.map((one, member) => ({ pack: packs[at], one, member: shownOf(packs[at])[member] })))
  const added = said.filter(({ one }) => one.became === 'added' || one.became === 'changed')
  const notAdded = said.filter(({ one }) => one.became === 'notAdded' || one.became === 'notKnown')
  const lineOf = ({ one, member }: (typeof said)[number]): string[] => {
    if (one.became === 'same') return []
    if (one.became === 'notAdded') return [notAddedLine(member, says(one, member))]
    return [one.became === 'notKnown' ? memberLine({ ...member, says: one.says }) : says(one, member)]
  }
  const notTried = noneAdded(new Map([...shown].filter(([pack]) => !standing.has(pack))), NOT_ADDED_SAYS.packNotInstalled)
  return {
    added: added.map(({ pack, one, member }) => jsonOf(pack, member, says(one, member))),
    notAdded: [...notAdded.map(({ pack, one, member }) => jsonOf(pack, member, says(one, member))), ...notTried],
    lines: [...said.flatMap(lineOf), ...notTried.map((one) => notAddedLine(one, one.says))],
    every: notAdded.every(({ member }) => member.does === 'left'),
  }
}
