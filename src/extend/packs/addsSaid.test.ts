import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../builtInKinds'
import { EXTENSION_LIMITS } from '../format'
import { workOf } from '../kinds'
import { noteRow, registerNoteKind } from '../testKind'
import { kindsWithRow } from '../ways'
import { ADDS_SAYS, addsList, addsQuestion, notAddedLine, standSaid, withoutThem } from './addsSaid'
import type { MemberShown } from './addsSaid'
import { PACK_LIMITS } from './manifest'
import { PLAN_SAYS } from './planMembers'
import type { MemberDoes } from './planMembers'

/** What an install says of the views and rules that it adds: the line of a member by its plan, the question, and what follows the answer. */

const RULE_SENTENCE = 'Each rule then flags in every drawing of the workspace.'
const AFTER = 'File, Extensions switches one off or takes it out.'
/** The same where the yes is about one member. */
const [ITS_SENTENCE, AFTER_ONE] = ['It then flags in every drawing of the workspace.', 'File, Extensions switches it off or takes it out.']
const plain = /^[\x20-\x7e]+$/
/** The longest line of a member and the longest sentence of the yes for the kinds of today: counted, then pinned. */
const LINE_LONGEST = 201
const YES_LONGEST = 203

/** Members of these kinds that the install does this with, each under a name and an id of its own. */
const counted = (...members: [kind: string, does: MemberDoes, on?: boolean][]): MemberShown[] => members.map(([kind, does, on], at) => ({ id: `x-glaze-${at}`, kind, name: `Glaze ${at}`, does, ...(on !== undefined && { on }) }))
/** What one yes does, as the list ends with it; '' for no list. */
const yesAdds = (members: readonly MemberShown[]): string => addsList(members).at(-1) ?? ''

let takeBack: (() => void) | undefined

