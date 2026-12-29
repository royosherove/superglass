import { describe, expect, it } from 'vitest'
import { BEAT_MS } from '../../hoverFlow/pace'
import { declarations, inside, rules, sheet } from '../../styles/testing/sheet'

/*
 * What the sheet of the mark on a card's strokes says, held by its text: the time of one crossing, how the
 * motion is stopped, where every rule begins and that it paints in the stroke's own colour. What a page paints
 * of it is seen in the running app.
 */

const css = sheet('ui/neighbours/flow.css')
const STROKE = '.neighbours__stroke[data-way]'
const LESS_MOTION = '@media (prefers-reduced-motion: reduce)'

describe('the mark of the way on a stroke of a card’s map', () => {
  it('one crossing lasts one beat', () => {
    const [, ms] = /\s(\d+)ms\s/.exec(declarations(css, `.neighbours[data-flow='travel'] ${STROKE}`).get('animation') ?? '') ?? []

    expect(Number(ms)).toBe(BEAT_MS)
  })

  it('holds the dot where the moment of a recording has it, in the card of one that is played', () => {
    const held = declarations(css, `.neighbours[data-flow='travel'][data-flow-by='recording'] ${STROKE}`)
    expect([held.get('animation-play-state'), held.get('animation-delay')]).toEqual(['paused', 'calc(-1 * var(--flow-at))'])
  })

  it('stops the motion by its name where the box wears still and where the system asks for less motion', () => {
    expect(declarations(css, `.neighbours[data-flow='still'] ${STROKE}`).get('animation')).toBe('none !important')
    expect(declarations(inside(css, LESS_MOTION), `.neighbours[data-flow] ${STROKE}`).get('animation')).toBe('none !important')
  })

  it('every rule begins at a map’s box that wears data-flow', () => {
    const selectors = rules(css)
      .filter(({ head }) => head !== 'to')
      .flatMap(({ head }) => head.split(',').map((selector) => selector.trim()))

    expect(selectors.length).toBeGreaterThan(0)
    expect(selectors.filter((selector) => !selector.startsWith('.neighbours[data-flow'))).toEqual([])
  })

  it('writes no colour of its own', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|color-mix)\(/i)
    expect([...css.matchAll(/var\((--[\w-]+)\)/g)].map(([, token]) => token).filter((token) => !token.startsWith('--flow-'))).toEqual([])
  })
})
