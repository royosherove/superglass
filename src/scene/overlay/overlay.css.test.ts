import { describe, expect, it } from 'vitest'
import { declared, rules, sheet } from '../../styles/testing/sheet'

/**
 * The field in which a text is typed takes what it stands on from the editor as a custom property. Such a
 * property can hold any text, so the sheet lays it as a colour alone: the shorthand would take a picture too.
 */
describe('the style sheet of the field in which a text is typed', () => {
  const HANDED = /var\(--so-(backing|tag)\s*[,)]/
  const laid = rules(sheet('scene/overlay/overlay.css')).flatMap((rule) =>
    declared(rule.body)
      .filter(([, value]) => HANDED.test(value))
      .map(([property]) => `${rule.head} { ${property} }`),
  )

  it('lays the backing of a backed field, of the small field and of a tag as a colour and nothing more', () => {
    expect(laid).toEqual(['.so-editor[data-backed] { background-color }', '.so-editor[data-cramped] { background-color }', '.so-editor[data-tag] { background-color }'])
  })
})
