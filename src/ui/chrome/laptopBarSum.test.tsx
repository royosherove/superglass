import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { blocks, declarations, declared, followed, rules, sheet } from '../../styles/testing/sheet'
import { InterfaceSwitch } from '../factory/InterfaceSwitch'
import { usualPx } from './testing/usualSize'

/*
 * THE SUM OF THE CLASSIC TOP BAR IN A WINDOW OF 1,280 PX, the narrowest whose bar shows everything at once: the
 * app's name as a word, the nine menus, "Present" with its word, the interface switch at its pictures, the switch
 * 2D / 3D and the six buttons at the bar's end. Beside them a drawing's name of nineteen letters is whole.
 *
 * The widths of words are known to a browser alone, so they stand here as it lays them (e2e/app-name.spec.ts
 * holds the bar itself). What the sheet and the code say is read from them: the bar's padding and gaps, the gap
 * of the right side in that bar, the width of a part of the interface switch at its picture, and how many parts
 * the switch has. So a part more, or a wider gap, is seen here before a browser is asked.
 */

const SHEET = sheet('ui/chrome/chrome.css')
const TOKENS = declarations(sheet('styles/tokens.css'), ':root')
const RIGHT_SIDE = '.chrome-top__side--right'

/** The px of a length that a sheet writes in px or as a token. */
const length = (written: string | undefined): number => parseFloat(followed(written ?? '', TOKENS))

/** The letter of the bar at the usual text size: the page's own. */
const LETTER = length(declarations(sheet('styles/base.css'), 'body').get('font-size'))

/** The window, in px at the usual text size. */
const WINDOW = 1280

/** What a browser lays, in px at the usual text size, in AI factory, the wider of the two interfaces. */
const LAID = {
  /** The mark, the word of the app's name with its margins, and the nine menus in words. */
  markWordAndMenus: 554,
  /** A drawing's name of nineteen letters in its button, and where it is kept as a picture beside it. */
  nameAndWhereKept: 173,
  /** "Present" with its word. */
  present: 87,
  /** The switch 2D / 3D. */
  dimensions: 118,
  /** The line before the buttons at the bar's end. */
  rule: 1,
  /** The frame round the parts of the interface switch. */
  switchFrame: 2,
}

/** The buttons at the bar's end, each down to its picture in this bar: three actions, the theme, the tutorials and the keys. */
const PICTURES_AT_THE_END = 6

/** The gap between the things of the right side in a bar of `bar` px: the narrowest step that holds there says it, or the side's own rule. */
function rightGapIn(bar: number): number {
  const steps = blocks(SHEET).flatMap(({ head, body }) => {
    const step = usualPx(/^@container chrome-top \(max-width: ([\d.]+)em\)$/.exec(head)?.[1] ?? '', LETTER)
    const gap = rules(body).filter((rule) => rule.head === RIGHT_SIDE).flatMap((rule) => declared(rule.body)).find(([property]) => property === 'gap')?.[1]
    return gap !== undefined && step >= bar ? [{ step, gap }] : []
  })
  const [narrowest] = steps.sort((one, other) => one.step - other.step)
  return length(narrowest?.gap ?? declarations(SHEET, RIGHT_SIDE).get('gap'))
}

/** How many parts the interface switch draws: read from its markup, since a sheet is read where there is no page. */
const partsOfTheSwitch = (): number => renderToStaticMarkup(<InterfaceSwitch />).split('role="radio"').length - 1

describe('the classic top bar in a window of 1,280 px', () => {
  it('has room for a drawing’s name of nineteen letters beside everything it shows: the sum of its parts and gaps is no wider than the bar', () => {
    const bar = WINDOW - 2 * length(declarations(SHEET, '.chrome-top').get('padding')?.split(' ')[1])
    const part = length(declarations(SHEET, ".chrome-top[data-crowded] .factory-interface [role='radio']").get('min-width'))
    const rightSide = [LAID.present, partsOfTheSwitch() * part + LAID.switchFrame, LAID.dimensions, LAID.rule, ...Array.from({ length: PICTURES_AT_THE_END }, () => length('var(--control-h)'))]
    const right = rightSide.reduce((sum, width) => sum + width, 0) + (rightSide.length - 1) * rightGapIn(bar)
    const needed = LAID.markWordAndMenus + LAID.nameAndWhereKept + right + 2 * length(declarations(SHEET, '.chrome-top').get('gap'))
    expect(bar - needed, `the bar of ${bar} px less the ${needed} px of its parts`).toBeGreaterThanOrEqual(0)
  })
})
