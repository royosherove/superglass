import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { registerBuiltInKinds } from '../builtInKinds'
import { EXTENSION_LIMITS } from '../format'
import { kinds, workAtHand, workOf } from '../kinds'
import { RULE_LEVELS } from '../rule/vocabulary'
import { note, registerNoteKind } from '../testKind'
import { kindsWithRow } from '../ways'
import { CARD_SAYS, cardLines, memberLine, packCard } from './card'
import { MEMBER_LEFT } from './leftSays'
import { PACK_LIMITS } from './manifest'
import { cardMember } from './memberOnCard'
import { packExtensions } from './packExtensions'
import type { ExtensionFileJudged, PackMember } from './packExtensions'
import { PLAN_SAYS } from './planMembers'
import type { MemberPlanned } from './planMembers'
import { checkedFirst, firings, IN_WORKSPACE_FIRST, NOT_ADDED_FIRST, NOTHING_KEPT, RULE_ALSO, RULE_SAYS, SAME_ADDED, VIEW_SAYS } from './testing/potteryMembers'

/**
 * The files of the folder "extensions" of a pack, as the one door of an extension reads them: which is a view
 * or a rule that the pack brings, the line that says it, and the one sentence of a file that is left.
 */

const [END, EARLIER_END] = fileEndsRead('extension')
const ROOM = PACK_LIMITS.sentence
/** The longest line of a member with the plan of an install: counted, then pinned. */
const PLANNED_LONGEST = 513

const fileOf = (extension: Record<string, unknown>, end = END): { name: string; text: string } => ({ name: `${String(extension.id)}${end}`, text: JSON.stringify(extension) })
const one = (name: string, text: string | null): ExtensionFileJudged => packExtensions([{ name, text }])[0]
const memberOf = (judged: ExtensionFileJudged): PackMember => {
  if ('left' in judged) throw new Error(judged.left)
  return judged.member
}
const leftOf = (judged: ExtensionFileJudged): string => {
  if ('member' in judged) throw new Error(`taken: ${judged.member.extension.id}`)
  return judged.left
}
const mark = (number: number): string => String.fromCodePoint(number)

let takeBack: (() => void) | undefined

