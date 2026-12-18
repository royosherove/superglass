import { describe, expect, it } from 'vitest'
import type { LevelsInside, ThreatCheck, ThreatRow } from './check'
import type { CrossingFlow } from './crossingSaid'
import { LEAST_TRUSTED_ON_TOP } from './crossings'
import { BOUNDARIES_LISTED, INSIDE_LISTED, LEVELS_NAMED, threatCheckLines } from './text'

const row = (level: ThreatRow['level'], name: string, sentence: string): ThreatRow => ({ code: 'crossing-unsaid', name, level, sentence, diagramId: null, flows: [], boundaries: [] })

const LAST = 'Read from the drawing. It says nothing about the system as built.'

const crossing = (sentence: string): CrossingFlow => ({ diagramId: null, flow: 'e1', sentence })

const check = (read: Partial<ThreatCheck['read']>, rows: readonly ThreatRow[] = [], unlisted = 0, crossings: readonly CrossingFlow[] = []): ThreatCheck => ({
  read: { boundaries: ['"Internet"', '"Data centre"'], shapes: 5, flows: 4, crossing: crossings.length, ...read },
  crossings,
  rows,
  unlisted,
})

describe('the list of what a threat model shows, as plain lines', () => {
  it('begins with what was read, then says each row under the heading of its group', () => {
    const rows = [
      row('warning', 'Protection not said', '"Web shop" to "Orders API" crosses "Data centre" and does not say how it travels.'),
      row('warning', 'Not encrypted', '"Web shop" to "Orders API" crosses "Internet" as HTTP, which anyone on the way can read and change.'),
      row('hint', 'Protection not said', '2 flows cross "Data centre" and say what is sent, not how it is kept safe.'),
    ]
    expect(threatCheckLines(check({}, rows))).toEqual([
      'Read from the drawing: 2 trust boundaries, 5 shapes, 4 flows. No flow crosses a boundary.',
      'Read as trust boundaries: "Internet" and "Data centre".',
      'Worth fixing',
      '- Protection not said: "Web shop" to "Orders API" crosses "Data centre" and does not say how it travels.',
      '- Not encrypted: "Web shop" to "Orders API" crosses "Internet" as HTTP, which anyone on the way can read and change.',
      'Ideas',
      '- Protection not said: 2 flows cross "Data centre" and say what is sent, not how it is kept safe.',
      LAST,
    ])
  })

  it('a group with no row has no heading', () => {
    const lines = threatCheckLines(check({}, [row('hint', 'Protection not said', 'A sentence.')]))
    expect(lines.slice(2, -1)).toEqual(['Ideas', '- Protection not said: A sentence.'])
  })

  it('one of each is said as one', () => {
    expect(threatCheckLines(check({ boundaries: ['"Internet"'], shapes: 1, flows: 1 }, [], 0, [crossing('A flow.')]))).toEqual([
      'Read from the drawing: 1 trust boundary, 1 shape, 1 flow. 1 flow crosses a boundary.',
      'Read as trust boundaries: "Internet".',
      'Flows that cross a boundary',
      '- A flow.',
      'Nothing to look at.',
      LAST,
    ])
  })

  it('says that no zone was read as a trust boundary, so that a miss is seen', () => {
    expect(threatCheckLines(check({ boundaries: [] }))).toEqual([
      'Read from the drawing: no trust boundary, 5 shapes, 4 flows. No flow crosses a boundary.',
      'No zone of the drawing was read as a trust boundary.',
      'Nothing to look at.',
      LAST,
    ])
  })

  it('lists the flows that cross under a heading of their own, before what to look at', () => {
    const crossings = [crossing('"Web shop" to "Orders API" says "HTTPS": into "Data centre".'), crossing('"Orders API" to "Bank" says nothing: out of "Data centre".')]
    expect(threatCheckLines(check({}, [row('warning', 'Protection not said', 'A sentence.')], 0, crossings))).toEqual([
      'Read from the drawing: 2 trust boundaries, 5 shapes, 4 flows. 2 flows cross a boundary.',
      'Read as trust boundaries: "Internet" and "Data centre".',
      'Flows that cross a boundary',
      '- "Web shop" to "Orders API" says "HTTPS": into "Data centre".',
      '- "Orders API" to "Bank" says nothing: out of "Data centre".',
      'Worth fixing',
      '- Protection not said: A sentence.',
      LAST,
    ])
  })

  it.each([
    [2, '1 more flow that crosses is not listed.'],
    [21, '20 more flows that cross are not listed.'],
  ])('says how many flows that cross are not listed (%i crossing, one listed)', (count, said) => {
    expect(threatCheckLines(check({ crossing: count }, [], 0, [crossing('A flow.')])).slice(2)).toEqual(['Flows that cross a boundary', '- A flow.', said, 'Nothing to look at.', LAST])
  })

  it(`names ${BOUNDARIES_LISTED} boundaries at the most and counts the rest`, () => {
    const boundaries = Array.from({ length: BOUNDARIES_LISTED + 4 }, (_, at) => `"b${at}"`)
    const [first, second] = threatCheckLines(check({ boundaries }))
    expect(first).toContain(`${BOUNDARIES_LISTED + 4} trust boundaries`)
    expect(second).toBe(`Read as trust boundaries: ${boundaries.slice(0, BOUNDARIES_LISTED).join(', ')} and 4 more.`)
  })

  it.each([
    [1, '1 more row is not listed.'],
    [12, '12 more rows are not listed.'],
  ])('says at the bound how many rows are not listed (%i)', (unlisted, last) => {
    expect(threatCheckLines(check({}, [row('warning', 'Not encrypted', 'A sentence.')], unlisted)).at(-2)).toBe(last)
  })
})

