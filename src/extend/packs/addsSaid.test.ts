import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../builtInKinds'
import { EXTENSION_LIMITS } from '../format'
import { workOf } from '../kinds'
import { RULE_LEVELS } from '../rule/vocabulary'
import { noteRow, registerNoteKind } from '../testKind'
import { kindsWithRow } from '../ways'
import { ADDS_SAYS, addsSaid, yesAdds } from './addsSaid'
import type { MemberCounted } from './addsSaid'
import { CARD_SAYS, memberLine } from './card'
import { MEMBER_SAYS_MOST } from './install'
import { PACK_LIMITS } from './manifest'
import { cardMember } from './memberOnCard'
import { packExtensions } from './packExtensions'
import type { PackMember } from './packExtensions'
import { PLAN_SAYS } from './planMembers'
import type { MemberDoes, MemberPlanned } from './planMembers'
import { checkedFirst, firings } from './testing/potteryMembers'

/** What an install says of the views and rules that it adds: the first words of a member by its plan, and the sentence of the question. */

const RULE_SENTENCE = 'Each rule then flags in every drawing of the workspace.'
const AFTER = 'File, Extensions switches one off or takes it out.'
/** The words of the card of today that the first words take the place of. */
const NOT_ADDED = 'In this pack, not added.'
const plain = /^[\x20-\x7e]+$/
/** The longest that a member says and the longest line of a member with each of the first words: counted, then pinned. */
const SAYS_LONGEST = 493
const LINE_LONGEST = 561
/** The longest sentence of the question for the kinds of today: counted, then pinned. */
const QUESTION_LONGEST = 203

const counted = (...members: [string, MemberDoes][]): MemberCounted[] => members.map(([kind, does]) => ({ kind, does }))

let takeBack: (() => void) | undefined

