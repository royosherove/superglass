import { describe, expect, it } from 'vitest'
import { EXTENSION_FORMAT, EXTENSION_LIMITS, EXTENSION_VERSION } from '../format'
import type { Extension } from '../format'
import { registerBuiltInKinds } from '../builtInKinds'
import { kinds } from '../kinds'
import { CARD_SAYS } from './card'
import { LETTERS_DRAWN_AS_LATIN } from './drawnAsLatin'
import { PACK_LIMITS } from './manifest'
import type { PackMember } from './packExtensions'
import { PLAN_SAYS, planMembers } from './planMembers'
import type { MemberPlanned } from './planMembers'

/**
 * What an install of a pack does with each view and rule that the pack brings: a row for each rule, and for each
 * pair of rules that can hold at once. Every table, name and amount here is made up.
 */

const MOST = EXTENSION_LIMITS.extensions
const MOST_OF_A_PACK = PACK_LIMITS.extensionFiles
const CONTENT = { title: 'Costs', columns: ['step', 'cost'], order: { by: 'cost', down: true } }
const mark = (number: number): string => String.fromCodePoint(number)

/** An extension as the door makes one of a file that anyone sends: the plain stamps. */
function made(id: string, over: Partial<Extension> = {}): Extension {
  return { format: EXTENSION_FORMAT, version: EXTENSION_VERSION, id, kind: 'view', contract: 1, name: 'Costs', about: 'What each step costs.', by: 'person', made: '', changed: '', accepted: false, on: true, content: structuredClone(CONTENT), ...over }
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
const row = (id: string, over: Row = {}): Row => ({ id, kind: 'view', name: 'Costs', about: '', by: 'person', made: 'then', changed: 'then', accepted: true, on: true, ...over })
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
    expect(planMembers([member('x-a', { name: alike }), member('x-b')], listing(), [], false)).toStrictEqual([{ id: 'x-a', does: 'add', note: CARD_SAYS.lookAlike }, { id: 'x-b', does: 'add' }])
    expect(planMembers([member('x-a', { name: alike })], listing({ takenOut: [gone('x-a')] }), [], false)).toStrictEqual([{ ...left('x-a', PLAN_SAYS.takenOut), note: CARD_SAYS.lookAlike }])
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
    const members = ['x-new', 'x-stands', 'x-other', 'x-bad', 'x-gone', 'x-ships', 'x-new'].map((id) => member(id, strange))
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
  const written = (numbers: readonly number[]): string => numbers.map(mark).join('')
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
