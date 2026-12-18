import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * The strip of tabs of the Examples dialog gains a tab with each new kind of example, and a person may set a
 * larger text: where the tabs do not fit one line the strip goes on to a second, so that no tab is cut or out
 * of sight, and the cards scroll under it in a box of their own. These rows hold what the sheets say; what a
 * page paints of it is measured in the running app (e2e/examples-tabs.spec.ts).
 */
const STRIP = sheet('ui/patterns/patterns.css')
const CARDS = sheet('samples/browser/examples.css')

describe('the strip of tabs of the Examples dialog', () => {
  it('goes on to a second row where its tabs do not fit one, each row as high as the kit’s strip', () => {
    const strip = declarations(STRIP, '.pt-tabs > .k-tabs')
    expect([strip.get('flex-wrap'), strip.get('height')]).toEqual(['wrap', 'auto'])
    expect(declarations(STRIP, '.pt-tabs .k-tabs__tab').get('height')).toBe('35px')
  })

  it('keeps four pixels less at each side of a tab’s name than the kit’s strip does, and the underline of the tab in front as wide as the name', () => {
    const side = 'var(--pt-tab-side)'
    expect(declarations(STRIP, '.pt-tabs').get('--pt-tab-side')).toBe('calc(var(--sp-2) - 4px)')
    expect(declarations(STRIP, '.pt-tabs .k-tabs__tab').get('padding')).toBe(`0 ${side}`)
    const underline = declarations(STRIP, ".pt-tabs .k-tabs__tab[aria-selected='true']::after")
    expect([underline.get('left'), underline.get('right')]).toEqual([side, side])
  })

  it('keeps Patterns, its last tab, at the right end of its row', () => {
    expect(declarations(STRIP, '.pt-tabs .k-tabs__tab:last-child').get('margin-left')).toBe('auto')
  })

  it('stands where it stood when another tab comes in front: the dialog hangs from the top of the window’s room', () => {
    expect(declarations(CARDS, '.k-dialog.ex-dialog').get('align-self')).toBe('start')
  })

  it('stays while the cards scroll: the cards of the tab in front scroll in a box of their own, whose rows keep their height', () => {
    const cards = declarations(CARDS, '.ex-cards')
    expect([cards.get('min-height'), cards.get('overflow-y'), cards.get('grid-auto-rows')]).toEqual(['0', 'auto', 'max-content'])
  })
})
