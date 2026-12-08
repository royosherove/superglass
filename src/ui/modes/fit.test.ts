// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { COMPACT, CROWDED } from '../chrome/wholeWords'
import { fitModeButtons, ladder, ROOM, withOneMore } from './fit'
import { MODES } from './words'

/*
 * The decision, in a DOM without layout: a small model of the top bar hands in the widths a browser would
 * report for the name and the words beside it, with the marks that are set at that moment. That the browser's
 * own numbers lead to the same bar is held by e2e/top-bar.spec.ts in the running app.
 */

/** Widths of the model, in px: everything of the bar that never changes here, and what can give way. */
const REST = 1000
const SWITCH_WORDS = 105
const BADGE_PICTURE = 24
const LEAST_NAME = 72
/** What the ranked button takes of the bar, by its command and by what stands of it: "Present", the one the top bar has. */
const BUTTON: Record<string, Record<string, number>> = {
  [MODES.present.command]: { word: 95, picture: 36, none: 0 },
}

/** The button that takes only what that one leaves, where a bar is made with it: the distraction-free build's. */
const LAST = MODES.buildOnly.command
/** The button that stands in the bar only where the stage has no room for it, ranked after "Present": "Full screen". */
const SECOND = MODES.fullScreen.command
const WIDTHS: Record<string, Record<string, number>> = { ...BUTTON, [SECOND]: { word: 110, picture: 36, none: 0 }, [LAST]: { word: 130, picture: 36, none: 0 } }

interface Model {
  bar: HTMLElement
  title: HTMLElement
  /** What stands of the ranked button, "Present", as its mark says. */
  rooms(): Array<string | null>
  /** What stands of the last button, the one that takes what is left, as its mark says. */
  last(): string | null
  /** What stands of "Full screen", as its mark says. */
  second(): string | null
  /** How wide the name stands in the bar as it is laid out now. */
  nameWidth(): number
}

interface BarOptions {
  width: number
  name: number
  words: number
  tone?: string
  buttons?: boolean
  /** The name is being typed: its field stands where its button stood. */
  typing?: boolean
  /** The bar's own step has folded its actions to their pictures (chrome.css): no button of the bar shows a word. */
  folded?: boolean
  /** The bar has the button that takes what is left too. */
  last?: boolean
  /** The bar has "Full screen" too: the stage's pair has given way (./stagePair.ts). */
  second?: boolean
}

/** A top bar `width` wide with a name and the words beside it at their natural widths, and "Present". */
function barOf({ width, name, words, tone = 'quiet', buttons = true, typing = false, folded = false, last = false, second = false }: BarOptions): Model {
  const bar = document.createElement('div')
  bar.className = 'chrome-top'
  bar.innerHTML =
    `<div class="chrome-title">${typing ? '<span class="chrome-title__field"><input /></span>' : '<button class="chrome-title__name"><span>A name</span></button>'}` +
    `<button class="chrome-keeping" data-tone="${tone}"><span aria-hidden="true"></span><span>Kept somewhere</span></button></div>` +
    (buttons ? [...Object.keys(BUTTON), ...(second ? [SECOND] : []), ...(last ? [LAST] : [])].map((command) => `<button class="modes-button" data-command="${command}"><span>Its word</span></button>`).join('') : '')
  document.body.append(bar)
  const title = bar.querySelector<HTMLElement>('.chrome-title')!
  const nameInBar = title.querySelector<HTMLElement>('.chrome-title__name, .chrome-title__field')!
  const badge = title.querySelector<HTMLElement>('.chrome-keeping')!
  const taken = () => [...bar.querySelectorAll<HTMLElement>('.modes-button')].reduce((sum, button) => sum + WIDTHS[button.dataset.command!][button.getAttribute(ROOM) ?? 'word'], 0)
  const laidOut = () => {
    const badgeWhole = title.hasAttribute(COMPACT) ? BADGE_PICTURE : words
    if (title.hasAttribute('data-measuring')) return { name, badge: words }
    const room = width - REST - (bar.hasAttribute(CROWDED) ? 0 : SWITCH_WORDS) - taken()
    // A warning's words outrank the name; any other words give way before it does (chrome.css).
    if (tone === 'risk') {
      const nameGets = Math.max(LEAST_NAME, Math.min(name, room - badgeWhole))
      return { name: nameGets, badge: Math.max(BADGE_PICTURE, Math.min(badgeWhole, room - nameGets)) }
    }
    const badgeGets = Math.max(BADGE_PICTURE, Math.min(badgeWhole, room - name))
    return { name: Math.max(LEAST_NAME, Math.min(name, room - badgeGets)), badge: badgeGets }
  }
  nameInBar.getBoundingClientRect = () => ({ width: laidOut().name }) as DOMRect
  badge.getBoundingClientRect = () => ({ width: laidOut().badge }) as DOMRect
  // What does not fit is pushed out of the bar: a name at its least and a picture beside it give way no further.
  const needed = () => REST + (bar.hasAttribute(CROWDED) ? 0 : SWITCH_WORDS) + taken() + laidOut().name + laidOut().badge
  Object.defineProperty(bar, 'clientWidth', { get: () => width })
  Object.defineProperty(bar, 'scrollWidth', { get: () => Math.max(width, needed()) })
  // The name's own words, as `wordsAreCut` asks them: cut when the name gets less than it needs.
  const nameWords = nameInBar.querySelector('span')
  if (nameWords) {
    Object.defineProperty(nameWords, 'scrollWidth', { get: () => name })
    Object.defineProperty(nameWords, 'clientWidth', { get: () => laidOut().name })
  }
  // A button's word, as `wordsAreAway` asks it: on screen unless the bar's own step keeps its actions' words off it.
  for (const word of bar.querySelectorAll<HTMLElement>('.modes-button > span')) word.getClientRects = () => (folded ? [] : [{}]) as unknown as DOMRectList
  return {
    bar,
    title,
    rooms: () => Object.keys(BUTTON).map((command) => bar.querySelector(`[data-command="${command}"]`)?.getAttribute(ROOM) ?? null),
    last: () => bar.querySelector(`[data-command="${LAST}"]`)?.getAttribute(ROOM) ?? null,
    second: () => bar.querySelector(`[data-command="${SECOND}"]`)?.getAttribute(ROOM) ?? null,
    nameWidth: () => laidOut().name,
  }
}

