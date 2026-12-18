import { describe, expect, it } from 'vitest'
import { NOT_READ } from './bound'
import type { ThreatCheck, ThreatRow } from './check'
import type { CrossingFlow } from './crossingSaid'
import { INSIDE_LISTED, threatCheckLines } from './text'
import { THREAT_PARTS, threatModelCut } from './told'
import type { ThreatModelTold } from './told'

const rowsOf = (count: number): ThreatRow[] =>
  Array.from({ length: count }, (_, at): ThreatRow => ({ code: 'crossing-unsaid', name: 'Protection not said', level: at < 2 ? 'warning' : 'hint', sentence: `Row ${at + 1}.`, diagramId: null, flows: [], boundaries: [] }))

const crossingsOf = (count: number): CrossingFlow[] => Array.from({ length: count }, (_, at): CrossingFlow => ({ diagramId: null, flow: `e${at + 1}`, sentence: `Flow ${at + 1}.` }))

/** What the door answers for a drawing with that many flows that cross and that many rows, `unlisted` more rows past the door's own bound. */
function told(crossings: number, rows: number, unlisted = 0, read: Partial<ThreatCheck['read']> = {}): ThreatModelTold {
  const check: ThreatCheck = { read: { boundaries: ['"Internet"'], shapes: 5, flows: crossings + 1, crossing: crossings, ...read }, crossings: crossingsOf(crossings), rows: rowsOf(rows), unlisted }
  return { ...check, text: `${threatCheckLines(check).join('\n')}\n` }
}

const HEAD = 2
const LAST = 'Read from the drawing. It says nothing about the system as built.'

/** The lines between what was read and the last line. */
const body = (text: string): string[] => text.trimEnd().split('\n').slice(HEAD, -1)

