import { describe, expect, it } from 'vitest'
import { SIMULATED } from '../factory/words'
import { withUnreached } from './factoryText'

/** A made-up text of a run: its own lines end with the line that says where it was simulated, and one line follows. */
const OF_A_RUN = `Results of a made-up line\n- 12 done\n\n${SIMULATED} on a made-up day.\nAbout the scenario: nothing.\n`
/** A made-up text with no line that says where it was simulated. */
const BARE = 'A walk past three shapes.\n'

describe('what an answer did not reach, said in its text', () => {
  it('leaves the text as it is where everything was reached', () => {
    for (const reached of [{}, { compared: null, tried: null, checked: null }, { compared: undefined }]) {
      expect(withUnreached(OF_A_RUN, reached)).toBe(OF_A_RUN)
      expect(withUnreached(BARE, reached)).toBe(BARE)
    }
  })

  it('says one reason on a line of its own, before the line that says where the run was simulated', () => {
    expect(withUnreached(OF_A_RUN, { checked: 'This run ended early.' })).toBe(
      `Results of a made-up line\n- 12 done\n\nNot checked: this run ended early.\n\n${SIMULATED} on a made-up day.\nAbout the scenario: nothing.\n`,
    )
  })

  it('says two and three reasons in the order compared, tried, checked, however they are handed in', () => {
    const two = withUnreached(OF_A_RUN, { checked: 'This run ended early.', compared: 'The other run ended early.' })
    expect(two).toContain('\n\nNot compared: the other run ended early.\nNot checked: this run ended early.\n\nSimulated in ')
    const three = withUnreached(OF_A_RUN, { checked: 'This run ended early.', tried: 'No time was left.', compared: 'The other run ended early.' })
    expect(three).toContain('\n\nNot compared: the other run ended early.\nNot tried: no time was left.\nNot checked: this run ended early.\n\nSimulated in ')
  })

  it('lays the reasons at the end of a text that has no such line', () => {
    expect(withUnreached(BARE, { tried: 'No time was left.', compared: 'The other run ended early.' })).toBe(
      'A walk past three shapes.\n\nNot compared: the other run ended early.\nNot tried: no time was left.\n',
    )
  })
})
