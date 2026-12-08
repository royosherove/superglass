import { describe, expect, it } from 'vitest'
import { newsOf, planRemovePhase } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { PhaseNewsList } from '../../model/phases'
import { allOfPhaseShows, atTheEnd, changedInEveryPhaseSays, firstCard, fromTheFirstSays, leftAsItWas, mergeInto, movedInEveryPhaseSays, NAME_ROOM_ALONE, newsLine, nextName, nowAlways, nowComeInWith, nowGoneFrom, placeLine, plannedOffer, removalSays, removedSays, shortName, staysBeforeSays, storyDoesNotFit, TITLES, undoBringsBack, undoPutsBack, willBeDeleted, WINDOW } from './words'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const NO_NEWS = { comes: { shapes: [], connectors: [] }, leaves: { shapes: [], connectors: [] }, changes: [] }
/** A removal that changes nothing: a case names the counts it is about. */
const NOTHING_DELETED: PhaseNewsList = { shapes: [], connectors: [] }
const NO_COUNTS = { comeLater: 0, comeSooner: 0, leaveLater: 0, leaveSooner: 0, noLongerLeave: 0, changesGone: 0, deleted: NOTHING_DELETED }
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

  it('the hint of the one that hides names the chip and holds no verb of showing: “show chip” does not lead to it', () => {
    const said = WINDOW.hide.hint.toLowerCase().split(/[^a-z]+/)
    expect(said).toContain('chip')
    expect(said.filter((word) => ['show', 'shows', 'open', 'opens', 'bring', 'brings', 'back'].includes(word))).toEqual([])
  })
})

describe('what the status line says of a new shape and of a move', () => {
  it('says which phase a shape drawn where every phase shows is of, where that is set, and where a later phase is drawn into', () => {
    expect(fromTheFirstSays(1)).toBe('This shape is there from the first phase. Its options say “Comes in with”. To draw into a later phase, open the tab “Phases”.')
    expect(fromTheFirstSays(3)).toBe('These shapes are there from the first phase. Their options say “Comes in with”. To draw into a later phase, open the tab “Phases”.')
  })

  it('says that a move is of every phase: the one shape by its name, a shape with no name and several by their count', () => {
    expect(movedInEveryPhaseSays('Review', 1)).toBe('“Review” moved in every phase: a shape has one place.')
    expect(movedInEveryPhaseSays('', 1)).toBe('1 shape moved in every phase: a shape has one place.')
    expect(movedInEveryPhaseSays('Review', 3)).toBe('3 shapes moved in every phase: a shape has one place.')
  })

  it('says that another name, size, look or pair of ends is of every phase: the one thing by its name, one with no name and several by their count, and what a connector has one of where connectors alone changed', () => {
    expect(changedInEveryPhaseSays('Review', 1, 0)).toBe('“Review” changed in every phase: a shape has one name, size and look.')
    expect(changedInEveryPhaseSays('calls', 0, 1)).toBe('“calls” changed in every phase: a connector has one name, look and pair of ends.')
    expect(changedInEveryPhaseSays('', 0, 1)).toBe('1 connector changed in every phase: a connector has one name, look and pair of ends.')
    expect(changedInEveryPhaseSays('Review', 2, 1)).toBe('2 shapes and 1 connector changed in every phase: a shape has one name, size and look.')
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
