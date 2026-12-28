import { isExtensionId, isRecord } from '../extend/format'
import type { Extension } from '../extend/format'
import { byNumber } from '../extend/packs/card'
import type { PackMember } from '../extend/packs/packExtensions'
import { PLAN_SAYS, planMembers, planMembersOfInstall } from '../extend/packs/planMembers'
import type { MemberDoes, MemberPlanned } from '../extend/packs/planMembers'
import type { ShelfAnswer } from '../extend/shelf'
import { putSaid } from './extensions'
import type { ExtensionsPort } from './extensions'
import { quotedName } from './traces'
import { withoutUnseen } from './unseen'

/**
 * Adds the views and rules of the packs that an install wrote, through the port of a shelf, as the yes of a
 * person, and says what became of each: added, changed, the same, not added with why, or not known.
 *
 * - WHAT THE PERSON WAS SHOWN OF EACH MEMBER IS HANDED IN. One that was shown as left, or not shown, is not
 *   added: it is not planned either, so it takes no id and no place from another.
 * - THE PLAN IS MADE HERE, AT THE ADDING (`planMembersOfInstall`), for the others of the packs that are handed
 *   and of no other, with what the workspace holds at this moment. A member is put only where it does what was
 *   shown.
 * - EACH MEMBER THAT THE PLAN ADDS OR CHANGES is read again and held to the SHA-256 and to the member that
 *   were handed; then the workspace is asked again what it holds, and that one member is planned anew by it: its
 *   id, its name and its place. It is put once, as it was read again, with a person's accept and with no merge,
 *   where the answer is the same and, for a change, what is kept is key for key what it was when the person was
 *   shown it: one that was changed or switched meanwhile is left.
 * - WHAT THE SHELF ANSWERED IS WHAT IS SAID, in the sentences of `setExtension` (`putSaid`), with the name that
 *   it answered in quotation marks. A member that is refused is said in the sentence of the refusal, and the
 *   members after it go on. Nothing is rolled back.
 * - AN APP THAT GAVE NO ANSWER IS NOT ASKED AGAIN: after a put of which it is not known what the shelf did, no
 *   other member is put. Each that would have been is said as not tried, with the way to add it later.
 * - NOTHING IS THROWN: an asker or a port that throws, or that answers what is no answer, is a member that is
 *   not said as added. After a put with no answer that can be read it is not known what the shelf did, and that
 *   is what is said.
 *
 * The bounds are those of the plan and of the shelf: twelve members a pack, forty extensions in a workspace,
 * and the check of the door and of the kind at the put.
 *
 * Pure: no disk, no clock and no network of its own. It makes no path and names no file.
 */

/** A member of a pack as it was read: the member that the door made, and the SHA-256 of the bytes of its file. */
export interface MemberAsRead {
  member: PackMember
  sha256: string
}

/** What a workspace holds, as the plan is handed it: its listing, or none where it cannot be listed, and what was read of the ids that stand. */
export interface HeldForAdding {
  listing: unknown
  read: unknown
}

/** Which member is read again: the place of its pack among those handed, its place in that pack, and its id. */
export interface MemberPlace {
  pack: number
  member: number
  id: string
}

export interface PackMembersAsk {
  /** The shelf. It is asked to put, and nothing else. */
  port: Pick<ExtensionsPort, 'put'>
  /** What the workspace holds: asked once with the id of every member that is planned, and again with the one id before each put. */
  held: (ids: readonly string[]) => Promise<HeldForAdding>
  /** The members of each pack that was written, pack by pack in the order of the writing. */
  packs: readonly (readonly MemberAsRead[])[]
  /** What the person was shown that the install does with each of those members, before the yes: in the same places. */
  shown: readonly (readonly MemberDoes[])[]
  /** Those that were shown as taken out before, by their ids, each as the listing had it then (`takenOutRow`): one that was taken out and is not among them, or is another by now, is left. */
  takenOutShown?: ReadonlyMap<string, unknown>
  /** What was read of the members that stood when that was shown: a change is held to it. */
  asShown: unknown
  /** A member read again, with the SHA-256 of the bytes read again, or nothing where it cannot be read. */
  readAgain: (place: MemberPlace) => Promise<MemberAsRead | null | undefined>
  /** Whether what stands is replaced: `true` itself, and no other value is taken for it. */
  replace: boolean
}

