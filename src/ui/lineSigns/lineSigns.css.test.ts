import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { outcomeSign } from '../../factory/words/lineSigns'
import { contrast } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import { tintOn } from '../../scene/edges/tint'
import { declarations, rules, sheet } from '../../styles/testing/sheet'
import { colourOf, THEMES } from '../../styles/testing/themes'
import type { Theme } from '../../styles/testing/themes'
import { BAR_STEPS } from '../inspector/barSteps'
import { SignPicture } from './SignPicture'

/**
 * The colour of an outcome's icon on a page, as its sheet and its picture say it together: the tone's own on a
 * dark page, the deepened one on a light page, the page's ink for a plain one; and each reads on every surface a
 * picture stands on, in both themes.
 */
const CSS = sheet('ui/lineSigns/lineSigns.css')
/** The surfaces a picture stands on: a list's row (at rest, under the pointer, chosen), the bar and the legend. */
const SURFACES = ['var(--bg-raised)', 'var(--bg-hover)', 'var(--bg-active)', 'var(--bg-panel)']
/** One outcome of each tone that has a colour of its own, and a name a person typed, which has none. */
const TONED = ['passed', 'changed', 'failed']
const PLAIN = 'escalated'
const THEME_NAMES = Object.keys(THEMES) as Theme[]

/** The colour the sheet draws an outcome's picture in, in a theme: the one of the picture's two colours that the theme's rule names, else the ink the rule falls back to. */
function inkIn(theme: Theme, outcome: string): string {
  const rule = declarations(CSS, theme === 'light' ? "[data-theme='light'] .line-sign" : '.line-sign').get('color') ?? ''
  const [, own, ink] = /^var\((--[\w-]+), (var\(--[\w-]+\))\)$/.exec(rule) ?? []
  const [, brought] = new RegExp(`${own}:(#[0-9a-f]{6})`).exec(renderToStaticMarkup(createElement(SignPicture, { outcome }))) ?? []
  return brought ?? colourOf(theme, ink)
}

describe('the colour of an icon on a page', () => {
  it.each(THEME_NAMES)('in the %s theme a tone is in the colour the one rule gives on each surface of that theme', (theme) => {
    for (const outcome of TONED) {
      for (const surface of SURFACES) expect(inkIn(theme, outcome), `${outcome} on ${surface}`).toBe(tintOn(TONE_COLORS[outcomeSign(outcome).tone], colourOf(theme, surface)))
    }
  })

  it('the tone’s own colour on a dark page, another one on a light page', () => {
    for (const outcome of TONED) {
      expect(inkIn('dark', outcome), outcome).toBe(TONE_COLORS[outcomeSign(outcome).tone])
      expect(inkIn('light', outcome), outcome).not.toBe(inkIn('dark', outcome))
    }
  })

  it.each(THEME_NAMES)('in the %s theme a plain one is in the page’s ink', (theme) => {
    expect(inkIn(theme, PLAIN)).toBe(colourOf(theme, 'var(--text)'))
  })

  it.each(THEME_NAMES)('in the %s theme every icon is 3 to 1 or more against each surface it stands on', (theme) => {
    for (const outcome of [...TONED, PLAIN]) {
      for (const surface of SURFACES) expect(contrast(inkIn(theme, outcome), colourOf(theme, surface)), `${outcome} on ${surface}`).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('on the bar over a selection', () => {
  /** The bar's first step: a bar that has taken it draws no icon on a button, one that has not draws it. */
  const ICON_GONE = `.seltool[data-${BAR_STEPS[0]}='true']`
  const ICON_DRAWN = `.seltool:not([data-${BAR_STEPS[0]}='true']) .bc-chip:has(.line-sign)`
  const BUILD_PANEL = sheet('ui/factory/build/panel/connectors.css')

  it('the icon on a button goes with the first step a bar takes when it is short of room: before any control does', () => {
    expect(declarations(CSS, `${ICON_GONE} .bc-chip .line-sign`).get('display')).toBe('none')
  })

  it('that step takes the icon alone: the bar’s own sheet gives up no word and no control with it', () => {
    expect(rules(sheet('ui/inspector/inspector.css')).filter((rule) => rule.head.includes(`data-${BAR_STEPS[0]}`))).toEqual([])
  })

  it('a button whose icon is drawn says the room the icon takes before its words: the picture and the gap after it', () => {
    const picture = Number(/ width="(\d+)"/.exec(renderToStaticMarkup(createElement(SignPicture, { outcome: 'passed' })))?.[1])
    const gap = Number.parseFloat(declarations(BUILD_PANEL, '.bc-chip__value').get('gap') ?? '')
    expect(declarations(CSS, ICON_DRAWN).get('--bc-chip-picture')).toBe(`${picture + gap}px`)
  })

  it('the button’s cap counts that room beside its words, and no button says it but one whose icon is drawn', () => {
    expect(declarations(BUILD_PANEL, '.bc-chip.k-btn').get('max-width')).toMatch(/^calc\(.+ \+ var\(--bc-chip-picture, 0px\)\)$/)
    expect(rules(CSS).filter((rule) => rule.body.includes('--bc-chip-picture')).map((rule) => rule.head)).toEqual([ICON_DRAWN])
  })
})
