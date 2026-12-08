import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inLetters, isUsual, larger, readTextSize, sizesOf, smaller, TEXT_STEPS, USUAL } from './textSizeChoice'
import type { TextSizes } from './textSizeChoice'

/** The steps of the interface text's size and the rules that read them: no page, no browser. */

const NAMES: Array<keyof TextSizes> = ['xs', 'sm', 'md', 'lg', 'xl']

describe('the steps of the interface text size', () => {
  it('are Usual, 115%, 130% and 150%, smallest first, and the first is the usual one', () => {
    expect(TEXT_STEPS.map(({ step, said }) => [step, said])).toEqual([
      ['100', 'Usual'],
      ['115', '115%'],
      ['130', '130%'],
      ['150', '150%'],
    ])
    expect(USUAL).toEqual({ step: '100' })
  })

  it('hold at the usual step the five sizes the sheet of tokens has', () => {
    const sheet = readFileSync('src/styles/tokens.css', 'utf8')
    for (const name of NAMES) {
      expect(sheet.match(new RegExp(`--text-${name}: (\\d+)px;`))?.[1], name).toBe(String(sizesOf('100')[name]))
    }
  })

  it('hold the brief’s table: every size a whole number of px', () => {
    expect(TEXT_STEPS.map(({ sizes }) => NAMES.map((name) => sizes[name]))).toEqual([
      [11, 12, 13, 15, 19],
      [13, 14, 15, 17, 22],
      [14, 16, 17, 20, 25],
      [17, 18, 20, 23, 29],
    ])
  })

  it('make every size larger at each step, and keep the five in their order within a step', () => {
    TEXT_STEPS.forEach(({ sizes }, at) => {
      NAMES.slice(1).forEach((name, before) => expect(sizes[name], name).toBeGreaterThan(sizes[NAMES[before]]))
      if (at > 0) for (const name of NAMES) expect(sizes[name], name).toBeGreaterThan(TEXT_STEPS[at - 1].sizes[name])
    })
  })
})

describe('the choice read from what a browser kept', () => {
  it('is the kept step', () => {
    expect(readTextSize({ step: '130' })).toEqual({ step: '130' })
  })

  it.each([[null], [{}], [{ step: '200' }], [{ step: 130 }], [{ step: '90' }]])('is the usual size from %j', (kept) => {
    expect(readTextSize(kept)).toBe(USUAL)
  })

  it('is usual only at the first step', () => {
    expect(TEXT_STEPS.map(({ step }) => isUsual({ step }))).toEqual([true, false, false, false])
  })
})

describe('one step larger and one step smaller', () => {
  it('are the neighbours in the list', () => {
    expect(larger({ step: '100' })).toEqual({ step: '115' })
    expect(larger({ step: '130' })).toEqual({ step: '150' })
    expect(smaller({ step: '150' })).toEqual({ step: '130' })
    expect(smaller({ step: '115' })).toEqual({ step: '100' })
  })

  it('are nothing where the list ends: none over 150%, none under the usual', () => {
    expect(larger({ step: '150' })).toBeNull()
    expect(smaller({ step: '100' })).toBeNull()
  })
})

describe('a measure of the page that follows the letters', () => {
  it('is itself at the usual size, and grows as the small words do, to a whole pixel upwards', () => {
    expect(inLetters(25, '100')).toBe(25)
    expect(inLetters(24, '150')).toBe(36)
    expect(inLetters(25, '150')).toBe(38)
  })
})
