import { afterEach, describe, expect, it } from 'vitest'
import { EXTENSION_FORMAT, EXTENSION_LIMITS } from '../extend/format'
import type { Extension } from '../extend/format'
import { PACK_LIMITS } from '../extend/packs/manifest'
import { PLAN_SAYS, planMembers, planMembersOfInstall } from '../extend/packs/planMembers'
import { ONLY_THE_PERSON } from '../extend/shelf'
import { ADD_SAYS, addPackMembers, sameMember } from './addPackMembers'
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
  /** What a put answers, by its number from 1; undefined for the answer of the shelf. */
  putAs?: (sent: Kept, number: number) => unknown
  /** What the port reads of an id, in place of what the shelf holds. */
  readAs?: (id: string) => unknown
  /** What the reading again answers, in place of the member that was handed. */
  again?: (place: MemberPlace, handed: MemberAsRead) => unknown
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
    read: async (id) => {
      counts.read += 1
      return (yard.readAs ? yard.readAs(id) : (shelf.get(id) ?? { ok: false, status: 404, error: `Nothing is kept as ${id}.` })) as Extension
    },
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
        held: async (ids) => {
          heldAsked.push(ids)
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
  for (const { list, tryOut, setOn, remove, putBack } of portsAsked.splice(0)) expect({ list, tryOut, setOn, remove, putBack }).toEqual({ list: 0, tryOut: 0, setOn: 0, remove: 0, putBack: 0 })
})

const notAdded = (handed: MemberAsRead, says: string) => ({ id: handed.member.extension.id, kind: 'view', name: handed.member.extension.name, became: 'notAdded', says })
const added = (handed: MemberAsRead) => ({ id: handed.member.extension.id, kind: 'view', name: handed.member.extension.name, became: 'added', says: EXTENSION_WORDS.added(handed.member.extension.name) })

/** As many members as stand, each under an id of its own. */
const standing = (count: number): Kept[] => Array.from({ length: count }, (_, at) => keptOf(stave(`x-stood-${at}`)))

