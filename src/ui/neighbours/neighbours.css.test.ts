import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/*
 * What the sheet of the small map says, held by its text: the three columns in the card's inner width, the two
 * pictures, the box nothing is drawn under, the tones in the page's tokens. What a page paints of it is
 * measured in the running app.
 */

const css = sheet('ui/neighbours/neighbours.css')
const map = declarations(css, '.neighbours')
const em = (value: string | undefined): number => (value?.endsWith('em') ? Number.parseFloat(value) : Number.NaN)

describe('the three columns of the map', () => {
  it('are a side of 9em, a stroke of 1em, the shape in 5.3em, a stroke and a side', () => {
    expect([map.get('--neighbours-side'), map.get('--neighbours-stroke'), map.get('--neighbours-self')]).toEqual(['9em', '1em', '5.3em'])
    expect(declarations(css, '.neighbours__sides').get('grid-template-columns')).toBe(
      'var(--neighbours-side) var(--neighbours-stroke) var(--neighbours-self) var(--neighbours-stroke) var(--neighbours-side)',
    )
  })

  it('fill the card’s inner width: its width less its padding on both sides', () => {
    const card = declarations(sheet('ui/whatIs/whatIs.css'), '.whatis')
    const inner = em(card.get('--whatis-width')) - 2 * em(card.get('--whatis-pad'))

    expect(2 * em(map.get('--neighbours-side')) + 2 * em(map.get('--neighbours-stroke')) + em(map.get('--neighbours-self'))).toBeCloseTo(inner, 5)
  })
})

describe('the pictures of the map', () => {
  it('are as large in the card’s letters as the pixels they are handed at rest: 16 px a neighbour, 28 px the shape itself', () => {
    const letter = Number.parseFloat(declarations(sheet('styles/tokens.css'), ':root').get('--text-sm') ?? '')

    expect(Math.round(em(map.get('--neighbours-picture')) * letter)).toBe(16)
    expect(Math.round(em(map.get('--neighbours-self-picture')) * letter)).toBe(28)
  })

  it('fill their boxes, so that they grow as the card’s letters do for a room', () => {
    expect(declarations(css, '.neighbours__picture > *')).toEqual(new Map([['width', '100%'], ['height', '100%']]))
    expect(declarations(css, '.neighbours__self-picture > *').get('width')).toBe('100%')
  })
})

describe('the map’s own box', () => {
  it('is never higher than the card may be less what the card holds beside it, and draws nothing past that', () => {
    expect(map.get('max-height')).toBe('calc(var(--whatis-most) - var(--neighbours-beside))')
    expect(map.get('overflow')).toBe('hidden')
  })

  it('writes no number of its own for what the card holds beside it: the count of rows has them, and the component hands them over', () => {
    expect(map.has('--neighbours-beside')).toBe(false)
    expect(css).not.toContain('data-beside')
  })

  it('has no hairline over it where it is the card’s first part: nothing stands above it to be parted from', () => {
    const first = declarations(css, '.neighbours:first-child')

    expect([first.get('margin-top'), first.get('padding-top'), first.get('border-top')]).toEqual(['0', '0', '0'])
    expect(map.get('border-top')).toBe('1px solid var(--line)')
  })

  it('never cuts the one line the map folds to', () => {
    expect(declarations(css, '.neighbours[data-folded]').get('max-height')).toBe('none')
  })

  it('scrolls in the card that is open, where every neighbour is listed', () => {
    const open = declarations(css, '.neighbours[data-open]')

    expect([open.get('max-height'), open.get('overflow-y'), open.get('flex')]).toEqual(['none', 'auto', '0 1 auto'])
  })

  it('keeps the line over each side and the shape itself in sight over the rows that scroll there', () => {
    const head = declarations(css, '.neighbours[data-open] .neighbours__head')
    const self = declarations(css, '.neighbours[data-open] .neighbours__self')

    expect([head.get('position'), self.get('position'), self.get('top')]).toEqual(['sticky', 'sticky', '0'])
    // The rows scroll under the line, which hides them with the plate's colour.
    expect([head.get('z-index'), head.get('background')]).toEqual(['1', 'var(--bg-raised)'])
  })

  it('keeps that line at the box’s very top, in the air over the map: no row shows above it', () => {
    expect(map.get('padding-top')).toBe('var(--neighbours-air-over)')
    expect(declarations(css, '.neighbours[data-open] .neighbours__head').get('top')).toBe('calc(-1 * var(--neighbours-air-over))')
  })

  it('gives the line over a side the whole height of the open map to stay in, and keeps its row of one line', () => {
    const head = declarations(css, '.neighbours[data-open] .neighbours__head')

    // The rows a side has: its line and its tiles, the last of which are what leads there from outside.
    expect([declarations(css, '.neighbours__head').get('grid-row'), declarations(css, '.neighbours__tiles').get('grid-row')]).toEqual(['1', '2'])
    expect([head.get('grid-row'), head.get('align-self')]).toEqual(['1 / span 2', 'start'])
    expect(declarations(css, '.neighbours[data-open] > .neighbours__sides').get('grid-template-rows')).toBe('1lh')
  })

  it('brings a tile into view clear of the line that stays over its side', () => {
    const line = declarations(css, '.neighbours[data-open] > .neighbours__sides').get('grid-template-rows')

    expect(declarations(css, '.neighbours[data-open] .neighbours__tile').get('scroll-margin-top')).toBe(`calc(${line} + 1px)`)
    // What a box keeps free at its top would push down what stays there as well.
    expect(declarations(css, '.neighbours[data-open]').has('scroll-padding-top')).toBe(false)
  })
})

