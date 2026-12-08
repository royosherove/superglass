import { describe, expect, it } from 'vitest'
import { blocks, declarations, declared, rules, sheet } from '../../styles/testing/sheet'

/**
 * What the two bars of the distraction-free build let go of where room is short, as the modes' sheet says it (a
 * test's page lays nothing out: what a window paints is measured in the running app). The status bar's corner
 * says how to leave the mode, beside the hint that teaches the keys while building; the stage's corner holds the
 * 2D and 3D switch and, while work would be lost, the warning that says so.
 */
const CSS = sheet('ui/modes/modes.css')

/** A step of a container: the width it begins at, what its rule finds, and what the rule sets there. */
interface Step {
  width: number
  selector: string
  sets: [property: string, value: string][]
}

/** The steps the sheet writes for one container, each rule of a step by itself. */
function steps(container: string): Step[] {
  const head = new RegExp(String.raw`^@container ${container} \(max-width: (\d+)px\)$`)
  return blocks(CSS).flatMap((block) => {
    const width = head.exec(block.head)?.[1]
    if (width === undefined) return []
    return blocks(block.body).map((rule) => ({ width: Number(width), selector: rule.head.replace(/\s+/g, ' '), sets: declared(rule.body) }))
  })
}

const takesAway = (sets: Step['sets']): boolean => sets.some(([property, value]) => property === 'display' && value === 'none')

describe('what the status bar lets go of in the distraction-free build', () => {
  const STATUS = steps('chrome-status')
  const GOING = STATUS.filter((step) => takesAway(step.sets))
  /** What gives way for the hint, by the class a step's rule ends in. */
  const PARTS = { counts: '.chrome-status__counts', name: '.modes-status__name', layer: ':is(.chrome-status__layer, .chrome-status__focus)' }
  /** The corner marks itself while the page has the whole screen: it has a second button then. */
  const WHOLE_SCREEN = '[data-whole-screen]'

  /** What gives way, the first to go first, with the width of bar it goes under: in a window, or on the whole screen. */
  function order(wholeScreen: boolean): [part: string | undefined, width: number][] {
    return GOING.filter((step) => step.selector.includes(WHOLE_SCREEN) === wholeScreen)
      .toSorted((a, b) => b.width - a.width)
      .map((step) => [Object.entries(PARTS).find(([, ends]) => step.selector.endsWith(ends))?.[0], step.width])
  }

  it('lets the counts go first in a window, then the mode’s name, then the active layer', () => {
    expect(order(false)).toEqual([
      ['counts', 1310],
      ['name', 1200],
      ['layer', 830],
    ])
  })

  it('lets the mode’s name go first on the whole screen, where a second button says how to leave it; then the counts, then the active layer', () => {
    expect(order(true)).toEqual([
      ['name', 1500],
      ['counts', 1420],
      ['layer', 1205],
    ])
  })

  it('makes room sooner on the whole screen than in a window, for each of the three', () => {
    const inAWindow = new Map(order(false))
    for (const [part, width] of order(true)) expect(width).toBeGreaterThan(inAWindow.get(part) ?? Infinity)
  })

  it('never takes a button of the corner off the bar: they say how to leave for as long as the mode lasts', () => {
    expect(GOING.map((step) => step.selector).filter((selector) => !Object.values(PARTS).some((ends) => selector.endsWith(ends)))).toEqual([])
  })

  it('holds the active layer’s name to less room than the bar gives it at other times, from before anything gives way: the steps hold whatever a person called the layer', () => {
    const held = STATUS.filter((step) => !takesAway(step.sets))
    const usual = declarations(sheet('ui/chrome/chrome.css'), '.chrome-status__layer').get('max-width') ?? ''

    expect(held).toEqual([{ width: 1700, selector: '.chrome-status:has(.modes-status) .chrome-status__layer', sets: [['max-width', '120px']] }])
    expect(Number.parseFloat(usual)).toBeGreaterThan(120)
    expect(held[0].width).toBeGreaterThan(Math.max(...GOING.map((step) => step.width)))
  })

  it('changes the bar only while the corner is in it: at any other time, and in Basic, the bar is as its own sheet has it', () => {
    expect(STATUS.map((step) => step.selector).filter((selector) => !selector.includes('.modes-status'))).toEqual([])
  })
})

describe('what the stage’s corner lets go of in the distraction-free build', () => {
  it('lets the switch go on a narrow stage, and only where a warning is in the bar', () => {
    // A row of 584 px is a window of 660 px, and one of 956 px with a side panel beside the stage.
    expect(steps('modes-stage')).toEqual([{ width: 584, selector: '.modes-stage:has(.chrome-keeping) .modes-stage__view', sets: [['display', 'none']] }])
  })

  it('asks the stage for its room, which a side panel makes narrower, and never the window', () => {
    expect(declarations(CSS, '.modes-stage-row.modes-stage-row').get('container')).toBe('modes-stage / inline-size')
    expect(blocks(CSS).filter((block) => block.head.startsWith('@media'))).toEqual([])
  })

  it('never takes the warning off the screen: a sentence that says work will be lost gives way to nothing', () => {
    // What a rule takes away is what its selector ends in; a warning inside `:has()` only says where the rule holds.
    const takenAway = rules(CSS)
      .filter((rule) => takesAway(declared(rule.body)))
      .map((rule) => rule.head.replace(/:has\([^)]*\)/g, ''))

    expect(takenAway.filter((selector) => selector.includes('chrome-keeping'))).toEqual([])
  })
})
