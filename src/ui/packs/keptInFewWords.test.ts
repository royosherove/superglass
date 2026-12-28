import { beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../extend/builtInKinds'
import { workOf } from '../../extend/kinds'
import { CARD_SAYS } from '../../extend/packs/card'
import { cardMember } from '../../extend/packs/memberOnCard'
import { packExtensions } from '../../extend/packs/packExtensions'
import type { PackMember } from '../../extend/packs/packExtensions'
import { PLAN_SAYS } from '../../extend/packs/planMembers'
import type { MemberPlanned } from '../../extend/packs/planMembers'
import { checkedFirst, firings, IN_WORKSPACE_FIRST } from '../../extend/packs/testing/potteryMembers'
import { NAME_SHOWS_NOTHING } from '../../extend/packs/whatDraws'
import { kindsWithRow } from '../../extend/ways'
import { fileEndsRead } from '../../model/fileEnds'
import { cardNoteLast, keptInFewWords } from './keptInFewWords'

/**
 * The few words of a line of a view or a rule in the dialog that installs packs. The page keeps the standing
 * sentences of what a workspace keeps as its own keys: these rows hold them to the sentences of the maker of a
 * card, which the page does not read, through the maker itself.
 */

/** The few words, by the key of the standing sentence: `add` and `same` are what a plan does, the rest the keys of why a member is left. */
const RULED: Readonly<Record<'add' | 'same' | keyof typeof PLAN_SAYS, string>> = {
  add: 'Not in your workspace',
  same: 'The same one is added',
  added: 'A different one is added',
  offered: 'One is offered, not added',
  keptNameDrawn: 'Reads as one you have',
  keptName: 'You have one of this name',
  earlierName: 'Named as one before it',
  takenOut: 'One was taken out',
  unread: 'An unread file is kept',
  otherKind: 'Another kind is kept',
  shipsName: 'The app has this name',
  shipsNameDrawn: 'Reads as a name of the app',
  shipsId: 'The app has this id',
  full: 'Your workspace is full',
  linked: 'The folder is a link',
  second: 'Twice in this pack',
  earlierPack: 'Also in an earlier pack',
  earlierNameDrawn: 'Reads as one before it',
  pastTheMost: 'Past the most of a pack',
  unknown: 'Workspace not read',
  notAMember: 'Not a view or a rule',
}
const READ_IT = 'Read what it says'
const FEW_WORDS_MOST = 28

/** A view and a rule as the door of a pack makes them of a file. */
function members(): PackMember[] {
  const [end] = fileEndsRead('extension')
  return [firings('x-salt-glaze', 'Salt glaze'), checkedFirst('x-cooled-first')].map((file) => {
    const [judged] = packExtensions([{ name: `${file.id}${end}`, text: JSON.stringify(file) }])
    if ('left' in judged) throw new Error(judged.left)
    return judged.member
  })
}

/** The plan of one member by the key of its standing sentence. */
function planned(key: keyof typeof RULED, note: string | undefined): MemberPlanned {
  const does = key === 'add' || key === 'same' ? { does: key } : { does: 'left' as const, why: PLAN_SAYS[key] }
  return { id: 'x-salt-glaze', ...does, ...(note !== undefined && { note }) }
}

/** What the maker says of each member under each standing sentence, without a note and with each note of the card. */
const NOTES = [undefined, CARD_SAYS.lookAlike, NAME_SHOWS_NOTHING]
let made: Array<{ key: keyof typeof RULED; note: string | undefined; says: string }> = []

// The door of a pack reads a kind once what reads it is loaded.
beforeAll(async () => {
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
  made = (Object.keys(RULED) as Array<keyof typeof RULED>).flatMap((key) => members().flatMap((member) => NOTES.map((note) => ({ key, note, says: cardMember(member, planned(key, note)).says }))))
})

describe('the few words of what a workspace keeps under the id of a view or a rule of a pack', () => {
  it('has a key for each sentence of why a member is left and two more, for one that is added and one that is the same', () => {
    expect(Object.keys(RULED).length).toBe(Object.keys(PLAN_SAYS).length + 2)
    expect(made.length).toBe(Object.keys(RULED).length * 2 * NOTES.length)
  })

  it('says the ruled few words of every sentence that the maker of a card makes, for a view and for a rule, with and without the note of the card, and never that it should be read', () => {
    expect(made.map(({ key, note, says }) => [key, note, keptInFewWords(says)])).toEqual(made.map(({ key, note }) => [key, note, RULED[key]]))
    expect(made.filter(({ says }) => keptInFewWords(says) === READ_IT)).toEqual([])
  })

  it(`says each of its 22 texts in ${FEW_WORDS_MOST} letters at the most, with a capital first and no full stop, and none of them says what an install does`, () => {
    const texts = [...new Set([...made.map(({ says }) => keptInFewWords(says)), keptInFewWords('')])]
    expect(texts.toSorted()).toEqual([...Object.values(RULED), READ_IT].toSorted())
    expect(texts.length).toBe(22)
    expect(texts.filter((text) => text.length > FEW_WORDS_MOST)).toEqual([])
    expect(Math.max(...texts.map((text) => text.length))).toBe(26)
    expect(texts.filter((text) => !/^[A-Z][^.]*$/.test(text))).toEqual([])
    expect(texts.filter((text) => /install|replace|will|change/i.test(text))).toEqual([])
  })

  it('finds the note of the card at the end of a sentence that the maker ends with it, and in no other', () => {
    expect(made.map(({ says }) => cardNoteLast(says))).toEqual(made.map(({ note }) => note))
    expect([CARD_SAYS.lookAlike, '', `${CARD_SAYS.lookAlike} And more.`, CARD_SAYS.lookAlike.slice(0, -1), NAME_SHOWS_NOTHING].flatMap((says) => cardNoteLast(says) ?? [])).toEqual([])
  })

  const kept = 'Nothing is kept under this id.'

  it.each([
    ['has no words that say the workspace', 'In this pack, not added. Once you add it: It adds a tab beside Bottleneck.'],
    ['has those words twice with a standing sentence after the first alone', `${IN_WORKSPACE_FIRST} ${kept} ${IN_WORKSPACE_FIRST} Three are kept in a drawer.`],
    ['has another wording after them', `${IN_WORKSPACE_FIRST} Nothing is kept under this name.`],
    ['has a standing sentence after them without its full stop', `${IN_WORKSPACE_FIRST} ${kept.slice(0, -1)}`],
    ['has a standing sentence after them with a second blank', `${IN_WORKSPACE_FIRST}  ${kept}`],
    ['has nothing after them', IN_WORKSPACE_FIRST],
    ['has the note of the card alone after them', `${IN_WORKSPACE_FIRST} ${CARD_SAYS.lookAlike}`],
    ['has the name of a part of every object after them', `${IN_WORKSPACE_FIRST} constructor`],
    ['is one word of 500 letters', 'k'.repeat(500)],
    ['is empty', ''],
  ])('says of a sentence that %s that it should be read, and throws nothing', (_which, says) => {
    expect(keptInFewWords(says)).toBe(READ_IT)
  })

  it('says of a sentence of the maker that is cut before its end that it should be read', () => {
    expect(made.map(({ says }) => keptInFewWords(says.slice(0, -9)))).toEqual(made.map(() => READ_IT))
  })

  it('reads what follows the last place of the words that say the workspace: a standing sentence there has its few words', () => {
    expect(keptInFewWords(`${IN_WORKSPACE_FIRST} Three are kept in a drawer. ${IN_WORKSPACE_FIRST} ${kept}`)).toBe(RULED.add)
  })
})
