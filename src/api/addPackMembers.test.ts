import { afterEach, describe, expect, it } from 'vitest'
import { EXTENSION_FORMAT, EXTENSION_LIMITS } from '../extend/format'
import type { Extension } from '../extend/format'
import { PACK_LIMITS } from '../extend/packs/manifest'
import { PLAN_SAYS, planMembers, planMembersOfInstall, sameMember } from '../extend/packs/planMembers'
import type { MemberDoes } from '../extend/packs/planMembers'
import { ONLY_THE_PERSON } from '../extend/shelf'
import { ADD_SAYS, addPackMembers } from './addPackMembers'
import type { MemberAsRead, MemberPlace, PackMembersAdded } from './addPackMembers'
import { EXTENSION_WORDS, routesPort } from './extensions'
import type { ExtensionRequest, ExtensionsPort } from './extensions'

/**
 * The adding of the members of packs through a port, by counts: how often the workspace, the reading again and
 * the port are asked. The trade of these rows is a cooperage: staves, hoops and heads of barrels.
 */

type Kept = Record<string, unknown>

/** A member as a look hands it: the extension as a door makes one, and a sum that stands for the SHA-256 of its bytes. */
function stave(id: string, name = `Staves of ${id}`, content: unknown = { rows: [id] }, kind = 'view'): MemberAsRead {
  const extension = { format: EXTENSION_FORMAT, version: 1, id, kind, contract: 1, name, about: 'A count of staves.', by: 'person', made: '', changed: '', accepted: false, on: true, content }
  return { member: { extension: extension as Extension, says: 'It counts staves.' }, sha256: `sum of ${id} ${JSON.stringify(content)}` }
}

/** What a shelf keeps of a member that stands. */
const keptOf = (handed: MemberAsRead, accepted = true): Kept => ({ ...handed.member.extension, by: 'person', made: '2026-03-02T08:00:00Z', changed: '2026-03-02T08:00:00Z', accepted, on: true })

/** What is kept, without one of its keys. */
const without = (kept: Kept, key: string): Kept => Object.fromEntries(Object.entries(kept).filter(([name]) => name !== key))

const COUNTS = { list: 0, read: 0, put: 0, tryOut: 0, setOn: 0, remove: 0, putBack: 0 }

/** The counts of every port that a row made: what is never asked of a port is held after each row. */
const portsAsked: (typeof COUNTS)[] = []

interface Yard {
  /** What stands on the shelf when the function is asked. */
  kept?: Kept[]
  builtIn?: { kind: string; id: string; name: string }[]
  takenOut?: { id: string }[]
  /** Rows of the listing beside what stands. */
  rows?: Kept[]
  /** The listing that the workspace answers in place of the one of the shelf. */
  listing?: unknown
  /** What the workspace answers whole, in place of a listing and a read. */
  held?: () => Promise<unknown>
  /** The same by the number of the asking, from 1; undefined for the answer of the shelf. */
  heldAs?: (number: number) => unknown
  /** What the person was shown of each member, in place of what the plan of the packs answers. */
  shown?: unknown
  /** The ids that the person was shown as taken out. */
  takenOutShown?: ReadonlyMap<string, unknown>
  /** What was read of the members when that was shown, in place of what stands when the adding is asked. */
  asShown?: unknown
  /** What a put answers, by its number from 1; undefined for the answer of the shelf. */
  putAs?: (sent: Kept, number: number) => unknown
  /** What the reading again answers, in place of the member that was handed. */
  again?: (place: MemberPlace, handed: MemberAsRead) => unknown
}

/** What a person was shown of the members: what the plan of the packs answers, and of one that it leaves that it is added, so that the row meets the plan at the adding. */
function shownOf(packs: readonly (readonly MemberAsRead[])[], listing: unknown, read: unknown, replace: unknown): MemberDoes[][] {
  return (Array.isArray(packs) ? packs : []).map((pack: unknown) => {
    const [plan = []] = planMembersOfInstall([Array.isArray(pack) ? Array.from(pack, (one) => one?.member) : []], listing, read, replace === true)
    return plan.map(({ does }) => (does === 'left' ? 'add' : does))
  })
}

/** A shelf of the row behind a port that counts, a workspace that counts and a reading again that counts. */
function cooperage(yard: Yard = {}) {
  const shelf = new Map((yard.kept ?? []).map((one) => [one.id as string, one]))
  const counts = { ...COUNTS }
  portsAsked.push(counts)
  const puts: { sent: Kept; options: unknown }[] = []
  const never = async (): Promise<never> => {
    throw new Error('not asked')
  }
  const port: ExtensionsPort = {
    list: () => ((counts.list += 1), never()),
    tryOut: () => ((counts.tryOut += 1), never()),
    setOn: () => ((counts.setOn += 1), never()),
    remove: () => ((counts.remove += 1), never()),
    putBack: () => ((counts.putBack += 1), never()),
    read: () => ((counts.read += 1), never()),
    put: async (extension, options) => {
      counts.put += 1
      const sent = extension as Kept
      puts.push({ sent, options })
      const answer = yard.putAs?.(sent, counts.put)
      if (answer !== undefined) return answer as never
      const before = shelf.get(sent.id as string)
      const next = { ...sent, by: 'person', made: 'then', changed: 'now', accepted: true, on: true }
      shelf.set(sent.id as string, next)
      return { ok: true, id: sent.id, what: before?.accepted ? 'changed' : 'accepted', extension: next, notes: [] } as never
    },
  }
  const heldAsked: (readonly string[])[] = []
  const againAsked: MemberPlace[] = []
  const listing = (): unknown =>
    'listing' in yard ? yard.listing : { kinds: [], builtIn: yard.builtIn ?? [], extensions: [...shelf.values(), ...(yard.rows ?? [])], takenOut: yard.takenOut ?? [] }
  return {
    counts,
    puts,
    heldAsked,
    againAsked,
    listing,
    add: (packs: readonly (readonly MemberAsRead[])[], replace: unknown = false): Promise<PackMembersAdded> =>
      addPackMembers({
        port,
        packs,
        replace: replace as boolean,
        shown: ('shown' in yard ? yard.shown : shownOf(packs, listing(), [...shelf.values()], replace)) as MemberDoes[][],
        takenOutShown: yard.takenOutShown,
        asShown: 'asShown' in yard ? yard.asShown : [...shelf.values()],
        held: async (ids) => {
          heldAsked.push(ids)
          const instead = yard.heldAs?.(heldAsked.length)
          if (instead !== undefined) return instead as never
          return (yard.held ? await yard.held() : { listing: listing(), read: ids.flatMap((id) => shelf.get(id) ?? []) }) as never
        },
        readAgain: async (place) => {
          againAsked.push(place)
          const handed = packs[place.pack][place.member]
          return (yard.again ? yard.again(place, handed) : handed) as MemberAsRead
        },
      }),
  }
}