describe('the answer about a threat model, cut for a reader with little room', () => {
  it('is the answer of the door to the letter where nothing is cut', () => {
    const whole = told(3, 4)
    expect(threatModelCut(whole, { most: 40 })).toBe(whole.text)
    expect(threatModelCut(whole, { most: 4 })).toBe(whole.text)
  })

  it('cuts each list at the bound and counts what it leaves out, with what the door left out', () => {
    expect(body(threatModelCut(told(5, 6, 7), { most: 3 }))).toEqual([
      'Flows that cross a boundary',
      '- Flow 1.',
      '- Flow 2.',
      '- Flow 3.',
      '2 more flows that cross are not listed.',
      'Worth fixing',
      '- Protection not said: Row 1.',
      '- Protection not said: Row 2.',
      'Ideas',
      '- Protection not said: Row 3.',
      '10 more rows are not listed.',
    ])
  })

  it('with one part alone lists that part, begins with what was read and counts the other part', () => {
    const whole = told(2, 3)
    const [crossings, findings] = THREAT_PARTS.map((only) => threatModelCut(whole, { only, most: 40 }))
    expect(THREAT_PARTS).toEqual(['crossings', 'findings'])
    expect(body(crossings)).toEqual(['Flows that cross a boundary', '- Flow 1.', '- Flow 2.', '3 rows are not listed.'])
    expect(body(findings)).toEqual(['2 flows that cross are not listed.', 'Worth fixing', '- Protection not said: Row 1.', '- Protection not said: Row 2.', 'Ideas', '- Protection not said: Row 3.'])
    for (const part of [crossings, findings]) {
      expect(part.split('\n').slice(0, HEAD)).toEqual(whole.text.split('\n').slice(0, HEAD))
      expect(part.endsWith(`${LAST}\n`)).toBe(true)
    }
  })

  const CUT = (flows: number, rows: number): string => `Cut to keep the answer short: ${flows} of the flows that cross and ${rows} of the rows to look at are not shown. Ask with only "crossings" or only "findings" for one list.`
  /** A whole answer with those lines between what was read and the last line. */
  const withBody = (whole: ThreatModelTold, lines: readonly string[]): string => `${[...whole.text.split('\n').slice(0, HEAD), ...lines, LAST].join('\n')}\n`
  const entriesOf = (text: string): number => body(text).filter((line) => line.startsWith('- ')).length

  it('holds the letters it is given: as many whole entries as fit, the same number of both lists, and one line that counts what is not shown', () => {
    const whole = told(30, 30, 7)
    const three = withBody(whole, ['Flows that cross a boundary', '- Flow 1.', '- Flow 2.', '- Flow 3.', 'Worth fixing', '- Protection not said: Row 1.', '- Protection not said: Row 2.', 'Ideas', '- Protection not said: Row 3.', CUT(27, 34)])
    expect(threatModelCut(whole, { most: 40, letters: three.length })).toBe(three)
    // One letter less, and an entry of each list goes.
    expect(entriesOf(threatModelCut(whole, { most: 40, letters: three.length - 1 }))).toBe(4)
  })

  it('with letters to spare is the answer as the entries cut it, and with one part alone cuts that part', () => {
    const whole = told(30, 30)
    expect(threatModelCut(whole, { most: 40, letters: whole.text.length })).toBe(whole.text)
    expect(threatModelCut(whole, { most: 3, letters: 10_000 })).toBe(threatModelCut(whole, { most: 3 }))
    const two = withBody(whole, ['Flows that cross a boundary', '- Flow 1.', '- Flow 2.', CUT(28, 30)])
    expect(threatModelCut(whole, { only: 'crossings', most: 40, letters: two.length })).toBe(two)
  })

  it('keeps what was read and the last line where no entry fits', () => {
    const whole = told(3, 3)
    expect(threatModelCut(whole, { most: 40, letters: 1 })).toBe(withBody(whole, [CUT(3, 3)]))
  })

  /** Every way in which the answer is cut. */
  const CUTS = [{ most: 40, letters: 1 }, { most: 1 }, { most: 40, only: 'crossings' }, { most: 40, only: 'findings' }] as const

  it('keeps the line of the levels of trust with what was read, however the answer is cut', () => {
    const whole = told(3, 3, 0, { levels: ['"Outside"', '"Inside"'] })
    const head = whole.text.split('\n').slice(0, HEAD + 1)
    expect(head[HEAD]).toMatch(/^Levels of trust, from the least trusted \w+: "Outside" and "Inside"\.$/)
    for (const cut of CUTS) expect(threatModelCut(whole, cut).split('\n').slice(0, HEAD + 1)).toEqual(head)
  })

  it('keeps the lines of the levels of the diagrams inside shapes with what was read, however the answer is cut', () => {
    const levelsInside = Array.from({ length: INSIDE_LISTED + 1 }, (_, at) => ({ diagramId: `g${at}`, diagram: `"g${at}"`, levels: ['"Shop"', '"Vault"'] }))
    const whole = told(3, 3, 0, { levels: ['"Outside"', '"Inside"'], levelsInside })
    const head = whole.text.split('\n').slice(0, HEAD + 1 + INSIDE_LISTED + 1)
    expect(head.at(-1)).toBe('1 more diagram inside a shape shows levels of trust.')
    for (const cut of CUTS) expect(threatModelCut(whole, cut).split('\n').slice(0, head.length)).toEqual(head)
  })

  it('says that there is nothing to look at only where no row is left out', () => {
    expect(threatModelCut(told(2, 3), { only: 'crossings', most: 40 })).not.toContain('Nothing to look at.')
    expect(body(threatModelCut(told(2, 0), { only: 'crossings', most: 40 }))).toEqual(['Flows that cross a boundary', '- Flow 1.', '- Flow 2.', 'Nothing to look at.'])
  })

  it('is the one sentence of a drawing that was not read, whatever is asked', () => {
    const notRead: ThreatModelTold = { notRead: NOT_READ, text: `${NOT_READ}\n` }
    expect(threatModelCut(notRead, { most: 40 })).toBe(`${NOT_READ}\n`)
    expect(threatModelCut(notRead, { only: 'findings', most: 1 })).toBe(`${NOT_READ}\n`)
  })
})
