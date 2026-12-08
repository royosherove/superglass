import { describe, expect, it } from 'vitest'
import { MAX_TABS } from '../../docTabs/tabs'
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
    expect(declarations(own, '.doc-tabs').get('overflow-x')).toBe('auto')
  })

  it('leaves room for every tab at its narrowest and “+” in a window 1,024px wide', () => {
    const px = (selector: string, property: string): number => Number.parseFloat(declarations(own, selector).get(property) ?? '')
    const row = MAX_TABS * px('.doc-tabs__tab', 'min-width') + px('.doc-tabs__new', 'width') + MAX_TABS * px('.doc-tabs', 'gap')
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
})