describe('the plan is made at the adding, for the packs that are handed', () => {
  it('a workspace of 39 and two of three packs: the member that the list of three left is added, and the one that it added is not', async () => {
    const shipped = { kind: 'view', id: 'tally', name: 'Tally of hoops' }
    const [first, second, third] = [[stave('x-hoop', 'Tally of hoops')], [stave('x-hoop', 'Hoops by size')], [stave('x-head')]]
    const yard = cooperage({ kept: standing(39), builtIn: [shipped] })
    expect(planMembersOfInstall([first, second, third].map((pack) => pack.map((one) => one.member)), yard.listing(), [], false).map((plan) => plan.map((one) => one.why ?? one.does))).toEqual([
      [PLAN_SAYS.shipsName],
      [PLAN_SAYS.earlierPack],
      ['add'],
    ])
    const answer = await yard.add([second, third])
    expect(answer.packs).toEqual([[added(second[0])], [notAdded(third[0], PLAN_SAYS.full)]])
    expect(answer.added).toEqual([{ ...added(second[0]), pack: 0 }])
    expect(answer.notAdded).toEqual([{ ...notAdded(third[0], PLAN_SAYS.full), pack: 1 }])
    expect(yard.heldAsked).toEqual([['x-hoop', 'x-head']])
    expect([yard.againAsked, yard.counts.read, yard.counts.put]).toEqual([[{ pack: 0, member: 0, id: 'x-hoop' }], 1, 1])
  })

  it('two packs with one id: added for the first, not added for the second, one put', async () => {
    const yard = cooperage()
    const [first, second] = [[stave('x-hoop')], [stave('x-hoop', 'Hoops again')]]
    expect((await yard.add([first, second])).packs).toEqual([[added(first[0])], [notAdded(second[0], PLAN_SAYS.earlierPack)]])
    expect(yard.counts.put).toBe(1)
  })

  it('twelve packs of twelve into an empty workspace: forty are added, and the workspace is asked once', async () => {
    const yard = cooperage()
    const packs = Array.from({ length: 12 }, (_, pack) => Array.from({ length: 12 }, (_, member) => stave(`x-cask-${pack}-${member}`)))
    const answer = await yard.add(packs)
    expect([answer.added.length, answer.notAdded.length]).toEqual([EXTENSION_LIMITS.extensions, 144 - EXTENSION_LIMITS.extensions])
    expect(new Set(answer.notAdded.map((one) => one.says))).toEqual(new Set([PLAN_SAYS.full]))
    expect([yard.heldAsked.length, yard.heldAsked[0].length, yard.againAsked.length, yard.counts.read, yard.counts.put]).toEqual([1, 144, 40, 40, 40])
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
    expect([answer.added, yard.againAsked.length, yard.counts.read, yard.counts.put]).toEqual([[], 0, 0, 0])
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
    ['full', { kept: standing(EXTENSION_LIMITS.extensions) }, [[hoop]], 0],
    ['second', {}, [[stave('x-head'), stave('x-bung'), stave('x-bung', 'Bungs again')]], 2],
    ['earlierPack', {}, [[stave('x-bung')], [stave('x-bung', 'Bungs again')]], 1],
    ['earlierNameDrawn', {}, [[stave('x-bung', 'Tally')], [stave('x-hoop', smallCapitals)]], 1],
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
    expect([yard.counts.put, yard.counts.read, yard.againAsked.length]).toEqual([puts, puts, puts])
  })

  it.each([[undefined], [null], ['a text'], [7], [{}], [{ member: stave('__proto__').member }], [{ member: stave('constructor').member }], [{ member: { extension: 'x-hoop' } }]])(
    'what is no member (%j) is not added and has no id, kind or name',
    async (handed) => {
      const yard = cooperage()
      const answer = await yard.add([[handed as MemberAsRead, stave('x-head')]])
      expect(answer.packs[0][0]).toEqual({ id: '', kind: '', name: '', became: 'notAdded', says: PLAN_SAYS.notAMember })
      expect([answer.packs[0][1].became, yard.counts.put, yard.heldAsked]).toEqual(['added', 1, [['x-head']]])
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
    expect([yard.againAsked.length, yard.counts.read, yard.counts.put]).toEqual([0, 0, 0])
  })

  it('a change with replace true: one read, one put, said as changed in the sentence of a change', async () => {
    const yard = cooperage({ kept: [before] })
    const answer = await yard.add([[hoop]], true)
    expect(answer.packs[0][0]).toEqual({ id: 'x-hoop', kind: 'view', name: 'Hoops by size', became: 'changed', says: EXTENSION_WORDS.changed({ name: 'Hoops by size', accepted: true, on: true }) })
    expect(answer.added).toHaveLength(1)
    expect([yard.againAsked.length, yard.counts.read, yard.counts.put]).toEqual([1, 1, 1])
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
  ] as [string, Yard['again']][])('%s: not added, and the port is not asked', async (_, again) => {
    const yard = cooperage({ again })
    const answer = await yard.add([[hoop, stave('x-head')]])
    expect(answer.packs[0]).toEqual([notAdded(hoop, ADD_SAYS.readAgain), notAdded(stave('x-head'), ADD_SAYS.readAgain)])
    expect([yard.againAsked.length, yard.counts.read, yard.counts.put]).toEqual([2, 0, 0])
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

describe('the read of the id before the put, once', () => {
  const hoop = stave('x-hoop', 'Hoops by size')
  const before = keptOf(stave('x-hoop', 'Hoops by size', { rows: ['before'] }))
  const gone = { ok: false, status: 404, error: 'Nothing is kept as x-hoop.' }

  it.each([
    ['one that was laid since the plan', {}, before],
    ['a refusal that is no 404', {}, { ok: false, status: 500, error: 'The disk said no.' }],
    ['a 404 written as a text', {}, { ok: false, status: '404', error: 'Nothing.' }],
    ['nothing', {}, undefined],
    ['a text', {}, 'x-hoop'],
  ] as [string, Yard, unknown][])('the plan adds and the read answers %s: not added, no put', async (_, held, read) => {
    const yard = cooperage({ ...held, readAs: () => read })
    expect((await yard.add([[hoop]])).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    expect([yard.counts.read, yard.counts.put]).toEqual([1, 0])
  })

  it.each([
    ['one that was changed since the plan', { ...before, content: { rows: ['since'] } }],
    ['one that was switched off since the plan', { ...before, on: false }],
    ['one that lacks a key', without(before, 'about')],
    ['nothing kept any more', gone],
    ['nothing', undefined],
  ] as [string, unknown][])('the plan changes and the read answers %s: not added, no put', async (_, read) => {
    const yard = cooperage({ kept: [before], readAs: () => read })
    expect((await yard.add([[hoop]], true)).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    expect([yard.counts.read, yard.counts.put]).toEqual([1, 0])
  })

  it('the plan changes an offer of which the workspace handed no read: not added, no put', async () => {
    const offer = { ...before, accepted: false }
    const yard = cooperage({ kept: [offer], held: async () => ({ listing: { kinds: [], builtIn: [], extensions: [offer], takenOut: [] }, read: [] }) })
    expect((await yard.add([[hoop]], true)).packs[0][0]).toEqual(notAdded(hoop, ADD_SAYS.keptMoved))
    expect(yard.counts.put).toBe(0)
  })

  it('a read that throws: not added, nothing thrown, and the member after it goes on', async () => {
    const yard = cooperage({
      readAs: (id) => {
        if (id === 'x-hoop') throw new Error('gone')
        return gone
      },
    })
    expect((await yard.add([[hoop, stave('x-head')]])).packs[0].map((one) => one.became)).toEqual(['notAdded', 'added'])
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
  ])('a put that answers %s: not added, in one fixed sentence, and the third is still put', async (_, answer) => {
    const yard = cooperage(second(answer))
    expect((await yard.add([three])).packs[0]).toEqual([added(three[0]), notAdded(three[1], ADD_SAYS.noAnswer), added(three[2])])
  })

  it('a put that throws: not added, nothing thrown, and the third is still put', async () => {
    const yard = cooperage({
      putAs: (_, number) => {
        if (number === 2) throw new Error('the pipe broke')
        return undefined
      },
    })
    expect((await yard.add([three])).packs[0].map((one) => [one.became, one.says === ADD_SAYS.noAnswer])).toEqual([
      ['added', false],
      ['notAdded', true],
      ['added', false],
    ])
  })

  it('a shelf that keeps it as an offer: not said as added', async () => {
    const yard = cooperage({ putAs: (sent) => ({ ok: true, id: sent.id, what: 'offered', extension: { ...sent, accepted: false, on: true }, notes: [] }) })
    const answer = await yard.add([[three[0]]])
    expect(answer.packs[0][0]).toEqual(notAdded(three[0], EXTENSION_WORDS.offered('Staves of x-hoop', 'terminal')))
    expect([answer.added, answer.notAdded.length]).toEqual([[], 1])
  })

  it('the notes of the door stand under the sentence', async () => {
    const yard = cooperage({ putAs: (sent) => ({ ok: true, id: sent.id, what: 'accepted', extension: sent, notes: ['Ignored the unknown property "more".'] }) })
    expect((await yard.add([[three[0]]])).packs[0][0].says).toBe(`${EXTENSION_WORDS.added('Staves of x-hoop')}\nIgnored the unknown property "more".`)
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
    expect(Object.keys(ADD_SAYS)).toEqual(['same', 'readAgain', 'keptMoved', 'noAnswer'])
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
    const kept = new Map<string, unknown>()
    const request: ExtensionRequest = async (method, path, body) => {
      const said = `${method} ${path}`
      asked.push(said)
      const answer = answers(said)
      if (answer) return answer
      const id = path.slice('/api/extensions/'.length).split('?')[0]
      if (method === 'GET') return kept.has(id) ? { status: 200, body: kept.get(id) } : { status: 404, body: { error: `Nothing is kept as ${id}.` } }
      sent.push(body)
      const extension = { ...(body as Kept), by: 'person', accepted: true, on: true }
      kept.set(id, extension)
      return { status: 200, body: { ok: true, id, what: 'accepted', extension, notes: [] } }
    }
    const add = (packs: MemberAsRead[][]): Promise<PackMembersAdded> =>
      addPackMembers({
        port: routesPort(request),
        packs,
        replace: false,
        held: async () => ({ listing: { kinds: [], builtIn: [], extensions: [], takenOut: [] }, read: [] }),
        readAgain: async ({ pack, member }) => packs[pack][member],
      })
    return { asked, sent, add }
  }
  const [hoop, head, bung] = [stave('x-hoop'), stave('x-head'), stave('x-bung')]
  const addressesOf = (...ids: string[]): string[] => ids.flatMap((id) => [`GET /api/extensions/${id}`, `PUT /api/extensions/${id}?accept=1`])
  const PUT_OF_THE_SECOND = 'PUT /api/extensions/x-head?accept=1'

  it('for each add one GET and then one PUT of the address of its id, with accept=1 and no merge, and no other address', async () => {
    const server = routes()
    expect((await server.add([[hoop], [head]])).added.map((one) => [one.pack, one.id, one.says])).toEqual([
      [0, 'x-hoop', EXTENSION_WORDS.added('Staves of x-hoop')],
      [1, 'x-head', EXTENSION_WORDS.added('Staves of x-head')],
    ])
    expect(server.asked).toEqual(addressesOf('x-hoop', 'x-head'))
    expect(server.sent.map((body) => Object.keys(body as Kept))).toEqual(Array(2).fill(['format', 'version', 'id', 'kind', 'contract', 'name', 'about', 'content']))
  })

  it.each([
    ['a 403 that carries the sentence of the shelf', { status: 403, body: { error: ONLY_THE_PERSON } }, ONLY_THE_PERSON],
    ['a 409 that carries a sentence', { status: 409, body: { error: 'This workspace holds 40 extensions, the most there can be.' } }, 'This workspace holds 40 extensions, the most there can be.'],
    ['a 500 with no body', { status: 500, body: undefined }, 'The server answered 500.'],
    ['a 200 that carries no answer of a shelf', { status: 200, body: {} }, ADD_SAYS.noAnswer],
  ])('%s at the PUT of the second of three: not added in that sentence, and the third is still put', async (_, refusal, says) => {
    const server = routes((asked) => (asked === PUT_OF_THE_SECOND ? refusal : undefined))
    expect((await server.add([[hoop, head, bung]])).packs[0]).toEqual([added(hoop), notAdded(head, says), added(bung)])
    expect(server.asked).toEqual(addressesOf('x-hoop', 'x-head', 'x-bung'))
  })

  it.each([
    ['the GET', 'GET /api/extensions/x-head', ADD_SAYS.keptMoved],
    ['the PUT', PUT_OF_THE_SECOND, ADD_SAYS.noAnswer],
  ])('a request that throws at %s of the second of three: not added, nothing thrown, and the third is still put', async (_, at, says) => {
    const server = routes((asked) => {
      if (asked === at) throw new Error('the line fell')
      return undefined
    })
    expect((await server.add([[hoop, head, bung]])).packs[0]).toEqual([added(hoop), notAdded(head, says), added(bung)])
  })

  it.each([
    ['500', { status: 500, body: null }],
    ['403', { status: 403, body: { error: ONLY_THE_PERSON } }],
    ['200 with one that is kept', { status: 200, body: { id: 'x-head' } }],
  ])('a GET that answers %s where the plan adds: not added, and that id is not put', async (_, answer) => {
    const server = routes((asked) => (asked === 'GET /api/extensions/x-head' ? answer : undefined))
    expect((await server.add([[hoop, head, bung]])).packs[0]).toEqual([added(hoop), notAdded(head, ADD_SAYS.keptMoved), added(bung)])
    expect(server.asked).toEqual([...addressesOf('x-hoop'), 'GET /api/extensions/x-head', ...addressesOf('x-bung')])
  })
})