describe('the line of the levels of trust', () => {
  const HEAD = `Levels of trust, from the least trusted ${LEAST_TRUSTED_ON_TOP ? 'down' : 'up'}: `

  it('is the third line, after the trust boundaries and before the flows that cross, where the answer names levels', () => {
    const lines = threatCheckLines(check({ levels: ['"Outside"', '"Bike share cloud"', '"Data tier"'] }, [], 0, [crossing('A flow.')]))
    expect(lines.slice(1, 4)).toEqual(['Read as trust boundaries: "Internet" and "Data centre".', `${HEAD}"Outside", "Bike share cloud" and "Data tier".`, 'Flows that cross a boundary'])
  })

  it(`names ${LEVELS_NAMED} levels at the most and counts the rest, with those that the answer does not name`, () => {
    const levels = Array.from({ length: LEVELS_NAMED + 3 }, (_, at) => `"l${at}"`)
    expect(threatCheckLines(check({ levels }))[2]).toBe(`${HEAD}${levels.slice(0, LEVELS_NAMED).join(', ')} and 3 more.`)
    expect(threatCheckLines(check({ levels, levelsUnlisted: 40 }))[2]).toBe(`${HEAD}${levels.slice(0, LEVELS_NAMED).join(', ')} and 43 more.`)
  })

  /** A diagram inside a shape that shows two levels, and the line that names them. */
  const inside = (diagram: string): LevelsInside => ({ diagramId: diagram, diagram: `"${diagram}"`, levels: ['"Shop"', '"Vault"'] })
  const insideLine = (diagram: string): string => `Levels of trust in the diagram "${diagram}", ${HEAD.split(', ')[1]}"Shop" and "Vault".`

  it('is followed by a line for each diagram inside a shape whose levels the answer names', () => {
    const lines = threatCheckLines(check({ levels: ['"Outside"', '"Data tier"'], levelsInside: [inside('Payments'), inside('Ledger')] }, [], 0, [crossing('A flow.')]))
    expect(lines.slice(2, 6)).toEqual([`${HEAD}"Outside" and "Data tier".`, insideLine('Payments'), insideLine('Ledger'), 'Flows that cross a boundary'])
  })

  it('names the levels of a diagram inside a shape where the main diagram shows none', () => {
    expect(threatCheckLines(check({ levelsInside: [inside('Payments')] }, [], 0, [crossing('A flow.')])).slice(2, 4)).toEqual([insideLine('Payments'), 'Flows that cross a boundary'])
  })

  it(`has a line for ${INSIDE_LISTED} diagrams inside shapes at the most and counts the rest, with those that the answer does not name`, () => {
    const levelsInside = Array.from({ length: INSIDE_LISTED + 1 }, (_, at) => inside(`d${at}`))
    expect(threatCheckLines(check({ levelsInside })).slice(2, -2)).toEqual([...levelsInside.slice(0, INSIDE_LISTED).map(({ diagramId }) => insideLine(diagramId)), '1 more diagram inside a shape shows levels of trust.'])
    expect(threatCheckLines(check({ levelsInside, levelsInsideUnlisted: 40 }))[2 + INSIDE_LISTED]).toBe('41 more diagrams inside a shape show levels of trust.')
  })

  it('is not there where the answer names no level', () => {
    expect(threatCheckLines(check({}, [], 0, [crossing('A flow.')]))[2]).toBe('Flows that cross a boundary')
  })
})
