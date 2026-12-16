import { describe, expect, it } from 'vitest'
import { blocks, declarations, declared, inside, sheet } from './testing/sheet'

/**
 * The kit's bar with no value shows activity by a stripe that travels its track (src/ui/kit/Layout.tsx, Progress).
 * A page that is busy for seconds still shows it moving: the browser moves a thing by `transform` beside the
 * page's own work, and by nothing else that a sheet can animate here. Held from the text of the kit's sheet; what
 * a page paints is seen in the running app.
 */
const CSS = sheet('styles/kit.css')
const STRIPE = '.k-progress.is-indeterminate .k-progress__fill'

describe('the kit’s sheet for the bar with no value', () => {
  const stripe = declarations(CSS, STRIPE)

  it('moves the stripe by transform alone: its keyframes change no width and no place', () => {
    expect(stripe.get('animation')).toMatch(/^k-progress-slide /)
    const frames = blocks(inside(CSS, '@keyframes k-progress-slide'))
    expect(frames.map(({ head }) => head)).toEqual(['from', 'to'])
    expect(frames.flatMap(({ body }) => declared(body).map(([property]) => property))).toEqual(['transform', 'transform'])
  })

  it('gives the stripe its width at once, where the fill of a bar with a value grows to its width: a width on its way would be held where the page is busy', () => {
    expect(declarations(CSS, '.k-progress__fill').get('transition')).toMatch(/^width /)
    expect([stripe.get('width'), stripe.get('transition')]).toEqual(['26%', 'none'])
  })

  it('stands still and full where less motion is asked for', () => {
    const still = declarations(inside(CSS, '@media (prefers-reduced-motion: reduce)'), STRIPE)
    expect([still.get('width'), still.get('animation')]).toEqual(['100%', 'none !important'])
    // The rule above gives that width at once as well: it sets no transition of its own.
    expect(still.has('transition')).toBe(false)
  })
})
