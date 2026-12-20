import { describe, expect, it } from 'vitest'
import { NAME } from '../../name.mjs'
import { stateSaid } from './loaderStates'
import { SENTENCES } from './viewerSentences'

describe('the sentences where a diagram is not shown', () => {
  const states = Object.keys(SENTENCES)

  it('has one sentence for each state that a frame may say for a diagram that it does not show, and no two alike', () => {
    expect(states.sort()).toEqual(['newer', 'no JSON', 'no diagram', 'no graphics', 'too long'])
    expect(states.map(stateSaid)).toEqual(states)
    expect(new Set(Object.values(SENTENCES)).size).toBe(states.length)
  })

  it.each(Object.entries(SENTENCES))('%s: one short sentence that begins with a capital letter and ends with a full stop', (_state, sentence) => {
    expect(sentence).toMatch(/^[A-Z][^.!?]*\.$/)
    expect(sentence.length).toBeLessThanOrEqual(80)
  })

  it('says the name by the table of the name', () => {
    expect(SENTENCES.newer).toContain(NAME.display)
    expect(SENTENCES['no diagram']).toContain(`${NAME.article} ${NAME.display} diagram`)
  })
})
