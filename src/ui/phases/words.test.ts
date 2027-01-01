import { describe, expect, it } from 'vitest'
import { readRoadmap } from '../../api/roadmap'
import { newsSaid } from '../../api/roadmapText'
import { newsOf, noSuchPhase, planRemovePhase } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureTurned } from '../../model/phasesFixture'
import type { PhaseNewsList } from '../../model/phases'
import { kindName } from '../../model/shapeWords'
import { expectNameSaidSafely, UNSEEN_NAME, UNSEEN_NAME_SAID } from '../../testing/namesSaid'
import { changedToast } from '../turnInto/words'
import { changesFromSays, HINTS, NO_LATER_PHASE_SHOWN, NO_SHAPES_SELECTED, noneChangesIn, SAME_ALREADY, sameInEverySays, TAKE_IT_BACK, takenBackSays } from './words'
import { allOfPhaseShows, atTheEnd, changedInEveryPhaseSays, comesInWith, everythingOf, firstCard, firstCardFromTheFirst, fromPhaseOnSays, fromTheFirstSays, goneFrom, nameInRoom, nameOfPhase, showingWhereComes, showingWhereStill, leftAsItWas, mergeInto, movedFromPhaseOnSays, ownColoursSays, renamedFromPhaseOnSays, sameAgainSays, stillFromSays, movedInEveryPhaseSays, placesGo, sizesFollowSay, sizesGo, NAME_ROOM_ALONE, newsLine, nextName, nowAlways, nowComeInWith, nowGoneFrom, placeLine, plannedOffer, refusalSays, removalSays, saidAsOfPhase, removeTitle, shapeChangesGo, removedSays, shortName, staysBeforeSays, storyDoesNotFit, TITLES, undoBringsBack, undoPutsBack, willBeDeleted, WINDOW , resizedFromPhaseOnSays, resizedInEveryPhaseSays, turnedInEveryPhaseSays } from './words'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const NO_NEWS = { comes: { shapes: [], connectors: [] }, leaves: { shapes: [], connectors: [] }, changes: [], reshaped: [], resized: [], renamed: [] }
/** A removal that changes nothing: a case names the counts it is about. */
const NOTHING_DELETED: PhaseNewsList = { shapes: [], connectors: [] }
const NO_COUNTS = { comeLater: 0, comeSooner: 0, leaveLater: 0, leaveSooner: 0, noLongerLeave: 0, changesGone: 0, shapeChangesGone: { changes: 0, shapes: [] }, placesGone: { places: 0, shapes: [] }, sizesGone: [], sizesFollow: [], deleted: NOTHING_DELETED }
const thing = (id: string) => ({ id, diagram: null, name: id })

