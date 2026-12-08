import { describe, expect, it } from 'vitest'
import { declarations, inside, layers, sheet } from '../../styles/testing/sheet'

/**
 * The glide of the tutorial's card to its place beside what is ringed, as the sheet says it: the card's left and
 * its top eased over about a quarter of a second, from its first place on, and not at all with less motion asked
 * for. Where the card goes is ./placeByRing.test.ts; that its line stays still is ./cardLine.css.test.ts.
 */
const CSS = sheet('ui/tutorials/tutorials.css')
/** The card once it has been placed for the first time (./usePlace.ts lays the mark). */
const GLIDES = '.tutorial-card[data-glides]'
/** Each thing the card eases, as the sheet writes it: what, and for how many milliseconds. */
const EASED = layers(declarations(CSS, GLIDES).get('transition') ?? '').map((item) => {
  const [what, time = ''] = item.trim().split(/\s+/)
  return { what, ms: time.endsWith('ms') ? Number.parseFloat(time) : Number.parseFloat(time) * 1000 }
})

describe("the glide of the tutorial's card to its place", () => {
  it('eases where the card stands, its left and its top, and nothing else of it', () => {
    expect(EASED.map(({ what }) => what)).toEqual(['left', 'top'])
  })

  it('takes about a quarter of a second: long enough for the eye to follow, short enough not to be waited for', () => {
    for (const { what, ms } of EASED) expect([what, ms >= 200 && ms <= 300]).toEqual([what, true])
  })

  it('begins only once the card has been placed: the card as it is first laid out has no transition', () => {
    expect([declarations(CSS, '.tutorial-card').has('transition'), declarations(CSS, '.tutorial-card[data-placed]').has('transition')]).toEqual([false, false])
  })

  it('is left out with less motion asked for: the card is in its place at once', () => {
    expect(declarations(inside(CSS, '@media (prefers-reduced-motion: reduce)'), GLIDES).get('transition')).toBe('none')
  })

  it('with less motion asked for nothing of the tutorials is eased: the card, what is in it and the ring are where they are laid, in the same frame', () => {
    const LESS_MOTION = inside(CSS, '@media (prefers-reduced-motion: reduce)')

    expect(['.tutorial-card', '.tutorial-card *', '.tutorial-ring'].map((one) => declarations(LESS_MOTION, one).get('transition'))).toEqual(['none', 'none', 'none'])
  })
})