afterEach(() => {
  for (const { list, read, tryOut, setOn, remove, putBack } of portsAsked.splice(0)) expect({ list, read, tryOut, setOn, remove, putBack }).toEqual({ list: 0, read: 0, tryOut: 0, setOn: 0, remove: 0, putBack: 0 })
})

const notAdded = (handed: MemberAsRead, says: string) => ({ id: handed.member.extension.id, kind: 'view', name: handed.member.extension.name, became: 'notAdded', says })
const notKnown = (handed: MemberAsRead) => ({ ...notAdded(handed, ADD_SAYS.noAnswer), became: 'notKnown' })
const added = (handed: MemberAsRead) => ({ id: handed.member.extension.id, kind: 'view', name: handed.member.extension.name, became: 'added', says: EXTENSION_WORDS.added(`"${handed.member.extension.name}"`) })

/** As many members as stand, each under an id of its own. */
const standing = (count: number): Kept[] => Array.from({ length: count }, (_, at) => keptOf(stave(`x-stood-${at}`)))

describe('the plan is made at the adding, for the packs that are handed', () => {
  it('a workspace of 39 and two of three packs: the member that was shown as left stays out and takes no place, and the one that was shown as added is added', async () => {
    const shipped = { kind: 'view', id: 'tally', name: 'Tally of hoops' }
    const [first, second, third] = [[stave('x-hoop', 'Tally of hoops')], [stave('x-hoop', 'Hoops by size')], [stave('x-head')]]
    const yard = cooperage({ kept: standing(39), builtIn: [shipped], shown: [['left'], ['add']] })
    expect(planMembersOfInstall([first, second, third].map((pack) => pack.map((one) => one.member)), yard.listing(), [], false).map((plan) => plan.map((one) => one.why ?? one.does))).toEqual([
      [PLAN_SAYS.shipsName],
      [PLAN_SAYS.earlierPack],
      ['add'],
    ])
    const answer = await yard.add([second, third])
    expect(answer.packs).toEqual([[notAdded(second[0], PLAN_SAYS.full)], [added(third[0])]])
    expect(answer.added).toEqual([{ ...added(third[0]), pack: 1 }])
    expect(answer.notAdded).toEqual([{ ...notAdded(second[0], PLAN_SAYS.full), pack: 0 }])
    expect(yard.heldAsked).toEqual([['x-head'], ['x-head'], ['x-hoop']])
    expect([yard.againAsked, yard.counts.put]).toEqual([[{ pack: 1, member: 0, id: 'x-head' }], 1])
  })

  it.each<[string, Yard, string]>([
    ['another one stands under its id', { kept: [keptOf(stave('x-hoop', 'Hoops kept'))] }, PLAN_SAYS.added],
    ['the same one stands under its id', { kept: [keptOf(stave('x-hoop'))] }, ADD_SAYS.same],
    ['nothing is in its way any more', {}, ADD_SAYS.freeNow],
    ['the workspace gives no answer', { heldAs: (time) => (time === 3 ? null : undefined) }, PLAN_SAYS.unknown],
  ])('one that was shown as left is not added, and says what holds after the last put: %s', async (_what, held, says) => {
    const yard = cooperage({ ...held, shown: [['left', 'add']] })
    const [hoop, head] = [stave('x-hoop'), stave('x-head')]
    expect((await yard.add([[hoop, head]])).packs).toEqual([[notAdded(hoop, says), added(head)]])
    expect([yard.heldAsked, yard.counts.put]).toEqual([[['x-head'], ['x-head'], ['x-hoop']], 1])
  })

  it('one that was shown as left where the last place was taken says the most of a workspace', async () => {
    const yard = cooperage({ kept: standing(39), shown: [['add', 'left']] })
    const [hoop, head] = [stave('x-hoop'), stave('x-head')]
    expect((await yard.add([[hoop, head]])).packs).toEqual([[added(hoop), notAdded(head, PLAN_SAYS.full)]])
  })

  it('two packs with one id: added for the first, not added for the second, one put', async () => {
    const yard = cooperage()
    const [first, second] = [[stave('x-hoop')], [stave('x-hoop', 'Hoops again')]]
    expect((await yard.add([first, second])).packs).toEqual([[added(first[0])], [notAdded(second[0], PLAN_SAYS.earlierPack)]])
    expect(yard.counts.put).toBe(1)
  })

  it('twelve packs of twelve into an empty workspace: forty are added, and the workspace is asked once and then once a put', async () => {
    const yard = cooperage()
    const packs = Array.from({ length: 12 }, (_, pack) => Array.from({ length: 12 }, (_, member) => stave(`x-cask-${pack}-${member}`, `Cask ${member} of ${pack}`)))
    const answer = await yard.add(packs)
    expect([answer.added.length, answer.notAdded.length]).toEqual([EXTENSION_LIMITS.extensions, 144 - EXTENSION_LIMITS.extensions])
    expect(new Set(answer.notAdded.map((one) => one.says))).toEqual(new Set([PLAN_SAYS.full]))
    expect([yard.heldAsked.length, yard.heldAsked[0].length, yard.againAsked.length, yard.counts.put]).toEqual([41, 144, 40, 40])
    expect(new Set(yard.heldAsked.slice(1).map((ids) => ids.length))).toEqual(new Set([1]))
  })

  it.each([
    ['a listing that is none', { listing: null }],
    ['a workspace that throws', { held: () => Promise.reject(new Error('the disk said no')) }],
    ['a workspace that answers a text', { held: async () => 'forty' }],
    ['a workspace that answers nothing', { held: async () => undefined }],
  ] as [string, Yard][])('%s: every member is not added, and nothing is asked for one', async (_, held) => {
    const yard = cooperage(held)
    const packs = [[stave('x-hoop'), stave('x-head')], [stave('x-bung')]]
    const answer = await yard.add(packs, true)
    expect(answer.packs.flat().map((one) => [one.became, one.says])).toEqual(Array(3).fill(['notAdded', PLAN_SAYS.unknown]))
    expect([answer.added, yard.againAsked.length, yard.heldAsked.length, yard.counts.put]).toEqual([[], 0, 1, 0])
  })
})