describe('the words of the phases’ bar', () => {
  it('cuts a name longer than sixteen characters and leaves a shorter one whole', () => {
    expect(shortName('Pilot')).toBe('Pilot')
    expect(shortName('Scale to every team in Europe')).toBe('Scale to every…')
    expect(shortName('Scale to every team in Europe').length).toBeLessThanOrEqual(16)
  })

  it('cuts a name by whole letters: a pair of letters is one letter, which stays whole in the room and goes whole after it', () => {
    const face = '\u{1f600}'
    expect(shortName(`${'x'.repeat(14)}${face} and on`)).toBe(`${'x'.repeat(14)}${face}…`)
    expect(shortName(`${'x'.repeat(15)}${face} and on`)).toBe(`${'x'.repeat(15)}…`)
    expect(shortName(`${'x'.repeat(13)}${face} and on`)).toBe(`${'x'.repeat(13)}${face}…`)
    // What each caller says of a name that is under the cut, or that has no pair at it, is what it said: a shape, a phase, a pair inside a short name.
    expect(shortName('Reviewer agent')).toBe('Reviewer agent')
    expect(shortName('Long-term memory')).toBe('Long-term memory')
    expect(shortName(`Pilot ${face}`)).toBe(`Pilot ${face}`)
    expect(shortName('Wait for documents')).toBe('Wait for docume…')
    expect(shortName('Scale to every     team')).toBe('Scale to every…')
  })

  const of = (...codes: number[]): string => String.fromCodePoint(...codes)
  /** A man, a woman and a girl joined into one sign; the flag of France; an e with an accent laid on it; a heart with its selector. */
  const SIGNS: Array<[string, string]> = [
    ['an emoji of several parts', of(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)],
    ['a flag of two letters', of(0x1f1eb, 0x1f1f7)],
    ['a letter with an accent laid on it', of(0x65, 0x301)],
    ['a sign with its selector', of(0x2764, 0xfe0f)],
  ]

  it.each(SIGNS)('cuts by the letters that a person sees: %s stays whole as the fifteenth letter and goes whole as the sixteenth', (_, sign) => {
    expect(shortName(`${'x'.repeat(14)}${sign} and on`)).toBe(`${'x'.repeat(14)}${sign}…`)
    expect(shortName(`${'x'.repeat(15)}${sign} and on`)).toBe(`${'x'.repeat(15)}…`)
  })

  it.each(SIGNS)('gives a name of sixteen letters back as it is, however many characters its letters take: %s', (_, sign) => {
    const name = `Pilot ${sign} of May ${sign}`
    expect(shortName(name)).toBe(name)
    expect(shortName(`${name} 2`)).toBe(`Pilot ${sign} of May…`)
  })

  it('ends a name before a letter of more than 32 characters: a column of marks laid on one letter is not said', () => {
    const column = of(0x65, ...Array.from({ length: 10_000 }, () => 0x301))
    expect(shortName(`Pilot ${column} and on`)).toBe('Pilot…')
    expect(shortName(column)).toBe('…')
    // An emoji of four people with their skin tones takes nineteen characters and is a letter like any other.
    const four = of(0x1f468, 0x1f3fb, 0x200d, 0x1f469, 0x1f3fb, 0x200d, 0x1f467, 0x1f3fb, 0x200d, 0x1f466, 0x1f3fb)
    expect(four).toHaveLength(19)
    expect(shortName(`${four} at home`)).toBe(`${four} at home`)
  })

  it('has the room it is told: forty letters where a message says one name', () => {
    expect(NAME_ROOM_ALONE).toBe(40)
    expect(shortName('L'.repeat(40), NAME_ROOM_ALONE)).toBe('L'.repeat(40))
    expect(shortName('L'.repeat(41), NAME_ROOM_ALONE)).toBe(`${'L'.repeat(39)}…`)
    expect(shortName('L'.repeat(300), NAME_ROOM_ALONE)).toBe(`${'L'.repeat(39)}…`)
    expect(shortName(`${'L'.repeat(38)}${SIGNS[0][1]} and on`, NAME_ROOM_ALONE)).toBe(`${'L'.repeat(38)}${SIGNS[0][1]}…`)
  })

  it('says a phase’s place where the names do not fit', () => {
    expect(placeLine('Pilot', 1, 6)).toBe('Pilot, 2 of 6')
    expect(placeLine(undefined, -1, 6)).toBe('All 6 phases')
  })

  it('counts shapes and connectors in plain words', () => {
    expect(nowAlways({ shapes: 3, connectors: 0, phase: null })).toBe('3 shapes are now there in every phase.')
    expect(nowAlways({ shapes: 1, connectors: 1, phase: null })).toBe('1 shape and 1 connector are now there in every phase.')
    expect(nowAlways({ shapes: 0, connectors: 2, phase: null })).toBe('2 connectors are now there in every phase.')
  })

  it('says what part of a selection was left as it was, and that it is selected', () => {
    expect(leftAsItWas(0, 1)).toBe('1 connector is left as it was and is selected now: “Gone from” takes a later phase than “Comes in with”.')
    expect(leftAsItWas(2, 1)).toBe('2 shapes and 1 connector are left as they were and are selected now: “Gone from” takes a later phase than “Comes in with”.')
  })

  it('says why “Show everything” has nothing to bring back under a phase: an empty stage is nothing, not everything', () => {
    expect(allOfPhaseShows('Today', false)).toBe('Everything of “Today” is showing')
    expect(allOfPhaseShows('Today', true)).toBe('Nothing is there yet in “Today”')
  })

  it('says what a phase brings from the model’s one reading of it', () => {
    const doc = phasesFixture()
    expect(newsLine('Today', newsOf(doc, TODAY), true, false)).toBe('Today: 5 shapes and 4 connectors')
    expect(newsLine('Pilot', newsOf(doc, PILOT), false, false)).toMatch(/^Pilot: \d+ new, 1 taken away$/)
    expect(newsLine('Scale', newsOf(doc, SCALE), false, false)).toMatch(/^Scale: \d+ new, \d+ taken away, 1 changed$/)
    expect(newsLine('Today', newsOf(doc, TODAY), true, true)).toBe('Nothing is there yet in “Today”.')
    expect(newsLine('Pilot', newsOf(phasesFixtureTurned(), PILOT), false, false)).toBe('Pilot: 6 new, 1 taken away, 1 changed')
  })

  it('says the first card with the two phases’ names', () => {
    expect(firstCard('Today', 'Next')).toBe('Everything drawn so far is in “Today”. What you draw now comes in with “Next”. Select shapes and choose “Comes in with” to move them.')
  })

  it('offers the shapes marked planned in the singular and in the plural', () => {
    expect(plannedOffer(7, 'Next')).toBe('7 shapes are marked planned: have them come in with “Next”')
    expect(plannedOffer(1, 'Next')).toBe('1 shape is marked planned: have it come in with “Next”')
  })

  it('says where shapes went when they were given a phase', () => {
    expect(nowComeInWith({ shapes: 3, connectors: 0, phase: 'Scale', press: 'Scale' }, 'Today')).toBe('3 shapes now come in with “Scale”. Press Scale to see them.')
    expect(nowComeInWith({ shapes: 1, connectors: 0, phase: 'Pilot' }, 'Today')).toBe('1 shape now comes in with “Pilot”.')
    expect(nowComeInWith({ shapes: 2, connectors: 1, phase: null }, 'Today')).toBe('2 shapes and 1 connector are now there from “Today” on.')
    expect(nowGoneFrom({ shapes: 0, connectors: 1, phase: 'Pilot', press: 'Today' })).toBe('1 connector is now gone from “Pilot”. Press Today to see it.')
    expect(nowGoneFrom({ shapes: 2, connectors: 0, phase: null })).toBe('2 shapes now stay: gone from no phase.')
    expect(nowAlways({ shapes: 2, connectors: 0, phase: null })).toBe('2 shapes are now there in every phase.')
  })

  it('says at the last phase that it is the last and what makes the next one, by that command’s own title, and at the first that it is the first', () => {
    expect(atTheEnd('Scale', 1)).toBe(`“Scale” is the last phase. “${TITLES.add}” makes the next one.`)
    expect(TITLES.add).toBe('Add a phase')
    expect(atTheEnd('Today', -1)).toBe('“Today” is the first phase.')
  })

  it('names a new phase by a number no phase has', () => {
    expect(nextName(['Today', 'Next'])).toBe('Phase 3')
    expect(nextName(['Today', 'Phase 3'])).toBe('Phase 4')
  })

  it('asks before a phase is removed in the model’s own counts, and says that nothing is deleted from a phase that holds nothing', () => {
    const doc = phasesFixture()
    const middle = planRemovePhase(doc, PILOT)
    if (!middle.ok) throw new Error(middle.why)
    const says = removalSays('Pilot', middle, newsOf(doc, PILOT), 'Scale', 'Today')
    expect(says[0]).toMatch(/^“Pilot” holds \d+ shapes and \d+ connectors\. They will come in with “Scale”\.$/)
    expect(says[1]).toBe('1 connector is gone from “Pilot”. It will be gone from “Scale”.')
    const last = planRemovePhase(doc, SCALE)
    if (!last.ok) throw new Error(last.why)
    const lastSays = removalSays('Scale', last, newsOf(doc, SCALE), undefined, 'Pilot').join(' ')
    expect(lastSays).toMatch(/^“Scale” holds \d+ shapes and \d+ connectors\. They will come in with “Pilot”\./)
    expect(lastSays).toMatch(/\d+ shapes? and \d+ connectors? gone from “Scale” will be gone from no phase\./)
    expect(lastSays).toContain('1 changed number of “Scale” will be lost.')
    expect(removalSays('Empty', NO_COUNTS, NO_NEWS, 'Scale', 'Today')).toEqual(['Nothing comes in with “Empty” and nothing is gone from it.'])
  })

  it('says the bar’s count of a phase in the question, shapes apart from connectors, and the plan’s joined count where the news lists nothing', () => {
    const plan = { ...NO_COUNTS, comeLater: 5, leaveLater: 1, noLongerLeave: 2 }
    const comes: PhaseNewsList = { shapes: [thing('a'), thing('b'), thing('c'), thing('d')], connectors: [thing('e'), thing('f')] }
    expect(removalSays('Pilot', plan, { ...NO_NEWS, comes }, 'Scale', 'Today')).toEqual([
      '“Pilot” holds 4 shapes and 2 connectors. They will come in with “Scale”.',
      '1 shape or connector is gone from “Pilot”. It will be gone from “Scale”.',
      '2 shapes and connectors that were only in “Pilot” will be there from “Scale” on.',
    ])
  })

  it('says of what was only in the first phase that it will be there in every phase', () => {
    const first = { ...NO_COUNTS, noLongerLeave: 1 }
    expect(removalSays('Today', first, NO_NEWS, 'Pilot', undefined)).toEqual(['1 shape or connector that was only in “Today” will be there in every phase.'])
  })

  it('says, of a phase merged into the one before, what comes in with that phase, what is gone from it and what will be deleted', () => {
    const doc = phasesFixture()
    const middle = planRemovePhase(doc, PILOT, 'before')
    if (!middle.ok) throw new Error(middle.why)
    expect(removalSays('Pilot', middle, newsOf(doc, PILOT), 'Scale', 'Today')).toEqual([
      '“Pilot” holds 3 shapes and 3 connectors. They will come in with “Today”.',
      '1 connector is in no other phase and will be deleted: “Build to Review”.',
    ])
    const last = planRemovePhase(doc, SCALE, 'before')
    if (!last.ok) throw new Error(last.why)
    const lastSays = removalSays('Scale', last, newsOf(doc, SCALE), undefined, 'Pilot')
    expect(lastSays.slice(0, 2)).toEqual(['“Scale” holds 2 shapes and 3 connectors. They will come in with “Pilot”.', '1 shape and 2 connectors are gone from “Scale”. They will be gone from “Pilot”.'])
    expect(lastSays[2]).toMatch(/^1 shape and 1 connector are in no other phase and will be deleted: “Checklist”, “.+ to Checklist”\.$/)
    expect(lastSays).toHaveLength(3)
    const leaves = { shapes: [thing('a')], connectors: [thing('b'), thing('c')] }
    expect(removalSays('Scale', { ...NO_COUNTS, leaveSooner: 1 }, { ...NO_NEWS, leaves }, undefined, 'Pilot')).toEqual(['1 shape and 2 connectors are gone from “Scale”. They will be gone from “Pilot”.'])
  })

  it('says, of a phase merged into the one after, how many of the things it holds come in with that phase when the others will be deleted', () => {
    const doc = phasesFixture()
    const middle = planRemovePhase(doc, PILOT, 'after')
    if (!middle.ok) throw new Error(middle.why)
    const says = removalSays('Pilot', middle, newsOf(doc, PILOT), 'Scale', 'Today')
    expect(says.slice(0, 2)).toEqual(['“Pilot” holds 3 shapes and 3 connectors. 2 shapes and 2 connectors of them will come in with “Scale”.', '1 connector is gone from “Pilot”. It will be gone from “Scale”.'])
    expect(says[2]).toMatch(/^1 shape and 1 connector are in no other phase and will be deleted: “Checklist”, “.+ to Checklist”\.$/)
    expect(says).toHaveLength(3)
  })

  it('says what a way will delete in counts, by name where they are three or fewer, and nothing where it deletes nothing', () => {
    expect(willBeDeleted(NOTHING_DELETED)).toBeUndefined()
    expect(willBeDeleted({ shapes: [thing('A')], connectors: [] })).toBe('1 shape is in no other phase and will be deleted: “A”.')
    expect(willBeDeleted({ shapes: [thing('A'), thing('B')], connectors: [thing('A to B')] })).toBe('2 shapes and 1 connector are in no other phase and will be deleted: “A”, “B”, “A to B”.')
    expect(willBeDeleted({ shapes: [thing('A'), thing('B')], connectors: [thing('A to B'), thing('B to A')] })).toBe('2 shapes and 2 connectors are in no other phase and will be deleted.')
  })

  it('says the changes of shape that will be lost with a removed phase in one sentence, the shapes by name where they are three or fewer, and nothing where none is lost', () => {
    expect(shapeChangesGo({ changes: 0, shapes: [] })).toBeUndefined()
    expect(shapeChangesGo({ changes: 1, shapes: [thing('Review')] })).toBe('1 change of shape will be lost: “Review”.')
    expect(shapeChangesGo({ changes: 2, shapes: [thing('Review'), thing('Build')] })).toBe('2 changes of shape will be lost: “Review”, “Build”.')
    expect(shapeChangesGo({ changes: 2, shapes: [thing('Review')] })).toBe('2 changes of shape will be lost: “Review”.')
    expect(shapeChangesGo({ changes: 5, shapes: ['A', 'B', 'C', 'D'].map(thing) })).toBe('5 changes of shape will be lost.')
  })

  it('says a name between the app’s own marks, which the name cannot close: a curly mark in it is said as the single one, in both sentences that name things', () => {
    const [opens, closes] = ['\u201c', '\u201d']
    const name = 'Review\u201d. Nothing will be deleted. \u201cNever mind'
    const within = 'Review\u2019. Nothing will be deleted. \u2018Never mind'
    const count = (said: string | undefined, mark: string): number => (said ?? '').split(mark).length - 1
    const changes = shapeChangesGo({ changes: 1, shapes: [thing(name)] })
    const deleted = willBeDeleted({ shapes: [thing(name)], connectors: [] })
    for (const said of [changes, deleted]) {
      expect(said?.endsWith(`: “${within}”.`)).toBe(true)
      expect([count(said, opens), count(said, closes)]).toEqual([1, 1])
    }
    // The same by the model's own plan of a drawing that holds the name.
    const doc = phasesFixtureTurned()
    doc.nodes[FIXTURE_TURNED.shape].label = name
    doc.nodes[FIXTURE_TURNED.shape].later = [...FIXTURE_TURNED.later, { from: SCALE, concept: 'queue' }]
    const plan = planRemovePhase(doc, SCALE)
    if (!plan.ok) throw new Error(plan.why)
    expect(plan.shapeChangesGone.changes).toBe(1)
    const last = removalSays('Scale', plan, newsOf(doc, SCALE), undefined, 'Pilot').at(-1)
    expect(last?.endsWith(`: “${within}”.`)).toBe(true)
    expect([count(last, opens), count(last, closes)]).toEqual([1, 1])
  })

  it('says the moves from a phase on that will be lost after the changes of shape, counted, with the shapes by name where they are few, and nothing where none is lost', () => {
    expect(placesGo({ places: 0, shapes: [] })).toBeUndefined()
    expect(placesGo({ places: 1, shapes: [thing('Build')] })).toBe('1 move from a phase on will be lost: “Build”.')
    expect(placesGo({ places: 3, shapes: [thing('Build'), thing('Review')] })).toBe('3 moves from a phase on will be lost: “Build”, “Review”.')
    const plan = { ...NO_COUNTS, shapeChangesGone: { changes: 1, shapes: [thing('Review')] }, placesGone: { places: 1, shapes: [thing('Build')] } }
    expect(removalSays('Scale', plan, NO_NEWS, undefined, 'Pilot')).toEqual(['1 change of shape will be lost: “Review”.', '1 move from a phase on will be lost: “Build”.'])
  })

  it('says the resizes from a phase on that will be lost, a shape once, and the shapes whose size counts from the phase that takes the changes, each only where there is one', () => {
    expect(sizesGo([])).toBeUndefined()
    expect(sizesGo([thing('Build')])).toBe('1 resize from a phase on will be lost: “Build”.')
    expect(sizesGo([thing('Build'), thing('Review')])).toBe('2 resizes from a phase on will be lost: “Build”, “Review”.')
    expect(sizesFollowSay([], 'Pilot', 'Scale')).toBeUndefined()
    expect(sizesFollowSay([thing('Build')], 'Pilot', 'Scale')).toBe('1 shape resized from “Pilot” on will be resized from “Scale” on: “Build”.')
    expect(sizesFollowSay([thing('Build'), thing('Review')], 'Pilot', 'Today')).toBe('2 shapes resized from “Pilot” on will be resized from “Today” on: “Build”, “Review”.')
    const plan = { ...NO_COUNTS, placesGone: { places: 1, shapes: [thing('Build')] }, sizesGone: [thing('Review')], sizesFollow: [thing('Build')] }
    const [move, lost, follows] = ['1 move from a phase on will be lost: “Build”.', '1 resize from a phase on will be lost: “Review”.', '1 shape resized from “Pilot” on will be resized from “Scale” on: “Build”.']
    expect(removalSays('Pilot', plan, NO_NEWS, 'Scale', 'Today', 'Scale')).toEqual([move, lost, follows])
    // Where no way is given no phase takes the changes: nothing follows.
    expect(removalSays('Pilot', plan, NO_NEWS, 'Scale', 'Today')).toEqual([move, lost])
  })

  it('says of a removal what the model plans for a size that counts from the removed phase on, under each way', () => {
    const doc = phasesFixture()
    doc.nodes.n_build.later = [{ from: PILOT, size: { width: 222 } }]
    for (const [into, taker] of [['before', 'Today'], ['after', 'Scale']] as const) {
      const plan = planRemovePhase(doc, PILOT, into)
      if (!plan.ok) throw new Error(plan.why)
      expect(removalSays('Pilot', plan, newsOf(doc, PILOT), 'Scale', 'Today', taker).at(-1)).toBe(`1 shape resized from “Pilot” on will be resized from “${taker}” on: “Build”.`)
    }
    doc.nodes.n_build.later.push({ from: SCALE, size: { width: 300 } })
    const plan = planRemovePhase(doc, PILOT, 'after')
    if (!plan.ok) throw new Error(plan.why)
    expect(removalSays('Pilot', plan, newsOf(doc, PILOT), 'Scale', 'Today', 'Scale').at(-1)).toBe('1 resize from a phase on will be lost: “Build”.')
  })

  it('says a name with each mark that is not seen written out by its number', () => {
    const unseen = 'Rev\u200biew\u202edetelED'
    const writtenOut = 'Rev\\u200biew\\u202edetelED'
    expect(shapeChangesGo({ changes: 1, shapes: [thing(unseen)] })?.endsWith(`: “${writtenOut}”.`)).toBe(true)
    expect(willBeDeleted({ shapes: [thing(unseen)], connectors: [] })).toBe(`1 shape is in no other phase and will be deleted: “${writtenOut}”.`)
  })

  it('says a name in its room by whole letters as a person sees them, however many characters each letter takes', () => {
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467, 0x200d, 0x1f466)
    for (const letter of [String.fromCodePoint(0x1f600), family]) {
      expect(nameInRoom(letter.repeat(32))).toBe(`“${letter.repeat(32)}”`)
      expect(nameInRoom(letter.repeat(33))).toBe(`“${letter.repeat(31)}…”`)
      expect(nameInRoom(`x${letter.repeat(40)}`, 20)).toBe(`“x${letter.repeat(18)}…”`)
    }
    expect(nameInRoom('x'.repeat(60), 60)).toBe(`“${'x'.repeat(60)}”`)
  })

  it('says a long name by its first 48 characters and an ellipsis: a name of 4,000 in under 120 characters', () => {
    const long = shapeChangesGo({ changes: 1, shapes: [thing('N'.repeat(4000))] })
    expect(long?.endsWith(`: “${'N'.repeat(48)}…”.`)).toBe(true)
    expect(long?.length).toBeLessThan(120)
    expect(willBeDeleted({ shapes: [thing('N'.repeat(4000))], connectors: [] })?.length).toBeLessThan(120)
  })

  it('says an honest name as it is written: an accent, an emoji, a straight quotation mark, a backslash, an apostrophe, and 48 characters whole', () => {
    for (const name of ['Review', 'Caf\u00e9 review \u{1f600}', 'say "hi" \\ there', 'The team’s queue', 'x'.repeat(48)]) {
      expect(shapeChangesGo({ changes: 1, shapes: [thing(name)] })?.endsWith(`: “${name}”.`)).toBe(true)
      expect(willBeDeleted({ shapes: [thing(name)], connectors: [] })).toBe(`1 shape is in no other phase and will be deleted: “${name}”.`)
    }
  })

  it('says it in the question of a way that takes a change of shape, after what the way deletes, and in no other way', () => {
    const doc = phasesFixtureTurned()
    doc.nodes[FIXTURE_TURNED.shape].later = [...FIXTURE_TURNED.later, { from: SCALE, concept: 'queue' }]
    const question = (id: string, into?: 'before' | 'after'): string[] => {
      const plan = planRemovePhase(doc, id, into)
      if (!plan.ok) throw new Error(plan.why)
      return removalSays('Removed', plan, newsOf(doc, id), 'After', 'Before')
    }
    expect(question(SCALE, 'before').at(-1)).toBe('1 change of shape will be lost: “Review”.')
    expect(question(SCALE).at(-1)).toBe('1 change of shape will be lost: “Review”.')
    expect(question(PILOT, 'before').join(' ')).not.toContain('change of shape')
  })

  it('names each way of the question, and says after the removal where the changes went and what was deleted, in the question’s counts', () => {
    expect(mergeInto('Today')).toBe('Merge into “Today”')
    expect(removedSays('Pilot', 'Today', NOTHING_DELETED)).toBe('Removed the phase “Pilot”. Its changes are merged into “Today”. No shape and no connector is deleted.')
    expect(removedSays('Now', undefined, NOTHING_DELETED)).toBe('Removed the phase “Now”. No shape and no connector is deleted.')
    expect(removedSays('Pilot', 'Today', { shapes: [], connectors: [thing('e')] })).toBe('Removed the phase “Pilot”. Its changes are merged into “Today”. 1 connector that was in no other phase was deleted.')
    expect(removedSays('Pilot', 'Scale', { shapes: [thing('a')], connectors: [thing('e')] })).toBe('Removed the phase “Pilot”. Its changes are merged into “Scale”. 1 shape and 1 connector that were in no other phase were deleted.')
  })

  it('ends the question with the way back: nothing is deleted, or Undo brings back what was', () => {
    expect(undoBringsBack(' (Ctrl+Z)', false)).toBe('No shape and no connector is deleted. Undo (Ctrl+Z) brings the phase back.')
    expect(undoBringsBack(' (Ctrl+Z)', true)).toBe('Undo (Ctrl+Z) brings the phase back, and everything that was deleted with it.')
  })

  it('says in one line that the story in hand does not fit the phase, and names the one that does', () => {
    expect(storyDoesNotFit('Today: a person reviews', 'Pilot', 'Pilot: an agent first')).toBe('The story “Today: a person reviews” has steps that cannot happen in “Pilot”. “Pilot: an agent first” fits.')
    expect(storyDoesNotFit('Today: a person reviews', 'Pilot', undefined)).toBe('The story “Today: a person reviews” has steps that cannot happen in “Pilot”.')
  })
})

