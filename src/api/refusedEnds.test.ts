import { describe, expect, it } from 'vitest'
import { endedWith, NONE_CHANGED, NONE_MADE, NONE_REPLACED } from './refusedEnds'
import { showWhole } from './fields'

describe('the end of a refusal', () => {
  it('is said once: a refusal that says it in its own words stays as it is', () => {
    for (const said of ['The list is empty, so nothing was made.', `There is one already. ${NONE_MADE}`]) expect(endedWith(said, NONE_MADE)).toBe(said)
    expect(endedWith('The drawing is that already: nothing is written.', NONE_CHANGED)).toBe('The drawing is that already: nothing is written.')
  })

  it('is said where only a name holds the words, with whatever marks of its own', () => {
    for (const name of ['No diagram was made', 'Nothing was changed', 'The 6" loaf: no diagram was made, nothing was changed', 'a \\" nothing was made nothing was changed']) {
      const said = `A diagram called ${showWhole(name)} is in the workspace already.`
      for (const end of [NONE_MADE, NONE_REPLACED, NONE_CHANGED]) expect(endedWith(said, end), name).toBe(`${said} ${end}`)
    }
  })

  it('is found behind names too', () => {
    const said = 'A diagram called "Bread" is there, and "Cakes" too: nothing was made.'
    expect(endedWith(said, NONE_MADE)).toBe(said)
  })
})
