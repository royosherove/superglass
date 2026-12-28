import { EXTENSION_LIMITS, isExtensionId, isRecord, SAID } from '../format'
import type { Extension } from '../format'
import { CARD_SAYS, lettersAlone, looksAlike } from './card'
import { drawAlike, nameDrawn } from './drawAlike'
import type { NameDrawn } from './drawAlike'
import { PACK_LIMITS } from './manifest'
import type { PackMember } from './packExtensions'
import { onADisk } from './packPath'
import { NAME_SHOWS_NOTHING, shown } from './whatDraws'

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
  /** The note of its line, where its name has letters that can look like other letters or shows nothing. */
  note?: string
  /** Of one that is added: true where one of its id was taken out, which can no longer be put back once this one is added. */
  takenOut?: true
}

/** Why a member is left. Fixed words: no sentence says a name, an id or a word of a pack or of what stands. */
export const PLAN_SAYS = {
  shipsName: 'The app ships one under this name, and a pack adds nothing under a name that ships.',
  shipsNameDrawn: 'Its name reads as the name of one that the app ships, written in other letters, and a pack adds nothing under such a name.',
  shipsId: 'The app ships one under this id, and a pack adds nothing under an id that ships.',
  unread: 'A file that the app does not read is kept under this id.',
  otherKind: 'An extension of another kind is kept under this id, and an extension keeps its kind: take that one out first.',
  takenOut: 'One of this id was taken out and can still be put back: adding this one would end that.',
  added: 'One of this id is added already and differs from this one.',
  offered: 'One of this id is offered and not added.',
  keptNameDrawn: 'Its name reads as the name of one that is kept here, written in other letters, and a pack adds nothing under such a name.',
  keptName: 'One that is kept here has this name under another id, and a pack adds no second one under a name that is kept.',
  full: `The workspace would hold more than ${EXTENSION_LIMITS.extensions} extensions, the most there can be: take one out first.`,
  linked: '"extensions" in the workspace is a link, not a real folder, so nothing is kept there.',
  second: 'A member before it in this pack has the same id.',
  earlierPack: 'A pack before this one in the same install brings one of this id.',
  earlierNameDrawn: 'Its name reads as the name of one before it in this install, written in other letters, and such a name is added once.',
  earlierName: 'One before it in this install has this name under another id, and a name is added once.',
  pastTheMost: `A pack brings ${PACK_LIMITS.extensionFiles} extensions at the most, and this one comes after them.`,
  unknown: 'What the workspace holds could not be read, so nothing is added.',
  notAMember: 'This is not a view or a rule as the check of a pack reads one.',
} as const

/** What stands under an id: null for a file that the door does not read, else its kind, whether a person added it, and its name as it is written where that is a text. */
type Stands = { kind: string; accepted: boolean; name?: string } | null

/**
 * Ids as they are written, and each beside it in the form in which a disk compares names (`onADisk`): a disk
 * may hold two names as one file, so an id that differs from a kept one by its capitals alone is no free id.
 */
class IdsKept {
  private readonly written = new Set<string>()
  /** How many of the written ids have each form. */
  private readonly forms = new Map<string, number>()

  keep(id: string): void {
    if (this.written.has(id)) return
    this.written.add(id)
    const form = onADisk(id)
    this.forms.set(form, (this.forms.get(form) ?? 0) + 1)
  }

  /** Whether an id is kept, as it is written or as a disk compares names. */
  meets(id: string): boolean {
    return this.forms.has(onADisk(id))
  }

  /** Whether an id is kept that a disk compares as this one and that is written otherwise. */
  meetsWrittenOtherwise(id: string): boolean {
    return (this.forms.get(onADisk(id)) ?? 0) > (this.written.has(id) ? 1 : 0)
  }
}

/**
 * Names, each with the id that bears it, found by what they draw as. Under each drawn form a spelling is kept
 * once, however many ids bear it.
 */
class NamesDrawn {
  /** By the drawn form, then by the letters: the name and the id that bears it, or null where more than one does. */
  private readonly spellings = new Map<string, Map<string, { name: NameDrawn; id: string | null }>>()