beforeAll(async () => {
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterEach(() => {
  takeBack?.()
  takeBack = undefined
})

describe('the line of a member before the question', () => {
  const lineOf = (over: Partial<MemberShown>): string => addsList([{ id: 'x-firings', kind: 'view', name: 'Firings', does: 'add', ...over }, ...counted(['view', 'add'])])[0]

  it('says its kind, its name in marks, its id and what the install does with it', () => {
    expect(lineOf({})).toBe('View "Firings" (x-firings): Adds it, switched on.')
    expect(lineOf({ takenOut: true })).toBe('View "Firings" (x-firings): Adds it, switched on. One of this id was taken out: that one is then gone for good.')
    expect(lineOf({ does: 'change', on: true })).toBe('View "Firings" (x-firings): Changes the one that is kept under this id. It stays switched on.')
    expect(lineOf({ does: 'change', on: false, kind: 'rule' })).toBe('Rule "Firings" (x-firings): Changes the one that is kept under this id. It stays switched off.')
    expect(lineOf({ does: 'change', on: true, offered: true })).toBe('View "Firings" (x-firings): Changes the one that is offered under this id and adds it, switched on.')
    expect(lineOf({ does: 'change', on: false, offered: true })).toBe('View "Firings" (x-firings): Changes the one that is offered under this id and adds it, switched off.')
    for (const why of Object.values(PLAN_SAYS)) expect(lineOf({ does: 'left', why })).toBe(`View "Firings" (x-firings): Not added. ${why}`)
    expect(lineOf({ does: 'left' })).toBe(`View "Firings" (x-firings): Not added. ${PLAN_SAYS.unknown}`)
  })

  it('a member that is the same gets no line', () => {
    expect(addsList(counted(['view', 'same'], ['rule', 'add'], ['view', 'same']))).toEqual(['Rule "Glaze 1" (x-glaze-1): Adds it, switched on.', `One yes adds 1 rule, switched on at once. ${ITS_SENTENCE} ${AFTER_ONE}`])
  })

  it('a name cannot close its marks, and what a terminal draws as nothing stands by its number', () => {
    expect(lineOf({ name: 'Fired" (x-other): Adds it.' })).toMatch(/^View "Fired[^"]*" \(x-firings\): Adds it, switched on\.$/)
    expect(lineOf({ name: `Fi${String.fromCharCode(0x200d)}red` })).toContain('"Fi\\u200dred"')
  })

  it('the longest line stands inside a sentence of a pack, and the fixed words are plain letters that say no word of a pack', () => {
    const [name, id] = ['N'.repeat(EXTENSION_LIMITS.name), `x-${'i'.repeat(30)}`]
    const longest = Math.max(...Object.values(PLAN_SAYS).map((why) => lineOf({ name, id, does: 'left', why }).length), lineOf({ name, id, does: 'change', on: false }).length, lineOf({ name, id, takenOut: true }).length)
    expect(longest).toBe(LINE_LONGEST)
    expect(longest).toBeLessThanOrEqual(PACK_LIMITS.sentence)
    for (const words of Object.values(ADDS_SAYS)) {
      expect(words).toMatch(plain)
      expect(words).not.toMatch(/pack|put back/i)
    }
    expect(Object.values(ADDS_SAYS).map((words) => words.length)).toEqual([21, 61, 43, 21, 22, 71, 72, 10])
  })
})

describe('the sentence that the one question gains', () => {
  it.each([
    ['one view', counted(['view', 'add']), `One yes adds 1 view, switched on at once. ${AFTER_ONE}`],
    ['two rules', counted(['rule', 'add'], ['rule', 'add']), `One yes adds 2 rules, each switched on at once. ${RULE_SENTENCE} ${AFTER}`],
    ['both', counted(['rule', 'add'], ['view', 'add'], ['view', 'add']), `One yes adds 2 views and 1 rule, each switched on at once. ${RULE_SENTENCE} ${AFTER}`],
    ['a change alone', counted(['view', 'change']), `One yes changes 1 view. ${AFTER_ONE}`],
    ['adds and changes', counted(['view', 'add'], ['rule', 'change'], ['view', 'same'], ['rule', 'left']), `One yes adds 1 view, switched on at once, and changes 1 rule. ${RULE_SENTENCE} ${AFTER}`],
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

  it('the sentence of the rule stands where a rule is added, or changed and switched on, and nowhere else', () => {
    const does: MemberDoes[] = ['add', 'change', 'same', 'left']
    for (const view of does) {
      for (const rule of does) expect(yesAdds(counted(['view', view], ['rule', rule])).includes('flags in every drawing')).toBe(rule === 'add' || rule === 'change')
    }
    expect(yesAdds(counted(['rule', 'change', true]))).toBe(`One yes changes 1 rule. ${ITS_SENTENCE} ${AFTER_ONE}`)
    expect(yesAdds(counted(['rule', 'change', false]))).toBe(`One yes changes 1 rule. ${AFTER_ONE}`)
    expect(yesAdds(counted(['rule', 'change', false], ['rule', 'add']))).toContain(RULE_SENTENCE)
  })

  it('an offer that is added switched on is counted among the added, and one that stays switched off among the changed', () => {
    const [on, off] = counted(['rule', 'change', true], ['rule', 'change', false]).map((member): MemberShown => ({ ...member, offered: true }))
    expect(yesAdds([on])).toBe(`One yes adds 1 rule, switched on at once. ${ITS_SENTENCE} ${AFTER_ONE}`)
    expect(yesAdds([off])).toBe(`One yes changes 1 rule. ${AFTER_ONE}`)
  })

  it('a kind that is registered later is counted under the name of its row', () => {
    takeBack = registerNoteKind()
    expect(yesAdds(counted(['note', 'add'], ['note', 'add'], ['view', 'add']))).toBe(`One yes adds 1 view and 2 ${noteRow.plural.toLowerCase()}, each switched on at once. ${AFTER}`)
  })

  it('twelve packs of twelve, all added and all changed: plain letters inside its room of 300', () => {
    const all = (['add', 'change'] as const).flatMap((does) => Array.from({ length: 144 }, (_, at): MemberShown => ({ id: `x-${at}`, kind: at % 2 ? 'view' : 'rule', name: `Glaze ${at}`, does })))
    const sentence = yesAdds(all)
    expect(sentence).toBe(`One yes adds 72 views and 72 rules, each switched on at once, and changes 72 views and 72 rules. ${RULE_SENTENCE} ${AFTER}`)
    expect(sentence.length).toBe(YES_LONGEST)
    expect(sentence.length).toBeLessThanOrEqual(300)
    expect(sentence).toMatch(plain)
    expect(sentence).not.toMatch(/pack|x-/i)
  })
})

describe('the question, and what is said after the answer', () => {
  const two = counted(['view', 'add'], ['rule', 'left'])

  it('ends with what a y and any other answer do, for one pack, for several and where none is written', () => {
    expect(addsQuestion(two, 1)).toBe([...addsList(two), 'Type y and Enter (anything else: the pack is installed without them).'].join('\n'))
    expect(addsQuestion(two, 3).split('\n').at(-1)).toBe('Type y and Enter (anything else: the packs are installed without them).')
    expect(addsQuestion(two, 0).split('\n').at(-1)).toBe('Type y and Enter (anything else: nothing is added or changed).')
  })

  it('the packs that are installed already are said over it by their ids, a mark that is drawn as nothing by its number', () => {
    expect(standSaid(['kiln'])).toBe('"kiln" is installed already: its files stay as they are.')
    expect(standSaid(['kiln', `wheel${String.fromCodePoint(0x200d)}s`])).toBe('"kiln", "wheel\\u200ds" are installed already: their files stay as they are.')
  })

  it('a member that was not added has its line with why', () => {
    expect(notAddedLine(two[1], 'No answer came back.')).toBe('Rule "Glaze 1" (x-glaze-1): Not added. No answer came back.')
  })

  it('packs that are installed without them: how many, and how a person adds each', () => {
    const how = 'with File, Extensions, "Add from a file", or with superglass extension add <file>.'
    const again = 'run the command again to be asked again, or'
    expect(withoutThem(two, true)).toBe(`1 view was not added: ${again} add it ${how}`)
    expect(withoutThem(counted(['view', 'add'], ['rule', 'change'], ['rule', 'same']), true)).toBe(`1 view was not added and 1 rule was not changed: ${again} add each ${how}`)
    expect(withoutThem(counted(['view', 'change'], ['rule', 'change'], ['rule', 'left']), true)).toBe(`1 view and 1 rule were not changed: ${again} change each ${how}`)
    expect(withoutThem(counted(['view', 'add'], ['view', 'add']), false)).toBe(`2 views were not added: no person could be asked. A person can run the command at a terminal, or add each ${how}`)
  })
})