describe('a member that the plan leaves is not added in the sentence of the plan, and nothing is asked for it', () => {
  const hoop = stave('x-hoop', 'Hoops by size')
  const other = stave('x-hoop', 'Hoops by size', { rows: ['other'] })
  /** "Tally" with a letter of Cyrillic for its a (1072), and "Tally" in small capitals of Latin. */
  const drawn = `T${String.fromCharCode(1072)}lly`
  const smallCapitals = String.fromCharCode(7451, 7424, 671, 671, 655)
  const cases: [keyof typeof PLAN_SAYS, Yard, MemberAsRead[][], number][] = [
    ['shipsName', { builtIn: [{ kind: 'view', id: 'tally', name: 'Hoops by size' }] }, [[hoop]], 0],
    ['shipsNameDrawn', { builtIn: [{ kind: 'view', id: 'tally', name: 'Tally' }] }, [[stave('x-hoop', drawn)]], 0],
    ['shipsId', { builtIn: [{ kind: 'view', id: 'x-hoop', name: 'Tally' }] }, [[hoop]], 0],
    ['unread', { rows: [{ id: 'x-hoop', kind: null }] }, [[hoop]], 0],
    ['otherKind', { kept: [{ ...keptOf(hoop), kind: 'rule' }] }, [[hoop]], 0],
    ['takenOut', { takenOut: [{ id: 'x-hoop' }] }, [[hoop]], 0],
    ['added', { kept: [keptOf(other)] }, [[hoop]], 0],
    ['offered', { kept: [keptOf(other, false)] }, [[hoop]], 0],
    ['keptNameDrawn', { kept: [keptOf(stave('x-stood', 'Tally'))] }, [[stave('x-hoop', smallCapitals)]], 0],
    ['keptName', { kept: [keptOf(stave('x-stood', 'Hoops by size'))] }, [[hoop]], 0],
    ['full', { kept: standing(EXTENSION_LIMITS.extensions) }, [[hoop]], 0],
    ['linked', { listing: { builtIn: [], extensions: [], takenOut: [], folderIsLink: true } }, [[hoop]], 0],
    ['second', {}, [[stave('x-head'), stave('x-bung'), stave('x-bung', 'Bungs again')]], 2],
    ['earlierPack', {}, [[stave('x-bung')], [stave('x-bung', 'Bungs again')]], 1],
    ['earlierNameDrawn', {}, [[stave('x-bung', 'Tally')], [stave('x-hoop', smallCapitals)]], 1],
    ['earlierName', {}, [[stave('x-bung', 'Hoops by size')], [hoop]], 1],
    ['pastTheMost', {}, [Array.from({ length: PACK_LIMITS.extensionFiles + 1 }, (_, at) => stave(`x-ring-${at}`))], PACK_LIMITS.extensionFiles],
    ['unknown', { listing: 'no list' }, [[hoop]], 0],
    ['notAMember', {}, [['a text' as unknown as MemberAsRead]], 0],
  ]

  it('has a row for every sentence of the plan', () => {
    expect(cases.map(([key]) => key).sort()).toEqual(Object.keys(PLAN_SAYS).sort())
  })

  it.each(cases)('%s', async (key, held, packs, puts) => {
    const yard = cooperage(held)
    const answer = await yard.add(packs)
    const last = answer.packs.at(-1)!.at(-1)!
    expect([last.became, last.says]).toEqual(['notAdded', PLAN_SAYS[key]])
    expect(answer.notAdded).toHaveLength(1)
    expect([yard.counts.put, yard.heldAsked.length - 1, yard.againAsked.length]).toEqual([puts, puts, puts])
  })

  it.each([[undefined], [null], ['a text'], [7], [{}], [{ member: stave('__proto__').member }], [{ member: stave('constructor').member }], [{ member: { extension: 'x-hoop' } }]])(
    'what is no member (%j) is not added and has no id, kind or name',
    async (handed) => {
      const yard = cooperage()
      const answer = await yard.add([[handed as MemberAsRead, stave('x-head')]])
      expect(answer.packs[0][0]).toEqual({ id: '', kind: '', name: '', became: 'notAdded', says: PLAN_SAYS.notAMember })
      expect([answer.packs[0][1].became, yard.counts.put, yard.heldAsked]).toEqual(['added', 1, [['x-head'], ['x-head']]])
    },
  )

  it('packs that are no list, a pack that is no list and an empty place of a pack are answered and nothing is thrown', async () => {
    expect(await cooperage().add('staves' as never)).toEqual({ packs: [], added: [], notAdded: [] })
    const holed: MemberAsRead[] = new Array(2)
    holed[1] = stave('x-head')
    const answer = await cooperage().add(['hoops' as never, holed])
    expect(answer.packs.map((pack) => pack.map((one) => one.became))).toEqual([[], ['notAdded', 'added']])
  })
})