  keep(name: NameDrawn, id: string): void {
    const drawnSo = this.spellings.get(name.drawn) ?? new Map<string, { name: NameDrawn; id: string | null }>()
    this.spellings.set(name.drawn, drawnSo)
    const spelling = drawnSo.get(name.letters)
    if (!spelling) drawnSo.set(name.letters, { name, id })
    else if (spelling.id !== id) spelling.id = null
  }

  /** How another id bears this name: in its very letters, else in other letters that draw as it; null where none does. */
  bears(name: NameDrawn, id: string): 'its letters' | 'other letters' | null {
    const others = [...(this.spellings.get(name.drawn)?.values() ?? [])].filter((spelling) => spelling.id !== id && drawAlike(spelling.name, name))
    if (others.length === 0) return null
    return others.some((spelling) => spelling.name.letters === name.letters) ? 'its letters' : 'other letters'
  }
}

/** What the workspace holds, as the plan asks it: each list of the listing walked once. */
interface Workspace {
  /** The names of what ships, in their one form (`lettersAlone`). */
  shippedNames: ReadonlySet<string>
  shippedIds: IdsKept
  stands: ReadonlyMap<string, Stands>
  /** The ids of every row of what stands. */
  rows: IdsKept
  /** The names of the rows that passed the door. */
  names: NamesDrawn
  takenOut: IdsKept
  /** The ids of those that the shelf lists as taken out, with what they were; a row that is an id alone is no such one. */
  namedOut: ReadonlySet<string>
  /** How many of what stands passed the door: what the shelf counts against its most. */
  passed: number
  /** Whether the folder of extensions is a link: the shelf writes nothing through one. */
  linked: boolean
}

/** The listing as the plan asks it, or null where a list of it is no list or a row is not what a listing holds. */
function workspaceOf(listing: unknown): Workspace | null {
  if (!isRecord(listing) || !Array.isArray(listing.builtIn) || !Array.isArray(listing.extensions) || !Array.isArray(listing.takenOut)) return null
  if (listing.folderIsLink !== undefined && typeof listing.folderIsLink !== 'boolean') return null
  const shippedNames = new Set<string>()
  const shippedIds = new IdsKept()
  for (const member of listing.builtIn as unknown[]) {
    if (!isRecord(member) || typeof member.id !== 'string' || typeof member.name !== 'string') return null
    shippedIds.keep(member.id)
    shippedNames.add(lettersAlone(member.name))
  }
  const stands = new Map<string, Stands>()
  const rows = new IdsKept()
  const names = new NamesDrawn()
  let passed = 0
  for (const row of listing.extensions as unknown[]) {
    if (!isRecord(row) || typeof row.id !== 'string' || stands.has(row.id)) return null
    rows.keep(row.id)
    if (row.kind === null) {
      stands.set(row.id, null)
      continue
    }
    if (typeof row.kind !== 'string' || typeof row.accepted !== 'boolean') return null
    passed += 1
    // A row that says a fault beside its kind is no row of a listing: the file is not written over on that doubt.
    if (row.fault !== undefined) {
      stands.set(row.id, null)
      continue
    }
    const said = row.name
    const name = typeof said === 'string' ? said : undefined
    if (name !== undefined) names.keep(nameDrawn(name), row.id)
    stands.set(row.id, { kind: row.kind, accepted: row.accepted, name })
  }
  const takenOut = new IdsKept()
  const namedOut = new Set<string>()
  for (const gone of listing.takenOut as unknown[]) {
    if (!isRecord(gone) || typeof gone.id !== 'string') return null
    takenOut.keep(gone.id)
    if (typeof gone.kind === 'string') namedOut.add(gone.id)
  }
  return { shippedNames, shippedIds, stands, rows, names, takenOut, namedOut, passed, linked: listing.folderIsLink === true }
}