export type MemberBecame = 'added' | 'changed' | 'same' | 'notAdded' | 'notKnown'

/** What became of one member: its id, kind and name as the door made them ('' for what is no member), and one sentence. */
export interface MemberSaid {
  id: string
  kind: string
  name: string
  became: MemberBecame
  says: string
}

/** A member with the place of its pack among those handed. */
export interface MemberOfPack extends MemberSaid {
  pack: number
}

export interface PackMembersAdded {
  /** One list a pack, in the order handed, with one answer a member in its order. */
  packs: MemberSaid[][]
  /** The members that the shelf answered as added or changed. */
  added: MemberOfPack[]
  /** The members that were not added, or of which it is not known. One that is the same as what stands is in neither list. */
  notAdded: MemberOfPack[]
}

/** The sentences of the adding. Fixed words: none says a name or an id. */
export const ADD_SAYS = {
  notShown: 'What was shown before the yes did not say that this one is added, so it is not added.',
  same: 'The same one is added already: nothing changes.',
  readAgain: 'Its file did not read the same a second time, so it is not added.',
  keptMoved: 'What is kept under this id is not what it was when this was shown, so it is not added.',
  notTried: 'The app did not say whether one before it was added, so it was not tried. Run the command again to be asked for it.',
  noAnswer: 'No answer came back that can be read, so it is not known whether it was added: File, Extensions shows what is added.',
} as const

/** What a file of an extension says of a member: two members are the same where each of these is. */
const MEMBER_SAYS = ['id', 'kind', 'contract', 'name', 'about', 'content'] as const

/** What is sent to the shelf of a member: the keys of a file, and no stamp of whoever keeps it. */
const SENT = ['format', 'version', ...MEMBER_SAYS] as const

/**
 * Whether two values of plain data hold the same, whatever the order of their keys. It walks by a list of its
 * own: each step takes one pair off it.
 */
export function holdsTheSame(one: unknown, other: unknown): boolean {
  const left: [unknown, unknown][] = [[one, other]]
  while (left.length > 0) {
    const [a, b] = left.pop()!
    if (a === b) continue
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false
    const keys = Object.keys(a)
    if (keys.length !== Object.keys(b).length) return false
    for (const key of keys) {
      if (!Object.hasOwn(b, key)) return false
      left.push([(a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]])
    }
  }
  return true
}

/** Whether two extensions say the same member: the same id, kind, contract, name, about and content. */
export function sameMember(one: Record<string, unknown>, other: Record<string, unknown>): boolean {
  return MEMBER_SAYS.every((key) => holdsTheSame(one[key], other[key]))
}

/** What was handed where it is a list, else a list of nothing; a place that holds nothing is a row too. */
const listOf = (handed: unknown): unknown[] => (Array.isArray(handed) ? Array.from(handed as unknown[]) : [])

/** The extension of what was handed as a member, where it is what the door makes: an id of an extension, and a kind and a name that are texts. */
function extensionOf(handed: unknown): Extension | null {
  const member = isRecord(handed) && isRecord(handed.member) ? handed.member : null
  const made = member && isRecord(member.extension) ? member.extension : null
  return made && isExtensionId(made.id) && typeof made.kind === 'string' && typeof made.name === 'string' ? (made as unknown as Extension) : null
}

/** What an asker answers, or nothing where it throws. */
async function answerOf<T>(ask: () => Promise<T>): Promise<T | undefined> {
  try {
    return await ask()
  } catch {
    return undefined
  }
}

