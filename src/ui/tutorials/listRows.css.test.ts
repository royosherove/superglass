import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * The room between the rows of the list of tutorials, as the sheet says it. With half a step between them
 * eleven rows stand whole in a window 720 px high and the list does not roll; that they do is measured in the
 * running app.
 */
const LIST = declarations(sheet('ui/tutorials/tutorials.css'), '.tutorial-list')

describe('the rows of the list of tutorials', () => {
  it('stand half a step apart, one under the other', () => {
    expect([LIST.get('display'), LIST.get('flex-direction'), LIST.get('gap')]).toEqual(['flex', 'column', 'calc(var(--sp-1) / 2)'])
  })
})