describe('a tile', () => {
  it('keeps its name to two lines and never breaks it inside a word', () => {
    const name = declarations(css, '.neighbours__name')

    expect(name.get('line-clamp')).toBe('2')
    expect([name.get('overflow-wrap'), name.get('word-break')]).toEqual([undefined, undefined])
  })

  it('keeps its small line to one line, cut with an ellipsis', () => {
    const says = declarations(css, '.neighbours__says')

    expect([says.get('white-space'), says.get('text-overflow'), says.get('overflow')]).toEqual(['nowrap', 'ellipsis', 'hidden'])
  })

  it('begins what its line says under the name, and lets a longer line grow under the picture to the tile’s whole width before it is cut', () => {
    const says = declarations(css, '.neighbours__says')
    const small = Number(map.get('--neighbours-small'))

    expect([says.get('grid-column'), says.get('justify-self'), says.get('max-width')]).toEqual(['1 / -1', 'end', '100%'])
    // As wide as the name over it at the least: the tile less its picture and the gap, in the tile's own letters.
    expect(declarations(css, '.neighbours__tile').get('column-gap')).toBe('var(--neighbours-gap)')
    expect(says.get('min-width')).toBe('calc(100% - (var(--neighbours-picture) + var(--neighbours-gap)) / var(--neighbours-small))')
    expect(says.get('font-size')).toBe('calc(var(--neighbours-small) * 1em)')
    expect(small).toBeGreaterThan(0.8)
    expect(small).toBeLessThan(1)
  })

  it('is dashed, with its picture at half strength, where its neighbour is not on the stage', () => {
    expect(declarations(css, '.neighbours__tile[data-not-shown]').get('border')).toBe('1px dashed var(--line-strong)')
    expect(declarations(css, '.neighbours__tile[data-not-shown] > .neighbours__picture').get('opacity')).toBe('0.5')
  })

  it('wears the tone of an outcome in the page’s tokens, and the sheet writes no colour of its own', () => {
    const tone = (name: string) => declarations(css, `.neighbours__says > [data-tone='${name}']`).get('color')

    expect([tone('bad'), tone('warn'), tone('good')]).toEqual(['var(--danger)', 'var(--warn)', 'var(--ok)'])
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })
})

