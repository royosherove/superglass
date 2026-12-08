import { describe, expect, it } from 'vitest'
import { CALL_FREES_SHORT, CALL_FREES_SHORTEST } from '../../../../factory/words/callWaits'
import { blocks, declarations, rules, sheet } from '../../../../styles/testing/sheet'
import { BAR_STEPS } from '../../../inspector/barSteps'

/**
 * What the stylesheet says of the button of a call on the bar over a selection, "Frees its place"
 * (`ConnectorQuick.tsx`, whose test holds the two elements these selectors name). What a window paints is
 * measured in the app.
 */

const css = sheet('ui/factory/build/panel/connectors.css')
const STEPPED = ".seltool[data-plain='true']"

describe('the words on the bar’s button of a call that frees its place', () => {
  it('are whole on a bar that is whole: the one word is not drawn there, and no rule hides the whole ones', () => {
    expect([CALL_FREES_SHORT, CALL_FREES_SHORTEST]).toEqual(['Frees its place', 'Frees'])
    expect(declarations(css, '.bc-toggle__brief').get('display')).toBe('none')
    expect(declarations(css, '.bc-toggle__whole').size).toBe(0)
  })

  it('are the one word from the bar’s first step on, which every further step keeps', () => {
    expect(BAR_STEPS[0]).toBe('plain')
    expect(declarations(css, `${STEPPED} .bc-toggle__whole`).get('display')).toBe('none')
    expect(declarations(css, `${STEPPED} .bc-toggle__brief`).get('display')).toBe('inline')
  })

  it('stand then in a button of 64 px, as wide as the one that said "Lets go": the bar stands where it stood', () => {
    const box = declarations(css, `${STEPPED} .bc-toggle`)
    expect(box.get('width')).toBe('64px')
    expect(box.get('flex')).toBe('none')
  })

  it('give way by the bar’s own steps alone: no other rule names the two forms, and none by the window’s width', () => {
    const naming = rules(css).filter((rule) => rule.head.includes('.bc-toggle__'))
    expect(naming.map((rule) => rule.head)).toEqual(['.bc-toggle__brief', `${STEPPED} .bc-toggle__whole`, `${STEPPED} .bc-toggle__brief`])
    expect(blocks(css).filter((block) => block.head.startsWith('@media') && block.body.includes('bc-toggle__'))).toEqual([])
  })
})
