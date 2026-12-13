// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { CORNER, WORDINGS } from './cornerFit'
import { fitPair, PAIR } from './pairFit'
import { SHORT_WORDS, SWITCH } from './pairFit'

/**
 * The rule, in a DOM without layout: the widths are handed in the way a browser would report them (the sentence
 * gets what the bar has left beside the layer, the counts, the pair and whatever the corner says at that moment). That the browser's
 * own numbers lead to the right bar is measured in the running app (e2e/text-size-fit.spec.ts).
 */

/** What the fake browser lays out: the bar's room for the sentence, the layer, the counts, the pair and the corner together, and what each takes. */
type Layout = { room: number; sentence: number; pair: number; long: number; short?: number; counts?: number; layer?: number }

const LONG = 'Press / for commands and shapes'
const SHORT = '/ commands'
const COUNTS = '51 shapes, 56 connectors'
const LAYER = 'Platform'
const AI_FACTORY = { pair: 60, long: 221, short: 111 }

const cornerOf = (bar: HTMLElement) => bar.querySelector<HTMLElement>(`.${CORNER}`)
const pairOf = (bar: HTMLElement) => bar.querySelector<HTMLElement>(`.${PAIR}`)
const countsOf = (bar: HTMLElement) => bar.querySelector<HTMLElement>('.chrome-status__counts')
const layerOf = (bar: HTMLElement) => bar.querySelector<HTMLElement>('.chrome-status__layer')

/** The status bar as StatusBar renders it: the sentence, then the facts: the layer, the counts, the corner and directly after it the pair. */
function barWith(layout: Layout, { pair = true, corner = true } = {}): HTMLElement {
  const bar = document.createElement('div')
  bar.className = 'chrome-status'
  bar.innerHTML =
    '<p class="chrome-status__hint">Drag from one shape to another.</p><div class="chrome-status__facts">' +
    (layout.layer === undefined ? '' : `<span class="chrome-status__fact chrome-status__layer">${LAYER}</span>`) +
    (layout.counts === undefined ? '' : `<span class="chrome-status__fact chrome-status__counts">${COUNTS}</span>`) +
    (corner ? `<button class="${CORNER}"><span class="${WORDINGS.long}">${LONG}</span>${layout.short === undefined ? '' : `<span class="${WORDINGS.short}">${SHORT}</span>`}</button>` : '') +
    (pair ? `<span class="${PAIR}"><button>A−</button><button>A+</button></span>` : '') +
    '</div>'
  document.body.append(bar)
  lay(bar, layout)
  return bar
}

/** Lays the bar out anew: the sentence gets the room that the layer, the counts, the pair and the corner, as they stand, leave. */
function lay(bar: HTMLElement, layout: Layout): void {
  const cornerTakes = () => {
    const corner = cornerOf(bar)
    if (!corner || corner.hidden) return 0
    return (['long', 'short'] as const).reduce((sum, which) => sum + (corner.querySelector<HTMLElement>(`.${WORDINGS[which]}`)?.hidden === false ? (layout[which] ?? 0) : 0), 0)
  }
  const pairTakes = () => (pairOf(bar)?.hidden === false ? layout.pair : 0)
  const countsTakes = () => (countsOf(bar)?.hidden === false ? (layout.counts ?? 0) : 0)
  const layerTakes = () => (layerOf(bar)?.hidden === false ? (layout.layer ?? 0) : 0)
  bar.querySelector<HTMLElement>('.chrome-status__hint')!.getBoundingClientRect = () => ({ width: Math.max(0, layout.room - layerTakes() - countsTakes() - pairTakes() - cornerTakes()) }) as DOMRect
  Range.prototype.getBoundingClientRect = () => ({ width: layout.sentence }) as DOMRect
}

/** What stands at the bar's right end, in the bar's order: the layer, the counts, the pair, then what the corner says. */
function shown(bar: HTMLElement): string {
  const corner = cornerOf(bar)
  const says = !corner || corner.hidden ? [] : [...corner.querySelectorAll<HTMLElement>('span')].filter((wording) => !wording.hidden).map((wording) => wording.textContent)
  return [...(layerOf(bar)?.hidden === false ? [LAYER] : []), ...(countsOf(bar)?.hidden === false ? [COUNTS] : []), ...(pairOf(bar)?.hidden === false ? ['A− A+'] : []), ...says].join(' | ')
}

const rangeRect = Range.prototype.getBoundingClientRect

