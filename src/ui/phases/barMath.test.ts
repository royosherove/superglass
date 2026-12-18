import { describe, expect, it } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { TEXT_STEPS, USUAL as USUAL_TEXT } from '../settings/textSizeChoice'
import { commonMark, namesRow, noneCanBeGoneFrom, plannedFromTheFirst, windowWidth } from './barMath'

/** The usual size of text: the first step of the status bar's pair. */
const USUAL = USUAL_TEXT.step
/** The names whole, up to the forty letters a phase's name can have, beside the menu's words. */
const WHOLE = { letters: 40, menuAsSign: false }
/** Three names of thirty letters each. */
const LONG = ['Today as the teams work it now', 'Pilot with two teams in Europe', 'Scale to every team everywhere']
/** The four names of the example “Abstract factories with phases”. */
const FOUR = ['Design', 'As services', 'One cloud', 'On your machines']
/** What a row has inside the window's frame where the window is as wide as the stage lets it be: the classic and the simple UI at 1280 and at 1440 px. */
const WIDEST_BARS = [906, 1066, 1254, 1414]
/** So many names of thirty letters each, no two alike. */
const thirtyLetters = (count: number) => Array.from({ length: count }, (_, at) => String.fromCharCode(97 + at).repeat(30))

describe('what the phases’ bar reckons', () => {
  it('stands three short names side by side, whole and beside the menu’s words, at 1280 x 720 beside a view’s card, where the bar is 540 px wide', () => {
    expect(namesRow(['Today', 'Pilot', 'Scale'], 540, USUAL)).toEqual(WHOLE)
  })

  it('stands four names of five letters whole between the two arrows in the window at 1280 x 720 (638 px inside its frame); for a fifth and a sixth the menu gives its words up; a seventh leaves one name with its place', () => {
    const names = ['Today', 'Pilot', 'Scale', 'Later']
    expect(namesRow(names, 638, USUAL)).toEqual(WHOLE)
    expect(namesRow([...names, 'Wider'], 638, USUAL)).toEqual({ ...WHOLE, menuAsSign: true })
    expect(namesRow([...names, 'Wider', 'Whole'], 638, USUAL)).toEqual({ ...WHOLE, menuAsSign: true })
    expect(namesRow([...names, 'Wider', 'Whole', 'Fuller'], 638, USUAL)).toBeNull()
  })

  it('keeps the names side by side at every larger size of text, where the row’s words are larger too: three names of five letters stand beside the menu’s words at 115 % and beside its sign from 130 %, four beside its sign at 115 % and 130 %; at 150 % a window of 638 px has one name with its place for four', () => {
    const three = ['Today', 'Pilot', 'Scale']
    expect((['115', '130', '150'] as const).map((step) => namesRow(three, 638, step)?.menuAsSign)).toEqual([false, true, true])
    expect((['115', '130', '150'] as const).map((step) => namesRow([...three, 'Later'], 638, step)?.menuAsSign)).toEqual([true, true, undefined])
  })

  it('counts the “+” that stands after the names: six names of six letters, which the row held without it, give way to one name with its place', () => {
    expect(namesRow(['Europe', 'Africa', 'Brazil', 'Norway', 'Sweden', 'Turkey'], 638, USUAL)).toBeNull()
  })

  it('shows one name with its place when eight phases would not fit the bar at its widest', () => {
    expect(namesRow(['Today', 'Pilot', 'Scale', 'Europe', 'Asia', 'Every team', 'Partners', 'Target'], 640, USUAL)).toBeNull()
  })

  it('stands a name of twenty letters whole where the row has room, and cuts the names alike where a third long one comes', () => {
    expect(namesRow(['Today', 'Every team in Europe'], 638, USUAL)).toEqual(WHOLE)
    expect(namesRow(['Today', 'A name of a phase that has forty letters', 'Another long name of a phase'], 540, USUAL)).toEqual({ letters: 9, menuAsSign: true })
  })

  it('stands the four names of the example whole beside the menu’s words on a row of 748 px, which is what the window gives them, and of 718 px three names of five letters at 150 %; one pixel less cuts the longest of the four, and in the 638 px of the narrowest window they keep ten letters beside the menu’s sign', () => {
    expect(namesRow(FOUR, windowWidth(FOUR, USUAL) - 2, USUAL)).toEqual(WHOLE)
    expect(namesRow(FOUR, 747, USUAL)).toEqual({ letters: 15, menuAsSign: false })
    expect(namesRow(FOUR, 638, USUAL)).toEqual({ letters: 10, menuAsSign: true })
    expect(namesRow(['Today', 'Pilot', 'Scale'], 718, '150')).toEqual(WHOLE)
  })

  it('stands six names of twenty letters whole where the widest window has room, else cut alike: to nine, thirteen and seventeen letters in the advanced UI at 1280 and 1440 px and the simple UI at 1280 px, whole in the simple UI at 1440 px', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((letter) => letter.repeat(20))
    expect(WIDEST_BARS.map((bar) => namesRow(six, bar, USUAL))).toEqual([9, 13, 17, 40].map((letters) => ({ letters, menuAsSign: false })))
  })

  it('gives ten names of thirty letters one name with its place on the widest window of the classic UI at 1280 px, and stands them side by side on the wider ones, cut alike to six letters and the mark at the least', () => {
    expect(WIDEST_BARS.map((bar) => namesRow(thirtyLetters(10), bar, USUAL))).toEqual([null, { letters: 7, menuAsSign: true }, { letters: 9, menuAsSign: false }, { letters: 11, menuAsSign: false }])
  })

  it('holds ten and twelve names of thirty letters at each size of text on each of the widest windows: side by side they are cut alike, each with its mark and the line before it counted, and where six letters and the mark have no room beside the menu’s sign one name stands with its place', () => {
    const sideBySide = (count: number) => WIDEST_BARS.map((bar) => TEXT_STEPS.map(({ step }) => namesRow(thirtyLetters(count), bar, step)))
    const [words, sign] = [(letters: number) => ({ letters, menuAsSign: false }), (letters: number) => ({ letters, menuAsSign: true })]
    expect(sideBySide(10)).toEqual([
      [null, null, null, null],
      [sign(7), null, null, null],
      [words(9), words(7), null, null],
      [words(11), words(9), words(7), sign(7)],
    ])
    expect(sideBySide(12)).toEqual([
      [null, null, null, null],
      [null, null, null, null],
      [words(7), null, null, null],
      [words(9), words(7), null, null],
    ])
  })

  it('stands three names of thirty letters side by side in the window (638 px) up to 130 %, each cut: to nine letters at the usual size and to six and the mark at 115 % beside the menu’s words, to six and the mark at 130 % beside its sign; at 150 % one name stands with its place', () => {
    expect(TEXT_STEPS.map(({ step }) => namesRow(LONG, 638, step))).toEqual([
      { letters: 9, menuAsSign: false },
      { letters: 7, menuAsSign: false },
      { letters: 7, menuAsSign: true },
      null,
    ])
  })

  it('shows one name with its place only where six letters and the mark have no room: four long names stand cut to them at the usual size, and give way at 150 %', () => {
    const four = [...LONG, 'Later when partners are all in']
    expect(namesRow(four, 638, USUAL)).toEqual({ letters: 7, menuAsSign: false })
    expect(namesRow(four, 638, '150')).toBeNull()
  })

  it('counts a name by the letters a person sees: three names of sixteen flags stand as three of sixteen letters do', () => {
    const flags = (letter: string) => `${letter}${'🇫🇷'.repeat(15)}`
    expect(namesRow(['a', 'b', 'c'].map(flags), 638, USUAL)).toEqual(namesRow(['a', 'b', 'c'].map((letter) => letter.repeat(16)), 638, USUAL))
  })

  it('makes the window as wide as its names need whole beside the menu’s words, with the lines between them: 750 px for the four names of the example at the usual size (748 inside its frame), and 841, 932 and 1023 px at the larger sizes of text', () => {
    expect(TEXT_STEPS.map(({ step }) => windowWidth(FOUR, step))).toEqual([750, 841, 932, 1023])
  })

  it('keeps the window 640 px wide for names that have room in it: three names of five letters ask 540 px at the usual size; at 150 % they ask 718 px and the window is 720 px wide', () => {
    expect(windowWidth(['Today', 'Pilot', 'Scale'], USUAL)).toBe(640)
    expect(windowWidth(['Today', 'Pilot', 'Scale'], '150')).toBe(720)
  })

  it('never counts more than the forty letters a name can have: a longer one is counted as cut to forty, the last of them its mark', () => {
    expect(windowWidth(['L'.repeat(60)], USUAL)).toBe(windowWidth(['L'.repeat(41)], USUAL))
    expect(windowWidth(['L'.repeat(40)], USUAL)).toBeGreaterThan(windowWidth(['L'.repeat(39)], USUAL))
  })

  it('answers the one phase the selected things have in common, the first where they have none, and null where they differ', () => {
    const doc = phasesFixture()
    const first = FIXTURE_PHASES.today
    expect(commonMark(doc, { nodeIds: ['n_ticket', 'n_build'], edgeIds: [] }, 'phase', first)).toBe(first)
    expect(commonMark(doc, { nodeIds: ['n_reviewer_agent'], edgeIds: ['e_build_reviewer_agent'] }, 'phase', first)).toBe(FIXTURE_PHASES.pilot)
    expect(commonMark(doc, { nodeIds: ['n_ticket', 'n_reviewer_agent'], edgeIds: [] }, 'phase', first)).toBeNull()
    expect(commonMark(doc, { nodeIds: ['n_manual_deploy'], edgeIds: [] }, 'until', 'stays')).toBe(FIXTURE_PHASES.scale)
    expect(commonMark(doc, { nodeIds: ['n_ticket'], edgeIds: [] }, 'until', 'stays')).toBe('stays')
    expect(commonMark(doc, { nodeIds: [], edgeIds: [] }, 'until', 'stays')).toBeNull()
  })

  it('finds the shapes marked planned that are there from the first, and none that a phase brings already', () => {
    const doc = phasesFixture()
    expect(plannedFromTheFirst(doc)).toEqual([])
    doc.nodes.n_review.factory = { ...doc.nodes.n_review.factory, facts: { status: 'planned' } }
    doc.nodes.n_deploy_pipeline.factory = { ...doc.nodes.n_deploy_pipeline.factory, facts: { status: 'planned' } }
    expect(plannedFromTheFirst(doc)).toEqual(['n_review'])
  })

  it('“Gone from” cannot take a phase that every selected thing comes in with or after; where one of them can, it can', () => {
    const doc = phasesFixture()
    const { pilot, scale } = FIXTURE_PHASES
    // The reviewer agent comes in with Pilot: it cannot be gone from Pilot, and can from Scale.
    expect(noneCanBeGoneFrom(doc, { nodeIds: ['n_reviewer_agent'], edgeIds: [] }, pilot)).toBe(true)
    expect(noneCanBeGoneFrom(doc, { nodeIds: ['n_reviewer_agent'], edgeIds: [] }, scale)).toBe(false)
    expect(noneCanBeGoneFrom(doc, { nodeIds: [], edgeIds: ['e_build_reviewer_agent'] }, pilot)).toBe(true)
    // The ticket is there from the first: with it selected too, one press gives Pilot to the ticket.
    expect(noneCanBeGoneFrom(doc, { nodeIds: ['n_reviewer_agent', 'n_ticket'], edgeIds: [] }, pilot)).toBe(false)
  })
})
