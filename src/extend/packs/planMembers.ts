import { EXTENSION_LIMITS, isExtensionId, isRecord } from '../format'
import type { Extension } from '../format'
import { CARD_SAYS, lettersAlone, looksAlike } from './card'
import { PACK_LIMITS } from './manifest'
import type { PackMember } from './packExtensions'

/**
 * What an install of a pack does with each view and rule that the pack brings: added, changed, nothing because
 * the same one stands, or left with the sentence of why.
 *
 * THESE RULES STAND IN FRONT OF THE SHELF, ONCE. The shelf (`Shelf.put`) takes a change of whatever passes the
 * door; an install is stricter, because what it adds was written by a stranger and is added with one yes.
 *
 * Pure: it reads no folder, no clock and no kind, and puts nothing. It is handed the members as the check of a
 * pack made them, what the port of the workspace listed (`ExtensionListing`) and read, as plain data that may
 * have come over a route: every field is asked for what it must be, and on a doubt nothing is added.
 */

/** What an install does with one member. */
export type MemberDoes = 'add' | 'change' | 'same' | 'left'

/** The plan for one member, as plain data. */
export interface MemberPlanned {
  /** Its id as the door made it; '' for what is no member. */
  id: string
  does: MemberDoes
  /** Of one that is left: why, in one sentence. */
  why?: string
  /** The note of the card, where its name has letters that can look like other letters. */
  note?: string
}

/** Why a member is left. Fixed words: no sentence says a name, an id or a word of a pack or of what stands. */
export const PLAN_SAYS = {
  shipsName: 'The app ships one under this name, and a pack adds nothing under a name that ships.',
  shipsId: 'The app ships one under this id, and a pack adds nothing under an id that ships.',
  unread: 'A file that the app does not read is kept under this id: mend that file or move it away, then install again.',
  otherKind: 'An extension of another kind is kept under this id, and an extension keeps its kind: take that one out first.',
  takenOut: 'One of this id was taken out and can still be put back: adding this one would end that.',
  added: 'One of this id is added already: it is changed only where the install is told to replace.',
  offered: 'One of this id is offered already and not added: it is changed only where the install is told to replace.',
  full: `The workspace would hold more than ${EXTENSION_LIMITS.extensions} extensions, the most there can be: take one out first.`,
  second: 'A member before it in this pack has the same id.',
  pastTheMost: `A pack brings ${PACK_LIMITS.extensionFiles} extensions at the most, and this one comes after them.`,
  unknown: 'What the workspace holds could not be read, so nothing is added.',
  notAMember: 'This is not a view or a rule as the check of a pack reads one.',
} as const

/** What stands under an id: null for a file that the door does not read, else its kind and whether a person added it. */
type Stands = { kind: string; accepted: boolean } | null

/** What the workspace holds, as the plan asks it: each list of the listing walked once. */
interface Workspace {
  /** The names of what ships, in their one form (`lettersAlone`). */
  shippedNames: ReadonlySet<string>
  shippedIds: ReadonlySet<string>
  stands: ReadonlyMap<string, Stands>
  takenOut: ReadonlySet<string>
  /** How many of what stands passed the door: what the shelf counts against its most. */
  passed: number
}

/** The listing as the plan asks it, or null where a list of it is no list or a row is not what a listing holds. */
function workspaceOf(listing: unknown): Workspace | null {
  if (!isRecord(listing) || !Array.isArray(listing.builtIn) || !Array.isArray(listing.extensions) || !Array.isArray(listing.takenOut)) return null
  const shippedNames = new Set<string>()
  const shippedIds = new Set<string>()
  for (const member of listing.builtIn as unknown[]) {
    if (!isRecord(member) || typeof member.id !== 'string' || typeof member.name !== 'string') return null
    shippedIds.add(member.id)
    shippedNames.add(lettersAlone(member.name))
  }
  const stands = new Map<string, Stands>()
  let passed = 0
  for (const row of listing.extensions as unknown[]) {
    if (!isRecord(row) || typeof row.id !== 'string' || stands.has(row.id)) return null
    if (row.kind === null) {
      stands.set(row.id, null)
      continue
    }
    if (typeof row.kind !== 'string' || typeof row.accepted !== 'boolean') return null
    passed += 1
    // A row that says a fault beside its kind is no row of a listing: the file is not written over on that doubt.
    stands.set(row.id, row.fault === undefined ? { kind: row.kind, accepted: row.accepted } : null)
  }
  const takenOut = new Set<string>()
  for (const gone of listing.takenOut as unknown[]) {
    if (!isRecord(gone) || typeof gone.id !== 'string') return null
    takenOut.add(gone.id)
  }
  return { shippedNames, shippedIds, stands, takenOut, passed }
}