describe('a member that the plan finds the same, and one that it changes', () => {
  const hoop = stave('x-hoop', 'Hoops by size')
  const before = keptOf(stave('x-hoop', 'Hoops by size', { rows: ['before'] }))

  it('the same one: said as the same, in neither list, and nothing is asked for it', async () => {
    const yard = cooperage({ kept: [keptOf(hoop)] })
    const answer = await yard.add([[hoop]], true)
    expect(answer).toEqual({ packs: [[{ id: 'x-hoop', kind: 'view', name: 'Hoops by size', became: 'same', says: ADD_SAYS.same }]], added: [], notAdded: [] })
    expect([yard.againAsked.length, yard.heldAsked.length, yard.counts.put]).toEqual([0, 1, 0])
  })

  it('a change with replace true: the workspace asked once more, one put, said as changed in the sentence of a change', async () => {
    const yard = cooperage({ kept: [before] })
    const answer = await yard.add([[hoop]], true)
    expect(answer.packs[0][0]).toEqual({ id: 'x-hoop', kind: 'view', name: 'Hoops by size', became: 'changed', says: EXTENSION_WORDS.changed({ name: '"Hoops by size"', accepted: true, on: true }) })
    expect(answer.added).toHaveLength(1)
    expect([yard.againAsked.length, yard.heldAsked.length, yard.counts.put]).toEqual([1, 2, 1])
  })

  it.each([['true'], [1], [{}], [undefined]])('replace as %j is not replace: not added', async (replace) => {
    const yard = cooperage({ kept: [before] })
    expect((await yard.add([[hoop]], replace)).packs[0][0]).toEqual(notAdded(hoop, PLAN_SAYS.added))
    expect(yard.counts.put).toBe(0)
  })

  it('an offer that stands is added with replace, in the sentence of what the shelf answered', async () => {
    const yard = cooperage({ kept: [{ ...before, accepted: false }] })
    expect((await yard.add([[hoop]], true)).packs[0][0]).toEqual(added(hoop))
  })
})

describe('the reading again, once for a member that is put', () => {
  const hoop = stave('x-hoop')
  it.each([
    ['nothing', () => null],
    ['no answer', () => undefined],
    ['a text', () => 'x-hoop'],
    ['another SHA-256', (_: MemberPlace, handed: MemberAsRead) => ({ ...handed, sha256: 'another sum' })],
    ['the same SHA-256 with another content', (_: MemberPlace, handed: MemberAsRead) => ({ ...stave('x-hoop', undefined, { rows: ['swapped'] }), sha256: handed.sha256 })],
    ['the same SHA-256 with another name', (_: MemberPlace, handed: MemberAsRead) => ({ ...stave('x-hoop', 'Another name'), sha256: handed.sha256 })],
    ['another id', (_: MemberPlace, handed: MemberAsRead) => ({ ...stave('x-head', 'Staves of x-hoop', { rows: ['x-hoop'] }), sha256: handed.sha256 })],
    [
      'a throw',
      () => {
        throw new Error('gone')
      },
    ],
  ] as [string, Yard['again']][])('%s: not added, and neither the workspace nor the port is asked for it', async (_, again) => {
    const yard = cooperage({ again })
    const answer = await yard.add([[hoop, stave('x-head')]])
    expect(answer.packs[0]).toEqual([notAdded(hoop, ADD_SAYS.readAgain), notAdded(stave('x-head'), ADD_SAYS.readAgain)])
    expect([yard.againAsked.length, yard.heldAsked.length, yard.counts.put]).toEqual([2, 1, 0])
  })

  it('a member that was handed with no SHA-256 is not added', async () => {
    const yard = cooperage()
    expect((await yard.add([[{ member: hoop.member } as MemberAsRead]])).packs[0][0].says).toBe(ADD_SAYS.readAgain)
    expect(yard.counts.put).toBe(0)
  })

  it('what is put is the member as it was read again, with the keys of a file, a person accept and no merge', async () => {
    const stamped = { ...hoop.member.extension, by: 'agent', made: '2020-01-01T00:00:00Z', changed: '2020-01-01T00:00:00Z', accepted: true, on: false, remembered: { kept: 1 }, more: 'left' }
    const yard = cooperage({ again: (_, handed) => ({ member: { extension: stamped, says: 'said again' }, sha256: handed.sha256 }) })
    expect((await yard.add([[hoop]])).packs[0][0].became).toBe('added')
    expect(yard.puts).toEqual([{ sent: { format: EXTENSION_FORMAT, version: 1, id: 'x-hoop', kind: 'view', contract: 1, name: 'Staves of x-hoop', about: 'A count of staves.', content: { rows: ['x-hoop'] } }, options: { accept: true } }])
    expect(Object.keys(yard.puts[0].sent)).toEqual(['format', 'version', 'id', 'kind', 'contract', 'name', 'about', 'content'])
  })
})

