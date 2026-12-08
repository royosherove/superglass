import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * What a greyed arrow looks like. The kit greys a button that is disabled for the browser; an arrow is greyed
 * for a person alone (`aria-disabled`), so the pair's own sheet writes that look, and this holds it to the kit's.
 */

const own = sheet('ui/visited/visited.css')
const GREYED = ".visited-arrows .k-iconbtn[aria-disabled='true']"

describe('a lit arrow of the places visited', () => {
  it('wears the full ink, so that lit is told from greyed across a room', () => {
    expect(declarations(own, ".visited-arrows .k-iconbtn:not([aria-disabled='true'])").get('color')).toBe('var(--text)')
  })
})

describe('the pair', () => {
  it('is set off from the scenario beside it by a hairline that takes no room of its own', () => {
    const line = declarations(own, '.visited-arrows--strip::after')
    expect([line.get('position'), line.get('width'), line.get('background')]).toEqual(['absolute', '1px', 'var(--line-strong)'])
  })
})

describe("Basic's pair", () => {
  it('stands at the top left corner of the stage, where the breadcrumb stands in AI factory', () => {
    const corner = declarations(own, '.visited-corner.visited-corner')
    const crumbs = declarations(sheet('ui/chrome/chrome.css'), '.chrome-crumbs.chrome-crumbs')
    expect([corner.get('position'), corner.get('top'), corner.get('left')]).toEqual(['absolute', crumbs.get('top'), 'var(--sp-3)'])
  })

  it('moves the breadcrumb after it by a figure that the breadcrumb reads, and by nothing where no pair stands', () => {
    expect(declarations(own, '.visited-corner ~ .chrome-crumbs').get('--visited-corner')).toBe('76px')
    const crumbs = declarations(sheet('ui/chrome/chrome.css'), '.chrome-crumbs.chrome-crumbs')
    expect(crumbs.get('left')).toBe('calc(var(--sp-3) + var(--visited-corner, 0px))')
    expect(crumbs.get('max-width')).toBe('calc(100% - 2 * var(--sp-3) - var(--cube-reach) - var(--visited-corner, 0px))')
  })
})

describe('a greyed arrow of the places visited', () => {
  it('stands at the opacity of a disabled button of the kit', () => {
    const opacity = declarations(own, GREYED).get('opacity')
    expect(opacity).toBeDefined()
    expect(opacity).toBe(declarations(sheet('styles/kit.css'), '.k-iconbtn:disabled').get('opacity'))
  })

  it.each([':hover', ':active'])('lights up under no pointer and no press (%s)', (state) => {
    const rule = declarations(own, `${GREYED}${state}`)
    expect([rule.get('background'), rule.get('color')]).toEqual(['transparent', 'var(--text-muted)'])
  })
})