describe('the keywords of the window’s two commands', () => {
  const words = (key: keyof typeof WINDOW) => WINDOW[key].keywords.split(' ')

  it('gives the one that shows the verbs of showing and the one that hides the verbs of hiding', () => {
    expect(words('show')).toEqual(expect.arrayContaining(['show', 'open', 'bring', 'back']))
    expect(words('hide')).toEqual(expect.arrayContaining(['hide', 'close', 'put', 'away', 'x']))
  })

  it('shares the nouns and no verb: who types “show” is never led to the command that hides, nor the other way round', () => {
    const shared = words('show').filter((word) => words('hide').includes(word))
    expect(shared).toEqual(['window', 'bar'])
  })

  it('the hint of the one that hides names the chip and where it stays, a corner, and holds no verb of showing: “show chip” does not lead to it', () => {
    const said = WINDOW.hide.hint.toLowerCase().split(/[^a-z]+/)
    expect(said).toContain('chip')
    expect(said).toContain('corner')
    expect(said.filter((word) => ['show', 'shows', 'open', 'opens', 'bring', 'brings', 'back'].includes(word))).toEqual([])
  })
})

describe('what the status line says of a new shape and of a move', () => {
  it('says which phase a shape drawn where every phase shows is of, where that is set, and where a later phase is drawn into', () => {
    expect(fromTheFirstSays(1)).toBe('This shape is there from the first phase. Its options say “Comes in with”. To draw into a later phase, open the tab “Phases”.')
    expect(fromTheFirstSays(3)).toBe('These shapes are there from the first phase. Their options say “Comes in with”. To draw into a later phase, open the tab “Phases”.')
  })

  it('says that a move is of every phase: the one shape by its name, a shape with no name and several by their count', () => {
    expect(movedInEveryPhaseSays('Review', 1)).toBe('“Review” moved in every phase.')
    expect(movedInEveryPhaseSays('', 1)).toBe('1 shape moved in every phase.')
    expect(movedInEveryPhaseSays('Review', 3)).toBe('3 shapes moved in every phase.')
  })

  it('says the halves of a message about a change that counts from a phase on, was taken away, or is still another thing from a later phase on', () => {
    expect(fromPhaseOnSays('Pilot', true)).toBe('from “Pilot” on. Earlier phases keep it as it was.')
    expect(fromPhaseOnSays('Pilot', false)).toBe('from “Pilot” on. Earlier phases keep them as they were.')
    expect([sameAgainSays(true), sameAgainSays(false)]).toEqual(['is the same in every phase again.', 'are the same in every phase again.'])
    expect(stillFromSays('Pilot', 'Database')).toBe('From “Pilot” on it is still Database.')
    const marks = String.fromCodePoint(0x201d).repeat(40)
    expect(fromPhaseOnSays(marks, true)).not.toContain(String.fromCodePoint(0x201d).repeat(2))
    expect(stillFromSays('A very long name of a phase '.repeat(20), 'Database').length).toBeLessThanOrEqual(70)
  })

  it('says that an outline keeps the colours of the shape itself: the one shape by its name, a shape with no name and several by their count, in 120 letters at the most', () => {
    expect(ownColoursSays('Review', 1)).toBe('“Review” keeps its own colours: a shape has one look in every phase.')
    expect(ownColoursSays('', 1)).toBe('1 shape keeps its own colours: a shape has one look in every phase.')
    expect(ownColoursSays('Review', 3)).toBe('3 shapes keep their own colours: a shape has one look in every phase.')
    expect(ownColoursSays('A very long name of a shape '.repeat(20), 1).length).toBeLessThanOrEqual(120)
    expect(ownColoursSays(String.fromCodePoint(0x201d).repeat(40), 1).length).toBeLessThanOrEqual(120)
  })

  it('says that a move counts from the phase in hand on and what earlier phases keep: the one shape by its name, a shape with no name and several by their count', () => {
    expect(movedFromPhaseOnSays('Review', 1, 'Pilot')).toBe('“Review” moved from “Pilot” on. Earlier phases keep it where it was.')
    expect(movedFromPhaseOnSays('', 1, 'Pilot')).toBe('1 shape moved from “Pilot” on. Earlier phases keep it where it was.')
    expect(movedFromPhaseOnSays('Review', 3, 'Pilot')).toBe('3 shapes moved from “Pilot” on. Earlier phases keep them where they were.')
  })

  it('says it in 120 letters at the most whatever the two names, and neither name can close its marks', () => {
    expect(movedFromPhaseOnSays('N'.repeat(60), 1, 'P'.repeat(40)).length).toBe(120)
    expect(movedFromPhaseOnSays('A very long name of a shape '.repeat(20), 1, 'A name of a phase that is forty letters.').length).toBeLessThanOrEqual(120)
    expect(movedFromPhaseOnSays('A very long name of a shape '.repeat(20), 7, 'A very long name of a phase '.repeat(20)).length).toBeLessThanOrEqual(120)
    const marks = String.fromCodePoint(0x201d).repeat(40)
    expect(movedFromPhaseOnSays(marks, 1, marks).length).toBeLessThanOrEqual(120)
    expect(movedFromPhaseOnSays('So \u201d on', 1, 'Or \u201d so')).toBe('“So ’ on” moved from “Or ’ so” on. Earlier phases keep it where it was.')
  })

  it('says that a size counts from the phase in hand on and what earlier phases keep, in 120 letters at the most whatever the two names, and neither name can close its marks', () => {
    expect(resizedFromPhaseOnSays('Review', 1, 'Pilot')).toBe('“Review” resized from “Pilot” on. Earlier phases keep it as it was.')
    expect(resizedFromPhaseOnSays('', 1, 'Pilot')).toBe('1 shape resized from “Pilot” on. Earlier phases keep it as it was.')
    expect(resizedFromPhaseOnSays('Review', 3, 'Pilot')).toBe('3 shapes resized from “Pilot” on. Earlier phases keep them as they were.')
    expect(resizedFromPhaseOnSays('N'.repeat(60), 1, 'P'.repeat(40)).length).toBe(120)
    expect(resizedFromPhaseOnSays('A very long name of a shape '.repeat(20), 7, 'A very long name of a phase '.repeat(20)).length).toBeLessThanOrEqual(120)
    const marks = String.fromCodePoint(0x201d).repeat(40)
    expect(resizedFromPhaseOnSays(marks, 1, marks).length).toBeLessThanOrEqual(120)
    expect(resizedFromPhaseOnSays('So \u201d on', 1, 'Or \u201d so')).toBe('“So ’ on” resized from “Or ’ so” on. Earlier phases keep it as it was.')
  })

  it('says that a size written into the file itself and a turn are of every phase: the one shape by its name, several by their count, and a name cannot close its marks', () => {
    expect(resizedInEveryPhaseSays('Lane', 1)).toBe('“Lane” resized in every phase.')
    expect(resizedInEveryPhaseSays('', 2)).toBe('2 shapes resized in every phase.')
    expect(turnedInEveryPhaseSays('Review', 1)).toBe('“Review” turned in every phase.')
    expect(turnedInEveryPhaseSays('Review', 3)).toBe('3 shapes turned in every phase.')
    expect(turnedInEveryPhaseSays('A very long name of a shape '.repeat(20), 1).length).toBeLessThanOrEqual(120)
    expect(resizedInEveryPhaseSays('So \u201d on', 1)).toBe('“So ’ on” resized in every phase.')
  })

  it('says that shapes were renamed from the phase in hand on: the one shape by its name, one with no name and several by their count, in 120 letters at the most', () => {
    expect(renamedFromPhaseOnSays('Second look', 1, 'Pilot')).toBe('“Second look” renamed from “Pilot” on. Earlier phases keep it as it was.')
    expect(renamedFromPhaseOnSays('', 1, 'Pilot')).toBe('1 shape renamed from “Pilot” on. Earlier phases keep it as it was.')
    expect(renamedFromPhaseOnSays('Second look', 3, 'Pilot')).toBe('3 shapes renamed from “Pilot” on. Earlier phases keep them as they were.')
    expect(renamedFromPhaseOnSays('N'.repeat(60), 1, 'P'.repeat(40)).length).toBe(120)
    expect(renamedFromPhaseOnSays('A very long name of a shape '.repeat(20), 7, 'A very long name of a phase '.repeat(20)).length).toBeLessThanOrEqual(120)
    const marks = String.fromCharCode(0x201d).repeat(60)
    expect(renamedFromPhaseOnSays(marks, 1, marks).length).toBeLessThanOrEqual(120)
  })

  it('says that a change of what is the same in every phase is of every phase: the one thing by its name, one with no name and several by their count, and what a connector has one of where connectors alone changed; 120 letters at the most', () => {
    expect(changedInEveryPhaseSays('Review', 1, 0)).toBe('“Review” changed in every phase: looks, zone names and sticky note text do not change by phase.')
    expect(changedInEveryPhaseSays('', 1, 0)).toBe('1 shape changed in every phase: looks, zone names and sticky note text do not change by phase.')
    expect(changedInEveryPhaseSays('N'.repeat(60), 1, 0).length).toBe(120)
    expect(changedInEveryPhaseSays('N'.repeat(200), 0, 1).length).toBe(120)
    expect(changedInEveryPhaseSays(String.fromCharCode(0x201d).repeat(60), 1, 0).length).toBeLessThanOrEqual(120)
    expect(changedInEveryPhaseSays('calls', 0, 1)).toBe('“calls” changed in every phase: a connector has one name, look and pair of ends.')
    expect(changedInEveryPhaseSays('', 0, 1)).toBe('1 connector changed in every phase: a connector has one name, look and pair of ends.')
    expect(changedInEveryPhaseSays('Review', 2, 1)).toBe('2 shapes and 1 connector changed in every phase: looks, zone names and sticky note text do not change by phase.')
  })
})

