import { describe, expect, it } from 'vitest'
import { blocks, declarations, declared, inside, rules, sheet, sheets } from '../../styles/testing/sheet'
import { lettersFor } from './testing/usualSize'

/*
 * What the status bar lets go of as it narrows, held from the text of its sheet (a test's page lays nothing
 * out: what a window paints is measured in the running app). Two rules meet on the bar. The facts go by the
 * bar's width, in steps, and this file holds them. The corner that names the key of the list of commands goes
 * by what the sentence beside it needs, which no width can say: that rule is cornerFit.ts's, held in
 * ./cornerFit.test.ts, and what this file holds of it is that every sheet leaves the corner to it.
 */

const BAR = 'ui/chrome/chrome.css'
const SHEET = sheet(BAR)
const WITH_RUN = '.chrome-status:has(.chrome-status__playhead)'
const CORNER = '.chrome-status__palette'
const GONE = 'display: none'

/** A rule as the sheet writes it: what it finds, on one line, and each thing it sets. */
type Rule = [finds: string, sets: string[]]

const asRule = ({ head, body }: { head: string; body: string }): Rule => [head.replace(/\s+/g, ' '), declared(body).map(([property, value]) => `${property}: ${value}`)]

/** A step as the sheet writes it: the bar's width in px at the usual text size, in the bar's usual letters of 12 px (./testing/usualSize.ts). */
const stepHead = (width: number): string => `@container chrome-status (max-width: ${lettersFor(width, 12)}em)`

/** The rules of the bar's step at a width of bar. */
const step = (width: number): Rule[] => blocks(inside(SHEET, stepHead(width))).map(asRule)

describe('what the status bar lets go of as it narrows', () => {
  it('is the container that its steps ask for: under another name not one of them would hold', () => {
    expect(declarations(SHEET, '.chrome-status').get('container')).toBe('chrome-status / inline-size')
  })

  it('lets the counts go first and the layer after them, as it does in Basic', () => {
    expect(step(920)).toEqual([['.chrome-status__counts', [GONE]]])
    expect(step(720)).toEqual([['.chrome-status__layer, .chrome-status__focus', [GONE]]])
  })

  it('lets the counts go sooner while a run is on the stage, and the layer that much sooner: the bar of a window of 1280 px keeps room for the corner', () => {
    // A window of 1280 px has a bar of 1260 px of its own: narrower than the first of these steps.
    expect(step(1270)).toEqual([[`${WITH_RUN} .chrome-status__counts`, [GONE]]])
    expect(step(870)).toEqual([[`${WITH_RUN} :is(.chrome-status__layer, .chrome-status__focus)`, [GONE]]])
  })

  it('has those four steps and no other', () => {
    expect(
      blocks(SHEET)
        .map(({ head }) => head)
        .filter((head) => head.startsWith('@container chrome-status ')),
    ).toEqual([920, 720, 1270, 870].map(stepHead))
  })

  it('leaves the corner to the measure: no rule of any sheet, in a step or out of one, names it or a wording of it, but the bar’s own three', () => {
    const naming = sheets().flatMap((path) =>
      rules(sheet(path))
        .map(asRule)
        .filter(([finds]) => finds.includes(CORNER))
        .map((rule): [string, Rule] => [path, rule]),
    )
    expect(naming).toEqual([
      [BAR, [`button${CORNER}`, ['color: inherit', 'font-size: inherit']]],
      [BAR, [`button${CORNER}:focus-visible`, ['box-shadow: inset 0 0 0 2px var(--accent)']]],
      [BAR, [`button${CORNER}[hidden]`, [GONE]]],
    ])
  })
})
