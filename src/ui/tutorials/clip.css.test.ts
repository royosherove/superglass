import { describe, expect, it } from 'vitest'
import { declarations, declared, followed, inside, rules, sheet } from '../../styles/testing/sheet'
import type { Declarations } from '../../styles/testing/sheet'
import { FILM_ROOM } from './placeByRing'

/**
 * A task's clip in the tutorial's card, as its sheet says it: the room it has by the card's own width, what its
 * button is at rest, and the larger look. What a page lays out of it (the card's box, the picture's place) is
 * measured in the running app.
 */
const CSS = sheet('ui/tutorials/clip.css')
const TOKENS = declarations(sheet('styles/tokens.css'), ':root')
const CARD_WITH_A_CLIP = declarations(CSS, '.tutorial-card:has(> .tutorial-clip)')
const BUTTON = '.tutorial-clip__hide'
const SHOWN = declarations(CSS, `.tutorial-clip:hover ${BUTTON}`)
/** While the pointer rests on the picture or on its button, or the keyboard is on the button: one selector, whose own commas are no list of selectors. */
const LARGER_LOOK = '.tutorial-clip:has(.tutorial-clip__picture:hover, .tutorial-clip__hide:hover, .tutorial-clip__hide:focus-visible) .tutorial-clip__film'
/** What a sheet declares under one head, read whole: a head with commas of its own is one selector. */
const underHead = (css: string, head: string): Declarations => new Map(rules(css).filter((rule) => rule.head === head).flatMap((rule) => declared(rule.body)))
const LARGER = underHead(CSS, LARGER_LOOK)

/** A length of the sheet in px: sums, products and brackets of px and plain numbers, with `calc` and `clamp`. */
function px(length: string): number {
  const tokens = length.match(/clamp|calc|[\d.]+|[-+*(),]/g) ?? []
  let at = 0
  const factor = (): number => {
    const token = tokens[at++]
    if (token === 'calc') return factor()
    if (token === 'clamp') {
      at++
      const [least, wanted, most] = [sum(), (at++, sum()), (at++, sum())]
      at++
      return Math.min(Math.max(wanted, least), most)
    }
    if (token === '(') {
      const inner = sum()
      at++
      return inner
    }
    return Number(token)
  }
  const product = (): number => {
    let value = factor()
    while (tokens[at] === '*') value *= (at++, factor())
    return value
  }
  function sum(): number {
    let value = product()
    while (tokens[at] === '+' || tokens[at] === '-') value += tokens[at++] === '+' ? product() : -product()
    return value
  }
  return sum()
}

/** What a declaration of the card with a clip comes to, in px, with every token followed. */
const ofTheCard = (value: string): string => followed(followed(value, CARD_WITH_A_CLIP), TOKENS)

/** The card's sides, which are not part of what `100%` is in its columns: its padding and its border on both sides. */
const CARD = declarations(sheet('ui/tutorials/tutorials.css'), '.tutorial-card')
const sides = 2 * px(followed(CARD.get('padding')?.split(' ').at(-1) ?? '', TOKENS)) + 2 * px(CARD.get('border')?.split(' ')[0] ?? '')

/** The width of the clip's column in a card that is `width` px wide. */
function roomAt(width: number): number {
  const column = (CARD_WITH_A_CLIP.get('grid-template-columns') ?? '').replace('minmax(0, 1fr) ', '')
  return px(ofTheCard(column).replaceAll('100%', `${width - sides}px`))
}

describe("the clip's room in the tutorial's card", () => {
  it('is nothing in a card under 480 px wide, so that such a card is the card without a clip', () => {
    for (const width of [240, 360, 479]) expect(roomAt(width), `${width} px`).toBe(0)
  })

  it('is the picture and its gap to the words, whole, from 480 px on', () => {
    const whole = px(ofTheCard('var(--clip-room)'))
    expect(whole).toBe(px(ofTheCard('var(--clip-w)')) + px(followed('var(--sp-3)', TOKENS)))
    for (const width of [480, 481, 520]) expect(roomAt(width), `${width} px`).toBe(whole)
  })

  it('counts the card’s own padding and border into its width, as the card’s sheet has them', () => {
    expect(sides).toBe(px(ofTheCard('2 * var(--sp-3) + 2px')))
  })

  it('does not display the clip’s group in a column of no width: no picture, no line, no button, and nothing told', () => {
    expect(declarations(inside(CSS, '@container (width < 1px)'), '.tutorial-clip__group').get('display')).toBe('none')
    expect(declarations(CSS, '.tutorial-card > .tutorial-clip').get('container-type')).toBe('inline-size')
  })

  it('has its room from the width at which a card with a film in it is placed as wide', () => {
    expect([roomAt(FILM_ROOM - 1), roomAt(FILM_ROOM)]).toEqual([0, px(ofTheCard('var(--clip-room)'))])
  })
})

describe('the film in a card with no room for the clip', () => {
  const NO_ROOM = inside(CSS, '@container (width < 1px)')
  /** While the pointer rests on the card above its buttons or on the film, or the keyboard is in the card. */
  const ASKED = '.tutorial-card:is(:hover:not(:has(> .tutorial-card__foot:hover)), :focus-within) .tutorial-clip__group'

  it('is shown while it is asked for, at the size of the larger look, and takes no room', () => {
    const asked = underHead(NO_ROOM, ASKED)

    expect([asked.get('display'), asked.get('position')]).toEqual(['grid', 'absolute'])
    expect(asked.get('width')).toBe(LARGER.get('width'))
    expect(declarations(NO_ROOM, '.tutorial-clip__group > .tutorial-clip__picture').get('width')).toBe('100%')
  })

  it('is seen once it is told where it opens, after the pointer has rested a moment', () => {
    const opened = underHead(NO_ROOM, `${ASKED}[data-opens]`)

    expect([underHead(NO_ROOM, ASKED).get('opacity'), opened.get('opacity')]).toEqual(['0', '1'])
    expect(opened.get('transition')).toMatch(/^opacity .* \d+ms$/)
  })
})

describe('the button “Hide the clips”', () => {
  it('is not shown at rest, and takes no press while it is not shown', () => {
    const atRest = declarations(CSS, BUTTON)
    expect(atRest.get('opacity')).toBe('0')
    expect(atRest.get('pointer-events')).toBe('none')
  })

  it('is shown and pressed while the pointer is over the clip or the keyboard is in the card', () => {
    expect(SHOWN).toEqual(declarations(CSS, `.tutorial-card:focus-within ${BUTTON}`))
    expect([SHOWN.get('opacity'), SHOWN.get('pointer-events')]).toEqual(['1', 'auto'])
  })

  it('is always shown where nothing hovers: a finger could not find it', () => {
    const forAFinger = declarations(inside(CSS, '@media (hover: none)'), BUTTON)
    expect([forAFinger.get('opacity'), forAFinger.get('pointer-events')]).toEqual(['1', 'auto'])
  })
})

describe('the larger look', () => {
  it('is the film at twice the picture’s width, in the picture’s own shape', () => {
    expect(px(ofTheCard(LARGER.get('width') ?? ''))).toBe(2 * px(ofTheCard('var(--clip-w)')))
    expect(LARGER.get('aspect-ratio')).toBe(declarations(CSS, '.tutorial-clip__picture').get('aspect-ratio'))
  })

  it('takes no room, so the card’s box does not change', () => {
    expect(LARGER.get('position')).toBe('absolute')
  })

  it('takes no press and no hover of its own: it ends when the pointer leaves the picture’s box', () => {
    expect(declarations(CSS, '.tutorial-clip__film').get('pointer-events')).toBe('none')
  })
})
