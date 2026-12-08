import { describe, expect, it } from 'vitest'
import { lostOn } from './testing/canvases'
import { declarations, followed, inside, layers, sheet } from './testing/sheet'
import { THEMES, colourOf } from './testing/themes'
import type { Theme } from './testing/themes'

/**
 * What floats over the stage (a card, a menu, a toolbar, a tooltip) lies on the canvas, and a person can give the
 * canvas any colour. These tests read the style sheets themselves and hold the edge of a floating thing against a
 * sweep of canvas colours: the least asked of the edge of a thing a person must find is three to one.
 *
 * What is held is the colours the sheets name, against the canvas's own colour. A page can paint them otherwise,
 * which no sheet shows. The soft shadow darkens the canvas beside a thing and lies over the lines of a neighbour
 * 8 px away, and a screen scaled to 110 or 125 per cent smears a line of 1 px over two pixels: measured on a
 * mid-grey canvas of a person's own, each takes the edge under three to one. A lighter line was built for the
 * first and turned down by the owner for the quiet one (the comment at `--line-float` in tokens.css), so
 * nothing here asks for room over three to one.
 */
const KIT = sheet('styles/kit.css')
const TOOLTIP = declarations(KIT, '.k-tooltip')

/** A line round a thing: how far out of the thing's box it reaches, and what it is painted in. */
type Line = { width: number; colour: string }

/** The line a layer of a shadow draws round a thing, when it draws one: a shadow with no offset and no blur. */
function lineOf(layer: string): Line | null {
  const [, width, colour] = /^0 0 0 (\d+)px (.+)$/.exec(layer) ?? []
  return colour === undefined ? null : { width: Number(width), colour }
}

/** The line an outline draws round a thing. An outline that is not there, or is not solid, is a line of no width. */
function outlineOf(outline: string): Line {
  const [, width = '0', colour = ''] = /^(\d+)px solid (.+)$/.exec(outline) ?? []
  return { width: Number(width), colour }
}

/** The lines round a floating thing in a theme, as the theme's shadow lists them: the first is painted on top. */
const edgeOf = (theme: Theme): Line[] =>
  layers(THEMES[theme].get('--shadow-pop') ?? '')
    .map(lineOf)
    .filter((line) => line !== null)

describe('the edge of a floating thing', () => {
  it.each(['--bg-panel', '--bg-raised'])('dark theme, a thing on %s: a line of its edge or its own ground stands out on a canvas of any colour', (ground) => {
    const lines = edgeOf('dark').map((line) => colourOf('dark', line.colour))

    expect(lostOn([...lines, colourOf('dark', `var(${ground})`)])).toEqual([])
  })

  it('dark theme: the lines are painted over the soft shadow, so they keep the colours they are measured in', () => {
    const isLine = layers(THEMES.dark.get('--shadow-pop') ?? '').map((layer) => lineOf(layer) !== null)

    expect(isLine).toEqual(isLine.toSorted((a, b) => Number(b) - Number(a)))
  })

  it('dark theme: every line of the edge is seen, each reaching further out than the lines painted over it', () => {
    const lines = edgeOf('dark')
    const hidden = lines.filter((line, at) => line.width <= Math.max(0, ...lines.slice(0, at).map((over) => over.width)))

    expect(hidden).toEqual([])
  })

  it.each(['dark', 'light'] as const)('%s theme: the shadow of a floating thing takes its line from --line-float', (theme) => {
    expect(edgeOf(theme).map((line) => line.colour)).toContain('var(--line-float)')
  })

  it('light theme: the shadow of a floating thing is what it was before the edge had a name', () => {
    expect(followed('var(--shadow-pop)', THEMES.light)).toBe('0 10px 32px rgba(19, 34, 58, 0.18), 0 0 0 1px rgba(19, 34, 58, 0.08)')
  })
})

/** The line round a tooltip, which is its outline. */
const TOOLTIP_LINE = outlineOf(TOOLTIP.get('outline') ?? '')

describe('the edge of a tooltip', () => {
  it('is a line in its own ink, so it is right in both themes', () => {
    expect(TOOLTIP_LINE.colour).toBe(TOOLTIP.get('color'))
  })

  it('is a line that is seen: 1 px wide or more', () => {
    expect(TOOLTIP_LINE.width).toBeGreaterThanOrEqual(1)
  })

  it('is an outline and not a shadow: a shadow round the tooltip makes the browser smooth its words in grey', () => {
    expect(TOOLTIP.has('box-shadow')).toBe(false)
  })

  it.each(['dark', 'light'] as const)('%s theme: its line or its ground stands out on a canvas of any colour', (theme) => {
    expect(lostOn([colourOf(theme, TOOLTIP_LINE.colour), colourOf(theme, TOOLTIP.get('background') ?? '')])).toEqual([])
  })

  it('under forced colours is one line, the border the kit gives a floating surface there: its outline would be a second', () => {
    const forced = declarations(inside(KIT, '@media (forced-colors: active)'), '.k-tooltip')

    expect(forced.has('border')).toBe(true)
    expect(forced.get('outline')).toBe('none')
  })
})