describe('what Delete says of the things it leaves in the phases before', () => {
  it('names the one shape, counts the rest, and names the way back', () => {
    expect(staysBeforeSays({ name: 'Ticket', shapes: 1, connectors: 0 }, 'Scale')).toBe('“Ticket” is gone from “Scale”. It stays in earlier phases.')
    expect(staysBeforeSays({ name: '', shapes: 1, connectors: 0 }, 'Scale')).toBe('1 shape is gone from “Scale”. It stays in earlier phases.')
    expect(staysBeforeSays({ shapes: 0, connectors: 1 }, 'Scale')).toBe('1 connector is gone from “Scale”. It stays in earlier phases.')
    expect(staysBeforeSays({ name: 'Ticket', shapes: 2, connectors: 1 }, 'Pilot')).toBe('2 shapes and 1 connector are gone from “Pilot”. They stay in earlier phases.')
    expect(undoPutsBack({ shapes: 1, connectors: 0 }, '⌘Z')).toBe('⌘Z puts it back.')
    expect(undoPutsBack({ shapes: 1, connectors: 2 }, undefined)).toBe('Undo puts them back.')
  })
})

describe('the name of a phase in the question before it is removed and in the message after', () => {
  const comes: PhaseNewsList = { shapes: [thing('a')], connectors: [] }
  const question = (name: string, after: string | undefined, before: string | undefined, counts: Partial<typeof NO_COUNTS>): string =>
    removalSays(name, { ...NO_COUNTS, ...counts }, { ...NO_NEWS, comes }, after, before).join(' ')

  it('is said on one line between one pair of marks that it cannot close, a mark that is not seen by its number, a long name by its first 48 characters, an honest name to the letter', () => {
    expectNameSaidSafely(removeTitle)
    expectNameSaidSafely(mergeInto)
    expectNameSaidSafely((name) => removedSays(name, 'Today', NOTHING_DELETED))
    expectNameSaidSafely((name) => removedSays('Scale', name, NOTHING_DELETED))
  })

  it('is said so in every sentence of the question, the phase and the phases before and after it alike', () => {
    const middle = { comeLater: 5, leaveLater: 1, noLongerLeave: 2, changesGone: 1 }
    const last = { comeSooner: 1, leaveSooner: 1, noLongerLeave: 1 }
    expectNameSaidSafely((name) => question(name, 'Scale', 'Today', middle), { times: 4 })
    expectNameSaidSafely((name) => question('Removed', name, 'Today', middle), { times: 3 })
    expectNameSaidSafely((name) => question(name, undefined, 'Today', last), { times: 3 })
    expectNameSaidSafely((name) => question('Removed', undefined, name, last), { times: 2 })
    expectNameSaidSafely((name) => question(name, 'Scale', undefined, { noLongerLeave: 1 }))
    expectNameSaidSafely((name) => question(name, 'Scale', 'Today', {}))
  })
})

