import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../../styles/testing/sheet'
import { BAR_STEPS } from '../barSteps'

/**
 * What the stylesheet says of "Arrow at both ends" on the bar over selected connectors (`BothEndsButton` of
 * ConnectorTools.tsx, whose test holds the class this selector names).
 */

const css = sheet('ui/inspector/inspector.css')

describe('"Arrow at both ends" on the bar over selected connectors', () => {
  it('gives way on a bar that has taken the step `trimmed`, a step before the one that takes "Edit label"', () => {
    expect(BAR_STEPS.indexOf('trimmed')).toBeLessThan(BAR_STEPS.indexOf('compact'))
    expect(declarations(css, ".seltool[data-trimmed='true'] .seltool__bothends").get('display')).toBe('none')
    expect(declarations(css, ".seltool[data-compact='true'] .seltool__text").get('display')).toBe('none')
  })
})