beforeAll(async () => {
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterEach(() => {
  takeBack?.()
  takeBack = undefined
})

describe('the views and rules of a pack, as the door reads their files', () => {
  it('a view and a rule of our own are taken, each with the sentence of its kind', () => {
    const [view, rule] = packExtensions([fileOf(firings()), fileOf(checkedFirst())]).map(memberOf)
    expect([view.extension.id, view.extension.kind, view.extension.name]).toEqual(['x-firings', 'view', 'Firings'])
    expect(view.says).toBe(VIEW_SAYS)
    expect([rule.extension.id, rule.extension.kind]).toEqual(['x-checked-first', 'rule'])
    expect(rule.says).toBe(RULE_SAYS)
  })

  it('the card says each in a line of its own: first that it is not added, then what it does once it is, and of a rule also that it checks every drawing', () => {
    const lines = packExtensions([fileOf(firings()), fileOf(checkedFirst())]).map((judged) => memberLine(cardMember(memberOf(judged))))
    expect(lines).toEqual([
      `View "Firings" (x-firings): ${NOT_ADDED_FIRST} ${VIEW_SAYS}`,
      `Rule "Checked first" (x-checked-first): ${NOT_ADDED_FIRST} ${RULE_SAYS} ${RULE_ALSO}`,
    ])
  })

  it('the lines of the members stand after the facts of the card and over what was left out', () => {
    const card = { ...packCard({ id: 'pottery', name: 'Pottery', about: '', release: '', icons: [], left: ['A made-up sentence.'], faults: [] }, {}, [{ id: 'kiln', name: 'Kiln' }]), extensions: [cardMember(memberOf(one(fileOf(firings()).name, fileOf(firings()).text)))] }
    expect(cardLines(card).slice(-3)).toEqual(['  Samples: "Kiln".', `  View "Firings" (x-firings): ${NOT_ADDED_FIRST} ${VIEW_SAYS}`, '  Left out: A made-up sentence.'])
  })

  it('a member carries what the door made: no stamp of the file, and no key that the door does not know', () => {
    const stamped = { ...firings(), by: 'agent', accepted: true, on: false, made: '2026-01-01T00:00:00Z', changed: '2026-01-01T00:00:00Z', remembered: { kept: 1 }, more: 'never carried' }
    const { extension } = memberOf(one(`x-firings${END}`, JSON.stringify(stamped)))
    expect({ by: extension.by, accepted: extension.accepted, on: extension.on, made: extension.made, changed: extension.changed }).toEqual({ by: 'person', accepted: false, on: true, made: '', changed: '' })
    expect(Object.keys(extension).sort()).toEqual(['about', 'accepted', 'by', 'changed', 'content', 'contract', 'format', 'id', 'kind', 'made', 'name', 'on', 'version'])
  })

  it('a key at the top that the door does not know is said once beside the member, on one line, and no more of them than a list of faults says', () => {
    const odd = Object.fromEntries(['a\nb', ...Array.from({ length: 40 }, (_, at) => `more-${at}`)].map((key) => [key, 1]))
    const judged = one(`x-firings${END}`, JSON.stringify({ ...firings(), ...odd }))
    if (!('member' in judged)) throw new Error(judged.left)
    expect(judged.notes![0]).toBe(`"extensions/x-firings${END}": Ignored the unknown property "a b".`)
    expect(judged.notes!.length).toBeLessThanOrEqual(13)
    expect(judged.notes!.every((note) => !note.includes('\n') && note.length <= ROOM)).toBe(true)
    expect(one(`x-firings${END}`, JSON.stringify(firings()))).not.toHaveProperty('notes')
  })

  it('a file under the earlier ending is taken the same way: what stands before the ending is its id', () => {
    expect(EARLIER_END).not.toBe(END)
    expect(memberOf(one(`x-firings${EARLIER_END}`, JSON.stringify(firings()))).extension.id).toBe('x-firings')
  })

  it('an id that is not what stands before the ending of the name: left, and the sentence says the id', () => {
    expect(leftOf(one(`x-glazes${END}`, JSON.stringify(firings())))).toBe(`"extensions/x-glazes${END}" was left: its "id" is "x-firings", and an extension file of a pack is named by its id.`)
  })

  it('a second file of one id, under the other ending: the first is the member and the second is left', () => {
    const [first, second] = packExtensions([fileOf(firings(), EARLIER_END), fileOf(firings())])
    expect(memberOf(first).extension.id).toBe('x-firings')
    expect(leftOf(second)).toBe(`"extensions/x-firings${END}" was left: another extension file of this pack has the id "x-firings".`)
  })

  it('a file that could not be read is said as that', () => {
    expect(leftOf(one(`x-firings${END}`, null))).toBe(`"extensions/x-firings${END}" cannot be read.`)
  })

  it('a kind that is not registered: left with the first fault of the door', () => {
    expect(leftOf(one(`x-firings${END}`, JSON.stringify({ ...firings(), kind: 'glaze' })))).toBe(`"extensions/x-firings${END}" was left: "kind" must be a kind this app reads (${kinds().map((kind) => kind.id).join(', ')}); it is "glaze".`)
  })

  it('a kind that is registered the next day comes by itself, with its own sentence', () => {
    const file = { name: `x-hello${END}`, text: JSON.stringify(note('x-hello', 'Hello', 'hello there')) }
    expect(leftOf(packExtensions([file])[0])).toContain('"kind" must be a kind this app reads')
    takeBack = registerNoteKind()
    const member = memberOf(packExtensions([file])[0])
    expect(memberLine(cardMember(member))).toBe(`Note "Hello" (x-hello): ${NOT_ADDED_FIRST} It adds a note that says 11 characters.`)
  })

  it('an icon set: left with the one sentence that names its folder, and what reads icon sets is not loaded', () => {
    const set = { ...firings('x-chalk'), kind: 'icons', content: { made: 'up' } }
    expect(leftOf(one(`x-chalk${END}`, JSON.stringify(set)))).toBe(`"extensions/x-chalk${END}" was left: a pack brings an icon set in its folder "iconSet", not as an extension file.`)
    expect(workAtHand('icons')).toBeNull()
    // The sentence is of icon sets: a second kind that a pack brings in a folder of its own needs words of its own here.
    expect(kinds().filter((kind) => !kindsWithRow().includes(kind)).map((kind) => kind.id)).toEqual(['icons'])
  })

  it.each<[string, string, string]>([
    ['a text that is no JSON', 'x-firings{', 'This is not an extension: the text is not JSON.'],
    ['a list', '[1, 2]', 'An extension is one JSON object; this is a list.'],
    ['a number', '7', 'An extension is one JSON object; this is 7.'],
    ['200,000 blanks', ' '.repeat(200_000), 'This is not an extension: the text is not JSON.'],
    ['lists inside lists, 10,000 deep', `${'['.repeat(10_000)}${']'.repeat(10_000)}`, 'An extension is one JSON object; this is a list.'],
  ])('%s: left with one sentence', (_what, text, fault) => {
    expect(leftOf(one(`x-firings${END}`, text))).toBe(`"extensions/x-firings${END}" was left: ${fault}`)
  })

  it('a view whose content is objects inside objects, 10,000 deep: left with one sentence in its room', () => {
    const deep = `${'{"a":'.repeat(10_000)}1${'}'.repeat(10_000)}`
    const text = JSON.stringify(firings()).replace(/"content":.*$/, `"content":${deep}}`)
    const left = leftOf(one(`x-firings${END}`, text))
    expect(left.startsWith(`"extensions/x-firings${END}" was left: `)).toBe(true)
    expect(left.length).toBeLessThanOrEqual(ROOM)
  })

  it('a view of 20,001 characters: left by its length', () => {
    const long = firings()
    ;(long.content as { hint?: string }).hint = 'h'.repeat(EXTENSION_LIMITS.text.view + 1)
    expect(leftOf(one(`x-firings${END}`, JSON.stringify(long)))).toMatch(/was left: .*20,000/)
  })

  it.each(['__proto__', 'constructor'])('a file named %s is no member, and neither is a file that says that id', (id) => {
    expect(leftOf(one(`${id}${END}`, JSON.stringify(firings())))).toContain('an extension file of a pack is named by its id.')
    expect(leftOf(one(`${id}${END}`, JSON.stringify({ ...firings(), id })))).toContain('"id" must begin with "x-"')
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it.each<[string, number]>([
    ['a line break', 0x0a],
    ['an escape', 0x1b],
    ['a mark that turns the direction of text', 0x202e],
  ])('a name with %s: left by the door, and its sentence is one line of plain marks', (_what, number) => {
    const left = leftOf(one(`x-firings${END}`, JSON.stringify(firings('x-firings', `Fir${mark(number)}ings`))))
    expect(left).toBe(`"extensions/x-firings${END}" was left: "name" must be on one line, with no line break and no control character.`)
    // Handed such a name of a file all the same, the sentence says it on one line.
    const named = leftOf(one(`x-fir${mark(number)}ings${END}`, null))
    expect(named).not.toContain(mark(number))
    expect(named.split('\n')).toHaveLength(1)
  })

  it('a joiner in a name of a file is said by its number', () => {
    expect(leftOf(one(`x-fir${mark(0x200d)}ings${END}`, null))).toBe(`"extensions/x-fir\\u200dings${END}" cannot be read.`)
  })

  it('twelve members and never a thirteenth', () => {
    const files = Array.from({ length: 13 }, (_, at) => fileOf(firings(`x-kiln-${at}`)))
    const judged = packExtensions(files)
    expect(judged).toHaveLength(PACK_LIMITS.extensionFiles)
    expect(judged.map((each) => memberOf(each).extension.id).at(-1)).toBe('x-kiln-11')
  })
})

describe('what a card says of a member where the plan of an install is handed', () => {
  const view = (): PackMember => memberOf(one(fileOf(firings()).name, fileOf(firings()).text))
  const said = (planned: MemberPlanned): string => memberLine(cardMember(view(), planned))
  const TODAY = `View "Firings" (x-firings): ${NOT_ADDED_FIRST} ${VIEW_SAYS}`

  it('says the line of a check where no plan is handed', () => {
    expect(memberLine(cardMember(view()))).toBe(TODAY)
  })

  it.each<[string, MemberPlanned, string]>([
    ['one that would be added: nothing is kept under its id', { id: 'x-firings', does: 'add' }, NOTHING_KEPT],
    ['one that stands the same', { id: 'x-firings', does: 'same' }, SAME_ADDED],
    ['one that is left: the sentence of the plan', { id: 'x-firings', does: 'left', why: PLAN_SAYS.takenOut }, PLAN_SAYS.takenOut],
    ['one with a note: the note comes last', { id: 'x-firings', does: 'add', note: CARD_SAYS.lookAlike }, `${NOTHING_KEPT} ${CARD_SAYS.lookAlike}`],
    ['an answer with no sentence of this day: a workspace that could not be read', { id: 'x-firings', does: 'change' }, PLAN_SAYS.unknown],
  ])('%s', (_what, planned, after) => {
    expect(said(planned)).toBe(`${TODAY} ${IN_WORKSPACE_FIRST} ${after}`)
  })

  it('says no word of adding, changing or installing again in a sentence of what the workspace keeps', () => {
    for (const sentence of [NOTHING_KEPT, SAME_ADDED, PLAN_SAYS.unread, PLAN_SAYS.added, PLAN_SAYS.offered]) expect(sentence).not.toMatch(/install|replace|will|chang/i)
  })
})

describe('the room of a line', () => {
  const longestName = 'N'.repeat(EXTENSION_LIMITS.name)
  const longestId = `x-${'i'.repeat(30)}`
  const longestFile = `${'f'.repeat(PACK_LIMITS.fileName)}${[END, EARLIER_END].toSorted((a, b) => b.length - a.length)[0]}`

  it('the longest line of a view and of a rule, with a name of 24 and the longest id, is inside a sentence of a pack', () => {
    const members = [firings(longestId, longestName), ...RULE_LEVELS.map((level) => ({ ...checkedFirst(longestId, level), name: longestName }))].map((extension) => memberOf(one(fileOf(extension).name, fileOf(extension).text)))
    const longest = Math.max(...members.map((member) => memberLine(cardMember(member)).length))
    expect(longest).toBe(263)
    expect(longest).toBeLessThanOrEqual(ROOM)
  })

  it('the longest line with what the workspace keeps, the longest sentence of the plan and the note of the card, is inside a sentence of a pack', () => {
    const members = [firings(longestId, longestName), ...RULE_LEVELS.map((level) => ({ ...checkedFirst(longestId, level), name: longestName }))].map((extension) => memberOf(one(fileOf(extension).name, fileOf(extension).text)))
    const plans = Object.values(PLAN_SAYS).map((why): MemberPlanned => ({ id: longestId, does: 'left', why, note: CARD_SAYS.lookAlike }))
    const longest = Math.max(...members.flatMap((member) => plans.map((planned) => memberLine(cardMember(member, planned)).length)))
    expect(longest).toBe(PLANNED_LONGEST)
    expect(longest).toBeLessThanOrEqual(ROOM)
  })

  it('the fixed sentences of a file that is left, with the longest name of a file and the longest id', () => {
    const fixed = [leftOf(one(longestFile, null)), `"extensions/${longestFile}" was left: ${MEMBER_LEFT.otherId(longestId)}`, `"extensions/${longestFile}" was left: ${MEMBER_LEFT.secondOfId(longestId)}`, `"extensions/${longestFile}" was left: ${MEMBER_LEFT.ownFolder}`]
    expect(Math.max(...fixed.map((sentence) => sentence.length))).toBe(223)
  })

  it('a first fault of the door that is longer than the room is cut, and says so by its last character', () => {
    takeBack = registerNoteKind()
    const wordy = { ...note('x-hello', 'Hello', 'hello there'), content: { words: 'hello', ['k'.repeat(3_000)]: 1 } }
    const left = leftOf(one(`x-hello${END}`, JSON.stringify(wordy)))
    expect(left).toHaveLength(ROOM)
    expect(left.endsWith('…')).toBe(true)
  })

  it('a member line is cut to the room where a kind says more than fits', () => {
    const line = memberLine({ id: longestId, kind: 'view', name: longestName, says: 's'.repeat(2 * ROOM) })
    expect(line).toHaveLength(ROOM)
  })
})