/** What the port read for the plan, by id. An id that was read twice has no read. */
function readsById(read: unknown): ReadonlyMap<string, Record<string, unknown>> {
  const byId = new Map<string, Record<string, unknown>>()
  const twice = new Set<string>()
  for (const one of listOf(read)) {
    if (!isRecord(one) || !isExtensionId(one.id)) continue
    if (byId.has(one.id)) twice.add(one.id)
    else byId.set(one.id, one)
  }
  for (const id of twice) byId.delete(id)
  return byId
}

/** The member read again, where it is the member that was handed under the SHA-256 that was handed. */
function sameAgain(again: unknown, handed: unknown, made: Extension): Extension | null {
  const sha256 = isRecord(handed) ? handed.sha256 : undefined
  const read = extensionOf(again)
  if (!read || typeof sha256 !== 'string' || !isRecord(again) || again.sha256 !== sha256) return null
  return sameMember(read as unknown as Record<string, unknown>, made as unknown as Record<string, unknown>) ? read : null
}

/** What a member was shown to do where the person's yes was a yes to it; one that is the same stands already. */
const SHOWN_AS_ADDED: ReadonlySet<unknown> = new Set<MemberDoes>(['add', 'change', 'same'])

const everyIsText = (list: unknown): boolean => Array.isArray(list) && list.every((one) => typeof one === 'string')

/** What a put answered, where it is an answer of a shelf about this id; else nothing. */
function shelfAnswerOf(answer: unknown, id: string): ShelfAnswer | undefined {
  if (!isRecord(answer)) return undefined
  if (answer.ok === false) {
    const said = typeof answer.status === 'number' && typeof answer.error === 'string' && (answer.problems === undefined || everyIsText(answer.problems))
    return said ? (answer as unknown as ShelfAnswer) : undefined
  }
  const kept = answer.ok === true && answer.id === id && typeof answer.what === 'string' && isRecord(answer.extension) && typeof answer.extension.name === 'string' && everyIsText(answer.notes)
  return kept ? (answer as unknown as ShelfAnswer) : undefined
}

/** What an asker of the workspace answered; a workspace that cannot be listed where that is no answer. */
const heldOf = (held: unknown): HeldForAdding => (isRecord(held) ? { listing: held.listing, read: held.read } : { listing: null, read: [] })

/** What a shelf answered with the name in it as a sentence says one: in quotation marks, on one line, and each mark that is drawn as nothing by its number, as the line before the question has it. */
const withNameQuoted = (answer: ShelfAnswer): ShelfAnswer => (answer.ok ? { ...answer, extension: { ...answer.extension, name: byNumber(quotedName(withoutUnseen(answer.extension.name))) } } : answer)

/** What was shown of a member, what is planned of it now, and what the workspace held when it was shown: what a member is held to at its put. */
interface HeldTo {
  shown: MemberDoes
  planned: MemberPlanned
  keptWhenShown: ReadonlyMap<string, Record<string, unknown>>
}

/** What a workspace's listing says of the one of an id that was taken out; undefined where it says none. */
export const takenOutRow = (listing: unknown, id: string): unknown => (isRecord(listing) ? listOf(listing.takenOut).find((row) => isRecord(row) && row.id === id) : undefined)

/** Whether the person was shown that one of an id was taken out, and that very one is what can be put back now. */
const takenOutShown = (ask: PackMembersAsk, listing: unknown) => (id: string): boolean => {
  const shown = ask.takenOutShown?.get(id)
  return shown !== undefined && holdsTheSame(shown, takenOutRow(listing, id))
}

