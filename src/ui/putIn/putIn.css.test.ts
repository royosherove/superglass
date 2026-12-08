import { describe, expect, it } from 'vitest'
import { blocks, declarations, rules, sheet } from '../../styles/testing/sheet'
import { BAR_STEPS } from '../inspector/barSteps'

/**
 * What the stylesheet says of "Put in…" on the bar over ONE shape (`PutInButton.tsx`, whose test, doors.test.tsx,
 * holds the class these selectors name and which bar's button carries it). Where a bar then stands is measured
 * in the app.
 */

const css = sheet('ui/putIn/putIn.css')
const GIVES_WAY = '.put-in-gives-way'
const STEPPED = ".seltool[data-plain='true']"

describe('"Put in…" on the bar over one shape', () => {
  it('is drawn on a bar that is whole: no rule hides it there', () => {
    expect(declarations(css, GIVES_WAY).size).toBe(0)
  })

  it('is not drawn from the bar’s first step on, which every further step keeps', () => {
    expect(BAR_STEPS[0]).toBe('plain')
    expect(declarations(css, `${STEPPED} ${GIVES_WAY}`).get('display')).toBe('none')
  })

  it('gives way by the bar’s own steps alone: no other rule names it, and none by the window’s width', () => {
    expect(rules(css).map((rule) => rule.head)).toEqual([`${STEPPED} ${GIVES_WAY}`])
    expect(blocks(css).filter((block) => block.head.startsWith('@media'))).toEqual([])
  })
})
