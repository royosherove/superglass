import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * One frame in the list of "Change shape…" (./turnInto.css): the keys' row, which the rail's sheet frames. The
 * wrap's sheet frames its chosen kind wherever the keys are; this dialog takes that frame from the row that is
 * what the shapes are now unless the keys stand on it, and gives the row a dot, the dot of the line "Now: …".
 * What a page paints of it is looked at in the running app.
 */
const CSS = sheet('ui/turnInto/turnInto.css')

describe('the row that is what the shapes are now, in the list of "Change shape…"', () => {
  it('is framed by the wrap’s sheet wherever the keys are: the frame this dialog takes away', () => {
    expect(declarations(sheet('ui/wrap/wrap.css'), '.wrap-kinds__list .pick.is-armed').get('box-shadow')).toContain('var(--accent)')
  })

  it('has no frame of its own while the one frame, the keys’ or the pointer’s, stands on another row', () => {
    expect(declarations(CSS, '.turn-into .pick.is-armed:not([data-active])').get('box-shadow')).toBe('none')
  })

  it('carries a dot in the accent colour, and the line "Now: …" carries the same', () => {
    expect(declarations(CSS, '.turn-into .pick.is-armed::after').get('background')).toBe('var(--accent)')
    expect(declarations(CSS, '.turn-into__now[data-own-mark]::before').get('background')).toBe('var(--accent)')
  })
})
