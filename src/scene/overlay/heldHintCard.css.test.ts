import { describe, expect, it } from 'vitest'
import { declared, rules, sheet, sheets } from '../../styles/testing/sheet'

/**
 * The hint of held files and the card that invites to start a factory stand at the same place of an empty drawing:
 * one rule of the sheets makes the card step aside while the hint shows. What that rule says, read from the sheets;
 * whom it names on a stage is held by ./heldHintCard.test.tsx.
 */

/** Every rule of the app's sheets that names both the hint of held files and the Start card, with its sheet. */
const NAMING_BOTH = sheets().flatMap((path) =>
  rules(sheet(path))
    .filter(({ head }) => head.includes('.so-drop') && head.includes('.build-start'))
    .map((rule) => ({ path, ...rule })),
)

describe('the rule that makes the Start card step aside for the hint of held files', () => {
  it('is one rule in all the sheets, beside the hint in the sheet of the overlay', () => {
    expect(NAMING_BOTH.map(({ path }) => path)).toEqual(['scene/overlay/overlay.css'])
  })

  it('draws nothing of the card and lets no press reach it', () => {
    expect(declared(NAMING_BOTH[0].body)).toEqual([
      ['opacity', '0'],
      ['pointer-events', 'none'],
    ])
  })

  it('keeps the box of the card: it says nothing of display or of visibility', () => {
    const properties = declared(NAMING_BOTH[0].body).map(([property]) => property)
    expect(properties).not.toContain('display')
    expect(properties).not.toContain('visibility')
  })
})