/** What the port read, by the id that each says of itself. What says no id is passed over, and an id that was read twice has no read. */
export function readById(read: unknown): ReadonlyMap<string, Record<string, unknown>> {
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
export function holdsTheSame(one: unknown, other: unknown): boolean {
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

/** What a file of an extension says of the member itself: every key of a file but the two that say how it is written. */
type MemberKey = Exclude<(typeof SAID)[number], 'format' | 'version'>
const MEMBER_SAYS = SAID.filter((key): key is MemberKey => key !== 'format' && key !== 'version')

/** Whether two extensions say the same member: each key of a file holds the same, the two of its writing apart. No stamp of the shelf is asked. */
export const sameMember = (one: Partial<Record<MemberKey, unknown>>, other: Partial<Record<MemberKey, unknown>>): boolean => MEMBER_SAYS.every((key) => holdsTheSame(one[key], other[key]))

/** What was handed where it is a list, else a list of nothing. */
const listOf = (handed: unknown): readonly unknown[] => (Array.isArray(handed) ? handed : [])

/** The extension of a member where it is what the door makes: an id of an extension, and a kind and a name that are texts. */
function madeByTheDoor(member: unknown): Extension | null {
  const made = isRecord(member) && isRecord(member.extension) ? member.extension : null
  return made && isExtensionId(made.id) && typeof made.kind === 'string' && typeof made.name === 'string' ? (made as unknown as Extension) : null
}

/**
 * The plan of one install for the members of each pack that it would write: one plan a pack, in the order of the
 * packs, each with one answer a member and in their order.
 *
 * - `packs`: the members of each pack. Packs that are no list give no plan, and a pack that is no list an empty one.
 * - `listing`: what the port listed (`ExtensionsPort.list`): what ships, what stands, what was taken out.
 * - `read`: a list of what the port read (`ExtensionsPort.read`) of each id of a member that stands. A row of the
 *   listing carries no content, so a member is compared with what stands added only where its read was handed:
 *   with no read of it nothing was compared, and the member is left as what could not be read.
 * - `replace`: whether the person said that what stands is replaced: `true` itself, and no other value is taken
 *   for it.
 * - `addsTakenOut`: whether one whose id was taken out is added all the same: asked by whoever tells the person
 *   that the one that was taken out can then no longer be put back. Without it every such one is left. It holds
 *   for an id that the shelf lists as taken out in these very letters and that does not stand.
 *
 * A place of a pack that holds nothing is a row like any other: it is left as what is no member.
 *
 * The packs of one install do not stand alone: an id that an earlier pack planned is left in a later pack,
 * whatever became of the first, and what an earlier pack adds counts against the most of a workspace. The most
 * that a pack brings and a second member of one id are counted a pack. The listing and the read are each walked
 * once, however many packs there are.
 *
 * Where two rules hold, the first of these is said. Left, whatever `replace` says: what is no member; a member
 * after the most a pack brings; all, where the listing cannot be read; a second member of one id in its pack; an
 * id that an earlier pack of the install planned; the name or the id of something that ships; an id kept as a file that the door does not read; as another kind; an id that
 * was taken out, unless `addsTakenOut` says that it is added; an id that stands added and of which no read was handed. Then: the same as what stands added:
 * `same`; an id that stands: `change` with `replace`, else left; a name that is one that is kept,
 * then one that this install brings before it: left; a
 * new id past the most of a workspace, with what this install adds before it: left; else `add`. What would be
 * added or changed is left where the listing says that the folder of extensions is a link (`folderIsLink`).
 *
 * A name is that of something that ships by its letters and digits alone (`lettersAlone`), and also where it
 * only draws as one: with each letter of another script turned to the Latin letter that it draws as
 * (`nameDrawn`), under a sentence of its own.
 *
 * A name is one that is kept where another id bears it, in its very letters or in other letters that draw as it
 * (`drawAlike`): each has its sentence. It is asked of a new id, and with `replace` of an id that stands where
 * the member brings a name that is written otherwise than its row's. Then the same is asked of the names that
 * this install adds or changes before it, in this pack and in the packs before.
 *
 * An id is met as it is written and as a disk compares names (`onADisk`): one that ships or was taken out under
 * other capitals is that id, and a row under other capitals is a file that is not read, whatever the row says,
 * since what lies under that name is not written over on a doubt.
 */
export function planMembersOfInstall(packs: readonly (readonly PackMember[])[], listing: unknown, read: unknown, replace: boolean, addsTakenOut: (id: string) => boolean = () => false): MemberPlanned[][] {
  const workspace = workspaceOf(listing)
  const reads = readById(read)
  const earlier = new Set<string>()
  let adds = 0
  /** The names of the members that this install adds or changes. */
  const brought = new NamesDrawn()
  /** Why a name is left that is the name of another or draws as it, one that is kept first; null where no other has it. */
  const nameOfAnother = (name: NameDrawn, id: string): string | null => {
    const kept = workspace?.names.bears(name, id)
    if (kept) return kept === 'its letters' ? PLAN_SAYS.keptName : PLAN_SAYS.keptNameDrawn
    const earlier = brought.bears(name, id)
    return earlier && (earlier === 'its letters' ? PLAN_SAYS.earlierName : PLAN_SAYS.earlierNameDrawn)
  }
  // `Array.from` and not `map`: it gives an empty place of a list its row too.
  return Array.from(listOf(packs), (members) => {
    const planned = new Set<string>()
    const plan = Array.from(listOf(members), (member, index): MemberPlanned => {
      const made = madeByTheDoor(member)
      if (!made) return { id: '', does: 'left', why: PLAN_SAYS.notAMember }
      const { id, kind, name } = made
      const note = looksAlike(name) ? { note: CARD_SAYS.lookAlike } : shown(name) === '' ? { note: NAME_SHOWS_NOTHING } : {}
      const left = (why: string): MemberPlanned => ({ id, does: 'left', why, ...note })
      if (index >= PACK_LIMITS.extensionFiles) return left(PLAN_SAYS.pastTheMost)
      if (!workspace) return left(PLAN_SAYS.unknown)
      if (planned.has(id)) return left(PLAN_SAYS.second)
      planned.add(id)
      if (earlier.has(id)) return left(PLAN_SAYS.earlierPack)
      const drawn = nameDrawn(name)
      if (workspace.shippedNames.has(drawn.letters)) return left(PLAN_SAYS.shipsName)
      if (workspace.shippedNames.has(drawn.drawn)) return left(PLAN_SAYS.shipsNameDrawn)
      if (workspace.shippedIds.meets(id)) return left(PLAN_SAYS.shipsId)
      const stands = workspace.stands.get(id)
      if (stands === null || workspace.rows.meetsWrittenOtherwise(id)) return left(PLAN_SAYS.unread)
      if (stands && stands.kind !== kind) return left(PLAN_SAYS.otherKind)
      const out = workspace.takenOut.meets(id)
      if (out && (stands || !workspace.namedOut.has(id) || workspace.takenOut.meetsWrittenOtherwise(id) || !addsTakenOut(id))) return left(PLAN_SAYS.takenOut)
      if (stands) {
        if (stands.accepted) {
          const kept = reads.get(id)
          // No read of what stands added was handed: nothing was compared, so nothing is said of a difference.
          if (!kept) return left(PLAN_SAYS.unknown)
          if (sameMember(made, kept)) return { id, does: 'same', ...note }
        }
        if (replace !== true) return left(stands.accepted ? PLAN_SAYS.added : PLAN_SAYS.offered)
        const taken = stands.name === name ? null : nameOfAnother(drawn, id)
        if (taken) return left(taken)
        if (workspace.linked) return left(PLAN_SAYS.linked)
        brought.keep(drawn, id)
        return { id, does: 'change', ...note }
      }
      const taken = nameOfAnother(drawn, id)
      if (taken) return left(taken)
      if (workspace.passed + adds >= EXTENSION_LIMITS.extensions) return left(PLAN_SAYS.full)
      if (workspace.linked) return left(PLAN_SAYS.linked)
      adds += 1
      brought.keep(drawn, id)
      return { id, does: 'add', ...note, ...(out && { takenOut: true as const }) }
    })
    for (const id of planned) earlier.add(id)
    return plan
  })
}

/** The plan of an install of one pack for its members: `planMembersOfInstall` asked with that pack alone. Members that are no list give an empty plan. */
export function planMembers(members: readonly PackMember[], listing: unknown, read: unknown, replace: boolean, addsTakenOut?: (id: string) => boolean): MemberPlanned[] {
  return planMembersOfInstall([members], listing, read, replace, addsTakenOut)[0]
}
