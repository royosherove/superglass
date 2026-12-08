import { describe, expect, it } from 'vitest'
import { blocks, declarations, rules, sheet } from '../../../styles/testing/sheet'
import { BAR_STEPS } from '../barSteps'

/**
 * What the stylesheet says of "Reverse" on the bar over a selection (`ReverseButton` of ConnectorTools.tsx, whose
 * test holds the class and the element these selectors name). What a window paints is measured in the app.
 */

const css = sheet('ui/inspector/inspector.css')
const WORD = '.seltool__reverse .k-btn__label'

describe('the word of "Reverse" on the bar over a selection', () => {
  it('gives way on a bar that has taken the step `trimmed`, which every further step keeps', () => {
    expect(BAR_STEPS).toContain('trimmed')
    expect(declarations(css, `.seltool[data-trimmed='true'] ${WORD}`).get('display')).toBe('none')
  })

  it('gives way by the bar’s own room alone: no other rule names it, and none by the window’s width', () => {
    const naming = rules(css).filter((rule) => rule.head.includes(WORD))
    expect(naming.map((rule) => rule.head)).toEqual([`.seltool[data-trimmed='true'] ${WORD}`])
    const byWindow = blocks(css).filter((block) => block.head.startsWith('@media') && block.body.includes('seltool__reverse'))
    expect(byWindow).toEqual([])
  })

  it('leaves a button as wide as the bar’s other buttons, its arrows in the middle', () => {
    const box = declarations(css, '.seltool .seltool__reverse')
    expect(box.get('min-width')).toBe('var(--control-h)')
    // A border of 1 px each side, and the picture of 16 px drawn 2 px left of its place: 1 + 7 - 2 + 16 + 5 + 1 is 28.
    expect(box.get('padding')).toBe('0 5px 0 7px')
  })
})