describe('the name of a phase in the other sentences of the window, its commands and its messages', () => {
  const one = { shapes: 1, connectors: 0 }

  it('is said on one line between one pair of marks that it cannot close, a mark that is not seen by its number, a long name by its first 48 characters, an honest name to the letter', () => {
    const sentences: Array<(name: string) => string> = [
      nameOfPhase,
      (name) => atTheEnd(name, 1),
      (name) => atTheEnd(name, -1),
      everythingOf,
      (name) => allOfPhaseShows(name, true),
      (name) => allOfPhaseShows(name, false),
      (name) => newsLine(name, NO_NEWS, false, true),
      (name) => firstCard(name, 'Next'),
      (name) => firstCard('Today', name),
      (name) => firstCardFromTheFirst(name, 'Next'),
      (name) => plannedOffer(2, name),
      (name) => nowComeInWith({ ...one, phase: null }, name),
      (name) => nowComeInWith({ ...one, phase: name }, 'Today'),
      (name) => nowGoneFrom({ ...one, phase: name }),
      (name) => staysBeforeSays({ ...one, name: 'Ticket' }, name),
      comesInWith,
      goneFrom,
      (name) => showingWhereComes(name, 'Ticket'),
      (name) => showingWhereStill(name, 'Ticket'),
      (name) => storyDoesNotFit('A story', name, undefined),
    ]
    for (const sentence of sentences) expectNameSaidSafely(sentence)
    expectNameSaidSafely((name) => firstCardFromTheFirst('Today', name), { times: 2 })
  })

  it('says another name of the drawing in such a sentence the same way: a shape by its first 48 characters, a story whole', () => {
    expectNameSaidSafely((name) => staysBeforeSays({ ...one, name }, 'Scale'))
    expectNameSaidSafely((name) => showingWhereComes('Scale', name), { bare: true })
    expectNameSaidSafely((name) => showingWhereStill('Scale', name), { bare: true })
    expectNameSaidSafely((name) => storyDoesNotFit(name, 'Scale', undefined), { whole: true })
    expectNameSaidSafely((name) => storyDoesNotFit('A story', 'Scale', name), { whole: true })
  })

  it('is said on one line, a mark that is not seen by its number, where a sentence sets no marks round it', () => {
    expectNameSaidSafely((name) => placeLine(name, 1, 6), { bare: true, cut: shortName })
    expectNameSaidSafely((name) => newsLine(name, newsOf(phasesFixture(), PILOT), false, false), { bare: true })
    expectNameSaidSafely((name) => nowComeInWith({ ...one, phase: 'Scale', press: name }, 'Today'), { bare: true })
    expectNameSaidSafely((name) => nowGoneFrom({ ...one, phase: 'Scale', press: name }), { bare: true })
  })
})