/** The narrowest bar in which a name of 150 and words of 160 stand whole beside the switch's two words. */
const ROOMY = REST + SWITCH_WORDS + 150 + 160

afterEach(() => document.body.replaceChildren())

describe('the ways the buttons can stand in the bar', () => {
  it('go from every word down to nothing: a word less each time, then a picture less, the last button’s first', () => {
    expect(ladder(2)).toEqual([
      ['word', 'word'],
      ['word', 'picture'],
      ['picture', 'picture'],
      ['picture', 'none'],
      ['none', 'none'],
    ])
    expect(ladder(0)).toEqual([[]])
  })

  it('give one button more no more than the least of the others has, and less of it each time down to nothing', () => {
    expect(withOneMore(['word', 'word'])).toEqual([
      ['word', 'word', 'word'],
      ['word', 'word', 'picture'],
      ['word', 'word', 'none'],
    ])
    expect(withOneMore(['word', 'picture'])).toEqual([
      ['word', 'picture', 'picture'],
      ['word', 'picture', 'none'],
    ])
    expect(withOneMore(['picture', 'none'])).toEqual([['picture', 'none', 'none']])
  })
})

describe('the last button, which takes only the room "Present" leaves', () => {
  it('has its word in a bar with room for everything, and its picture where its word has no room', () => {
    const roomy = barOf({ width: ROOMY + 95 + 130, name: 150, words: 160, last: true })
    fitModeButtons(roomy.bar)
    expect([...roomy.rooms(), roomy.last()]).toEqual(['word', 'word'])

    const less = barOf({ width: ROOMY + 95 + 36, name: 150, words: 160, last: true })
    fitModeButtons(less.bar)
    expect([...less.rooms(), less.last()]).toEqual(['word', 'picture'])
  })

  it('is out of the bar before "Present" gives up anything: the word stays where the two do not fit', () => {
    const { bar, rooms, last } = barOf({ width: ROOMY + 95 + 20, name: 150, words: 160, last: true })
    fitModeButtons(bar)
    expect(rooms()).toEqual(['word'])
    expect(last()).toBe('none')
  })

  it('costs "Present" nothing at any width: what stands of it is what stands in a bar without the last button', () => {
    for (const tone of ['quiet', 'risk']) {
      for (let width = REST + 100; width <= ROOMY + 400; width += 7) {
        const without = barOf({ width, name: 150, words: 160, tone })
        fitModeButtons(without.bar)
        const withIt = barOf({ width, name: 150, words: 160, tone, last: true })
        fitModeButtons(withIt.bar)
        expect(withIt.rooms(), `${tone} at ${width}`).toEqual(without.rooms())
        expect(withIt.nameWidth(), `the name, ${tone} at ${width}`).toBe(without.nameWidth())
        // Nor the words beside the name: where the diagram is kept is spelled out wherever it is without the last button.
        expect(withIt.title.hasAttribute(COMPACT), `the words beside the name, ${tone} at ${width}`).toBe(without.title.hasAttribute(COMPACT))
        expect(withIt.bar.hasAttribute(CROWDED), `the switch's words, ${tone} at ${width}`).toBe(without.bar.hasAttribute(CROWDED))
        document.body.replaceChildren()
      }
    }
  })
})

