import { describe, expect, it } from 'vitest'
import { BAR_WIDE, barStands, hearing, NOTHING_HEARD, PLAY_WIDE, roomOfTheBar, wordsOfTheBar } from './readerBarShows'
import type { Heard } from './readerBarShows'

/** Whether the bar stands after it has heard these, one after the other. */
const standsAfter = (...heard: Heard[]): boolean => barStands(heard.reduce(hearing, NOTHING_HEARD))

/** Whether the touch that the bar heard last brought it, after it has heard these. */
const broughtAfter = (...heard: Heard[]): boolean => heard.reduce(hearing, NOTHING_HEARD).brought

describe('when the bar of a reader stands', () => {
  it('not before it has heard anything', () => {
    expect(standsAfter()).toBe(false)
  })

  it('while the pointer is over the frame, and no longer', () => {
    expect([standsAfter('pointer over'), standsAfter('pointer over', 'pointer away')]).toEqual([true, false])
  })

  it('while a control has the focus that the keyboard gave it, wherever the pointer is', () => {
    expect([standsAfter('focus by the keyboard'), standsAfter('focus by the keyboard', 'focus gone')]).toEqual([true, false])
  })

  it('after a touch until it has rested', () => {
    expect([standsAfter('touch'), standsAfter('touch', 'touch rested')]).toEqual([true, false])
  })

  it('while a list of the bar is open, until it is closed: the rest of a touch does not take the bar away meanwhile, and a touch on it brought nothing', () => {
    expect([standsAfter('list opened'), standsAfter('touch', 'list opened', 'touch rested'), standsAfter('list opened', 'list closed'), broughtAfter('list opened', 'touch')]).toEqual([true, true, false, false])
  })

  it('for any one of the three: the pointer that leaves does not take a bar away that the keyboard holds', () => {
    expect(standsAfter('pointer over', 'focus by the keyboard', 'pointer away')).toBe(true)
  })

  it('counts each touch, so that the rest is reckoned from the last', () => {
    expect(['touch', 'touch', 'touch'].reduce((heard, next) => hearing(heard, next as Heard), NOTHING_HEARD).touches).toBe(3)
  })

  it('whatever it hears, where it stays: and then no touch brought it, so a first touch presses its control', () => {
    const stays = { ...NOTHING_HEARD, stays: true }
    expect([barStands(stays), barStands(hearing(stays, 'pointer away')), hearing(stays, 'touch').brought]).toEqual([true, true, false])
  })

  it('a touch that comes while the bar is away brought it; a touch on a bar that stands did not', () => {
    expect([broughtAfter('touch'), broughtAfter('touch', 'touch'), broughtAfter('pointer over', 'touch'), broughtAfter('focus by the keyboard', 'touch')]).toEqual([true, false, false, false])
  })

  it('the touch that brought the bar is past once its press was let go, the bar has rested, a mouse is over the frame or the keyboard holds a control', () => {
    const next: Heard[] = ['press let go', 'touch rested', 'pointer over', 'focus by the keyboard']
    expect([broughtAfter('touch', 'pointer away'), broughtAfter('touch', 'focus gone'), ...next.map((heard) => broughtAfter('touch', heard))]).toEqual([true, true, false, false, false, false])
  })

  it('answers with what it was handed where a thing heard changes nothing', () => {
    const over = hearing(NOTHING_HEARD, 'pointer over')
    expect([hearing(over, 'pointer over') === over, hearing(NOTHING_HEARD, 'pointer away') === NOTHING_HEARD]).toEqual([true, true])
  })
})

describe('the room that the bar takes of what stands at the left of the frame', () => {
  it('without a word: 155 px from the middle of the frame, and a frame under 610 px has no room beside the bar', () => {
    expect(roomOfTheBar(false)).toEqual({ half: 155, under: 610 })
  })

  it('with the word Layers: more by half of what the word adds to the bar, and twice that for the frame', () => {
    const [plain, wider] = [roomOfTheBar(false), roomOfTheBar(true)]
    const added = BAR_WIDE.withLayers - BAR_WIDE.plain
    expect([added > 0, wider.half - plain.half, wider.under - plain.under]).toEqual([true, added / 2, added])
  })

  it('with Play: more by half of what Play adds, whatever words the bar has beside it', () => {
    const [plain, plays, both, bothPlays] = [roomOfTheBar(false), roomOfTheBar(false, false, false, true), roomOfTheBar(true, true), roomOfTheBar(true, true, true, true)]
    expect([plays.half - plain.half, plays.under - plain.under, bothPlays.half - both.half]).toEqual([PLAY_WIDE / 2, PLAY_WIDE, PLAY_WIDE / 2])
  })

  it('the bar is named by the words that it has: Layers, Views, both or neither', () => {
    expect([wordsOfTheBar(false, false), wordsOfTheBar(true, false), wordsOfTheBar(false, true), wordsOfTheBar(true, true)]).toEqual(['plain', 'withLayers', 'withViews', 'withBoth'])
  })

  it('on the whole screen the bar has Find, alone where it has neither Layers nor Views: wider than the bar of the small frame, and it takes more room by half of that', () => {
    const [plain, find] = [roomOfTheBar(false), roomOfTheBar(false, false, true)]
    const added = BAR_WIDE.withFind - BAR_WIDE.plain
    expect([wordsOfTheBar(false, false, true), wordsOfTheBar(true, false, true), wordsOfTheBar(false, true, true), added > 0, find.half - plain.half, find.under - plain.under]).toEqual(['withFind', 'withLayers', 'withViews', true, added / 2, added])
  })

  it('with the word Views, and with both words: more than the bar of the whole screen by half of what the words add to it, and the two words add what each adds alone', () => {
    const [find, views, both] = [roomOfTheBar(false, false, true), roomOfTheBar(false, true), roomOfTheBar(true, true)]
    const added = BAR_WIDE.withViews - BAR_WIDE.withFind
    expect([added > 0, views.half - find.half, views.under - find.under, both.half - find.half, BAR_WIDE.withBoth - BAR_WIDE.withLayers]).toEqual([true, added / 2, added, (BAR_WIDE.withBoth - BAR_WIDE.withFind) / 2, added])
  })
})
