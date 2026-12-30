import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * How the strip takes its room: no line of the shell's own sheets is touched. While the strip is in the page
 * the top area has two rows, and the height every other part of the window reads for "where the top ends"
 * grows by the strip's row.
 */

const own = sheet('ui/docTabs/docTabs.css')
const BAR = 44
const ROW = 30

describe('the room of the strip of open diagrams', () => {
  it('is a row of 30px under the top bar’s 44px, only while the strip is in the page', () => {
    // Never where the shell takes the top area off the screen: the row must not bring it back.
    const top = declarations(own, '.app:not(.app--stage-only):not(.app--build-only) .app__top:has(.doc-tabs)')
    expect([top.get('display'), top.get('grid-template-rows')]).toEqual(['grid', `${BAR}px ${ROW}px`])
    expect(declarations(own, '.doc-tabs').get('height')).toBe(`${ROW}px`)
  })

  it('raises the height of the top for every reader of the token, in and out of the app’s shell, by that row, and not where the top area is off the screen', () => {
    expect(declarations(own, ':root:has(.app:not(.app--stage-only):not(.app--build-only) .doc-tabs)').get('--topbar-h')).toBe(`${BAR + ROW}px`)
    expect(declarations(sheet('styles/tokens.css'), ':root').get('--topbar-h')).toBe(`${BAR}px`)
  })
})

describe('a tab of the strip', () => {
  it('is a card and never looks like a view’s tab: no underline in the accent colour', () => {
    const front = declarations(own, '.doc-tabs__tab[data-front]')
    expect(front.get('background')).toBe('var(--bg-panel)')
    expect([...front.values()].join(' ')).not.toContain('--accent')
  })

  it('gives way down to 90px and no further: under that the row rolls', () => {
    expect(declarations(own, '.doc-tabs__tab').get('min-width')).toBe('90px')
    expect(declarations(own, '.doc-tabs__row').get('overflow-x')).toBe('auto')
  })

  it('is as wide as a tab at its narrowest where it is pinned, whatever room the strip has: it takes and gives no room, and no width of its own is declared', () => {
    const pinned = declarations(own, '.doc-tabs__tab[data-pinned]')
    expect(pinned.get('flex')).toBe('0 0 0px')
    expect([pinned.has('width'), pinned.has('min-width'), pinned.has('max-width')]).toEqual([false, false, false])
  })

  it('leaves room for eight tabs at their narrowest and “+” in a window 1,024px wide: with more the row rolls', () => {
    const px = (selector: string, property: string): number => Number.parseFloat(declarations(own, selector).get(property) ?? '')
    const row = 8 * px('.doc-tabs__tab', 'min-width') + px('.doc-tabs__new', 'width') + 7 * px('.doc-tabs__row', 'gap') + px('.doc-tabs', 'gap')
    // The row's own padding is a token of 12px a side.
    expect(row + 2 * 12).toBeLessThanOrEqual(1024)
  })

  it('cuts a name that has no room with “…”', () => {
    const label = declarations(own, '.doc-tabs__label')
    expect([label.get('overflow'), label.get('text-overflow'), label.get('white-space')]).toEqual(['hidden', 'ellipsis', 'nowrap'])
  })

  it('marks changes that are in the page’s memory alone in the warning colour of the top bar’s badge', () => {
    expect(declarations(own, ".doc-tabs__tab .doc-tabs__dot[data-mark='pageOnly']").get('background')).toBe('var(--danger)')
  })

  it('wears the number of flagged changes on a plate that keeps its width, in the two colours of the count on the stage, each declared once for both', () => {
    const plate = declarations(own, '.doc-tabs__flags')
    expect([plate.get('flex'), plate.get('background'), plate.get('color')]).toEqual(['none', 'var(--flag-red)', 'var(--flag-ink)'])
    expect(own).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    const flags = sheet('ui/flags/flags.css')
    const forBoth = (name: string): boolean => declarations(flags, '.doc-tabs__flags').has(name) && declarations(flags, '.flag-count').has(name)
    expect([forBoth('--flag-red'), forBoth('--flag-ink')]).toEqual([true, true])
    expect([flags.split('--flag-red:').length, flags.split('--flag-ink:').length]).toEqual([2, 2])
  })

  it('keeps 20px of the name beside the plate: in a tab with no room for both the plate goes to a second line, which is not shown', () => {
    const name = declarations(own, '.doc-tabs__name:has(.doc-tabs__flags)')
    expect([name.get('flex-wrap'), name.get('overflow')]).toEqual(['wrap', 'hidden'])
    expect(declarations(own, '.doc-tabs__name:has(.doc-tabs__flags) .doc-tabs__label').get('flex')).toBe('1 1 20px')
    // The first line is as tall as the tab, so the name stands where it stands without a plate.
    expect(declarations(own, '.doc-tabs__name:has(.doc-tabs__flags)::before').get('height')).toBe('100%')
  })
})