describe('"Full screen", where the top bar has it: ranked after "Present" and before the last button', () => {
  const laid = ({ rooms, second, last }: Model) => [...rooms(), second(), last()]

  it('has its word in a bar with room for everything, then its picture, at the cost of the words beside the name before it leaves, and never at the cost of the name', () => {
    const roomy = barOf({ width: ROOMY + 95 + 110 + 130, name: 150, words: 160, second: true, last: true })
    fitModeButtons(roomy.bar)
    expect(laid(roomy)).toEqual(['word', 'word', 'word'])

    const less = barOf({ width: ROOMY + 95 + 36 + 36, name: 150, words: 160, second: true, last: true })
    fitModeButtons(less.bar)
    expect(laid(less)).toEqual(['word', 'picture', 'picture'])

    // Its picture is worth more than the words beside the name, as every ranked button's is: they are their picture
    // then, and the last button gets nothing for that.
    const tight = barOf({ width: ROOMY + 95 + 20, name: 150, words: 160, second: true, last: true })
    fitModeButtons(tight.bar)
    expect(laid(tight).slice(0, 2)).toEqual(['word', 'picture'])
    expect(tight.title.hasAttribute(COMPACT)).toBe(true)
  })

  it('has its picture whatever the name, as "Present" has its word: the name is cut for it, never under its least, and it leaves only where its picture would push something out of the bar', () => {
    let widthsTheNamePaidAt = 0
    for (let width = REST + 100; width <= ROOMY + 400; width += 7) {
      const without = barOf({ width, name: 150, words: 160 })
      fitModeButtons(without.bar)
      const withIt = barOf({ width, name: 150, words: 160, second: true })
      fitModeButtons(withIt.bar)
      expect(withIt.bar.scrollWidth, `nothing more is pushed out of the bar at ${width}`).toBe(without.bar.scrollWidth)
      expect(withIt.nameWidth(), `the name at ${width}`).toBeGreaterThanOrEqual(LEAST_NAME)
      if (withIt.nameWidth() < without.nameWidth()) widthsTheNamePaidAt += 1
      if (withIt.second() === 'none') {
        withIt.bar.querySelector(`[data-command="${SECOND}"]`)!.setAttribute(ROOM, 'picture')
        expect(withIt.bar.scrollWidth, `its picture has no room at ${width}`).toBeGreaterThan(width)
      }
      document.body.replaceChildren()
    }
    expect(widthsTheNamePaidAt).toBeGreaterThan(0)
  })

  it('never costs a warning its words, nor "Present" its place in the bar: of "Present" it costs the word alone, and only where its own picture stands for it', () => {
    let widthsTheWordPaidAt = 0
    for (const tone of ['quiet', 'risk']) {
      for (let width = REST + 100; width <= ROOMY + 400; width += 7) {
        const without = barOf({ width, name: 150, words: 160, tone })
        fitModeButtons(without.bar)
        const withIt = barOf({ width, name: 150, words: 160, tone, second: true })
        fitModeButtons(withIt.bar)
        const paidItsWord = without.rooms()[0] === 'word' && withIt.rooms()[0] === 'picture'
        if (paidItsWord) {
          widthsTheWordPaidAt += 1
          expect(withIt.second(), `what the word paid for, ${tone} at ${width}`).toBe('picture')
        } else expect(withIt.rooms(), `${tone} at ${width}`).toEqual(without.rooms())
        if (tone === 'risk') expect(withIt.title.querySelector('.chrome-keeping')!.getBoundingClientRect().width, `the warning at ${width}`).toBe(without.title.querySelector('.chrome-keeping')!.getBoundingClientRect().width)
        document.body.replaceChildren()
      }
    }
    expect(widthsTheWordPaidAt).toBeGreaterThan(0)
  })

  it('has its picture before "Present" has its word: beside a warning, whose words never give way, no width leaves "Full screen" out while "Present" spells its word', () => {
    // The name at its least beside the warning and room for the word of "Present" to the pixel: the two pictures fit there too.
    const tight = barOf({ width: REST + LEAST_NAME + 160 + 95, name: 150, words: 160, tone: 'risk', second: true })
    fitModeButtons(tight.bar)
    expect([...tight.rooms(), tight.second()]).toEqual(['picture', 'picture'])
    expect(tight.nameWidth()).toBe(LEAST_NAME + 95 - 36 - 36)
    // Room for the word beside the picture of "Full screen": the word is back.
    const roomier = barOf({ width: REST + LEAST_NAME + 160 + 95 + 36, name: 150, words: 160, tone: 'risk', second: true })
    fitModeButtons(roomier.bar)
    expect([...roomier.rooms(), roomier.second()]).toEqual(['word', 'picture'])
    document.body.replaceChildren()
    for (const tone of ['quiet', 'risk']) {
      for (let width = REST + 100; width <= ROOMY + 400; width += 1) {
        const { bar, rooms, second } = barOf({ width, name: 150, words: 160, tone, second: true })
        fitModeButtons(bar)
        expect(rooms()[0] === 'word' && second() === 'none', `${tone} at ${width}: "Present" ${rooms()[0]}, "Full screen" ${second()}`).toBe(false)
        document.body.replaceChildren()
      }
    }
  })
})