afterEach(() => {
  document.body.replaceChildren()
  Range.prototype.getBoundingClientRect = rangeRect
})

describe('fitPair: the sentence first, then the corner, then the pair', () => {
  it('stands beside the corner’s long wording where the sentence is whole beside both', () => {
    const bar = barWith({ room: 800, sentence: 455, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`A− A+ | ${LONG}`)
  })

  it('goes before the corner loses a word: the long wording stays where the sentence is whole beside it alone', () => {
    const bar = barWith({ room: 700, sentence: 455, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(LONG)
  })

  it('is not back beside the short wording, though it would have room there: the corner’s words come first', () => {
    const bar = barWith({ room: 670, sentence: 480, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(SHORT)
  })

  it('is gone with the corner where the sentence is whole beside nothing', () => {
    const bar = barWith({ room: 760, sentence: 700, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe('')
  })

  it('in Basic, whose corner has one wording, stands beside it or goes before it', () => {
    const bar = barWith({ room: 800, sentence: 500, pair: 60, long: 180 })
    fitPair(bar)
    expect(shown(bar)).toBe(`A− A+ | ${LONG}`)
    lay(bar, { room: 800, sentence: 600, pair: 60, long: 180 })
    fitPair(bar)
    expect(shown(bar)).toBe(LONG)
  })

  it('comes back when the sentence is short again', () => {
    const bar = barWith({ room: 700, sentence: 455, ...AI_FACTORY })
    fitPair(bar)
    lay(bar, { room: 700, sentence: 300, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`A− A+ | ${LONG}`)
  })

  it('does not stand on a bar without a corner: nothing there says that the sentence is whole', () => {
    const bar = barWith({ room: 800, sentence: 300, ...AI_FACTORY }, { corner: false })
    fitPair(bar)
    expect(shown(bar)).toBe('')
  })

  it('on a bar without a pair fits the corner alone, by the corner’s own rule', () => {
    const bar = barWith({ room: 700, sentence: 455, ...AI_FACTORY }, { pair: false })
    fitPair(bar)
    expect(shown(bar)).toBe(LONG)
    lay(bar, { room: 670, sentence: 537, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(SHORT)
  })
})

describe('fitPair: the counts go before the pair', () => {
  it('stand with the pair where the sentence is whole beside all three', () => {
    const bar = barWith({ room: 900, sentence: 455, counts: 150, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`${COUNTS} | A− A+ | ${LONG}`)
  })

  it('leave where the pair has no room beside them: a press on “A+” does not take the pair from under the pointer', () => {
    const bar = barWith({ room: 800, sentence: 455, counts: 150, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`A− A+ | ${LONG}`)
  })

  it('are back where the pair goes all the same: the bar is then the one it is without a pair', () => {
    const bar = barWith({ room: 720, sentence: 455, counts: 30, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`${COUNTS} | ${LONG}`)
  })

  it('come back beside the pair when the sentence is short again', () => {
    const bar = barWith({ room: 800, sentence: 455, counts: 150, ...AI_FACTORY })
    fitPair(bar)
    lay(bar, { room: 800, sentence: 300, counts: 150, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`${COUNTS} | A− A+ | ${LONG}`)
  })
})

describe('fitPair: the layer’s fact goes before the pair too, after the counts', () => {
  it('stays where the counts alone make the pair its room', () => {
    const bar = barWith({ room: 900, sentence: 455, counts: 150, layer: 100, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`${LAYER} | A− A+ | ${LONG}`)
  })

  it('leaves where no counts are left to give: with one shape selected a press on “A+” does not take the pair from under the pointer', () => {
    const bar = barWith({ room: 800, sentence: 455, layer: 160, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`A− A+ | ${LONG}`)
  })

  it('leaves after the counts where the pair has no room beside either', () => {
    const bar = barWith({ room: 800, sentence: 455, counts: 150, layer: 160, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`A− A+ | ${LONG}`)
  })

  it('is back with the counts where the pair goes all the same', () => {
    const bar = barWith({ room: 720, sentence: 455, counts: 10, layer: 10, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`${LAYER} | ${COUNTS} | ${LONG}`)
  })

  it('comes back beside the pair when the sentence is short again', () => {
    const bar = barWith({ room: 800, sentence: 455, layer: 160, ...AI_FACTORY })
    fitPair(bar)
    lay(bar, { room: 800, sentence: 300, layer: 160, ...AI_FACTORY })
    fitPair(bar)
    expect(shown(bar)).toBe(`${LAYER} | A− A+ | ${LONG}`)
  })
})

/*
 * The switch between the classic UI and the simple one, on a bar of its own: the sentence, then
 * the layer, the counts, the corner, the switch and directly after it the pair. The standing cases above lay
 * bars without a switch: on those the rule is what it was.
 */
describe('fitPair: the switch between the classic UI and the simple one', () => {
  const SAYS = 'the switch'
  /** `whole`: how much wider the switch is in its whole words than in its short ones. */
  type Widths = { room: number; sentence?: number; counts?: number; layer?: number; whole?: number }
  /** What each part takes: the pair and the corner as in AI factory, the switch a button of 80 px. */
  const TAKES = { ...AI_FACTORY, shell: 80 }
  const hidden = (bar: HTMLElement, part: string) => bar.querySelector<HTMLElement>(`.${part}`)?.hidden !== false
  const switchOf = (bar: HTMLElement) => bar.querySelector<HTMLElement>(`.${SWITCH}`)

  /** Lays the bar out anew: the sentence gets the room that the layer, the counts, the corner as it speaks, the switch and the pair, as they stand, leave. */
  function layWith(bar: HTMLElement, { room, sentence = 455, counts = 150, layer = 100, whole = 0 }: Widths): void {
    const cornerTakes = () => {
      const corner = cornerOf(bar)
      if (!corner || corner.hidden) return 0
      return (['long', 'short'] as const).reduce((sum, which) => sum + (corner.querySelector<HTMLElement>(`.${WORDINGS[which]}`)?.hidden === false ? TAKES[which] : 0), 0)
    }
    const taken = () => (hidden(bar, 'chrome-status__layer') ? 0 : layer) + (hidden(bar, 'chrome-status__counts') ? 0 : counts) + (hidden(bar, SWITCH) ? 0 : TAKES.shell + (switchOf(bar)!.hasAttribute(SHORT_WORDS) ? 0 : whole)) + (hidden(bar, PAIR) ? 0 : TAKES.pair) + cornerTakes()
    bar.querySelector<HTMLElement>('.chrome-status__hint')!.getBoundingClientRect = () => ({ width: Math.max(0, room - taken()) }) as DOMRect
    Range.prototype.getBoundingClientRect = () => ({ width: sentence }) as DOMRect
  }

  function barWithSwitch(widths: Widths, { pair = true } = {}): HTMLElement {
    const bar = document.createElement('div')
    bar.className = 'chrome-status'
    bar.innerHTML =
      '<p class="chrome-status__hint">Drag from one shape to another.</p><div class="chrome-status__facts">' +
      `<span class="chrome-status__fact chrome-status__layer">${LAYER}</span><span class="chrome-status__fact chrome-status__counts">${COUNTS}</span>` +
      `<button class="${CORNER}"><span class="${WORDINGS.long}">${LONG}</span><span class="${WORDINGS.short}">${SHORT}</span></button>` +
      `<button class="${SWITCH}">${SAYS}</button>` +
      (pair ? `<span class="${PAIR}"><button>A−</button><button>A+</button></span>` : '') +
      '</div>'
    document.body.append(bar)
    layWith(bar, widths)
    return bar
  }

  /** What stands at the bar's right end: the layer, the counts, the switch, the pair, then what the corner says. */
  function stands(bar: HTMLElement): string {
    const corner = cornerOf(bar)!
    const says = corner.hidden ? [] : [...corner.querySelectorAll<HTMLElement>('span')].filter((wording) => !wording.hidden).map((wording) => wording.textContent)
    return [...(hidden(bar, 'chrome-status__layer') ? [] : [LAYER]), ...(hidden(bar, 'chrome-status__counts') ? [] : [COUNTS]), ...(switchOf(bar)!.hidden ? [] : [SAYS]), ...(hidden(bar, PAIR) ? [] : ['A− A+']), ...says].join(' | ')
  }
  const fitted = (widths: Widths, bar = barWithSwitch(widths)): string => {
    layWith(bar, widths)
    fitPair(bar)
    return stands(bar)
  }

  // Each case starts in the classic UI.
  afterEach(() => startShell(null))

  describe('in the classic UI', () => {
    it('stands directly before the pair where the sentence is whole beside everything', () => {
      expect(fitted({ room: 1100 })).toBe(`${LAYER} | ${COUNTS} | ${SAYS} | A− A+ | ${LONG}`)
    })

    it('says the change in whole words where everything of the bar stands with them, and in its short words before a fact gives way for the whole ones: the bar is then the one it was when the button said the name alone', () => {
      const all = `${LAYER} | ${COUNTS} | ${SAYS} | A− A+ | ${LONG}`
      const bar = barWithSwitch({ room: 1150, whole: 50 })
      const short = () => switchOf(bar)!.hasAttribute(SHORT_WORDS)
      expect([fitted({ room: 1150, whole: 50 }, bar), short()]).toEqual([all, false])
      expect([fitted({ room: 1100, whole: 50 }, bar), short()]).toEqual([all, true])
      // The facts go as they went, beside the short words.
      expect([fitted({ room: 950, whole: 50 }, bar), short()]).toEqual([`${LAYER} | ${SAYS} | A− A+ | ${LONG}`, true])
      // With room again the whole words are back.
      expect([fitted({ room: 1150, whole: 50 }, bar), short()]).toEqual([all, false])
    })

    it('stays where the counts alone make the bar its room: the counts go first', () => {
      expect(fitted({ room: 950 })).toBe(`${LAYER} | ${SAYS} | A− A+ | ${LONG}`)
    })

    it('goes after the counts, and after it the layer', () => {
      expect(fitted({ room: 860 })).toBe(`${LAYER} | A− A+ | ${LONG}`)
      expect(fitted({ room: 760 })).toBe(`A− A+ | ${LONG}`)
    })

    it('is not back where the pair goes all the same: the bar is then the one it is without a pair and without a switch', () => {
      expect(fitted({ room: 720, counts: 10, layer: 10 })).toBe(`${LAYER} | ${COUNTS} | ${LONG}`)
    })

    it('comes back when the sentence is short again', () => {
      const bar = barWithSwitch({ room: 860 })
      expect(fitted({ room: 860 }, bar)).toBe(`${LAYER} | A− A+ | ${LONG}`)
      expect(fitted({ room: 860, sentence: 200 }, bar)).toBe(`${LAYER} | ${COUNTS} | ${SAYS} | A− A+ | ${LONG}`)
    })

    it('does not stand on a bar without a pair', () => {
      expect(fitted({ room: 1100 }, barWithSwitch({ room: 1100 }, { pair: false }))).toBe(`${LAYER} | ${COUNTS} | ${LONG}`)
    })
  })

  describe('in the simple UI', () => {
    it('is never told its short words by the bar’s rule: the foot line’s forms say them there', () => {
      startShell('lean')
      const bar = barWithSwitch({ room: 700, whole: 50 })
      fitted({ room: 700, whole: 50 }, bar)
      expect(switchOf(bar)!.hasAttribute(SHORT_WORDS)).toBe(false)
    })

    it('never gives way: the counts and the layer go for the pair, the pair goes, the corner loses its words and leaves, and the way back stands', () => {
      startShell('lean')
      expect(fitted({ room: 950 })).toBe(`${LAYER} | ${SAYS} | A− A+ | ${LONG}`)
      // Where the classic UI's bar lost the switch the layer goes instead.
      expect(fitted({ room: 860 })).toBe(`${SAYS} | A− A+ | ${LONG}`)
      // The pair goes all the same: the layer and the counts are back beside the switch.
      expect(fitted({ room: 790, counts: 10, layer: 10 })).toBe(`${LAYER} | ${COUNTS} | ${SAYS} | ${LONG}`)
      expect(fitted({ room: 700, counts: 10, layer: 10 })).toBe(`${LAYER} | ${COUNTS} | ${SAYS} | ${SHORT}`)
      expect(fitted({ room: 600, counts: 10, layer: 10 })).toBe(`${LAYER} | ${COUNTS} | ${SAYS}`)
      expect(fitted({ room: 1100 }, barWithSwitch({ room: 1100 }, { pair: false }))).toBe(`${LAYER} | ${COUNTS} | ${SAYS} | ${LONG}`)
    })

    it('is shown again on a tight bar when the simple UI comes into use and the rule is asked again, and hidden again in the classic UI', () => {
      const bar = barWithSwitch({ room: 860 })
      expect(fitted({ room: 860 }, bar)).toBe(`${LAYER} | A− A+ | ${LONG}`)
      startShell('lean')
      expect(fitted({ room: 860 }, bar)).toBe(`${SAYS} | A− A+ | ${LONG}`)
      startShell('full')
      expect(fitted({ room: 860 }, bar)).toBe(`${LAYER} | A− A+ | ${LONG}`)
    })
  })
})
