import { describe, expect, it } from 'vitest'
import { EXTENSION_FORMAT, EXTENSION_LIMITS, EXTENSION_VERSION, SAID } from '../format'
import type { Extension } from '../format'
import { registerBuiltInKinds } from '../builtInKinds'
import { kinds } from '../kinds'
import { CARD_SAYS } from './card'
import { nameDrawn } from './drawAlike'
import { LETTERS_DRAWN_AS_LATIN } from './drawnAsLatin'
import { PACK_LIMITS } from './manifest'
import type { PackMember } from './packExtensions'
import { PLAN_SAYS, planMembers, planMembersOfInstall, readById, sameMember } from './planMembers'
import type { MemberPlanned } from './planMembers'
import { NAME_SHOWS_NOTHING } from './whatDraws'

/**
 * What an install of a pack does with each view and rule that the pack brings: a row for each rule, and for each
 * pair of rules that can hold at once. Every table, name and amount here is made up.
 */

const MOST = EXTENSION_LIMITS.extensions
const MOST_OF_A_PACK = PACK_LIMITS.extensionFiles
const CONTENT = { title: 'Costs', columns: ['step', 'cost'], order: { by: 'cost', down: true } }
const mark = (number: number): string => String.fromCodePoint(number)
/** The Braille pattern with no dot, the filler of Hangul, and a joiner: each alone is a name that shows nothing. */
const SHOW_NOTHING = [0x2800, 0x3164, 0x200d]
const written = (numbers: readonly number[]): string => numbers.map(mark).join('')

/** The name of what a row names by its id alone: each id has one of its own. */
const nameOf = (id: string): string => `Costs of ${id}`

/** An extension as the door makes one of a file that anyone sends: the plain stamps. */
function made(id: string, over: Partial<Extension> = {}): Extension {
  return { format: EXTENSION_FORMAT, version: EXTENSION_VERSION, id, kind: 'view', contract: 1, name: nameOf(id), about: 'What each step costs.', by: 'person', made: '', changed: '', accepted: false, on: true, content: structuredClone(CONTENT), ...over }
}
const member = (id: string, over: Partial<Extension> = {}): PackMember => ({ extension: made(id, over), says: 'It adds a tab.' })
/** What the port reads of an id that stands: the extension as it is kept, with the stamps of the shelf. */
const kept = (id: string, over: Partial<Extension> = {}): Extension => made(id, { made: 'then', changed: 'later', accepted: true, ...over })
const keptWithout = (id: string, key: keyof Extension): Partial<Extension> => {
  const bare: Partial<Extension> = kept(id)
  delete bare[key]
  return bare
}

type Row = Record<string, unknown>
/** A row of the listing for something that passed the door and is added. */
const row = (id: string, over: Row = {}): Row => ({ id, kind: 'view', name: nameOf(id), about: '', by: 'person', made: 'then', changed: 'then', accepted: true, on: true, ...over })
const faultRow = (id: string): Row => row(id, { kind: null, by: null, accepted: false, on: false, fault: 'The text is not JSON.' })
const gone = (id: string): Row => ({ id, kind: 'view', name: 'Costs', accepted: true })
const standing = (count: number): Row[] => Array.from({ length: count }, (_, index) => row(`x-old-${index}`))
const SHIPS: Row[] = [
  { kind: 'view', id: 'build', name: 'Build' },
  { kind: 'view', id: 'story', name: 'Story' },
]
const listing = (over: Row = {}): Row => ({ kinds: [], builtIn: SHIPS, extensions: [], takenOut: [], ...over })

const does = (plan: readonly MemberPlanned[]): string[] => plan.map((one) => one.does)
const left = (id: string, why: string): MemberPlanned => ({ id, does: 'left', why })
const EITHER = [false, true]
/** A name in the wide letters that stand beside the plain ones. */
const wide = (name: string): string => [...name].map((letter) => mark(letter.codePointAt(0)! + 0xfee0)).join('')