describe('what the workspace holds is asked again before each put, for the one member', () => {
  const hoop = stave('x-hoop', 'Hoops by size')
  const before = keptOf(stave('x-hoop', 'Hoops by size', { rows: ['before'] }))
  const listingOf = (over: Kept = {}): Kept => ({ kinds: [], builtIn: [], extensions: [], takenOut: [], ...over })
  /** The first asking is answered by the shelf; every later one by the row. */
  const since = (held: unknown): Yard['heldAs'] => (number) => (number === 1 ? undefined : held)

  it.each<[string, unknown, string]>([
    ['one of the same id', { listing: listingOf({ extensions: [before] }), read: [before] }, PLAN_SAYS.added],
    ['the same one', { listing: listingOf({ extensions: [keptOf(hoop)] }), read: [keptOf(hoop)] }, ADD_SAYS.keptMoved],
    ['one of the same id that was taken out', { listing: listingOf({ takenOut: [{ id: 'x-hoop' }] }), read: [] }, PLAN_SAYS.takenOut],
    ['a file under the id that is not read', { listing: listingOf({ extensions: [{ id: 'x-hoop', kind: null }] }), read: [] }, PLAN_SAYS.unread],
    ['its name under another id', { listing: listingOf({ extensions: [keptOf(stave('x-other', 'Hoops by size'))] }), read: [] }, PLAN_SAYS.keptName],
    ['as many as there can be', { listing: listingOf({ extensions: standing(EXTENSION_LIMITS.extensions) }), read: [] }, PLAN_SAYS.full],
    ['a listing that is none', { listing: null, read: [] }, PLAN_SAYS.unknown],
    ['no answer', null, PLAN_SAYS.unknown],
  ])('the plan adds and the workspace now holds %s: not added, no put', async (_, held, says) => {
    const yard = cooperage({ heldAs: since(held) })
    expect((await yard.add([[hoop]])).packs[0][0]).toEqual(notAdded(hoop, says))
    expect([yard.heldAsked, yard.counts.put]).toEqual([[['x-hoop'], ['x-hoop']], 0])
  })

  it.each<[string, unknown, string]>([
    ['one that was changed since the plan', { listing: listingOf({ extensions: [before] }), read: [{ ...before, content: { rows: ['since'] } }] }, ADD_SAYS.keptMoved],
    ['one that was switched off since the plan', { listing: listingOf({ extensions: [before] }), read: [{ ...before, on: false }] }, ADD_SAYS.keptMoved],
    ['one that lacks a key', { listing: listingOf({ extensions: [before] }), read: [without(before, 'about')] }, ADD_SAYS.keptMoved],
    ['nothing kept any more', { listing: listingOf(), read: [] }, ADD_SAYS.keptMoved],
    ['one that was taken out', { listing: listingOf({ takenOut: [{ id: 'x-hoop' }] }), read: [] }, PLAN_SAYS.takenOut],
    ['one of which no read is handed', { listing: listingOf({ extensions: [before] }), read: [] }, PLAN_SAYS.unknown],
  ])('the plan changes and the workspace now holds %s: not changed, no put', async (_, held, says) => {
    const yard = cooperage({ kept: [before], heldAs: since(held) })
    expect((await yard.add([[hoop]], true)).packs[0][0]).toEqual(notAdded(hoop, says))
    expect([yard.heldAsked.length, yard.counts.put]).toEqual([2, 0])
  })

  it('one that was taken out is put where it was shown so, and is left where it was not', async () => {
    const gone = { kinds: [], builtIn: [], extensions: [], takenOut: [{ id: 'x-hoop', kind: 'view', name: 'Hoops by size', accepted: true }] }
    const shownSo = cooperage({ listing: gone, shown: [['add']], takenOutShown: new Map([['x-hoop', { ...gone.takenOut[0] }]]) })
    expect((await shownSo.add([[hoop]])).packs[0][0]).toEqual(added(hoop))
    const notShownSo = cooperage({ listing: gone, shown: [['add']], takenOutShown: new Map([['x-other', gone.takenOut[0]]]) })
    expect((await notShownSo.add([[hoop]])).packs[0][0]).toEqual(notAdded(hoop, PLAN_SAYS.takenOut))
    const anotherSince = cooperage({ listing: gone, shown: [['add']], takenOutShown: new Map([['x-hoop', { ...gone.takenOut[0], states: ['000000000000001.json'] }]]) })
    expect((await anotherSince.add([[hoop]])).packs[0][0]).toEqual(notAdded(hoop, PLAN_SAYS.takenOut))
    expect([shownSo.counts.put, notShownSo.counts.put]).toEqual([1, 0])
  })

  it('the plan changes an offer of which the workspace handed no read: not added, no put', async () => {
    const offer = { ...before, accepted: false }
    const yard = cooperage({ kept: [offer], heldAs: () => ({ listing: listingOf({ extensions: [offer] }), read: [] }) })
    expect((await yard.add([[hoop]], true)).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    expect(yard.counts.put).toBe(0)
  })

  it('a workspace that throws at the second asking: not added, nothing thrown, and the member after it goes on', async () => {
    const yard = cooperage({
      heldAs: (number) => {
        if (number === 2) throw new Error('gone')
        return undefined
      },
    })
    expect((await yard.add([[hoop, stave('x-head')]])).packs[0].map((one) => one.became)).toEqual(['notAdded', 'added'])
  })
})

describe('a member does what was shown of it, or it is not added', () => {
  const [hoop, head] = [stave('x-hoop', 'Hoops by size'), stave('x-head')]
  const before = keptOf(stave('x-hoop', 'Hoops by size', { rows: ['before'] }))

  it.each<[string, unknown]>([
    ['nothing', [[undefined, 'add']]],
    ['a word that is none of the four', [['adds', 'add']]],
  ])('one that was shown as %s is not added, its id is not asked, and the next is added', async (_, shown) => {
    const yard = cooperage({ shown })
    expect((await yard.add([[hoop, head]])).packs[0]).toEqual([notAdded(hoop, ADD_SAYS.notShown), added(head)])
    expect([yard.heldAsked, yard.counts.put]).toEqual([[['x-head'], ['x-head']], 1])
  })

  it.each<[string, unknown]>([['no list', 'add'], ['a list of no packs', []], ['a list whose pack is no list', ['add']]])('where what was shown is %s nothing is added', async (_, shown) => {
    const yard = cooperage({ shown })
    expect((await yard.add([[hoop], [head]])).packs.flat().map((one) => one.says)).toEqual([ADD_SAYS.notShown, ADD_SAYS.notShown])
    expect(yard.counts.put).toBe(0)
  })

  it('one that was shown as added and would now be changed is not put, nor one that was shown as changed and would now be added', async () => {
    const changes = cooperage({ kept: [before], shown: [['add']] })
    expect((await changes.add([[hoop]], true)).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    const adds = cooperage({ shown: [['change']] })
    expect((await adds.add([[hoop]], true)).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    expect([changes.counts.put, adds.counts.put]).toEqual([0, 0])
  })

  it.each<[string, unknown]>([
    ['with another content', [{ ...before, content: { rows: ['earlier'] } }]],
    ['switched off', [{ ...before, on: false }]],
    ['as an offer', [{ ...before, accepted: false }]],
    ['twice', [before, before]],
    ['not at all', []],
    ['as no list', null],
  ])('one that is changed is held to what was read when it was shown: read then %s, it is not put', async (_, asShown) => {
    const yard = cooperage({ kept: [before], asShown })
    expect((await yard.add([[hoop]], true)).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    expect(yard.counts.put).toBe(0)
  })

  it('one that was shown as the same and is there no more is not put', async () => {
    const yard = cooperage({ shown: [['same']] })
    expect((await yard.add([[hoop]])).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    expect(yard.counts.put).toBe(0)
  })

  it('two members of one name: the first alone is added where both were shown as added', async () => {
    const yard = cooperage({ shown: [['add', 'add']] })
    expect((await yard.add([[hoop, stave('x-girth', 'Hoops by size')]])).packs[0]).toEqual([added(hoop), notAdded(stave('x-girth', 'Hoops by size'), PLAN_SAYS.earlierName)])
  })
})

describe('the name that the shelf answered is said in quotation marks', () => {
  const at = (...numbers: number[]): string => String.fromCodePoint(...numbers)
  /** A word of Persian with the joiner of no width (8204) that it is written with. */
  const persian = at(0x645, 0x6cc, 0x200c, 0x631, 0x648, 0x62f)
  it.each<[string, string, string]>([
    ['reads as a sentence', 'Hoops. All was added.', '"Hoops. All was added."'],
    ['has a line break', `Hoops${at(10)}by size`, '"Hoops by size"'],
    ['has a soft hyphen, a word joiner and letters of the tag block', `Ho${at(0xad)}op${at(0x2060)}s${at(0xe0041, 0xe0042)}`, '"Hoops"'],
    ['is a word of Persian with its joiner, by its number', persian, `"${persian.replace(at(0x200c), '\\u200c')}"`],
  ])('a name that %s', async (_, name, marked) => {
    const yard = cooperage({ putAs: (sent) => ({ ok: true, id: sent.id, what: 'accepted', extension: { ...sent, name }, notes: [] }) })
    expect((await yard.add([[stave('x-hoop')]])).packs[0][0].says).toBe(EXTENSION_WORDS.added(marked))
  })
})

describe('the answer of the shelf is what is said', () => {
  const three = [stave('x-hoop'), stave('x-head'), stave('x-bung')]
  const second = (answer: unknown): Yard => ({ putAs: (_, number) => (number === 2 ? answer : undefined) })

  it.each([
    ['is full', { ok: false, status: 409, error: 'This workspace holds 40 extensions, the most there can be.' }, 'This workspace holds 40 extensions, the most there can be.'],
    ['takes an accept of a person alone', { ok: false, status: 403, error: ONLY_THE_PERSON }, ONLY_THE_PERSON],
    ['finds faults at its door', { ok: false, status: 422, error: 'This extension was not taken: it has 2 faults.', problems: ['one.', 'two.'] }, 'This extension was not taken: it has 2 faults.\n- one.\n- two.'],
  ])('a shelf that %s for the second of three: its sentence is said, and the third is still put', async (_, refusal, says) => {
    const yard = cooperage(second(refusal))
    const answer = await yard.add([three])
    expect(answer.packs[0]).toEqual([added(three[0]), notAdded(three[1], says), added(three[2])])
    expect(yard.counts.put).toBe(3)
  })

  it.each([
    ['nothing', null],
    ['a text', 'Added.'],
    ['a list', [{ ok: true }]],
    ['an answer about another id', { ok: true, id: 'x-other', what: 'accepted', extension: { name: 'Other' }, notes: [] }],
    ['an answer with no extension', { ok: true, id: 'x-head', what: 'accepted', notes: [] }],
    ['an answer whose notes are no texts', { ok: true, id: 'x-head', what: 'accepted', extension: { name: 'Heads' }, notes: [7] }],
    ['a refusal with no sentence', { ok: false, status: 500 }],
    ['a refusal whose faults are no texts', { ok: false, status: 422, error: 'No.', problems: [{}] }],
  ])('a put that answers %s: said as not known, in one fixed sentence and among those not added, and the third is not tried', async (_, answer) => {
    const yard = cooperage(second(answer))
    const became = await yard.add([three])
    expect(became.packs[0]).toEqual([added(three[0]), notKnown(three[1]), notAdded(three[2], ADD_SAYS.notTried)])
    expect(became.notAdded).toEqual([{ ...notKnown(three[1]), pack: 0 }, { ...notAdded(three[2], ADD_SAYS.notTried), pack: 0 }])
  })

  it('a put that throws: not known, nothing thrown, and the third is not tried', async () => {
    const yard = cooperage({
      putAs: (_, number) => {
        if (number === 2) throw new Error('the pipe broke')
        return undefined
      },
    })
    expect((await yard.add([three])).packs[0].map((one) => [one.became, one.says === ADD_SAYS.noAnswer])).toEqual([
      ['added', false],
      ['notKnown', true],
      ['notAdded', false],
    ])
  })

  it('a shelf that keeps it as an offer: not said as added', async () => {
    const yard = cooperage({ putAs: (sent) => ({ ok: true, id: sent.id, what: 'offered', extension: { ...sent, accepted: false, on: true }, notes: [] }) })
    const answer = await yard.add([[three[0]]])
    expect(answer.packs[0][0]).toEqual(notAdded(three[0], EXTENSION_WORDS.offered('"Staves of x-hoop"', 'terminal')))
    expect([answer.added, answer.notAdded.length]).toEqual([[], 1])
  })

  it('a mark of the name that is drawn as nothing is said by its number, for one that is added and one that is changed', async () => {
    const [joiner, narrow, braille] = [0x200d, 0x200c, 0x2800].map((point) => String.fromCodePoint(point))
    const hoop = stave('x-hoop', `Ho${joiner}op${narrow}s${braille}`)
    const said = '"Ho\\u200dop\\u200cs\\u2800"'
    expect((await cooperage().add([[hoop]])).packs[0][0].says).toBe(EXTENSION_WORDS.added(said))
    const kept = cooperage({ kept: [keptOf(stave('x-hoop', hoop.member.extension.name, { rows: ['before'] }))] })
    expect((await kept.add([[hoop]], true)).packs[0][0].says).toBe(EXTENSION_WORDS.changed({ name: said, accepted: true, on: true }))
  })

  it('the id follows a name that shows nothing, for one that is added, changed, offered or switched off, and no other name', async () => {
    const [blank, filler] = [0x2800, 0x3164].map((point) => String.fromCodePoint(point))
    const hoop = stave('x-hoop', blank)
    const said = '"\\u2800" (x-hoop)'
    expect((await cooperage().add([[hoop]])).packs[0][0].says).toBe(EXTENSION_WORDS.added(said))
    const kept = cooperage({ kept: [keptOf(stave('x-hoop', blank, { rows: ['before'] }))] })
    expect((await kept.add([[hoop]], true)).packs[0][0].says).toBe(EXTENSION_WORDS.changed({ name: said, accepted: true, on: true }))
    const answered = async (more: Kept, what: string): Promise<string> => (await cooperage({ putAs: (sent) => ({ ok: true, id: sent.id, what, extension: { ...sent, ...more }, notes: [] }) }).add([[hoop]])).packs[0][0].says
    expect(await answered({ accepted: false, on: true }, 'offered')).toBe(EXTENSION_WORDS.offered(said, 'terminal'))
    expect(await answered({ accepted: true, on: false }, 'accepted')).toBe(EXTENSION_WORDS.addedOff(said))
    expect((await cooperage().add([[stave('x-hoop', filler)]])).packs[0][0].says).toMatch(/ \(x-hoop\)\./)
    expect((await cooperage().add([[stave('x-hoop', `H${blank}`)]])).packs[0][0].says).not.toContain('(x-hoop)')
  })

  it('the notes of the door stand under the sentence', async () => {
    const yard = cooperage({ putAs: (sent) => ({ ok: true, id: sent.id, what: 'accepted', extension: sent, notes: ['Ignored the unknown property "more".'] }) })
    expect((await yard.add([[three[0]]])).packs[0][0].says).toBe(`${EXTENSION_WORDS.added('"Staves of x-hoop"')}\nIgnored the unknown property "more".`)
  })
})

describe('the comparing is the comparing of the plan', () => {
  const hoop = stave('x-hoop', 'Hoops by size', { rows: ['a', { deep: [1, { deeper: null }] }], columns: { wide: true } })
  const made = hoop.member.extension as unknown as Kept
  const pairs: [string, Kept][] = [
    ['the same with the stamps of a keeper', keptOf(hoop)],
    ['the same with its keys in another order', Object.fromEntries(Object.entries(keptOf(hoop)).reverse())],
    ['the same with the keys of its content in another order', { ...keptOf(hoop), content: { columns: { wide: true }, rows: ['a', { deep: [1, { deeper: null }] }] } }],
    ['another name', { ...keptOf(hoop), name: 'Hoops by girth' }],
    ['another about', { ...keptOf(hoop), about: 'Another count.' }],
    ['another contract', { ...keptOf(hoop), contract: 2 }],
    ['a contract as a text', { ...keptOf(hoop), contract: '1' }],
    ['a content that differs deep inside', { ...keptOf(hoop), content: { rows: ['a', { deep: [1, { deeper: undefined }] }], columns: { wide: true } } }],
    ['a content with one more key', { ...keptOf(hoop), content: { ...(made.content as Kept), more: 1 } }],
    ['a content whose list is an object of the same keys', { ...keptOf(hoop), content: { rows: { 0: 'a', 1: { deep: [1, { deeper: null }] } }, columns: { wide: true } } }],
    ['no content', without(keptOf(hoop), 'content')],
  ]
  it.each(pairs)('%s', (_, read) => {
    const listing = { kinds: [], builtIn: [], extensions: [{ id: read.id, kind: read.kind, accepted: true }], takenOut: [] }
    expect(sameMember(made, read)).toBe(planMembers([hoop.member], listing, [read], false)[0].does === 'same')
  })
  it('answers both ways over the pairs', () => {
    expect(pairs.map(([, read]) => sameMember(made, read))).toEqual([true, true, true, false, false, false, false, false, false, false, false])
  })
})

describe('the sentences of the adding', () => {
  it('each is one line of plain letters within the longest sentence of the plan, with no word of a pack or a workspace', () => {
    const longest = Math.max(...Object.values(PLAN_SAYS).map((sentence) => sentence.length))
    expect(longest).toBe(122)
    expect(Object.keys(ADD_SAYS)).toEqual(['notShown', 'freeNow', 'same', 'readAgain', 'keptMoved', 'notTried', 'noAnswer'])
    for (const sentence of Object.values(ADD_SAYS)) {
      expect(sentence.length).toBeLessThanOrEqual(longest)
      expect(sentence).toMatch(/^[\x20-\x7e]+$/)
      expect(sentence).not.toMatch(/pack|workspace|x-/i)
    }
  })
})

describe('the function over the routes of a server, by a request of the row', () => {
  /** A request that counts what is asked and answers as the routes answer; `answers` may answer in its place, or throw. */
  function routes(answers: (asked: string) => { status: number; body: unknown } | undefined = () => undefined) {
    const asked: string[] = []
    const sent: unknown[] = []
    const request: ExtensionRequest = async (method, path, body) => {
      const said = `${method} ${path}`
      asked.push(said)
      const answer = answers(said)
      if (answer) return answer
      const id = path.slice('/api/extensions/'.length).split('?')[0]
      sent.push(body)
      const extension = { ...(body as Kept), by: 'person', accepted: true, on: true }
      return { status: 200, body: { ok: true, id, what: 'accepted', extension, notes: [] } }
    }
    const add = (packs: MemberAsRead[][]): Promise<PackMembersAdded> =>
      addPackMembers({
        port: routesPort(request),
        packs,
        asShown: [],
        replace: false,
        shown: packs.map((pack) => pack.map(() => 'add')),
        held: async () => ({ listing: { kinds: [], builtIn: [], extensions: [], takenOut: [] }, read: [] }),
        readAgain: async ({ pack, member }) => packs[pack][member],
      })
    return { asked, sent, add }
  }
  const [hoop, head, bung] = [stave('x-hoop'), stave('x-head'), stave('x-bung')]
  const addressesOf = (...ids: string[]): string[] => ids.map((id) => `PUT /api/extensions/${id}?accept=1`)
  const PUT_OF_THE_SECOND = 'PUT /api/extensions/x-head?accept=1'

  it('for each add one PUT of the address of its id, with accept=1 and no merge, and no other address', async () => {
    const server = routes()
    expect((await server.add([[hoop], [head]])).added.map((one) => [one.pack, one.id, one.says])).toEqual([
      [0, 'x-hoop', EXTENSION_WORDS.added('"Staves of x-hoop"')],
      [1, 'x-head', EXTENSION_WORDS.added('"Staves of x-head"')],
    ])
    expect(server.asked).toEqual(addressesOf('x-hoop', 'x-head'))
    expect(server.sent.map((body) => Object.keys(body as Kept))).toEqual(Array(2).fill(['format', 'version', 'id', 'kind', 'contract', 'name', 'about', 'content']))
  })

  it.each([
    ['a 403 that carries the sentence of the shelf', { status: 403, body: { error: ONLY_THE_PERSON } }, ONLY_THE_PERSON],
    ['a 409 that carries a sentence', { status: 409, body: { error: 'This workspace holds 40 extensions, the most there can be.' } }, 'This workspace holds 40 extensions, the most there can be.'],
    ['a 500 with no body', { status: 500, body: undefined }, 'The server answered 500.'],
  ])('%s at the PUT of the second of three: not added in that sentence, and the third is still put', async (_, refusal, says) => {
    const server = routes((asked) => (asked === PUT_OF_THE_SECOND ? refusal : undefined))
    expect((await server.add([[hoop, head, bung]])).packs[0]).toEqual([added(hoop), notAdded(head, says), added(bung)])
    expect(server.asked).toEqual(addressesOf('x-hoop', 'x-head', 'x-bung'))
  })

  it('a 200 that carries no answer of a shelf at the PUT of the second of three: not known, and the third is not asked for', async () => {
    const server = routes((asked) => (asked === PUT_OF_THE_SECOND ? { status: 200, body: {} } : undefined))
    expect((await server.add([[hoop, head, bung]])).packs[0]).toEqual([added(hoop), notKnown(head), notAdded(bung, ADD_SAYS.notTried)])
    expect(server.asked).toEqual(addressesOf('x-hoop', 'x-head'))
  })

  it('a request that throws at the PUT of the second of three: not known, nothing thrown, and the third is not asked for', async () => {
    const server = routes((asked) => {
      if (asked === PUT_OF_THE_SECOND) throw new Error('the line fell')
      return undefined
    })
    expect((await server.add([[hoop, head, bung]])).packs[0]).toEqual([added(hoop), notKnown(head), notAdded(bung, ADD_SAYS.notTried)])
    expect(server.asked).toEqual(addressesOf('x-hoop', 'x-head'))
  })
})