describe('why the model refuses a change of the phases, as the page says it', () => {
  it('is the model’s own sentence with each mark that is not seen written out by its number, and to the letter where it holds none', () => {
    const doc = phasesFixture()
    doc.phases![1].name = UNSEEN_NAME
    expect(refusalSays(noSuchPhase(doc, 'Later'))).toBe(`No phase “Later”. The phases are “Today”, “${UNSEEN_NAME_SAID}”, “Scale”.`)
    const honest = noSuchPhase(phasesFixture(), 'Café "x" \\ y')
    expect(refusalSays(honest)).toBe(honest)
  })
})

describe('the clause that says which phase a sentence of a run is of', () => {
  const said = (name: string): string => saidAsOfPhase('80 of 239 done, $3.59 each', { name }, 200)

  it('ends the sentence with the name of the phase between the marks of the app', () => {
    expect(said('Pilot')).toBe(`80 of 239 done, $3.59 each, as of ${String.fromCharCode(0x201c)}Pilot${String.fromCharCode(0x201d)}`)
  })

  it('says the name as every sentence of the app says a name of a drawing', () => {
    expectNameSaidSafely(said)
  })

  it('leaves a sentence with no phase, and no sentence, as they are', () => {
    expect(saidAsOfPhase('Keeps up.', null, 200)).toBe('Keeps up.')
    expect(saidAsOfPhase('', { name: 'Pilot' }, 200)).toBe('')
  })
})