describe('the modes’ buttons, fitted into the top bar', () => {
  it('have their words in a bar with room for everything', () => {
    const { bar, title, rooms } = barOf({ width: ROOMY + 95, name: 150, words: 160 })
    fitModeButtons(bar)
    expect(rooms()).toEqual(['word'])
    expect(bar.hasAttribute(CROWDED)).toBe(false)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('never give up the word of "Present" while the bar shows its actions’ words: with every word of the bar’s own given up it stands', () => {
    // The name whole and 20 px to spare.
    const narrowest = barOf({ width: REST + 150 + BADGE_PICTURE + 95 + 20, name: 150, words: 160 })
    fitModeButtons(narrowest.bar)
    expect(narrowest.rooms()).toEqual(['word'])
    expect(narrowest.nameWidth()).toBe(150)
  })

  it('leave the switch its two words exactly where a bar without the buttons has them: the question is asked without them', () => {
    for (const width of [ROOMY, ROOMY - 1, ROOMY + 40, ROOMY - 200]) {
      const withButtons = barOf({ width, name: 150, words: 160 })
      const without = barOf({ width, name: 150, words: 160, buttons: false })
      fitModeButtons(withButtons.bar)
      fitModeButtons(without.bar)
      expect(withButtons.bar.hasAttribute(CROWDED), `${width}`).toBe(without.bar.hasAttribute(CROWDED))
    }
  })

  it('keep the word of "Present" at the cost of the words beside the name, which then are a picture', () => {
    // Room for the switch's words and the words beside the name, and for no button beside them.
    const { bar, title, rooms, nameWidth } = barOf({ width: ROOMY + 10, name: 150, words: 160 })
    fitModeButtons(bar)
    expect(rooms()).toEqual(['word'])
    expect(title.hasAttribute(COMPACT)).toBe(true)
    expect(bar.hasAttribute(CROWDED)).toBe(false)
    expect(nameWidth()).toBe(150)
  })

  it('give "Present" its word where the switch has given up its own: it does not wait for the switch’s', () => {
    // One px short of the switch's words: the switch gives them up, which leaves 104 px beside the name.
    const { bar, rooms } = barOf({ width: ROOMY - 1, name: 150, words: 160 })
    fitModeButtons(bar)
    expect(bar.hasAttribute(CROWDED)).toBe(true)
    expect(rooms()).toEqual(['word'])
  })

  it('are marked as pictures where the bar’s own step keeps its actions’ words off the screen: no mark says a word that is not shown', () => {
    const { bar, rooms } = barOf({ width: ROOMY + 95, name: 150, words: 160, folded: true })
    fitModeButtons(bar)
    expect(rooms()).toEqual(['picture'])
  })

  it('never cost a warning its words: the name is cut for the word of "Present", then the word is its picture, then the button leaves', () => {
    // Beside the warning the name has 40 px to spare, and gives the word the rest.
    const word = barOf({ width: ROOMY + 40, name: 150, words: 160, tone: 'risk' })
    fitModeButtons(word.bar)
    expect(word.rooms()).toEqual(['word'])
    expect(word.nameWidth()).toBe(150 - (95 - 40))
    expect(word.title.hasAttribute(COMPACT)).toBe(false)
    // The switch is down to its icons, and with the name at its least the word lacks 1 px: its picture.
    const picture = barOf({ width: REST + LEAST_NAME + 160 + 95 - 1, name: 150, words: 160, tone: 'risk' })
    fitModeButtons(picture.bar)
    expect(picture.rooms()).toEqual(['picture'])
    expect(picture.nameWidth()).toBe(LEAST_NAME + 95 - 1 - 36)
    expect(picture.title.hasAttribute(COMPACT)).toBe(false)
    // And where the picture lacks 1 px too, the warning keeps every word and the button is not in the bar.
    const none = barOf({ width: REST + LEAST_NAME + 160 + 36 - 1, name: 150, words: 160, tone: 'risk' })
    fitModeButtons(none.bar)
    expect(none.rooms()).toEqual(['none'])
    expect(none.title.hasAttribute(COMPACT)).toBe(false)
  })

  it('cut the name for "Present", and never under its least: then the word is its picture, and nothing is pushed out of the bar for it', () => {
    const base = REST + 150 + BADGE_PICTURE
    // Room for the word beside a whole name.
    const whole = barOf({ width: base + 95, name: 150, words: 160 })
    fitModeButtons(whole.bar)
    expect(whole.rooms()).toEqual(['word'])
    expect(whole.nameWidth()).toBe(150)
    // 23 px short of the word: it stands all the same, and the name pays what it lacks.
    const cut = barOf({ width: base + 72, name: 150, words: 160 })
    fitModeButtons(cut.bar)
    expect(cut.rooms()).toEqual(['word'])
    expect(cut.nameWidth()).toBe(150 - (95 - 72))
    // The name at its least and the word still 1 px short: its picture, and the name has the rest back.
    const picture = barOf({ width: REST + LEAST_NAME + BADGE_PICTURE + 95 - 1, name: 150, words: 160 })
    fitModeButtons(picture.bar)
    expect(picture.rooms()).toEqual(['picture'])
    expect(picture.nameWidth()).toBe(LEAST_NAME + 95 - 1 - 36)
    // The picture 1 px short as well: nothing is pushed out of the bar for it.
    const none = barOf({ width: REST + LEAST_NAME + BADGE_PICTURE + 36 - 1, name: 150, words: 160 })
    fitModeButtons(none.bar)
    expect(none.rooms()).toEqual(['none'])
  })

  it('give "Present" its picture where the bar’s own step keeps its actions’ words off the screen, at the name’s cost and no more', () => {
    // The name whole, the words beside it a picture already, and 10 px to spare.
    const { bar, title, rooms, nameWidth } = barOf({ width: REST + 150 + BADGE_PICTURE + 10, name: 150, words: 160, folded: true })
    fitModeButtons(bar)
    expect(rooms()).toEqual(['picture'])
    expect(nameWidth()).toBe(150 - (36 - 10))
    expect(title.hasAttribute(COMPACT)).toBe(true)
  })

  it('never squeeze the field the name is typed in: it counts as the name', () => {
    const { bar, rooms, nameWidth } = barOf({ width: REST + 150 + BADGE_PICTURE + 71, name: 150, words: 160, typing: true })
    fitModeButtons(bar)
    expect(rooms()).toEqual(['picture'])
    expect(nameWidth()).toBe(150)
  })

  it('give a name that is cut as the bar stands no button but "Present", and that one only while the name has room to give', () => {
    const roomToGive = barOf({ width: REST + 120 + BADGE_PICTURE, name: 150, words: 160 })
    fitModeButtons(roomToGive.bar)
    expect(roomToGive.rooms()).toEqual(['picture'])
    expect(roomToGive.nameWidth()).toBe(120 - 36)
    const none = barOf({ width: REST + 100 + BADGE_PICTURE, name: 150, words: 160 })
    fitModeButtons(none.bar)
    expect(none.rooms()).toEqual(['none'])
  })

  it('are judged afresh each time: the same bar wider again has its words back', () => {
    const model = barOf({ width: ROOMY + 95, name: 150, words: 160 })
    for (const button of model.bar.querySelectorAll('.modes-button')) button.setAttribute(ROOM, 'none')
    model.title.setAttribute(COMPACT, '')
    fitModeButtons(model.bar)
    expect(model.rooms()).toEqual(['word'])
    expect(model.title.hasAttribute(COMPACT)).toBe(false)
  })

  it('ask a bar without buttons as the chrome asks it, and mark nothing else', () => {
    const { bar, title } = barOf({ width: ROOMY - 1, name: 150, words: 160, buttons: false })
    fitModeButtons(bar)
    expect(bar.hasAttribute(CROWDED)).toBe(true)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })
})
