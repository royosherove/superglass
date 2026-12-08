import { describe, expect, it } from 'vitest'
import { declared, rules, sheet, sheets } from '../../styles/testing/sheet'

/*
 * Where the diagram is kept, beside its name: which of its states the sheets colour. Held from the text of every
 * sheet of the app; what a window paints is looked at in the running app.
 */

/** A rule styles the keeping's words where it ends in them or in a part of them, not where it only asks whether they are there. */
const stylesKeeping = (selectors: string): boolean => selectors.replace(/:has\([^)]*\)/g, '').includes('.chrome-keeping')

/** A property that says what a thing is painted in. */
const paints = (property: string): boolean => /^(color|fill|stroke|background)$|-color$/.test(property)

/** Every colour a sheet gives the keeping's words or their picture: the rule's selectors, the property and what it is set to. */
const COLOURS = sheets().flatMap((path) =>
  rules(sheet(path))
    .filter(({ head }) => stylesKeeping(head))
    .flatMap(({ head, body }) => declared(body).filter(([property]) => paints(property)).map(([property, value]) => [head.replace(/\s+/g, ' '), property, value])),
)

describe('where the diagram is kept, in the sheets', () => {
  it('takes a colour only where work would be lost: of the rules of the keeping’s words one alone sets a colour beside their own ink and its hover, the tone risk’s, in the danger colour', () => {
    expect(COLOURS).toEqual([
      ['button.chrome-keeping', 'color', 'var(--text-muted)'],
      ['button.chrome-keeping:enabled:hover', 'color', 'var(--text)'],
      ["button.chrome-keeping[data-tone='risk'], button.chrome-keeping[data-tone='risk']:enabled:hover", 'color', 'var(--danger)'],
    ])
  })
})