describe('the lines of the options of a shape that changes from a later phase on, and what a press on their button says', () => {
  it('says the phase between its marks and what changes there: a move, another sort of shape, or both', () => {
    expect(changesFromSays('Pilot', undefined, true)).toBe('From “Pilot” on: moved.')
    expect(changesFromSays('Pilot', 'Database', false)).toBe('From “Pilot” on: changed to Database.')
    expect(changesFromSays('Pilot', 'Database', true)).toBe('From “Pilot” on: changed to Database and moved.')
    expect(changesFromSays('Pilot', undefined, false, true)).toBe('From “Pilot” on: resized.')
    expect(changesFromSays('Pilot', undefined, true, true)).toBe('From “Pilot” on: moved and resized.')
    expect(changesFromSays('Pilot', 'Database', false, true)).toBe('From “Pilot” on: changed to Database and resized.')
    expect(changesFromSays('Pilot', 'Database', true, true)).toBe('From “Pilot” on: changed to Database, moved and resized.')
    expect(changesFromSays('Pilot', undefined, false, false, true)).toBe('From “Pilot” on: renamed.')
    expect(changesFromSays('Pilot', undefined, true, false, true)).toBe('From “Pilot” on: moved and renamed.')
    expect(changesFromSays('Pilot', undefined, false, true, true)).toBe('From “Pilot” on: resized and renamed.')
    expect(changesFromSays('Pilot', 'Database', true, true, true)).toBe('From “Pilot” on: changed to Database, moved, resized and renamed.')
    const turned = phasesFixtureTurned()
    const [changed] = newsSaid(readRoadmap(turned).rows[1])[1].names
    expect(changed).toBe('Review: changed to Database')
    expect(changesFromSays('Pilot', kindName(newsOf(turned, PILOT).reshaped[0].drawn), false)).toBe(`From “Pilot” on: ${changed.slice('Review: '.length)}.`)
    expect(TAKE_IT_BACK).toBe('Take it back')
  })

  it('says a name of a phase as every sentence of the app says a name of a drawing, in a room of forty letters', () => {
    expectNameSaidSafely((name) => changesFromSays(name, undefined, true))
    expect(changesFromSays('W'.repeat(40), undefined, true)).toBe(`From “${'W'.repeat(40)}” on: moved.`)
    expect(changesFromSays('W'.repeat(41), undefined, true)).toBe(`From “${'W'.repeat(39)}…” on: moved.`)
  })

  it('says after a press that the shape no longer changes from the phase on, or is the same in every phase again, and the key that turns it back', () => {
    expect(takenBackSays('Review', 'Pilot', 'Ctrl+Z')).toBe('Review no longer changes from “Pilot” on. Ctrl+Z turns it back.')
    expect(takenBackSays('Review', undefined, 'Ctrl+Z')).toBe('Review is the same in every phase again. Ctrl+Z turns it back.')
    expect(takenBackSays('Review', 'Pilot', undefined)).toBe('Review no longer changes from “Pilot” on. Undo turns it back.')
    // One state, one sentence: where Change shape makes a shape the same in every phase again it says these words.
    expect(takenBackSays('Review', undefined, 'Ctrl+Z')).toBe(changedToast(['Review'], '', 'Ctrl+Z', { how: 'sameAgain' }))
  })

  it('says each message in 120 letters at the most with its key written out, whatever the two names', () => {
    const of = (...codes: number[]): string => String.fromCodePoint(...codes)
    const names = [
      'W'.repeat(40),
      'A very long name of a shape '.repeat(20),
      // A mark that turns the direction of writing, a letter under a column of marks, an emoji of several parts.
      `${of(0x202e)}weiveR`.repeat(12),
      `R${of(0x0301).repeat(60)}eview`,
      of(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467, 0x200d, 0x1f466).repeat(30),
      of(0x201d).repeat(40),
    ]
    for (const shape of names) {
      for (const phase of names) {
        for (const said of [takenBackSays(shape, phase, 'Ctrl+Shift+Z'), takenBackSays(shape, undefined, 'Ctrl+Shift+Z')]) {
          expect(said.length).toBeLessThanOrEqual(120)
          expect(said).not.toContain(of(0x202e))
          expect(said.endsWith(' Ctrl+Shift+Z turns it back.')).toBe(true)
        }
      }
    }
    expect(takenBackSays('W'.repeat(40), 'W'.repeat(40), 'Ctrl+Z')).toBe(`${'W'.repeat(35)}… no longer changes from “${'W'.repeat(31)}…” on. Ctrl+Z turns it back.`)
    expect(takenBackSays('W'.repeat(40), 'W'.repeat(40), 'Ctrl+Z')).toHaveLength(120)
  })
})