/** One member: nothing is asked for one that was not shown as added, that the plan leaves or finds the same, or that comes after a put with no answer; else it is read again, the workspace is asked again, and it is put once. */
async function memberAdded(ask: PackMembersAsk, place: Omit<MemberPlace, 'id'>, handed: unknown, heldTo: HeldTo | null, noAnswerBefore: boolean): Promise<MemberSaid> {
  const made = extensionOf(handed)
  const named = made ? { id: made.id, kind: made.kind, name: made.name } : { id: '', kind: '', name: '' }
  const notAdded = (says: string): MemberSaid => ({ ...named, became: 'notAdded', says })
  if (!heldTo) return notAdded(ADD_SAYS.notShown)
  const { shown, planned, keptWhenShown } = heldTo
  if (!made || planned.does === 'left') return notAdded(planned.why ?? PLAN_SAYS.unknown)
  if (planned.does === 'same') return { ...named, became: 'same', says: ADD_SAYS.same }
  if (planned.does !== shown) return notAdded(ADD_SAYS.keptMoved)
  if (noAnswerBefore) return notAdded(ADD_SAYS.notTried)

  const again = sameAgain(await answerOf(() => ask.readAgain({ ...place, id: made.id })), handed, made)
  if (!again) return notAdded(ADD_SAYS.readAgain)

  const { listing, read } = heldOf(await answerOf(() => ask.held([made.id])))
  const [now] = planMembers([{ extension: again, says: '' }], listing, read, ask.replace, takenOutShown(ask, listing))
  if (now.does === 'left') return notAdded(now.why ?? PLAN_SAYS.unknown)
  const whenShown = keptWhenShown.get(made.id)
  const asItWas = planned.does === 'add' || (whenShown !== undefined && holdsTheSame(readsById(read).get(made.id), whenShown))
  if (now.does !== planned.does || !asItWas) return notAdded(ADD_SAYS.keptMoved)

  const sent = Object.fromEntries(SENT.map((key) => [key, again[key]]))
  const answer = shelfAnswerOf(await answerOf(() => ask.port.put(sent, { accept: true })), made.id)
  if (!answer) return { ...named, became: 'notKnown', says: ADD_SAYS.noAnswer }
  const became: MemberBecame = !answer.ok ? 'notAdded' : answer.what === 'accepted' ? 'added' : answer.what === 'changed' ? 'changed' : 'notAdded'
  return { ...named, became, says: putSaid(withNameQuoted(answer), planned.does === 'change', 'terminal').text }
}

/**
 * Adds the members of the packs that were written, one after the other in the order of the plan, and answers
 * what became of each as plain data.
 */
export async function addPackMembers(ask: PackMembersAsk): Promise<PackMembersAdded> {
  const handed = listOf(ask.packs).map(listOf)
  const shownOf = listOf(ask.shown).map(listOf)
  const toPlan = handed.map((pack, at) => pack.flatMap((one, member) => (SHOWN_AS_ADDED.has(shownOf[at]?.[member]) ? [{ one, member }] : [])))
  const ids = new Set(toPlan.flat().flatMap(({ one }) => extensionOf(one)?.id ?? []))
  const { listing, read } = heldOf(await answerOf(() => ask.held([...ids])))
  const plans = planMembersOfInstall(toPlan.map((pack) => pack.map(({ one }) => (isRecord(one) ? one.member : undefined) as PackMember)), listing, read, ask.replace, takenOutShown(ask, listing))
  const keptWhenShown = readsById(ask.asShown)
  const heldToOf = (pack: number, member: number): HeldTo | null => {
    const at = toPlan[pack].findIndex((one) => one.member === member)
    return at < 0 ? null : { shown: shownOf[pack][member] as MemberDoes, planned: plans[pack][at], keptWhenShown }
  }

  const packs: MemberSaid[][] = []
  let noAnswerYet = false
  for (const [pack, ofPack] of handed.entries()) {
    const said: MemberSaid[] = []
    for (const [member, one] of ofPack.entries()) {
      const became = await memberAdded(ask, { pack, member }, one, heldToOf(pack, member), noAnswerYet)
      noAnswerYet ||= became.became === 'notKnown'
      said.push(became)
    }
    packs.push(said)
  }
  const every = packs.flatMap((said, pack) => said.map((one): MemberOfPack => ({ ...one, pack })))
  return {
    packs,
    added: every.filter((one) => one.became === 'added' || one.became === 'changed'),
    notAdded: every.filter((one) => one.became === 'notAdded' || one.became === 'notKnown'),
  }
}
