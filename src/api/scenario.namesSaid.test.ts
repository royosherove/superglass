import { describe, expect, it } from 'vitest'
import { checked, costsExtension } from '../extend/view/testing'
import { shows } from '../extend/view/text'
import { createDocument } from '../model/defaults'
import { scenariosOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { factoryReport, runScenario, scenarioNamed } from './factory'
import { applyOps } from './ops'
import { planRoadmap } from './roadmap'

/**
 * A scenario that a drawing does not have is refused in a sentence that names the scenarios it has. Each name
 * comes from the drawing's file and is said as a message says any text: sixty units of it at the most, on one
 * line, with every mark that no person sees written out and a quotation mark of its own written with a
 * backslash. An id stands bare where it is of the alphabet of a drawing's ids. The sentence is the same at every
 * door that answers it: a run, the factory report, the text of a view and the roadmap.
 */

const mark = (...points: number[]): string => String.fromCodePoint(...points)
/** A quotation mark and a backslash, as a name may hold them. */
const QUOTE = mark(0x22)
const BACKSLASH = mark(0x5c)
/** Marks that a file keeps and no person sees: a turn of the direction, a separator of lines, a tag and a mark of no width. */
const UNSEEN = mark(0x202e, 0x2028, 0xe0041, 0x200b)
const UNSEEN_SAID = `${BACKSLASH}u202e${BACKSLASH}u2028${BACKSLASH}udb40${BACKSLASH}udc41${BACKSLASH}u200b`
/** A name with those marks, a quotation mark and a backslash; and the same as a sentence says it. */
const MARKED = `Day${UNSEEN}${QUOTE}${BACKSLASH}end`
const MARKED_SAID = `"Day${UNSEEN_SAID}${BACKSLASH}${QUOTE}${BACKSLASH}${BACKSLASH}end"`
/** A name that reads as the end of one scenario and the start of another. */
const SECOND = `Night${QUOTE} (s9), ${QUOTE}Fake`
const SECOND_SAID = `"Night${BACKSLASH}${QUOTE} (s9), ${BACKSLASH}${QUOTE}Fake"`
const LONG = 'L'.repeat(200)
/** The letters of a mark written out, typed by a person: a backslash, u and four digits. */
const TYPED = `Typed ${BACKSLASH}u202e`
const TYPED_SAID = `"Typed ${BACKSLASH}${BACKSLASH}u202e"`

/** A drawing of two shapes and a line with one scenario for each name (s1, s2 and so on), named as a file may hold it. */
function drawing(...names: string[]): ArchDocument {
  const doc = applyOps(createDocument('Test'), [
    { op: 'addShape', id: 'a', label: 'A' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    ...names.map((_, at) => ({ op: 'setScenario', scenario: `Scenario ${at + 1}`, steps: [{ hop: 'ab', say: 'one' }], whatIfs: [{ name: 'First', changes: [] }] })),
  ]).doc
  const scenarios = doc.factory?.scenarios ?? []
  names.forEach((name, at) => {
    scenarios[at].name = name
  })
  return doc
}

/** The sentence a call is refused with. */
function refused(call: () => unknown): string {
  try {
    call()
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('not refused')
}

const VIEW = checked(costsExtension().content)

/** What each door answers when it is asked for the scenario `asked` of a drawing. */
function doors(doc: ArchDocument, asked: string): Record<string, string> {
  return {
    scenarioNamed: refused(() => scenarioNamed(doc, asked)),
    runScenario: refused(() => runScenario(doc, { scenario: asked })),
    factoryReport: refused(() => factoryReport(doc, { scenario: asked })),
    shows: shows(VIEW, doc, { scenario: asked }).join('\n'),
    planRoadmap: planRoadmap(doc, { scenario: asked }).refused ?? '',
  }
}

/** The mark of more, which stands where a name was cut. */
const MORE = mark(0x2026)
/** One line of printable ASCII, but for the mark of more. */
const ONE_PLAIN_LINE = new RegExp(`^[\\x20-\\x7e${MORE}]+$`)

describe('the scenarios of a drawing in the refusal of a scenario that it does not have', () => {
  const hostile = (): ArchDocument => drawing(MARKED, SECOND, LONG, TYPED, MARKED)

  it('is one sentence at every door: a run, the factory report, the text of a view and the roadmap', () => {
    for (const doc of [drawing('Plain'), hostile()]) {
      const said = doors(doc, 'Nobody')
      expect(new Set(Object.values(said)).size).toBe(1)
      expect(said.scenarioNamed).toContain('is not the id or the name of a scenario of this diagram.')
    }
  })

  it('stands on one line in letters alone, whatever a scenario is named: asked for none, for a near name and for a shared name', () => {
    const doc = hostile()
    for (const asked of ['Nobody', MARKED.slice(0, -1), MARKED.toUpperCase()]) {
      for (const sentence of Object.values(doors(doc, asked))) expect(sentence).toMatch(ONE_PLAIN_LINE)
    }
  })

  it('says each name with its unseen marks written out and its own quotation mark and backslash behind a backslash', () => {
    expect(doors(hostile(), 'Nobody').scenarioNamed).toBe(
      '"scenario" "Nobody" is not the id or the name of a scenario of this diagram. ' +
        `Scenarios: ${MARKED_SAID} (s1), ${SECOND_SAID} (s2), "${'L'.repeat(60)}${MORE}" (s3), ${TYPED_SAID} (s4), ${MARKED_SAID} (s5), "A working day" (builtin:day).`,
    )
  })

  it('says sixty units of a longer name and no more', () => {
    const said = doors(drawing(LONG), 'Nobody').scenarioNamed
    expect(said).toContain(`Scenarios: "${'L'.repeat(60)}${MORE}" (s1), `)
    expect(said).not.toContain('L'.repeat(61))
  })

  it('asks whether a near name was meant, said the same way', () => {
    expect(doors(drawing(MARKED, SECOND), MARKED.slice(0, -1)).runScenario).toContain(` Did you mean ${MARKED_SAID}? Scenarios: ${MARKED_SAID} (s1), `)
  })

  it('names the scenarios of a shared name by their ids', () => {
    const asked = MARKED.toUpperCase()
    expect(doors(hostile(), asked).factoryReport).toBe(`"scenario" "DAY${UNSEEN_SAID}${BACKSLASH}${QUOTE}${BACKSLASH}${BACKSLASH}END" is ambiguous: 2 scenarios have that name (s1, s5). Use the id.`)
  })

  it('says an id in quotation marks where it is not of the alphabet of the ids of a drawing', () => {
    const doc = hostile()
    const scenarios = doc.factory?.scenarios ?? []
    // No file that the app reads holds such an id: it is set by hand.
    scenarios[4].id = `s5${QUOTE}, ${QUOTE}x${mark(0x202e)}`
    const odd = `"s5${BACKSLASH}${QUOTE}, ${BACKSLASH}${QUOTE}x${BACKSLASH}u202e"`
    expect(doors(doc, 'Nobody').shows).toContain(`${MARKED_SAID} (${odd}), "A working day" (builtin:day).`)
    expect(doors(doc, MARKED.toUpperCase()).planRoadmap).toContain(`2 scenarios have that name (s1, ${odd}). Use the id.`)
  })

  it('reads to the letter where the names are honest ones', () => {
    const doc = drawing('Ticket to merged pull request', 'A night of alarms', 'A night of alarms')
    expect(doors(doc, 'Ticket to merged pull reques').scenarioNamed).toBe(
      '"scenario" "Ticket to merged pull reques" is not the id or the name of a scenario of this diagram. Did you mean "Ticket to merged pull request"? ' +
        'Scenarios: "Ticket to merged pull request" (s1), "A night of alarms" (s2), "A night of alarms" (s3), "A working day" (builtin:day).',
    )
    expect(doors(doc, 'a night of alarms').scenarioNamed).toBe('"scenario" "a night of alarms" is ambiguous: 2 scenarios have that name (s2, s3). Use the id.')
  })

  it('names each scenario of every example by its name in quotation marks and its id in brackets', () => {
    expect(SAMPLES.length).toBeGreaterThan(0)
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      if (!doc) throw new Error(`The example "${id}" did not load`)
      const all = scenariosOf(doc)
      // No name of an example is cut or holds a mark that is written out, so each reads as it is written.
      for (const scenario of all) expect(scenario.name, id).toMatch(/^[^"\\]{1,60}$/)
      expect(refused(() => scenarioNamed(doc, 'No such scenario at all')).endsWith(` Scenarios: ${all.map((scenario) => `"${scenario.name}" (${scenario.id})`).join(', ')}.`), id).toBe(true)
    }
  })
})

describe('a what-if in the two refusals of a run that name it', () => {
  /** What a run is refused with when it is asked as drawn, and with trials, together with the first what-if of the drawing. */
  function both(whatIf: string): string[] {
    const doc = drawing('Day')
    const [first] = doc.factory?.scenarios[0].whatIfs ?? []
    first.name = whatIf
    return [refused(() => runScenario(doc, { scenario: 's1', whatIf: first.id, asDrawn: true })), refused(() => runScenario(doc, { scenario: 's1', whatIf: first.id, prove: true }))]
  }

  it('stands on one line in letters alone, and reads back as the name of the drawing', () => {
    // Sixty units at the most, as the reader of a drawing holds the name of a what-if: nothing of it is cut.
    const name = `If${UNSEEN}${QUOTE}${BACKSLASH}u202e`
    expect(name.length).toBeLessThanOrEqual(60)
    const said = both(name)
    expect(said).toHaveLength(2)
    for (const sentence of said) {
      expect(sentence).toMatch(ONE_PLAIN_LINE)
      expect(sentence).toContain(`"whatIf": "If${UNSEEN_SAID}${BACKSLASH}${QUOTE}${BACKSLASH}${BACKSLASH}u202e"`)
      const written = /"whatIf": ("(?:[^"\\]|\\.)*")/.exec(sentence)?.[1] ?? ''
      expect(JSON.parse(written)).toBe(name)
    }
  })

  it('reads to the letter where the name is an honest one', () => {
    expect(both('A second reviewer')).toEqual([
      '"asDrawn" leaves out the scenario\'s changes and every what-if, so a run as drawn has no what-if: send "asDrawn" or "whatIf": "A second reviewer", not both. To see the two side by side, send "whatIf" with "compare": "asDrawn".',
      '"prove" tries the scenario with no what-if (each trial is one change alone, set beside the run with no what-if), so it is not answered together with "whatIf": "A second reviewer". Ask the two one at a time: the trials with no what-if, and the run with that what-if without the trials.',
    ])
  })
})