describe('the tile of a shape outside the open diagram', () => {
  it('has a double line on its outer edge, the left one for what comes in and the right one for what goes out: never a dashed edge, which is a neighbour that is not shown', () => {
    expect(declarations(css, ".neighbours__tile[data-outside='in']").get('border-inline-start')).toBe('3px double var(--line-strong)')
    expect(declarations(css, ".neighbours__tile[data-outside='out']").get('border-inline-end')).toBe('3px double var(--line-strong)')
    expect(css).not.toMatch(/data-outside[^{]*\{[^}]*dashed/)
  })

  it('stands under a line of its own that keeps the air the words outside had over them, and adds none of its own', () => {
    const line = declarations(css, '.neighbours__tiles > li.neighbours__sub')

    expect([line.get('margin-top'), line.get('padding-block')]).toEqual([declarations(css, '.neighbours__sides').get('row-gap'), '0'])
  })

  it('is one line of the card’s letters high where it is slim, with its stroke through its middle', () => {
    const row = declarations(css, '.neighbours__tiles > li[data-slim]')
    const slim = declarations(css, '.neighbours__tile[data-slim]')

    expect([row.get('padding-block'), row.get('--neighbours-level')]).toEqual(['0', '0.5lh'])
    expect([slim.get('height'), slim.get('padding-block')]).toEqual(['1lh', '0'])
  })

  it('keeps a slim name to one line, cut with an ellipsis, and its arrow at the name’s size', () => {
    const name = declarations(css, '.neighbours__tile[data-slim] .neighbours__name')
    const arrow = declarations(css, '.neighbours__leaves > svg')

    expect([name.get('white-space'), name.get('text-overflow')]).toEqual(['nowrap', 'ellipsis'])
    expect([arrow.get('width'), arrow.get('height'), arrow.get('flex')]).toEqual(['1em', '1em', 'none'])
  })

  it('is never under the map’s one line while a hand is on it: the line stands over the map’s first line, and in the open card the map keeps its room', () => {
    for (const hand of ['hover', 'focus']) {
      const map = `.neighbours:not([data-open]):has(button[data-outside]:${hand})`
      const line = declarations(css, `${map} > .peek-says > .peek-says__line`)

      expect([declarations(css, map).get('position'), declarations(css, `${map} > .peek-says`).get('position')]).toEqual(['relative', 'static'])
      expect([line.get('top'), line.get('bottom')]).toEqual(['0', 'auto'])
    }
    // In the open card the room is between the last row and the line, which holds the foot: a room under the foot is under the line too.
    const room = declarations(css, '.neighbours[data-open]:has([data-outside]) > .peek-says').get('margin-top')
    expect(em(room)).toBeGreaterThanOrEqual(2)
    expect(declarations(css, '.neighbours[data-open] .neighbours__tile[data-outside]').get('scroll-margin-bottom')).toBe(room)
  })

  it('shows no pointing hand where it is to read in front of a room', () => {
    expect(declarations(css, "button.neighbours__tile[aria-disabled='true']").get('cursor')).toBe('default')
  })
})

describe('the sides, which hang from their first row', () => {
  const level = 'var(--neighbours-level)'

  it('begin at one height: no side is centred on the other', () => {
    expect(declarations(css, '.neighbours__sides').get('align-items')).toBe('start')
  })

  it('run every row’s stroke at one level under the row’s top, the middle of its tile’s picture, whatever the row’s height', () => {
    expect(map.get('--neighbours-level')).toBe('calc(var(--neighbours-row-air) + 1px + var(--neighbours-tile-pad) + var(--neighbours-picture) / 2)')
    expect(declarations(css, '.neighbours__stroke').get('top')).toBe(level)
    expect(declarations(css, '.neighbours__tiles > li').get('padding-block')).toBe('var(--neighbours-row-air)')
    expect(declarations(css, '.neighbours__tile').get('padding')).toBe('var(--neighbours-tile-pad) 0.3em')
    expect(declarations(css, '.neighbours__tile').get('border')).toBe('1px solid transparent')
  })

  it('draw the rule of a side from its first row’s level to its last row’s', () => {
    expect(declarations(css, '.neighbours__tiles > li:first-child::after').get('top')).toBe(level)
    expect(declarations(css, '.neighbours__tiles > li:last-child::after').get('bottom')).toBe(`calc(100% - ${level})`)
  })

  it('stand the middle of the shape’s picture at that level, with no room above it', () => {
    const self = declarations(css, '.neighbours__self')

    expect([self.get('grid-row'), self.get('margin-top')]).toEqual(['2', `calc(${level} - var(--neighbours-self-picture) / 2)`])
  })
})

describe('the shape’s own name in the middle', () => {
  const name = declarations(css, '.neighbours__self-name')

  it('wraps at its spaces in its column, and is as wide as its longest word where that is wider', () => {
    expect([name.get('width'), name.get('min-width')]).toEqual(['min-content', '100%'])
  })

  it('may run under the two strokes beside its column, a stroke’s width on each side, and no further', () => {
    expect(name.get('max-width')).toBe('calc(100% + 2 * var(--neighbours-stroke))')
    expect(name.get('margin-inline')).toBe('calc(-1 * var(--neighbours-stroke))')
  })

  it('breaks a word only where the word is wider than that: a break inside a word does not count for its width', () => {
    expect(name.get('overflow-wrap')).toBe('break-word')
  })

  it('stands over a line of the map that runs through it, with the colour of the card’s plate round its letters', () => {
    const plate = declarations(sheet('ui/whatIs/whatIs.css'), '.whatis').get('background')

    expect(name.get('position')).toBe('relative')
    expect(name.get('text-shadow')).toBe(`1px 0 ${plate}, -1px 0 ${plate}, 0 1px ${plate}, 0 -1px ${plate}`)
  })
})

describe('the keyboard’s ring on a button of the map', () => {
  it('stands inside the button, where the map’s own box does not cut it, in the place of the page’s ring round it', () => {
    for (const button of ['button.neighbours__tile:focus-visible', 'button.neighbours__more:focus-visible', 'button.neighbours__fold:focus-visible']) {
      const ring = declarations(css, button)

      expect([ring.get('outline'), ring.get('outline-offset'), ring.get('box-shadow')]).toEqual(['2px solid var(--accent)', '-2px', 'none'])
    }
  })
})

describe('the keys’ way to a neighbour', () => {
  it('is not drawn on a card that says “More”, which names the same way: it is said once', () => {
    expect(declarations(css, '.whatis:has(.whatis__more) .neighbours__keys').get('display')).toBe('none')
  })

  it('goes by the class the card gives its “More”', () => {
    expect(readFileSync(new URL('../whatIs/WhatIsCard.tsx', import.meta.url), 'utf8')).toContain('className="whatis__more"')
  })
})
