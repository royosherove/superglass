import { describe, expect, it } from 'vitest'
import { BUILT_IN_SCENARIOS } from './factory'
import { scenarioMeant } from './scenarioNamed'
import type { Scenario } from './types'

/*
 * Which scenario an id or a name means, as a pure rule: it answers the scenario or the sentence that refuses,
 * and never throws. What the sentences say to an agent is held where they are said (the API's tests of
 * `scenarioNamed`, and the text of a described view).
 */

const scenario = (id: string, name: string): Scenario => ({ ...BUILT_IN_SCENARIOS[0], id, name })
const all: readonly Scenario[] = [scenario('s1', 'Ticket to merged pull request'), scenario('s2', 'A night of alarms'), scenario('s3', 'A night of alarms'), ...BUILT_IN_SCENARIOS]

/** The words a refusal is written with, as a caller hands them in: marked, so that a sentence shows it used them. */
const words = { show: (value: unknown) => `<${String(value)}>`, closest: (written: string, candidates: readonly string[]) => candidates.filter((one) => one.startsWith(written.slice(0, 4))) }

describe('which scenario an id or a name means', () => {
  it('is the first when nothing is asked, the one of that id, and the one of that name whatever its case and spaces', () => {
    expect(scenarioMeant(all, undefined, words)).toEqual({ scenario: all[0] })
    expect(scenarioMeant(all, 's2', words)).toEqual({ scenario: all[1] })
    expect(scenarioMeant(all, '  ticket to MERGED pull   request ', words)).toEqual({ scenario: all[0] })
    expect(scenarioMeant(all, 'builtin:one', words)).toEqual({ scenario: BUILT_IN_SCENARIOS[0] })
    expect(scenarioMeant(all, 'One piece of work', words)).toEqual({ scenario: BUILT_IN_SCENARIOS[0] })
  })

  it('refuses in a sentence, written with the words it was handed: a name that several share, and a word that is neither an id nor a name', () => {
    expect(scenarioMeant(all, 'a night of alarms', words)).toEqual({ refused: '"scenario" <a night of alarms> is ambiguous: 2 scenarios have that name (s2, s3). Use the id.' })
    // Written exactly as the first of them is, the name means that one.
    expect(scenarioMeant(all, 'A night of alarms', words)).toEqual({ scenario: all[1] })
    const none = scenarioMeant(all, 'Tick', words)
    expect(none).toEqual({
      refused:
        '"scenario" <Tick> is not the id or the name of a scenario of this diagram. Did you mean "Ticket to merged pull request"? ' +
        'Scenarios: "Ticket to merged pull request" (s1), "A night of alarms" (s2), "A night of alarms" (s3), "A working day" (builtin:day).',
    })
    expect(scenarioMeant(all, 'zzz', words)).toEqual({ refused: expect.stringContaining('of this diagram. Scenarios: ') })
  })
})