describe('the plan of what an install does with each view and rule of a pack', () => {
  it('adds a member whose id is new to the workspace', () => {
    expect(planMembers([member('x-costs')], listing(), [], false)).toStrictEqual([{ id: 'x-costs', does: 'add' }])
  })

  it('does nothing with a member that stands added with the same kind and content, whatever its stamps and the order of its keys', () => {
    const there = kept('x-costs', { on: false, remembered: { seen: 3 }, content: { order: { down: true, by: 'cost' }, columns: ['step', 'cost'], title: 'Costs' } })
    for (const replace of EITHER) expect(planMembers([member('x-costs')], listing({ extensions: [row('x-costs')] }), [there], replace)).toStrictEqual([{ id: 'x-costs', does: 'same' }])
  })

  it.each<[string, Partial<Extension>]>([
    ['a word of its content', { content: { ...CONTENT, title: 'Cost' } }],
    ['the order of a list in its content', { content: { ...CONTENT, columns: ['cost', 'step'] } }],
    ['one key more in its content', { content: { ...CONTENT, more: 1 } }],
    ['its name', { name: 'Cost' }],
    ['its sentence', { about: 'What a step costs.' }],
    ['its contract', { contract: 2 }],
  ])('leaves a member that stands added and differs by %s, and changes it where replace is said', (_what, over) => {
    const stands = listing({ extensions: [row('x-costs')] })
    expect(planMembers([member('x-costs')], stands, [kept('x-costs', over)], false)).toStrictEqual([left('x-costs', PLAN_SAYS.added)])
    expect(planMembers([member('x-costs')], stands, [kept('x-costs', over)], true)).toStrictEqual([{ id: 'x-costs', does: 'change' }])
  })

  it('does not take a list for an object that holds the same', () => {
    const stands = listing({ extensions: [row('x-costs')] })
    const one = member('x-costs', { content: { order: {}, columns: ['step'] } })
    expect(does(planMembers([one], stands, [kept('x-costs', { content: { order: [], columns: ['step'] } })], false))).toEqual(['left'])
    expect(does(planMembers([one], stands, [kept('x-costs', { content: { order: {}, columns: { 0: 'step' } } })], false))).toEqual(['left'])
    expect(does(planMembers([one], stands, [kept('x-costs', { content: { order: {}, columns: ['step'] } })], false))).toEqual(['same'])
  })

  it('leaves a member that stands as an offer, with the same content too, and changes it where replace is said', () => {
    const stands = listing({ extensions: [row('x-costs', { accepted: false })] })
    const offered = [kept('x-costs', { accepted: false })]
    expect(planMembers([member('x-costs')], stands, offered, false)).toStrictEqual([left('x-costs', PLAN_SAYS.offered)])
    expect(planMembers([member('x-costs')], stands, offered, true)).toStrictEqual([{ id: 'x-costs', does: 'change' }])
  })

  it.each<[string, PackMember, Row, string]>([
    ['has the name of a member that ships', member('x-costs', { name: 'Build' }), {}, PLAN_SAYS.shipsName],
    ['has that name in other letters, with blanks and signs between them', member('x-costs', { name: ' s-t o_r Y ' }), {}, PLAN_SAYS.shipsName],
    ['has that name in wide letters', member('x-costs', { name: wide('Story') }), {}, PLAN_SAYS.shipsName],
    ['has the id of a member that ships', member('x-costs'), { builtIn: [...SHIPS, { kind: 'view', id: 'x-costs', name: 'Sums' }] }, PLAN_SAYS.shipsId],
    ['stands as a file that the door does not read', member('x-costs'), { extensions: [faultRow('x-costs')] }, PLAN_SAYS.unread],
    ['stands as a row that says a kind and a fault', member('x-costs'), { extensions: [row('x-costs', { fault: 'It has a fault.' })] }, PLAN_SAYS.unread],
    ['stands as another kind', member('x-costs'), { extensions: [row('x-costs', { kind: 'rule' })] }, PLAN_SAYS.otherKind],
    ['was taken out and can still be put back', member('x-costs'), { takenOut: [gone('x-costs')] }, PLAN_SAYS.takenOut],
  ])('leaves a member that %s, whatever replace says', (_what, one, over, why) => {
    for (const replace of EITHER) expect(planMembers([one], listing(over), [kept('x-costs')], replace)).toStrictEqual([left('x-costs', why)])
  })

  const shipped = member('x-costs', { name: 'Build' })
  const shipsItsId = { kind: 'view', id: 'x-costs', name: 'Sums' }
  it.each<[string, PackMember, Row, string]>([
    ['a name that ships, before an id that ships', shipped, { builtIn: [...SHIPS, shipsItsId] }, PLAN_SAYS.shipsName],
    ['a name that ships, before a file that is not read', shipped, { extensions: [faultRow('x-costs')] }, PLAN_SAYS.shipsName],
    ['a name that ships, before another kind', shipped, { extensions: [row('x-costs', { kind: 'rule' })] }, PLAN_SAYS.shipsName],
    ['a name that ships, before one that was taken out', shipped, { takenOut: [gone('x-costs')] }, PLAN_SAYS.shipsName],
    ['a name that ships, before the same content', shipped, { extensions: [row('x-costs', { name: 'Build' })] }, PLAN_SAYS.shipsName],
    ['a name that ships, before a full workspace', shipped, { extensions: standing(MOST) }, PLAN_SAYS.shipsName],
    ['an id that ships, before a file that is not read', member('x-costs'), { builtIn: [shipsItsId], extensions: [faultRow('x-costs')] }, PLAN_SAYS.shipsId],
    ['an id that ships, before another kind', member('x-costs'), { builtIn: [shipsItsId], extensions: [row('x-costs', { kind: 'rule' })] }, PLAN_SAYS.shipsId],
    ['an id that ships, before one that was taken out', member('x-costs'), { builtIn: [shipsItsId], takenOut: [gone('x-costs')] }, PLAN_SAYS.shipsId],
    ['an id that ships, before the same content', member('x-costs'), { builtIn: [shipsItsId], extensions: [row('x-costs')] }, PLAN_SAYS.shipsId],
    ['an id that ships, before a full workspace', member('x-costs'), { builtIn: [shipsItsId], extensions: standing(MOST) }, PLAN_SAYS.shipsId],
    ['a file that is not read, before one that was taken out', member('x-costs'), { extensions: [faultRow('x-costs')], takenOut: [gone('x-costs')] }, PLAN_SAYS.unread],
    ['a file that is not read, in a full workspace', member('x-costs'), { extensions: [...standing(MOST), faultRow('x-costs')] }, PLAN_SAYS.unread],
    ['another kind, before one that was taken out', member('x-costs'), { extensions: [row('x-costs', { kind: 'rule' })], takenOut: [gone('x-costs')] }, PLAN_SAYS.otherKind],
    ['one that was taken out, before the same content', member('x-costs'), { extensions: [row('x-costs')], takenOut: [gone('x-costs')] }, PLAN_SAYS.takenOut],
    ['one that was taken out, before a full workspace', member('x-costs'), { extensions: standing(MOST), takenOut: [gone('x-costs')] }, PLAN_SAYS.takenOut],
  ])('where two rules hold at once the first in rank is said: %s', (_what, one, over, why) => {
    for (const replace of EITHER) expect(planMembers([one], listing(over), [kept('x-costs', { name: one.extension.name })], replace)).toStrictEqual([left('x-costs', why)])
  })

  it('takes no place for a member that stands: the same and a change hold in a full workspace', () => {
    const stands = listing({ extensions: [row('x-costs'), ...standing(MOST - 1)] })
    expect(does(planMembers([member('x-costs')], stands, [kept('x-costs')], false))).toEqual(['same'])
    expect(does(planMembers([member('x-costs', { name: 'Cost' })], stands, [kept('x-costs')], true))).toEqual(['change'])
  })

  it.each<[string, unknown]>([
    ['nothing was read', []],
    ['the port refused to read it', [{ ok: false, status: 404, error: 'There is no extension.' }]],
    ['what was read is of another id', [kept('x-other')]],
    ['the id was read twice', [kept('x-costs'), kept('x-costs')]],
    ['what was read is no list', kept('x-costs')],
  ])('leaves a member that stands added as could not be read where %s: nothing was compared, with replace too', (_what, read) => {
    const stands = listing({ extensions: [row('x-costs')] })
    for (const replace of EITHER) expect(planMembers([member('x-costs')], stands, read, replace)).toStrictEqual([left('x-costs', PLAN_SAYS.unknown)])
  })

  it('compares an offer with nothing: with no read of it, it is left as an offer, or changed where replace is said', () => {
    const stands = listing({ extensions: [row('x-costs', { accepted: false })] })
    expect(planMembers([member('x-costs')], stands, [], false)).toStrictEqual([left('x-costs', PLAN_SAYS.offered)])
    expect(planMembers([member('x-costs')], stands, [], true)).toStrictEqual([{ id: 'x-costs', does: 'change' }])
  })

  it.each<[string, unknown]>([
    ['what was read has no content', [keptWithout('x-costs', 'content')]],
    ['what was read has no name', [keptWithout('x-costs', 'name')]],
  ])('never calls a member the same where %s: it is left, or changed where replace is said', (_what, read) => {
    const stands = listing({ extensions: [row('x-costs')] })
    expect(planMembers([member('x-costs')], stands, read, false)).toStrictEqual([left('x-costs', PLAN_SAYS.added)])
    expect(planMembers([member('x-costs')], stands, read, true)).toStrictEqual([{ id: 'x-costs', does: 'change' }])
  })

  it('adds one and leaves two where one place is free and three members are new: what the plan adds counts too', () => {
    const plan = planMembers([member('x-a'), member('x-b'), member('x-c')], listing({ extensions: standing(MOST - 1) }), [], false)
    expect(plan).toStrictEqual([{ id: 'x-a', does: 'add' }, left('x-b', PLAN_SAYS.full), left('x-c', PLAN_SAYS.full)])
  })

  it('counts what passed the door alone: an offer takes a place, a file that is not read takes none', () => {
    const unread = Array.from({ length: 5 }, (_, index) => faultRow(`x-bad-${index}`))
    const stands = listing({ extensions: [...standing(MOST - 2), row('x-offer', { accepted: false }), ...unread] })
    expect(does(planMembers([member('x-a'), member('x-b')], stands, [], false))).toEqual(['add', 'left'])
  })

  it('takes no place of the workspace for a member that is left or changed', () => {
    const stands = listing({ extensions: [...standing(MOST - 2), row('x-costs')] })
    const members = [member('x-ships', { name: 'Build' }), member('x-costs', { name: 'Cost' }), member('x-new'), member('x-late')]
    expect(does(planMembers(members, stands, [kept('x-costs')], true))).toEqual(['left', 'change', 'add', 'left'])
  })

  it('leaves the second member of one id, whatever became of the first', () => {
    expect(planMembers([member('x-costs'), member('x-costs', { name: 'Cost' })], listing(), [], true)).toStrictEqual([{ id: 'x-costs', does: 'add' }, left('x-costs', PLAN_SAYS.second)])
    expect(planMembers([shipped, member('x-costs')], listing(), [], true)).toStrictEqual([left('x-costs', PLAN_SAYS.shipsName), left('x-costs', PLAN_SAYS.second)])
  })

  it('plans as many members as a pack brings and leaves each one after them', () => {
    const many = Array.from({ length: MOST_OF_A_PACK + 2 }, (_, index) => member(`x-m-${index}`))
    const plan = planMembers(many, listing(), [], false)
    expect(does(plan.slice(0, MOST_OF_A_PACK))).toEqual(Array.from({ length: MOST_OF_A_PACK }, () => 'add'))
    expect(plan.slice(MOST_OF_A_PACK)).toStrictEqual([left(`x-m-${MOST_OF_A_PACK}`, PLAN_SAYS.pastTheMost), left(`x-m-${MOST_OF_A_PACK + 1}`, PLAN_SAYS.pastTheMost)])
  })

  it.each<[string, unknown]>([
    ['is not there', undefined],
    ['is null', null],
    ['is a text', 'extensions'],
    ['is a list', []],
    ['is a refusal of the port', { ok: false, status: 500, error: 'The server answered 500.' }],
    ['has no list of what ships', listing({ builtIn: undefined })],
    ['has an object where its extensions are a list', listing({ extensions: { length: 1, 0: row('x-old') } })],
    ['has a text where what was taken out is a list', listing({ takenOut: 'x-a' })],
    ['has a row with no id', listing({ extensions: [row('x-old'), { ...row('x-other'), id: undefined }] })],
    ['has a row that is no object', listing({ extensions: [null] })],
    ['has two rows of one id', listing({ extensions: [row('x-old'), row('x-old')] })],
    ['has a row whose kind is a number', listing({ extensions: [row('x-old', { kind: 7 })] })],
    ['has a row that does not say whether it is added', listing({ extensions: [row('x-old', { accepted: 'yes' })] })],
    ['has a member that ships with no name', listing({ builtIn: [{ kind: 'view', id: 'build' }] })],
    ['has a row of what was taken out with no id', listing({ takenOut: [{ kind: 'view', name: 'Costs' }] })],
  ])('adds nothing and throws nothing where the listing %s', (_what, stands) => {
    for (const replace of EITHER) expect(planMembers([member('x-a'), member('x-b')], stands, [], replace)).toStrictEqual([left('x-a', PLAN_SAYS.unknown), left('x-b', PLAN_SAYS.unknown)])
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('finds nothing under the word %s that was not handed', (word) => {
    expect(planMembers([member('x-a', { name: word })], listing(), [], false)).toStrictEqual([{ id: 'x-a', does: 'add' }])
    const stands = listing({ builtIn: [{ kind: 'view', id: word, name: 'Build' }], extensions: [row(word)], takenOut: [gone(word)] })
    expect(planMembers([member('x-a')], stands, [kept(word)], false)).toStrictEqual([{ id: 'x-a', does: 'add' }])
    expect(planMembers([member(word)], listing(), [], true)).toStrictEqual([left('', PLAN_SAYS.notAMember)])
  })

  it.each<[string, unknown]>([
    ['with an id that the door does not make', member('costs')],
    ['with a name that is no text', member('x-costs', { name: 7 as unknown as string })],
    ['that holds no extension', { says: 'It adds a tab.' }],
    ['that is null', null],
  ])('leaves a member %s, under no id', (_what, one) => {
    expect(planMembers([one as PackMember, member('x-b')], listing(), [], true)).toStrictEqual([left('', PLAN_SAYS.notAMember), { id: 'x-b', does: 'add' }])
  })

  it.each<[string, unknown]>([
    ['the text true', 'true'],
    ['the text false', 'false'],
    ['the text yes', 'yes'],
    ['the number 1', 1],
    ['an empty list', []],
    ['a list that holds true', [true]],
    ['an empty object', {}],
    ['an object that wraps true', Object(true)],
  ])('replaces only where replace is true itself: %s changes nothing that stands', (_what, replace) => {
    const stands = listing({ extensions: [row('x-costs'), row('x-offer', { accepted: false })] })
    const members = [member('x-costs', { name: 'Cost' }), member('x-offer'), member('x-new')]
    const reads = [kept('x-costs'), kept('x-offer', { accepted: false })]
    expect(planMembers(members, stands, reads, replace as boolean)).toStrictEqual([left('x-costs', PLAN_SAYS.added), left('x-offer', PLAN_SAYS.offered), { id: 'x-new', does: 'add' }])
    expect(does(planMembers(members, stands, reads, true))).toEqual(['change', 'change', 'add'])
  })

  it.each<[string, unknown]>([
    ['are not there', undefined],
    ['are null', null],
    ['are a text', 'x-costs'],
    ['are a number', 3],
    ['are an object with a length', { length: 1, 0: member('x-costs') }],
  ])('answers an empty list and throws nothing where the members %s', (_what, members) => {
    for (const replace of EITHER) expect(planMembers(members as PackMember[], listing(), [], replace)).toStrictEqual([])
  })

  it('leaves an empty place of the list of members under no id, as what is no member, and plans the members around it', () => {
    const members: PackMember[] = [member('x-a')]
    members[2] = member('x-c')
    expect(1 in members).toBe(false)
    expect(planMembers(members, listing(), [], false)).toStrictEqual([{ id: 'x-a', does: 'add' }, left('', PLAN_SAYS.notAMember), { id: 'x-c', does: 'add' }])
  })

  it('leaves an empty place after the most a pack brings as what is no member, and the member after it as one too many', () => {
    const late: PackMember[] = []
    late[MOST_OF_A_PACK + 1] = member('x-late')
    const plan = planMembers(late, listing(), [], false)
    expect(plan).toHaveLength(MOST_OF_A_PACK + 2)
    expect(plan.slice(MOST_OF_A_PACK)).toStrictEqual([left('', PLAN_SAYS.notAMember), left('x-late', PLAN_SAYS.pastTheMost)])
  })

  it('compares a content nested as deep as the door lets through, whatever the order of its keys', () => {
    const depth = (EXTENSION_LIMITS.other - 20) / 2
    const deep = (leaf: number): unknown => JSON.parse(`${'['.repeat(depth)}${leaf}${']'.repeat(depth)}`)
    const stands = listing({ extensions: [row('x-deep')] })
    const one = member('x-deep', { content: { deep: deep(1), flat: { a: 1, b: 2 } } })
    expect(does(planMembers([one], stands, [kept('x-deep', { content: { flat: { b: 2, a: 1 }, deep: deep(1) } })], false))).toEqual(['same'])
    expect(does(planMembers([one], stands, [kept('x-deep', { content: { flat: { b: 2, a: 1 }, deep: deep(2) } })], false))).toEqual(['left'])
  })

  it('walks each list of the listing once, however many members there are', () => {
    const reads = { builtIn: 0, extensions: 0, takenOut: 0 }
    const counted = (list: Row[], name: keyof typeof reads): Row[] =>
      new Proxy(list, {
        get(target, key, receiver) {
          if (typeof key === 'string' && /^\d+$/.test(key)) reads[name] += 1
          return Reflect.get(target, key, receiver) as unknown
        },
      })
    const stands = listing({ builtIn: counted(SHIPS, 'builtIn'), extensions: counted(standing(20), 'extensions'), takenOut: counted([gone('x-g-1'), gone('x-g-2')], 'takenOut') })
    const many = Array.from({ length: MOST_OF_A_PACK }, (_, index) => member(`x-m-${index}`))
    expect(does(planMembers(many, stands, [], false))).toEqual(many.map(() => 'add'))
    expect(reads).toEqual({ builtIn: SHIPS.length, extensions: 20, takenOut: 2 })
  })

  it('answers plain data that survives JSON and back, and holds no object of what it was handed', () => {
    const stands = listing({ extensions: [row('x-costs'), faultRow('x-bad')], takenOut: [gone('x-gone')] })
    const members = [member('x-new'), member('x-costs', { name: 'Cost' }), member('x-bad'), member('x-gone')]
    const plan = planMembers(members, stands, [kept('x-costs')], true)
    expect(does(plan)).toEqual(['add', 'change', 'left', 'left'])
    expect(JSON.parse(JSON.stringify(plan))).toStrictEqual(plan)
    for (const one of plan) for (const value of Object.values(one)) expect(typeof value).toBe('string')
  })

  it('says the note of the card beside a member whose name has letters that can look like other letters', () => {
    const alike = `C${mark(0x43e)}sts`
    expect(planMembers([member('x-a', { name: alike }), member('x-b', { name: 'Sums' })], listing(), [], false)).toStrictEqual([{ id: 'x-a', does: 'add', note: CARD_SAYS.lookAlike }, { id: 'x-b', does: 'add' }])
    expect(planMembers([member('x-a', { name: alike })], listing({ takenOut: [gone('x-a')] }), [], false)).toStrictEqual([{ ...left('x-a', PLAN_SAYS.takenOut), note: CARD_SAYS.lookAlike }])
  })

  it('adds and changes nothing where the folder of extensions is a link, and says of the same one that it is the same', () => {
    const linked = (folderIsLink: unknown) => ({ ...listing({ extensions: [row('x-a'), row('x-c')] }), folderIsLink })
    const members = [member('x-a'), member('x-b', { name: 'Sums' }), member('x-c', { name: 'Tallies' })]
    const plan = (folderIsLink: unknown) => planMembers(members, linked(folderIsLink), [kept('x-a'), kept('x-c')], true).map(({ does: what, why }) => why ?? what)
    expect(plan(false)).toEqual(['same', 'add', 'change'])
    expect(plan(true)).toEqual(['same', PLAN_SAYS.linked, PLAN_SAYS.linked])
    expect(plan('yes')).toEqual(Array(3).fill(PLAN_SAYS.unknown))
  })

  it('says beside a member whose name shows nothing that it goes by its id, and plans it as any other', () => {
    for (const code of SHOW_NOTHING) expect(planMembers([member('x-a', { name: mark(code) })], listing(), [], false)).toStrictEqual([{ id: 'x-a', does: 'add', note: NAME_SHOWS_NOTHING }])
    expect(planMembers([member('x-a', { name: `${mark(SHOW_NOTHING[0])}Sums` })], listing(), [], false)).toStrictEqual([{ id: 'x-a', does: 'add' }])
  })

  it('says every reason in fixed words: one line of plain letters, within the room of a sentence of a pack', () => {
    for (const sentence of Object.values(PLAN_SAYS)) {
      expect(sentence.length).toBeLessThanOrEqual(PACK_LIMITS.sentence)
      expect(sentence).toMatch(/^[\x20-\x7e]+$/)
    }
  })

  it('says no word of a stranger: no name, sentence or content of a member or of what stands is in an answer', () => {
    const theirs = `ZQXJ${mark(0x202e)}${mark(0x1b)}[31m${mark(0x22)}`
    const strange = { name: theirs, about: theirs, content: { title: theirs } }
    const stands = listing({
      builtIn: [...SHIPS, { kind: theirs, id: 'x-ships', name: `ZQXJ ${theirs}` }],
      extensions: [row('x-stands', { name: theirs, about: theirs }), row('x-other', { kind: theirs, name: theirs }), { ...faultRow('x-bad'), fault: theirs }],
      takenOut: [{ ...gone('x-gone'), name: theirs }],
    })
    const members = ['x-new', 'x-stands', 'x-other', 'x-bad', 'x-gone', 'x-ships', 'x-new'].map((id) => member(id, { ...strange, name: `${theirs} ${id}` }))
    const reasons: string[] = Object.values(PLAN_SAYS)
    for (const replace of EITHER) {
      const plan = planMembers([...members, member('x-named', { name: `ZQXJ ${theirs}` })], stands, [kept('x-stands', { ...strange, content: { title: `${theirs}2` } })], replace)
      expect(JSON.stringify(plan)).not.toContain('ZQXJ')
      for (const one of plan) expect(one.why === undefined || reasons.includes(one.why)).toBe(true)
      expect(new Set(does(plan))).toEqual(new Set(replace ? ['add', 'change', 'left'] : ['add', 'left']))
    }
  })
})

describe('the plan, where the workspace holds the id of a member as a disk compares names', () => {
  const KILN = 'x-kiln'
  const CAPITALS = 'X-KILN'
  const ships = (id: string): Row => ({ builtIn: [...SHIPS, { kind: 'view', id, name: 'Glaze times' }] })

  it.each<[string, Row, string]>([
    ['a file that is not read', { extensions: [faultRow(CAPITALS)] }, PLAN_SAYS.unread],
    ['one of its own kind that stands added', { extensions: [row(CAPITALS)] }, PLAN_SAYS.unread],
    ['one of another kind', { extensions: [row(CAPITALS, { kind: 'rule' })] }, PLAN_SAYS.unread],
    ['one that was taken out', { takenOut: [gone(CAPITALS)] }, PLAN_SAYS.takenOut],
    ['one that ships', ships(CAPITALS), PLAN_SAYS.shipsId],
  ])('leaves a member whose id is that of %s written in capitals, with replace and without', (_what, over, why) => {
    for (const replace of EITHER) expect(planMembers([member(KILN)], listing(over), [kept(CAPITALS)], replace)).toStrictEqual([left(KILN, why)])
  })

  it('reads a listing that holds one id in capitals and in small letters, and leaves the member of that id', () => {
    const both = listing({ extensions: [row(KILN), faultRow(CAPITALS)] })
    for (const replace of EITHER) expect(planMembers([member(KILN), member('x-new')], both, [kept(KILN)], replace)).toStrictEqual([left(KILN, PLAN_SAYS.unread), { id: 'x-new', does: 'add' }])
  })

  it('holds a letter that a disk writes another way as the same letter', () => {
    const longS = `x-${mark(0x17f)}till`
    expect(planMembers([member('x-still')], listing({ extensions: [faultRow(longS)] }), [], false)).toStrictEqual([left('x-still', PLAN_SAYS.unread)])
    expect(planMembers([member('x-still')], listing({ takenOut: [gone(longS)] }), [], true)).toStrictEqual([left('x-still', PLAN_SAYS.takenOut)])
  })

  it('adds one that was taken out where the plan is told that it may, says so, and counts it as a place', () => {
    const may = (id: string): boolean => id === 'x-costs'
    expect(planMembers([member('x-costs')], listing({ takenOut: [gone('x-costs')] }), [], false, may)).toStrictEqual([{ id: 'x-costs', does: 'add', takenOut: true }])
    expect(planMembers([member('x-other')], listing({ takenOut: [gone('x-other')] }), [], false, may)).toStrictEqual([left('x-other', PLAN_SAYS.takenOut)])
    expect(planMembers([member('x-costs')], listing({ extensions: standing(MOST), takenOut: [gone('x-costs')] }), [], false, may)).toStrictEqual([left('x-costs', PLAN_SAYS.full)])
    expect(planMembers([member('x-new')], listing(), [], false, () => true)).toStrictEqual([{ id: 'x-new', does: 'add' }])
  })

  it.each<[string, Row]>([
    ['a row that the shelf did not name: its id alone', { takenOut: [{ id: KILN }] }],
    ['one in capitals', { takenOut: [gone(CAPITALS)] }],
    ['one in capitals beside it', { takenOut: [gone(KILN), gone(CAPITALS)] }],
    ['one that also stands', { extensions: [row(KILN)], takenOut: [gone(KILN)] }],
  ])('leaves one that was taken out where the plan is told that it may, and the listing holds %s', (_what, over) => {
    for (const replace of EITHER) expect(planMembers([member(KILN)], listing(over), [kept(KILN)], replace, () => true)).toStrictEqual([left(KILN, PLAN_SAYS.takenOut)])
  })

  it('says the first rule that holds: an id that ships, then a row, then what was taken out', () => {
    expect(planMembers([member(KILN)], listing({ ...ships(CAPITALS), extensions: [faultRow(CAPITALS)], takenOut: [gone(CAPITALS)] }), [], false)).toStrictEqual([left(KILN, PLAN_SAYS.shipsId)])
    expect(planMembers([member(KILN)], listing({ extensions: [faultRow(CAPITALS)], takenOut: [gone(CAPITALS)] }), [], false)).toStrictEqual([left(KILN, PLAN_SAYS.unread)])
    expect(planMembers([member(KILN)], listing({ extensions: [row(KILN)], takenOut: [gone(CAPITALS)] }), [kept(KILN)], false)).toStrictEqual([left(KILN, PLAN_SAYS.takenOut)])
  })

  it('takes an id that is written the same as the member alone as today: the same one stands', () => {
    expect(planMembers([member(KILN)], listing({ extensions: [row(KILN), row('x-kilns')] }), [kept(KILN)], false)).toStrictEqual([{ id: KILN, does: 'same' }])
  })
})

describe('the plan, where the name of a member only draws as a name that ships', () => {
  /** "Story" in letters of Cyrillic alone, "Build" in letters of Cyrillic and of Armenian, and "Build" in capitals of both. */
  const STORY = written([0x405, 0x442, 0x43e, 0x433, 0x443])
  const BUILD = written([0x412, 0x57d, 0x456, 0x4cf, 0x501])
  const BUILD_IN_CAPITALS = written([0x412, 0x54d, 0x406, 0x53c, 0x500])
  const drawn = (id: string): MemberPlanned => left(id, PLAN_SAYS.shipsNameDrawn)

  it.each<[string, string]>([
    ['letters of Cyrillic alone', STORY],
    ['letters of two other scripts', BUILD],
    ['capitals of two other scripts', BUILD_IN_CAPITALS],
  ])('leaves a member whose name is written in %s, with a sentence of its own and no note, with replace and without', (_what, name) => {
    for (const replace of EITHER) expect(planMembers([member('x-a', { name })], listing(), [], replace)).toStrictEqual([drawn('x-a')])
  })

  it('leaves a name that mixes one Latin letter with them, and says the note of the card too', () => {
    const mixed = `B${written([0x57d, 0x456, 0x4cf, 0x501])}`
    for (const replace of EITHER) expect(planMembers([member('x-a', { name: mixed })], listing(), [], replace)).toStrictEqual([{ ...drawn('x-a'), note: CARD_SAYS.lookAlike }])
  })

  it('leaves every name that the app ships, written in the letters of the table', () => {
    registerBuiltInKinds()
    const builtIn = kinds().flatMap((kind) => kind.builtIn().map(({ id, name }) => ({ kind: kind.id, id, name })))
    const inOtherLetters = new Map(LETTERS_DRAWN_AS_LATIN.map(([number, latin]) => [latin, mark(number)]))
    const names = builtIn.map(({ name }) => [...name.toLowerCase()].map((letter) => inOtherLetters.get(letter) ?? letter).join(''))
    expect(names.length).toBeGreaterThan(3)
    for (const name of names) expect(planMembers([member('x-a', { name })], listing({ builtIn }), [], false)).toMatchObject([drawn('x-a')])
  })

  it('keeps the sentence of today for a name that meets one that ships by the letters of today', () => {
    expect(planMembers([member('x-a', { name: wide('Build') }), member('x-b', { name: 'b-u-i-l-d' })], listing(), [], false)).toMatchObject([left('x-a', PLAN_SAYS.shipsName), left('x-b', PLAN_SAYS.shipsName)])
  })

  it.each<[string, readonly number[]]>([
    ['Cyrillic', [0x420, 0x430, 0x441, 0x445, 0x43e, 0x434, 0x44b]],
    ['Greek', [0x39a, 0x3cc, 0x3c3, 0x3c4, 0x3bf, 0x3c2]],
    ['Armenian', [0x53e, 0x561, 0x56d, 0x57d, 0x565, 0x580]],
  ])('adds a member under a true word of %s that draws as no name that ships, with no note', (_script, numbers) => {
    expect(planMembers([member('x-a', { name: written(numbers) })], listing(), [], false)).toStrictEqual([{ id: 'x-a', does: 'add' }])
  })
})

describe('the plan, where the name of a member draws as a name that the workspace keeps', () => {
  /** "Kiln" in small capitals of Latin, and "Tar" in letters of Cyrillic alone. */
  const KILN = written([0x1d0b, 0x026a, 0x029f, 0x0274])
  const TAR = written([0x422, 0x430, 0x433])
  const alike = (id: string): MemberPlanned => left(id, PLAN_SAYS.keptNameDrawn)
  const adds = (id: string): MemberPlanned => ({ id, does: 'add' })
  const named = (name: string, id = 'x-a'): PackMember => member(id, { name })
  const keeps = (...rows: Row[]): Row => listing({ extensions: rows })
  const planOf = (one: PackMember, stands: Row, replace: boolean, read: unknown = []): MemberPlanned => planMembers([one], stands, read, replace)[0]

  it.each<[string, string, string]>([
    ['small capitals of Latin', KILN, 'Kiln'],
    ['letters of Cherokee', written([0x13da, 0x13a2, 0x13aa, 0x13a1, 0x13a2]), 'Start'],
    ['letters of Lisu', written([0xa4d6, 0xa4e1, 0xa4ee, 0xa4dc, 0xa4f0]), 'Glaze'],
    ['letters of Cyrillic', TAR, 'Tar'],
    ['plain letters with one that draws nothing between them', `Ki${mark(0x3164)}ln`, 'Kiln'],
  ])('leaves a new member where one of the two names is in %s and the other in plain ones, with replace and without', (_letters, name, plain) => {
    for (const replace of EITHER) {
      expect(planOf(named(name), keeps(row('x-old', { name: plain })), replace)).toMatchObject(alike('x-a'))
      expect(planOf(named(plain), keeps(row('x-old', { name })), replace)).toStrictEqual(alike('x-a'))
    }
  })

  it.each<[string, Row]>([
    ['an offer', { accepted: false }],
    ['a rule', { kind: 'rule' }],
    ['one that is switched off', { on: false }],
  ])('leaves it where the name is kept by %s', (_what, over) => {
    for (const replace of EITHER) expect(planOf(named(KILN), keeps(row('x-old', { name: 'Kiln', ...over })), replace)).toStrictEqual(alike('x-a'))
  })

  it('says the note of the card beside the sentence where the name mixes letters of two scripts, and none for small capitals', () => {
    const mixed = `K${mark(0x456)}ln`
    expect(planOf(named(mixed), keeps(row('x-old', { name: 'Kiln' })), false)).toStrictEqual({ ...alike('x-a'), note: CARD_SAYS.lookAlike })
    expect(planOf(named(KILN), keeps(row('x-old', { name: 'Kiln' })), false)).toStrictEqual(alike('x-a'))
  })

  it('says the first rule that holds: a name that ships, what was taken out, the name that is kept, then a full workspace', () => {
    const full = [...standing(MOST - 1), row('x-old', { name: 'Kiln' })]
    const story = written([0xa731, 0x1d1b, 0x1d0f, 0x0280, 0x028f])
    for (const replace of EITHER) {
      expect(planOf(named(story), keeps(row('x-old', { name: 'Story' })), replace)).toStrictEqual(left('x-a', PLAN_SAYS.shipsNameDrawn))
      expect(planOf(named(KILN), listing({ extensions: full, takenOut: [gone('x-a')] }), replace)).toStrictEqual(left('x-a', PLAN_SAYS.takenOut))
      expect(planOf(named(KILN), keeps(...full), replace)).toStrictEqual(alike('x-a'))
      expect(planOf(named('Bisque'), keeps(...full), replace)).toStrictEqual(left('x-a', PLAN_SAYS.full))
    }
  })

  it('takes no place of the workspace for a member that it leaves', () => {
    const stands = keeps(...standing(MOST - 2), row('x-old', { name: 'Kiln' }))
    expect(planMembers([named(KILN), named('Bisque', 'x-b'), named('Slip', 'x-c')], stands, [], false)).toStrictEqual([alike('x-a'), adds('x-b'), left('x-c', PLAN_SAYS.full)])
  })

  describe('of a member whose id stands', () => {
    const twin = row('x-twin', { name: 'Kiln' })

    it('the same stays the same beside a twin', () => {
      const stands = keeps(row('x-a', { name: KILN }), twin)
      for (const replace of EITHER) expect(planOf(named(KILN), stands, replace, [kept('x-a', { name: KILN })])).toStrictEqual({ id: 'x-a', does: 'same' })
    })

    it('without replace the sentence of what stands is said', () => {
      expect(planOf(named(KILN), keeps(row('x-a'), twin), false, [kept('x-a')])).toStrictEqual(left('x-a', PLAN_SAYS.added))
      expect(planOf(named(KILN), keeps(row('x-a', { accepted: false }), twin), false)).toStrictEqual(left('x-a', PLAN_SAYS.offered))
    })

    it('with replace it is left where it brings a name that its row does not have and that another row is drawn as', () => {
      expect(planOf(named(KILN), keeps(row('x-a'), twin), true, [kept('x-a')])).toStrictEqual(alike('x-a'))
      expect(planOf(named(KILN), keeps(row('x-a', { accepted: false }), twin), true)).toStrictEqual(alike('x-a'))
      expect(planOf(named(KILN), keeps(row('x-a', { name: 7 }), twin), true, [kept('x-a')])).toStrictEqual(alike('x-a'))
    })

    it('with replace it is changed where its row has the name already, or where its own row alone is drawn so', () => {
      const other = { content: { title: 'Kilns' } }
      expect(planOf(named(KILN), keeps(row('x-a', { name: KILN }), twin), true, [kept('x-a', { name: KILN, ...other })])).toStrictEqual({ id: 'x-a', does: 'change' })
      expect(planOf(named(KILN), keeps(row('x-a', { name: 'Kiln' })), true, [kept('x-a', { name: 'Kiln' })])).toStrictEqual({ id: 'x-a', does: 'change' })
    })

    it('with replace it is left where its own row and another have one spelling and it brings the other spelling', () => {
      expect(planOf(named(KILN), keeps(row('x-a', { name: 'Kiln' }), twin), true, [kept('x-a', { name: 'Kiln' })])).toStrictEqual(alike('x-a'))
    })
  })

  it('leaves a member with the very letters of one that is kept under another id, in a sentence of its own, also where a third is written in other letters', () => {
    const same = row('x-same', { name: 'kiln!' })
    const third = row('x-third', { name: KILN })
    for (const replace of EITHER) {
      for (const rows of [[same], [same, third], [third, same]]) expect(planOf(named('Kiln'), keeps(...rows), replace)).toStrictEqual(left('x-a', PLAN_SAYS.keptName))
      expect(planOf(named(`Ki${mark(0xad)}ln`), keeps(same), replace)).toMatchObject(left('x-a', PLAN_SAYS.keptName))
      expect(planOf(named('Kiln'), keeps(row('x-same', { name: 'Kiln', accepted: false })), replace)).toStrictEqual(left('x-a', PLAN_SAYS.keptName))
      // Letters in circles have the plain letters as their plain form.
      expect(planOf(named(written([0x24c0, 0x24be, 0x24c1, 0x24c3])), keeps(same), replace)).toMatchObject(left('x-a', PLAN_SAYS.keptName))
    }
  })

  it('with replace a member that brings its row\'s name in other capitals is changed, and is held to the names of the others as any other name', () => {
    const read = [kept('x-a', { name: 'kiln' })]
    const own = row('x-a', { name: 'kiln' })
    expect(planOf(named('Kiln'), keeps(own), true, read)).toStrictEqual({ id: 'x-a', does: 'change' })
    expect(planOf(named('Kiln'), keeps(own), false, read)).toStrictEqual(left('x-a', PLAN_SAYS.added))
    expect(planOf(named('Kiln'), keeps(own, row('x-b', { name: 'KILN' })), true, read)).toStrictEqual(left('x-a', PLAN_SAYS.keptName))
    // A small eta is drawn as an n and its capital as an H.
    const [small, capital] = [`${mark(0x3b7)}ouse`, `${mark(0x397)}ouse`]
    const house = row('x-b', { name: 'House' })
    expect(planOf(named(capital), keeps(row('x-a', { name: small }), house), true, [kept('x-a', { name: small })])).toMatchObject(alike('x-a'))
    expect(planOf(named(small), keeps(row('x-a', { name: small }), house), true, [kept('x-a', { name: small, about: 'Other words.' })])).toMatchObject({ id: 'x-a', does: 'change' })
  })

  it.each<[string, readonly number[]]>([
    ['white letters on black circles', [0x1f15a, 0x1f158, 0x1f15b, 0x1f15d]],
    ['white letters on black squares', [0x1f17a, 0x1f178, 0x1f17b, 0x1f17d]],
    ['the letters of flags', [0x1f1f0, 0x1f1ee, 0x1f1f1, 0x1f1f3]],
    ['letters of Old Italic', [0x1030a, 0x10309, 0x1030b, 0x1030d]],
    ['small capitals with a capital of one', [0x1d0b, 0xa7ae, 0x029f, 0x0274]],
  ])('leaves a member whose name reads as a kept one in %s', (_letters, numbers) => {
    for (const replace of EITHER) expect(planOf(named(written(numbers)), keeps(row('x-old', { name: 'Kiln' })), replace)).toMatchObject(alike('x-a'))
  })

  it('leaves a name that ships in white letters on black squares, and in letters of Deseret', () => {
    expect(planOf(named(written([0x1f171, 0x1f184, 0x1f178, 0x1f17b, 0x1f173])), keeps(), false)).toMatchObject(left('x-a', PLAN_SAYS.shipsNameDrawn))
    expect(planMembers([member('x-a', { name: written([0x10415, 0x10404, 0x10448, 0x1041b]) })], listing({ builtIn: [{ kind: 'view', id: 'cosl', name: 'Cosl' }] }), [], false)).toMatchObject([left('x-a', PLAN_SAYS.shipsNameDrawn)])
  })

  it('adds a member named with letters that draw nothing beside a kept name of signs alone, and the other way round', () => {
    const fillers = written([0x115f, 0x1160, 0x3164])
    expect(planOf(named(fillers), keeps(row('x-old', { name: '--- !!!' })), false)).toStrictEqual({ ...adds('x-a'), note: NAME_SHOWS_NOTHING })
    expect(planOf(named('--- !!!'), keeps(row('x-old', { name: fillers })), false)).toStrictEqual(adds('x-a'))
  })

  it.each<[string, Row]>([
    ['a name that is no text', row('x-old', { name: ['Kiln'] })],
    ['no name', row('x-old', { name: undefined })],
    ['a fault beside its kind', row('x-old', { name: 'Kiln', fault: 'It has a fault.' })],
    ['no kind, since its file is not read', { ...faultRow('x-old'), name: 'Kiln' }],
  ])('reads a listing where a row has %s, and takes no name from that row', (_what, odd) => {
    expect(planOf(named(KILN), keeps(odd), false)).toStrictEqual(adds('x-a'))
    expect(planOf(named(KILN), keeps(odd, row('x-older', { name: 'Kiln' })), false)).toStrictEqual(alike('x-a'))
  })

  it('takes no name from what was taken out', () => {
    expect(planOf(named(KILN), listing({ takenOut: [{ ...gone('x-old'), name: 'Kiln' }] }), false)).toStrictEqual(adds('x-a'))
  })

  it.each<[string, readonly number[], readonly (readonly number[])[]]>([
    ['Greek', [0x3c4, 0x3c3, 0x3c0], [[0x3c4, 0x3bf, 0x3c0], [0x39a, 0x3cc, 0x3c3, 0x3c4, 0x3bf, 0x3c2]]],
    ['Cherokee', [0x13a0, 0x13b3, 0x13a5], [[0x13a0, 0x13d4, 0x13a5], [0x13e3, 0x13b3, 0x13a9]]],
    ['Cyrillic', [0x43c, 0x435, 0x43b], [[0x43c, 0x451, 0x43b], [0x420, 0x430, 0x441, 0x445, 0x43e, 0x434]]],
    ['Cyrillic with a raised comma', [0x43c, 0x2bc, 0x435, 0x43b], [[0x43c, 0x2bc, 0x451, 0x43b]]],
    ['Armenian', [0x561, 0x563, 0x561], [[0x561, 0x566, 0x561], [0x53e, 0x561, 0x56d, 0x57d]]],
    ['Lisu', [0xa4d0, 0xa4ee, 0xa4f2], [[0xa4d1, 0xa4ee, 0xa4f2]]],
    ['Coptic', [0x2c94, 0x2c9e], [[0x2c98, 0x2c9e]]],
  ])('adds a member under a true word of %s beside others of that script and beside plain names, with no sentence and no note', (_script, word, others) => {
    const rows = [...others.map(written), 'Kiln', 'Costs', 'Glaze times'].map((name, index) => row(`x-old-${index}`, { name }))
    for (const replace of EITHER) expect(planOf(named(written(word)), keeps(...rows), replace)).toStrictEqual(adds('x-a'))
  })

  it('leaves a Turkish word with a dotless i beside the same word with dotted ones, and adds it beside no such word, each with the note of the card', () => {
    const kilim = `K${mark(0x131)}l${mark(0x131)}m`
    for (const replace of EITHER) {
      expect(planOf(named(kilim), keeps(row('x-old', { name: 'Kilim' })), replace)).toStrictEqual({ ...alike('x-a'), note: CARD_SAYS.lookAlike })
      expect(planOf(named(kilim), keeps(row('x-old', { name: 'Kiln' })), replace)).toStrictEqual({ ...adds('x-a'), note: CARD_SAYS.lookAlike })
    }
  })

  it('every name that the app ships is drawn as its own letters', () => {
    registerBuiltInKinds()
    const names = kinds().flatMap((kind) => kind.builtIn().map(({ name }) => name))
    expect(names.length).toBeGreaterThan(3)
    expect(names.map((name) => nameDrawn(name).drawn)).toEqual(names.map((name) => nameDrawn(name).letters))
  })

  it.each([1, 12])('reads the name of each of 40 rows once, for %i packs of twelve members', (packs) => {
    let reads = 0
    const rows = standing(MOST).map((one, index) => Object.defineProperty({ ...one }, 'name', { enumerable: true, get: () => ((reads += 1), index % 2 ? 'Kiln' : `Kiln ${index}`) }))
    const brought = Array.from({ length: packs }, (_, pack) => Array.from({ length: MOST_OF_A_PACK }, (_member, index) => named(KILN, `x-p-${pack}-${index}`)))
    const plans = planMembersOfInstall(brought, keeps(...rows), [], false)
    expect(plans.flat().map((one) => one.why)).toEqual(Array.from({ length: packs * MOST_OF_A_PACK }, () => PLAN_SAYS.keptNameDrawn))
    expect(reads).toBe(MOST)
  })
})

describe('the plan, where the names of two members of one install draw alike', () => {
  const KILN = written([0x1d0b, 0x026a, 0x029f, 0x0274])
  const second = (id: string): MemberPlanned => left(id, PLAN_SAYS.earlierNameDrawn)
  const adds = (id: string): MemberPlanned => ({ id, does: 'add' })
  const named = (id: string, name: string): PackMember => member(id, { name })

  it.each<[string, string, string]>([['the plain one first', 'Kiln', KILN], ['the one in small capitals first', KILN, 'Kiln']])('adds the first and leaves the second, in one pack and in two: %s', (_which, one, other) => {
    for (const replace of EITHER) {
      expect(planMembers([named('x-a', one), named('x-b', other)], listing(), [], replace)).toStrictEqual([adds('x-a'), second('x-b')])
      expect(planMembersOfInstall([[named('x-a', one)], [named('x-b', other)]], listing(), [], replace)).toStrictEqual([[adds('x-a')], [second('x-b')]])
    }
  })

  it('adds the first and leaves the second where they have the same letters, in a sentence of its own, in one pack and in two', () => {
    const twin = left('x-b', PLAN_SAYS.earlierName)
    expect(planMembers([named('x-a', 'Kiln'), named('x-b', 'kiln!'), named('x-c', KILN)], listing(), [], false)).toStrictEqual([adds('x-a'), twin, second('x-c')])
    expect(planMembersOfInstall([[named('x-a', 'Kiln')], [named('x-b', 'Kiln')]], listing(), [], false)).toStrictEqual([[adds('x-a')], [twin]])
  })

  it('adds both where they are two words of one script', () => {
    const [plain, dotted] = [[0x43c, 0x435, 0x43b], [0x43c, 0x451, 0x43b]].map(written)
    expect(planMembers([named('x-a', plain), named('x-b', dotted)], listing(), [], false)).toStrictEqual([adds('x-a'), adds('x-b')])
  })

  it('adds the second where the first is left', () => {
    expect(planMembers([named('x-a', 'Kiln'), named('x-b', KILN)], listing({ takenOut: [gone('x-a')] }), [], false)).toStrictEqual([left('x-a', PLAN_SAYS.takenOut), adds('x-b')])
  })

  it('says a name that is kept before one of the install, and one of the install before a full workspace', () => {
    const stands = (...rows: Row[]): Row => listing({ extensions: rows })
    const cyrillic = `${mark(0x43a)}${mark(0x456)}ln`
    expect(planMembers([named('x-a', 'Kiln'), named('x-b', KILN)], stands(row('x-old', { name: 'KILN' })), [], false)).toStrictEqual([left('x-a', PLAN_SAYS.keptName), left('x-b', PLAN_SAYS.keptNameDrawn)])
    expect(planMembers([named('x-a', 'Kiln'), named('x-b', KILN), named('x-c', 'Slip')], stands(...standing(MOST - 1)), [], false)).toStrictEqual([adds('x-a'), second('x-b'), left('x-c', PLAN_SAYS.full)])
    expect(planMembers([named('x-a', KILN), named('x-b', cyrillic)], stands(), [], false)).toStrictEqual([adds('x-a'), { ...second('x-b'), note: CARD_SAYS.lookAlike }])
  })

  it('counts the name that a changed member brings, and asks a member that would be changed too', () => {
    const stands = listing({ extensions: [row('x-a'), row('x-b')] })
    const read = [kept('x-a'), kept('x-b')]
    expect(planMembers([named('x-a', 'Kiln'), named('x-new', KILN)], stands, read, true)).toStrictEqual([{ id: 'x-a', does: 'change' }, second('x-new')])
    expect(planMembers([named('x-new', 'Kiln'), named('x-b', KILN)], stands, read, true)).toStrictEqual([adds('x-new'), second('x-b')])
    expect(planMembers([named('x-new', 'Kiln'), named('x-b', KILN)], stands, read, false)).toStrictEqual([adds('x-new'), left('x-b', PLAN_SAYS.added)])
  })
})

describe('whether two views or rules are the same, asked in one place', () => {
  const OF_THE_WRITING = ['format', 'version']
  const compared = SAID.filter((key) => !OF_THE_WRITING.includes(key))

  it('compares every key of a file but the two that say how it is written', () => {
    expect(compared).toEqual(['id', 'kind', 'contract', 'name', 'about', 'content'])
  })

  it.each(compared)('two that differ in %s alone are not the same', (key) => {
    expect(sameMember(made('x-costs'), kept('x-costs'))).toBe(true)
    expect(sameMember(made('x-costs'), { ...kept('x-costs'), [key]: 'another' })).toBe(false)
  })

  it.each(OF_THE_WRITING)('two that differ in %s alone are the same: it says how the file is written', (key) => {
    expect(sameMember(made('x-costs'), { ...kept('x-costs'), [key]: 'another' })).toBe(true)
  })

  it('an id that was read twice has no read, and the ids beside it keep theirs', () => {
    expect([...readById([kept('x-costs'), kept('x-kilns'), kept('x-costs', { name: 'Another' })]).keys()]).toEqual(['x-kilns'])
    expect(readById('no list').size).toBe(0)
  })
})
