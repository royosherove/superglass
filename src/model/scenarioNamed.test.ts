import { describe, expect, it } from 'vitest'
import { createDocument } from './defaults'
import { BUILT_IN_SCENARIOS, DEFAULT_FACTORY_DOC, scenariosOf } from './factory'
import { scenarioMeant, scenariosListed } from './scenarioNamed'
import type { ArchDocument, Scenario } from './types'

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
        '"scenario" <Tick> is not the id or the name of a scenario of this diagram. Did you mean <Ticket to merged pull request>? ' +
        'Scenarios: <Ticket to merged pull request> (s1), <A night of alarms> (s2), <A night of alarms> (s3), <A working day> (builtin:day).',
    })
    expect(scenarioMeant(all, 'zzz', words)).toEqual({ refused: expect.stringContaining('of this diagram. Scenarios: ') })
    // An id stands bare where it is of the alphabet of a drawing's ids, and else in the words that were handed.
    const odd = [scenario('s 4', 'Odd'), scenario('s5', 'Odd')]
    expect(scenarioMeant(odd, 'zzz', words)).toEqual({ refused: '"scenario" <zzz> is not the id or the name of a scenario of this diagram. Scenarios: <Odd> (<s 4>), <Odd> (s5).' })
    expect(scenarioMeant(odd, 'odd', words)).toEqual({ refused: '"scenario" <odd> is ambiguous: 2 scenarios have that name (<s 4>, s5). Use the id.' })
  })
})

describe('which scenarios a list shows', () => {
  const DAY = BUILT_IN_SCENARIOS[0]
  const drawing = (...own: Scenario[]): ArchDocument => ({ ...createDocument('Test'), factory: { ...DEFAULT_FACTORY_DOC, scenarios: own } })
  const copy = scenario('s1', DAY.name)
  const other = scenario('s2', 'A night of alarms')

  it('is the built-in scenario alone for a drawing with none of its own, whichever is in hand', () => {
    expect(scenariosListed(drawing(), DAY.id)).toEqual([DAY])
    expect(scenariosListed(drawing(), undefined)).toEqual([DAY])
  })

  it('leaves the built-in scenario out while a scenario of the drawing bears its name', () => {
    expect(scenariosListed(drawing(copy, other), copy.id)).toEqual([copy, other])
    expect(scenariosListed(drawing(other, copy), other.id)).toEqual([other, copy])
    expect(scenariosListed(drawing(copy), undefined)).toEqual([copy])
  })

  it('never leaves out the scenario in hand: the built-in one stands after the copy while it is the one in hand', () => {
    expect(scenariosListed(drawing(copy, other), DAY.id)).toEqual([copy, other, DAY])
  })

  it('lists the built-in scenario again once the copy has another name, and once the copy is gone', () => {
    expect(scenariosListed(drawing(scenario('s1', 'Our day'), other), 's1')).toEqual([scenario('s1', 'Our day'), other, DAY])
    expect(scenariosListed(drawing(other), other.id)).toEqual([other, DAY])
  })

  it('reads two names as one whatever their case and their spaces', () => {
    const spelled = scenario('s1', `  ${DAY.name.toUpperCase().replace(/ /g, '   ')} `)
    expect(scenariosListed(drawing(spelled), spelled.id)).toEqual([spelled])
  })

  it('lets a scenario of the drawing that carries the id of the built-in one stand in for it, in hand or not', () => {
    const standIn = scenario(DAY.id, 'Our day')
    expect(scenariosListed(drawing(standIn, other), DAY.id)).toEqual([standIn, other])
    expect(scenariosListed(drawing(standIn, other), other.id)).toEqual([standIn, other])
  })

  it('keeps the order of the scenarios of the drawing and changes nothing of what an id finds', () => {
    const doc = drawing(other, copy)
    const before = [...scenariosOf(doc)]
    expect(scenariosListed(doc, copy.id)).toEqual(before.slice(0, 2))
    expect(scenariosOf(doc)).toEqual(before)
    expect(scenariosOf(doc).at(-1)).toBe(DAY)
  })
})
