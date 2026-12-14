import { describe, expect, it, vi } from 'vitest'
import { LONGEST_FLOW_NAME } from '../api/view'
import { sourcesNamed } from './flowNamed'
import { THE_LOOPS } from './flowLines'
import type { FlowLine } from './flowLines'

/** The marks that nobody sees and a terminal may obey, as ranges of their numbers. */
const UNSEEN = [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069]]

const RIDER = '#9178ff'
const MECHANIC = '#ff4b00'
const DOCK = '#00e1a5'

/** The lines of a list of colours: two starting points on the stage and one colour that comes in from outside. */
const LINES: FlowLine[] = [
  { key: 'outside 0', name: 'Dock', color: DOCK, outside: true },
  { key: 'n1', name: 'Rider\n[Person]', color: RIDER, shapeId: 'n1' },
  { key: 'n2', name: 'Mechanic [Person]', color: MECHANIC, shapeId: 'n2' },
]

const refusal = (lines: FlowLine[], names: string[]): string => {
  const answer = sourcesNamed(lines, names)
  return 'refused' in answer ? answer.refused : ''
}

describe('the sources of the data flow that names stand for', () => {
  it('finds a line by the id of its shape, by its name as written and whatever the case and the spacing', () => {
    expect(sourcesNamed(LINES, ['n2'])).toEqual({ colours: [MECHANIC] })
    expect(sourcesNamed(LINES, ['Rider\n[Person]'])).toEqual({ colours: [RIDER] })
    expect(sourcesNamed(LINES, ['  rider   [PERSON] '])).toEqual({ colours: [RIDER] })
  })

  it('finds a line that comes in from outside by its name, and several names as several colours, each once', () => {
    expect(sourcesNamed(LINES, ['Dock', 'n1', 'dock', 'Rider [Person]'])).toEqual({ colours: [DOCK, RIDER] })
  })

  it('answers no colour for no name: every colour is shown', () => {
    expect(sourcesNamed(LINES, [])).toEqual({ colours: [] })
  })

  it('takes the id before the name: a shape whose id is the name of another line is the one meant', () => {
    const lines: FlowLine[] = [...LINES, { key: 'Dock', name: 'Gate', color: RIDER, shapeId: 'Dock' }]
    expect(sourcesNamed(lines, ['Dock'])).toEqual({ colours: [RIDER] })
  })

  it('takes lines of one colour that share a name as one choice, and refuses a name of two colours with the ids', () => {
    const same: FlowLine[] = [...LINES, { key: 'n9', name: 'Dock', color: DOCK, shapeId: 'n9' }]
    expect(sourcesNamed(same, ['Dock'])).toEqual({ colours: [DOCK] })
    const two: FlowLine[] = [...LINES, { key: 'n9', name: 'Dock', color: MECHANIC, shapeId: 'n9' }]
    expect(refusal(two, ['Dock'])).toBe('"Dock" is the name of 2 legend rows of different colours: n9 and one that comes in from outside. Use the id of the shape.')
  })

  it('finds the line of the loops by its word whatever the case, beside a source; and a shape that is itself named Loops is told from the loops', () => {
    const withLoops: FlowLine[] = [...LINES, { key: 'the-loops', name: 'Loops', color: THE_LOOPS }]
    expect(sourcesNamed(withLoops, ['n1', 'loops'])).toEqual({ colours: [RIDER, THE_LOOPS] })
    expect(sourcesNamed(withLoops, ['LOOPS'])).toEqual({ colours: [THE_LOOPS] })
    expect(refusal(withLoops, ['Loop'])).toContain('"Loops"')
    const named: FlowLine[] = [...withLoops, { key: 'n9', name: 'Loops', color: MECHANIC, shapeId: 'n9' }]
    expect(refusal(named, ['Loops'])).toBe('"Loops" is the name of 2 legend rows of different colours: n9 and the loops. Use the id of the shape.')
    expect(sourcesNamed(named, ['n9'])).toEqual({ colours: [MECHANIC] })
  })

  it('refuses a name that matches no row of the legend: it names it back, says the rows that there are and the nearest', () => {
    expect(refusal(LINES, ['Mechanik [Person]'])).toBe(
      'The data flow legend has no row named "Mechanik [Person]". Rows: "Dock", "Rider [Person]", "Mechanic [Person]". Did you mean "Mechanic [Person]"?',
    )
  })

  it('offers the whole name where a part of it was written: the first line of a name matches no row', () => {
    expect(refusal(LINES, ['Rider'])).toBe('The data flow legend has no row named "Rider". Rows: "Dock", "Rider [Person]", "Mechanic [Person]". Did you mean "Rider [Person]"?')
  })

  it('offers the whole name before an id that is close to what was written', () => {
    const lines: FlowLine[] = [{ key: 'n_rider', name: 'Rider\n[Person]', color: RIDER, shapeId: 'n_rider' }]
    expect(refusal(lines, ['Rider'])).toBe('The data flow legend has no row named "Rider". Rows: "Rider [Person]". Did you mean "Rider [Person]" or "n_rider"?')
    expect(refusal(lines, ['n_ridr'])).toMatch(/Did you mean "n_rider"\?$/)
  })

  it('refuses the whole list for one name that matches no row, and says so where the legend has no row', () => {
    expect(sourcesNamed(LINES, ['n1', 'Nobody at all'])).toEqual({ refused: 'The data flow legend has no row named "Nobody at all". Rows: "Dock", "Rider [Person]", "Mechanic [Person]".' })
    expect(refusal([], ['n1'])).toBe('The data flow legend has no row named "n1": it has no rows now.')
  })

  it('names the first dozen of many lines and counts the rest', () => {
    const many: FlowLine[] = Array.from({ length: 14 }, (_, i) => ({ key: `m${i}`, name: `Marked ${i}`, color: RIDER, shapeId: `m${i}` }))
    expect(refusal(many, ['zzzzzzzzzzzzzzzz'])).toContain('"Marked 11" and 2 more.')
  })

  it('says a name that was handed in and a name of the drawing short, on one line, with the marks that nobody sees written out', () => {
    // A turn of the line's direction (U+202E), a mark that a terminal obeys (U+001B) and a mark of no width (U+200B), each by its number.
    const hostile = `Pay${String.fromCharCode(0x202e)}ments${String.fromCharCode(0x1b)}[2J${String.fromCharCode(0x200b)}`
    const lines: FlowLine[] = [{ key: 'h', name: hostile, color: RIDER, shapeId: 'h' }]
    const said = refusal(lines, [`${'x'.repeat(150)}\n${hostile}`])
    expect([...said].filter((mark) => UNSEEN.some(([from, to]) => mark.charCodeAt(0) >= from && mark.charCodeAt(0) <= to))).toEqual([])
    expect(said).toContain('"Pay\\u202ements\\u001b[2J\\u200b"')
    expect(said.length).toBeLessThan(600)
    // A word that every object has is a name like any other.
    expect(refusal(LINES, ['constructor'])).toMatch(/^The data flow legend has no row named "constructor"\./)
    expect(refusal(LINES, ['__proto__'])).toMatch(/^The data flow legend has no row named "__proto__"\./)
  })

  it('refuses a name that is longer than a name may be with the bound, before it looks for it', () => {
    expect(refusal(LINES, ['n1', 'x'.repeat(LONGEST_FLOW_NAME + 1)])).toBe(`"${'x'.repeat(60)}…" is 201 characters long: a name may be 200 at the most.`)
    expect(refusal(LINES, ['x'.repeat(LONGEST_FLOW_NAME)])).not.toContain('characters long')
    // A million units of words against forty rows: said back at once, with no look at the rows.
    const forty: FlowLine[] = Array.from({ length: 40 }, (_, i) => ({ key: `s${i}`, name: `Station ${i}`, color: RIDER, shapeId: `s${i}` }))
    const words = 'a b '.repeat(250_000)
    const began = performance.now()
    const said = refusal(forty, [words])
    expect(performance.now() - began).toBeLessThan(200)
    expect(said).toBe(`"${'a b '.repeat(15)}…" is 1000000 characters long: a name may be 200 at the most.`)
  })

  it('answers a name of 200 units against forty rows at once: the name is made ready to compare one time, not once a row', () => {
    const forty: FlowLine[] = Array.from({ length: 40 }, (_, i) => ({ key: `s${i}`, name: `Station ${i} ${'of many words '.repeat(13)}`, color: i === 39 ? MECHANIC : RIDER, shapeId: `s${i}` }))
    // The last row's name in capitals and with other spacing, filled to the longest a name may be.
    const name = `STATION  39  ${'OF MANY WORDS '.repeat(13)}`.padEnd(LONGEST_FLOW_NAME, ' ')
    expect(name).toHaveLength(200)
    const lowered = vi.spyOn(String.prototype, 'toLowerCase')
    const began = performance.now()
    const answer = sourcesNamed(forty, [name])
    const took = performance.now() - began
    const asked = lowered.mock.contexts.filter((text) => String(text) === name.replace(/\s+/g, ' ').trim()).length
    lowered.mockRestore()
    expect(answer).toEqual({ colours: [MECHANIC] })
    expect(asked).toBe(1)
    expect(took).toBeLessThan(100)
  })
})