/** What the port read, by the id that each says of itself. What says no id is passed over, and an id that was read twice has no read. */
function readById(read: unknown): ReadonlyMap<string, Record<string, unknown>> {
  const byId = new Map<string, Record<string, unknown>>()
  const twice = new Set<string>()
  for (const one of Array.isArray(read) ? (read as unknown[]) : []) {
    if (!isRecord(one) || !isExtensionId(one.id)) continue
    if (byId.has(one.id)) twice.add(one.id)
    else byId.set(one.id, one)
  }
  for (const id of twice) byId.delete(id)
  return byId
}

/**
 * Whether two values of plain data hold the same, whatever the order of their keys. It walks by a list of its
 * own, so a deep value does not fall over, and it ends: each step is one value of `one`.
 */
function holdsTheSame(one: unknown, other: unknown): boolean {
  const pairs: [unknown, unknown][] = [[one, other]]
  for (let pair = pairs.pop(); pair; pair = pairs.pop()) {
    const [a, b] = pair
    if (a === b) continue
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false
    const keys = Object.keys(a)
    if (keys.length !== Object.keys(b).length) return false
    for (const key of keys) {
      if (!Object.hasOwn(b, key)) return false
      pairs.push([(a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]])
    }
  }
  return true
}

/** What a file of an extension says beyond its id: a member is the same as what stands where each of these is. No stamp of the shelf is asked. */
const SAID_OF_IT = ['kind', 'contract', 'name', 'about', 'content'] as const

function sameAsRead(member: Extension, read: Record<string, unknown> | undefined): boolean {
  return read !== undefined && SAID_OF_IT.every((key) => holdsTheSame(member[key], read[key]))
}

/** The extension of a member where it is what the door makes: an id of an extension, and a kind and a name that are texts. */
function madeByTheDoor(member: unknown): Extension | null {
  const made = isRecord(member) && isRecord(member.extension) ? member.extension : null
  return made && isExtensionId(made.id) && typeof made.kind === 'string' && typeof made.name === 'string' ? (made as unknown as Extension) : null
}

/**
 * The plan of an install for the members of a pack, one answer a member and in their order.
 *
 * - `listing`: what the port listed (`ExtensionsPort.list`): what ships, what stands, what was taken out.
 * - `read`: a list of what the port read (`ExtensionsPort.read`) of each id of a member that stands. A row of the
 *   listing carries no content, so a member is the same as what stands only where its read was handed.
 * - `replace`: whether the person said that what stands is replaced: `true` itself, and no other value is taken
 *   for it.
 *
 * Members that are no list give an empty plan. A place of the list that holds nothing is a row like any other:
 * it is left as what is no member.
 *
 * Where two rules hold, the first of these is said. Left, whatever `replace` says: what is no member; a member
 * after the most a pack brings; all, where the listing cannot be read; a second member of one id; the name or
 * the id of something that ships; an id kept as a file that the door does not read; as another kind; an id that
 * was taken out. Then: the same as what stands added: `same`; an id that stands: `change` with `replace`, else
 * left; a new id past the most of a workspace, with what this plan adds before it: left; else `add`.
 */
export function planMembers(members: readonly PackMember[], listing: unknown, read: unknown, replace: boolean): MemberPlanned[] {
  const workspace = workspaceOf(listing)
  const reads = readById(read)
  const planned = new Set<string>()
  let adds = 0
  // `Array.from` and not `map`: it gives an empty place of the list its row too.
  const handed: readonly unknown[] = Array.isArray(members) ? members : []
  return Array.from(handed, (member, index): MemberPlanned => {
    const made = madeByTheDoor(member)
    if (!made) return { id: '', does: 'left', why: PLAN_SAYS.notAMember }
    const { id, kind, name } = made
    const note = looksAlike(name) ? { note: CARD_SAYS.lookAlike } : {}
    const left = (why: string): MemberPlanned => ({ id, does: 'left', why, ...note })
    if (index >= PACK_LIMITS.extensionFiles) return left(PLAN_SAYS.pastTheMost)
    if (!workspace) return left(PLAN_SAYS.unknown)
    if (planned.has(id)) return left(PLAN_SAYS.second)
    planned.add(id)
    if (workspace.shippedNames.has(lettersAlone(name))) return left(PLAN_SAYS.shipsName)
    if (workspace.shippedIds.has(id)) return left(PLAN_SAYS.shipsId)
    const stands = workspace.stands.get(id)
    if (stands === null) return left(PLAN_SAYS.unread)
    if (stands && stands.kind !== kind) return left(PLAN_SAYS.otherKind)
    if (workspace.takenOut.has(id)) return left(PLAN_SAYS.takenOut)
    if (stands) {
      if (stands.accepted && sameAsRead(made, reads.get(id))) return { id, does: 'same', ...note }
      return replace === true ? { id, does: 'change', ...note } : left(stands.accepted ? PLAN_SAYS.added : PLAN_SAYS.offered)
    }
    if (workspace.passed + adds >= EXTENSION_LIMITS.extensions) return left(PLAN_SAYS.full)
    adds += 1
    return { id, does: 'add', ...note }
  })
}