beforeAll(async () => {
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterEach(() => {
  takeBack?.()
  takeBack = undefined
})

describe('the first words of a member, by its plan', () => {
  it('each answer of the plan has its line', () => {
    expect(addsSaid({ does: 'add' })).toBe('Adds it, switched on.')
    expect(addsSaid({ does: 'change' })).toBe('Changes the one that is kept under this id: Put back brings the old one.')
    expect(addsSaid({ does: 'same' })).toBe('The same one is added: nothing changes.')
    for (const why of Object.values(PLAN_SAYS)) expect(addsSaid({ does: 'left', why })).toBe(`Not added. ${why}`)
    expect(addsSaid({ does: 'left' })).toBe(`Not added. ${PLAN_SAYS.unknown}`)
  })

  it('each is plain letters within the longest sentence of the plan, and says no word of a pack', () => {
    const room = Math.max(...Object.values(PLAN_SAYS).map((sentence) => sentence.length))
    expect(Object.keys(ADDS_SAYS)).toEqual(['add', 'change', 'same', 'left'])
    for (const words of Object.values(ADDS_SAYS)) {
      expect(words.length).toBeLessThanOrEqual(room)
      expect(words).toMatch(plain)
      expect(words).not.toMatch(/pack/i)
    }
    expect(Object.values(ADDS_SAYS).map((words) => words.length)).toEqual([21, 72, 39, 10])
  })

  it('the longest line of a member with each of the first words in place of the words of today stands inside what the page takes of a member and inside a sentence of a pack', () => {
    const longestName = 'N'.repeat(EXTENSION_LIMITS.name)
    const longestId = `x-${'i'.repeat(30)}`
    const members = [firings(longestId, longestName), ...RULE_LEVELS.map((level) => ({ ...checkedFirst(longestId, level), name: longestName }))].map((extension): PackMember => {
      const [judged] = packExtensions([{ name: `${longestId}.superglass-ext.json`, text: JSON.stringify(extension) }])
      if ('left' in judged) throw new Error(judged.left)
      return judged.member
    })
    const plans = [
      ...Object.values(PLAN_SAYS).map((why): MemberPlanned => ({ id: longestId, does: 'left', why, note: CARD_SAYS.lookAlike })),
      ...(['add', 'change', 'same'] as const).map((does): MemberPlanned => ({ id: longestId, does, note: CARD_SAYS.lookAlike })),
    ]
    const cards = members.flatMap((member) =>
      plans.flatMap((planned) => {
        const card = cardMember(member, planned)
        expect(card.says.startsWith(NOT_ADDED)).toBe(true)
        return Object.values(ADDS_SAYS).map((first) => ({ ...card, says: card.says.replace(NOT_ADDED, first) }))
      }),
    )
    const saysLongest = Math.max(...cards.map((card) => card.says.length))
    const lineLongest = Math.max(...cards.map((card) => memberLine(card).length))
    expect([saysLongest, lineLongest]).toEqual([SAYS_LONGEST, LINE_LONGEST])
    expect(saysLongest).toBeLessThanOrEqual(MEMBER_SAYS_MOST)
    expect(lineLongest).toBeLessThanOrEqual(PACK_LIMITS.sentence)
  })
})

describe('the sentence that the one question gains', () => {
  it.each([
    ['one view', counted(['view', 'add']), `One yes adds 1 view, each switched on at once. ${AFTER}`],
    ['two rules', counted(['rule', 'add'], ['rule', 'add']), `One yes adds 2 rules, each switched on at once. ${RULE_SENTENCE} ${AFTER}`],
    ['both', counted(['rule', 'add'], ['view', 'add'], ['view', 'add']), `One yes adds 2 views and 1 rule, each switched on at once. ${RULE_SENTENCE} ${AFTER}`],
    ['a change alone', counted(['view', 'change']), `One yes changes 1 view. ${AFTER}`],
    ['adds and changes', counted(['view', 'add'], ['rule', 'change'], ['view', 'same'], ['rule', 'left']), `One yes adds 1 view, each switched on at once, and changes 1 rule. ${RULE_SENTENCE} ${AFTER}`],
  ])('%s', (_, members, sentence) => {
    expect(yesAdds(members)).toBe(sentence)
  })

  it.each([
    ['no member', []],
    ['members that are the same or left', counted(['view', 'same'], ['rule', 'left'])],
    ['a kind that has no row', counted(['icons', 'add'], ['unheard-of', 'change'])],
  ])('%s: nothing', (_, members) => {
    expect(yesAdds(members)).toBe('')
  })

  it('the sentence of the rule stands where a rule is added or changed, and nowhere else', () => {
    const does: MemberDoes[] = ['add', 'change', 'same', 'left']
    for (const view of does) {
      for (const rule of does) expect(yesAdds(counted(['view', view], ['rule', rule])).includes(RULE_SENTENCE)).toBe(rule === 'add' || rule === 'change')
    }
  })

  it('a kind that is registered later is counted under the name of its row', () => {
    takeBack = registerNoteKind()
    expect(yesAdds(counted(['note', 'add'], ['note', 'add'], ['view', 'add']))).toBe(`One yes adds 1 view and 2 ${noteRow.plural.toLowerCase()}, each switched on at once. ${AFTER}`)
  })

  it('twelve packs of twelve, all added and all changed: plain letters inside its room of 300', () => {
    const all = (['add', 'change'] as const).flatMap((does) => Array.from({ length: 144 }, (_, at): MemberCounted => ({ kind: at % 2 ? 'view' : 'rule', does })))
    const sentence = yesAdds(all)
    expect(sentence).toBe(`One yes adds 72 views and 72 rules, each switched on at once, and changes 72 views and 72 rules. ${RULE_SENTENCE} ${AFTER}`)
    expect(sentence.length).toBe(QUESTION_LONGEST)
    expect(sentence.length).toBeLessThanOrEqual(300)
    expect(sentence).toMatch(plain)
    expect(sentence).not.toMatch(/pack|x-/i)
  })
})