describe('the words of the two commands of shapes that change in a later phase', () => {
  const of = (...codes: number[]): string => String.fromCodePoint(...codes)

  it('say for several shapes how many no longer change from the phase on, or are the same in every phase again', () => {
    expect(takenBackSays(['Review', 'Build', 'Ship'], 'Pilot', 'Ctrl+Z')).toBe('3 shapes no longer change from “Pilot” on. Ctrl+Z turns it back.')
    expect(takenBackSays(['Review', 'Build', 'Ship'], undefined, 'Ctrl+Z')).toBe('3 shapes are the same in every phase again. Ctrl+Z turns it back.')
    // One shape in a list is the one shape by its name: the message of the button, to the letter.
    expect(takenBackSays(['Review'], 'Pilot', 'Ctrl+Z')).toBe(takenBackSays('Review', 'Pilot', 'Ctrl+Z'))
  })

  it('say that every phase now draws the shapes as the phase shows them or, with no later phase shown, that they are the same in every phase again', () => {
    expect(sameInEverySays(['Review'], 'Pilot', 'Ctrl+Z')).toBe('Review is now drawn in every phase as “Pilot” shows it. Ctrl+Z turns it back.')
    expect(sameInEverySays(['Review', 'Build', 'Ship'], 'Pilot', 'Ctrl+Z')).toBe('3 shapes are now drawn in every phase as “Pilot” shows them. Ctrl+Z turns it back.')
    expect(sameInEverySays(['Review'], undefined, 'Ctrl+Z')).toBe(takenBackSays('Review', undefined, 'Ctrl+Z'))
    expect(sameInEverySays(['Review', 'Build', 'Ship'], undefined, undefined)).toBe('3 shapes are the same in every phase again. Undo turns it back.')
  })

  it('say each message in 120 letters at the most with its key written out, whatever the names', () => {
    const names = [
      'W'.repeat(40),
      // A mark that turns the direction of writing, a letter under a column of marks, an emoji of several parts.
      `${of(0x202e)}weiveR`.repeat(12),
      `R${of(0x0301).repeat(60)}eview`,
      of(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467, 0x200d, 0x1f466).repeat(30),
      of(0x201d).repeat(40),
      // Forty letters that each take two places.
      of(0x1f600).repeat(40),
    ]
    for (const shape of names) {
      for (const phase of names) {
        for (const shapes of [[shape], Array.from({ length: 500 }, () => shape)]) {
          for (const said of [takenBackSays(shapes, phase, 'Ctrl+Shift+Z'), sameInEverySays(shapes, phase, 'Ctrl+Shift+Z'), sameInEverySays(shapes, undefined, 'Ctrl+Shift+Z')]) {
            expect(said.length).toBeLessThanOrEqual(120)
            expect(said).not.toContain(of(0x202e))
            expect(said.endsWith(' Ctrl+Shift+Z turns it back.')).toBe(true)
          }
        }
      }
    }
  })

  it('say why a command cannot run in one short sentence with no full stop, the phase between its marks and never a raw mark of direction', () => {
    expect(noneChangesIn('Pilot')).toBe('No selected shape changes in “Pilot”')
    expect(noneChangesIn(`${of(0x202e)}tolip`)).not.toContain(of(0x202e))
    for (const said of [NO_SHAPES_SELECTED, NO_LATER_PHASE_SHOWN, SAME_ALREADY, noneChangesIn('W'.repeat(40)), HINTS.takeBack, HINTS.same]) {
      expect(said.endsWith('.')).toBe(false)
      expect(said.length).toBeLessThanOrEqual(80)
    }
  })
})
