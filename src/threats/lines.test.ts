import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { LINES_A_CROSSING_ORDERS, NotRead, STEPS_BOUND, STEPS_OF_A_CROSSING, STEPS_TO_ASK_A_LINE, STEPS_TO_LOOK, STEPS_TO_MEET_A_LINE, stepsOf } from './bound'
import { readingOf } from './crossings'
import { BOUNDARY_LINE, boundaryLinesOf, flowsOverLine, isBoundaryLine } from './lines'
import { fiftyLinesCrossed, lineIn, linesAlong, linesOverAField, linesSideBySide, overLineAskedAlone, overLineGathered, rowWithLines, seededWithLines } from './linesTesting'
import { INCIDENT } from './stride'
import { made } from './testing'
import type { Made } from './testing'
import { TREE_STEP } from './tree'

/**
 * A line down the plan through the middle, 260 long: `west` and `far west` on one side of it, `east` on the
 * other, `north` past its upper end on the east, and `on` on the line itself.
 */
function divided(): Made {
  const d = made(['ground', 'top'])
  lineIn(d, 'line', 'ground', 0, 0)
  d.shape('west', 'ground', -200, 0)
  d.shape('far west', 'ground', -5000, 130)
  d.shape('east', 'ground', 200, -130)
  d.shape('north', 'ground', 200, -131)
  d.shape('on', 'ground', 0, 50)
  return d
}

const crossing = (d: Made, line = 'line'): string[] => flowsOverLine(d.doc, line).map((flow) => flow.connector)

describe('a flow crosses a boundary line', () => {
  it('where its two ends stand on the two sides of the line, however far from it, and says the side it begins on', () => {
    const d = divided()
    d.flow('west', 'east')
    d.flow('east', 'west')
    d.flow('far west', 'east')
    const flows = flowsOverLine(d.doc, 'line')
    expect(flows.map((flow) => flow.connector)).toEqual(['west>east', 'east>west', 'far west>east'])
    expect(flows[0].from).toBe(flows[2].from)
    expect(flows[1].from).toBe(-flows[0].from)
    expect(Math.abs(flows[0].from)).toBe(1)
  })

  it('not where both ends stand on one side', () => {
    const d = divided()
    d.flow('west', 'far west')
    d.flow('east', 'east')
    expect(crossing(d)).toEqual([])
  })

  it('not where an end stands past an end of the line, though the other end stands on the other side', () => {
    const d = divided()
    d.flow('west', 'north')
    d.flow('north', 'west')
    d.shape('south', 'ground', -200, 130.5)
    d.flow('south', 'east')
    expect(crossing(d)).toEqual([])
  })

  it('not where an end stands on the line itself, or is the line', () => {
    const d = divided()
    d.flow('west', 'on')
    d.flow('on', 'east')
    d.flow('west', 'line')
    d.flow('line', 'east')
    expect(crossing(d)).toEqual([])
  })

  it('reads a line lying across by its longer side: what stands over it and under it is divided, and its length runs across', () => {
    const d = made()
    lineIn(d, 'line', 'ground', 0, 0, { width: 260, depth: 40 })
    d.shape('over', 'ground', 100, -300)
    d.shape('under', 'ground', -100, 300)
    d.shape('west', 'ground', -200, -10)
    d.shape('east', 'ground', 200, 10)
    d.flow('over', 'under')
    d.flow('west', 'east')
    expect(crossing(d)).toEqual(['over>under'])
  })

  it('turns with the line: by a quarter it lies across, by an eighth it runs aslant', () => {
    const d = made()
    lineIn(d, 'quarter', 'ground', 0, 0, { rotation: 90 })
    lineIn(d, 'eighth', 'ground', 0, 0, { rotation: 45 })
    d.shape('over', 'ground', 100, -300)
    d.shape('under', 'ground', -100, 300)
    d.shape('west', 'ground', -200, -10)
    d.shape('east', 'ground', 200, 10)
    // On the two sides of the slanted line, each within its length, and both on the line that is turned by a quarter; `beyond` stands on the far side past its end.
    d.shape('one', 'ground', 50, 0)
    d.shape('other', 'ground', -50, 0)
    d.shape('beyond', 'ground', 300, 0)
    d.flow('over', 'under')
    d.flow('west', 'east')
    d.flow('one', 'other')
    d.flow('other', 'beyond')
    expect(crossing(d, 'quarter')).toEqual(['over>under'])
    expect(crossing(d, 'eighth')).toEqual(['one>other'])
  })

  it('reads a line that is as wide as it is long down the plan, as the pack draws it', () => {
    const d = made()
    lineIn(d, 'line', 'ground', 0, 0, { width: 100, depth: 100 })
    d.shape('west', 'ground', -200, 0)
    d.shape('east', 'ground', 200, 0)
    d.shape('over', 'ground', 0, -200)
    d.shape('under', 'ground', 0, 200)
    d.flow('west', 'east')
    d.flow('over', 'under')
    expect(crossing(d)).toEqual(['west>east'])
  })

  it('divides its own layer: a shape of another layer stands on no side of it, though it stands over one', () => {
    const d = divided()
    d.shape('above east', 'top', 200, 0)
    d.shape('above west', 'top', -200, 0)
    d.flow('west', 'above east')
    d.flow('above west', 'above east')
    d.flow('west', 'east')
    expect(crossing(d)).toEqual(['west>east'])
  })

  it('leaves out a line of an attack tree, as the reading of boundaries does', () => {
    const d = divided()
    d.doc.nodes.west.concept = TREE_STEP
    d.flow('west', 'east')
    d.flow('east', 'west')
    expect(crossing(d)).toEqual([])
  })

  it('leaves out a line that begins or ends at an Incident, and lists the same line from a plain shape', () => {
    const d = divided()
    d.doc.nodes.west.concept = INCIDENT
    d.flow('west', 'east')
    d.flow('east', 'west')
    d.flow('far west', 'east')
    expect(crossing(d)).toEqual(['far west>east'])
  })

  it('has nothing for an id that is not there, for a shape that is no boundary line and for a connector whose end is gone', () => {
    const d = divided()
    d.flow('west', 'east')
    d.zone('zone', 'ground', [0, 0, 40, 260])
    expect(crossing(d, 'nothing')).toEqual([])
    expect(crossing(d, 'constructor')).toEqual([])
    expect(crossing(d, 'west')).toEqual([])
    expect(crossing(d, 'zone')).toEqual([])
    d.doc.edges['west>east'].target.nodeId = 'gone'
    expect(crossing(d)).toEqual([])
  })

  it('has nothing for a line or an end whose place is no number', () => {
    const d = divided()
    d.flow('west', 'east')
    d.doc.nodes.east.position.x = Number.NaN
    expect(crossing(d)).toEqual([])
    d.doc.nodes.east.position.x = 200
    d.doc.nodes.line.size.depth = Number.NaN
    expect(crossing(d)).toEqual([])
  })

  it('knows a boundary line by the pack’s own shape', () => {
    const d = divided()
    expect(BOUNDARY_LINE).toBe('threat-trust-line')
    expect(isBoundaryLine(d.doc.nodes.line)).toBe(true)
    expect(isBoundaryLine(d.doc.nodes.west)).toBe(false)
  })
})

describe('the boundary lines of a drawing, gathered once', () => {
  /** What a flow from one shape to another crosses, as words: the line and the side it begins on. */
  const over = (d: Made, from: string, to: string): string[] => boundaryLinesOf(d.doc).between(d.doc.nodes[from], d.doc.nodes[to]).map((one) => `${one.line} ${one.from}`)

  it('are listed in the order of the file, whatever each divides', () => {
    const d = divided()
    lineIn(d, 'second', 'top', 500, 0)
    lineIn(d, 'no number', 'ground', Number.NaN, 0)
    expect(boundaryLinesOf(d.doc).all).toEqual(['line', 'second', 'no number'])
    expect(boundaryLinesOf(made().doc).all).toEqual([])
  })

  it('answer the lines that a flow crosses in the order in which the stretch between its two ends meets them', () => {
    const d = made()
    for (const [id, x] of [['third', 250], ['first', 50], ['second', 150]] as const) lineIn(d, id, 'ground', x, 0)
    d.shape('west', 'ground', 0, 0)
    d.shape('east', 'ground', 300, 10)
    expect(over(d, 'west', 'east')).toEqual(['first -1', 'second -1', 'third -1'])
    expect(over(d, 'east', 'west')).toEqual(['third 1', 'second 1', 'first 1'])
    expect(over(d, 'west', 'west')).toEqual([])
  })

  it('answer a line that is far longer than the others, one that lies a long way off and a flow that comes from far away', () => {
    const d = made()
    lineIn(d, 'short', 'ground', 0, 0)
    lineIn(d, 'long', 'ground', 100, 0, { depth: 9_000_000 })
    lineIn(d, 'far', 'ground', 4_000_000_000, 0)
    d.shape('west', 'ground', -100, 0)
    d.shape('east', 'ground', 200, 0)
    d.shape('up', 'ground', 50, -4_000_000)
    d.shape('down', 'ground', 150, -4_000_000)
    d.shape('far east', 'ground', 5_000_000_000, 100)
    expect(over(d, 'west', 'east')).toEqual(['short -1', 'long -1'])
    expect(over(d, 'up', 'down')).toEqual(['long -1'])
    expect(over(d, 'far east', 'west')).toEqual(['far 1', 'long 1', 'short 1'])
  })

  it('answer for 500 drawings made from a number what each line answers when it is asked alone, connector by connector, and so does the command over one line', () => {
    let crossings = 0
    for (let seed = 0; seed < 500; seed++) {
      const doc = seededWithLines(seed)
      const lines = boundaryLinesOf(doc)
      for (const line of lines.all) {
        const alone = overLineAskedAlone(doc, line)
        expect(overLineGathered(doc, lines, line), `drawing ${seed}, ${line}, gathered`).toEqual(alone)
        expect(flowsOverLine(doc, line), `drawing ${seed}, ${line}, the command`).toEqual(alone)
        crossings += alone.length
      }
    }
    // The drawings are no empty proof: their lines are crossed thousands of times.
    expect(crossings).toBeGreaterThan(5_000)
  })
})

describe('what the boundary lines of a drawing cost to read', () => {
  /** The steps of gathering the lines of a drawing and asking every connector, and how many crossings were answered. */
  function read(doc: ArchDocument, bound?: number): { steps: number; crossings: number } {
    const steps = stepsOf(bound)
    const lines = boundaryLinesOf(doc, steps)
    let crossings = 0
    for (const { source, target } of Object.values(doc.edges)) crossings += lines.between(doc.nodes[source.nodeId], doc.nodes[target.nodeId]).length
    return { steps: steps.taken, crossings }
  }

  it('1,000 lines and 40,000 flows: each line is crossed once, in under 60 steps a flow; twice the lines and the flows take under 2.5 times the steps', () => {
    const once = read(rowWithLines(40_001, 1_000, 40))
    expect(once.crossings).toBe(1_000)
    expect(once.steps).toBeLessThan(60 * 40_000)
    const twice = read(rowWithLines(80_001, 2_000, 40))
    expect(twice.crossings).toBe(2_000)
    expect(twice.steps).toBeLessThan(2.5 * once.steps)
  })

  it('a flow that crosses no line near it asks no line that lies far from it: 1,000 lines cost one flow no more than ten', () => {
    const near = (lines: number): number => {
      const doc = rowWithLines(lines + 1, lines)
      return read(doc).steps - read({ ...doc, edges: {} }).steps
    }
    expect(near(1_000) / 1_000).toBeLessThan(1.5 * (near(10) / 10))
  })

  it('counts every line that a flow asks and every crossing, and stops past the bound', () => {
    const d = made()
    for (let at = 0; at < 20; at++) lineIn(d, `l${at}`, 'ground', at, 0)
    d.shape('west', 'ground', -100, 0)
    d.shape('east', 'ground', 100, 0)
    d.flow('west', 'east')
    const { steps, crossings } = read(d.doc)
    expect(crossings).toBe(20)
    expect(steps).toBeGreaterThanOrEqual(20 * (STEPS_TO_ASK_A_LINE + STEPS_OF_A_CROSSING))
    expect(() => read(d.doc, steps - 1)).toThrow(NotRead)
  })

  it('counts the lines that one flow crosses by what putting them in order costs: up to 1,024 as any crossing, 4,096 as a fifth more each, and 19,000 lines are read with 70 flows over them all and not with 100', () => {
    /** The steps of one flow over so many lines side by side, less the steps of the same flow a hair past their ends: the same squares, meetings and askings, and no crossing. */
    const ordering = (lines: number): number => read(linesSideBySide(lines, 1, 49)).steps - read(linesSideBySide(lines, 1, 51)).steps
    expect(ordering(LINES_A_CROSSING_ORDERS)).toBe(LINES_A_CROSSING_ORDERS * STEPS_OF_A_CROSSING)
    expect(ordering(4_096)).toBe(4_096 * STEPS_OF_A_CROSSING * 1.2)
    expect(read(linesSideBySide(19_000, 70, 49)).crossings).toBe(70 * 19_000)
    expect(() => read(linesSideBySide(19_000, 100, 49))).toThrow(NotRead)
  })

  /** The steps of the command over one line of a drawing, and how many flows it answers. */
  function asked(doc: ArchDocument, line: string): { steps: number; flows: number } {
    const steps = stepsOf()
    return { flows: flowsOverLine(doc, line, steps).length, steps: steps.taken }
  }

  it('the command over one line asks that line alone: 1,000 more lines, on the same place too, cost it no step more, and it stops past the bound', () => {
    const d = made()
    lineIn(d, 'picked', 'ground', 0, 0)
    for (let at = 0; at < 50; at++) d.shape(`s${at}`, 'ground', at % 2 === 0 ? -100 - at : 100 + at, at)
    for (let at = 1; at < 50; at++) d.flow(`s${at - 1}`, `s${at}`)
    const alone = asked(d.doc, 'picked')
    expect(alone.flows).toBe(49)
    for (let at = 0; at < 1_000; at++) lineIn(d, `l${at}`, 'ground', at % 2 === 0 ? 0 : at, 0)
    expect(asked(d.doc, 'picked')).toEqual(alone)
    expect(() => flowsOverLine(d.doc, 'picked', stepsOf(alone.steps - 1))).toThrow(NotRead)
  })

  it('19,990 lines over a field with 40,000 flows far apart: the reading passes its bound, and the command over one line answers in under a fifth of it what the line answers alone', () => {
    const doc = linesOverAField()
    expect(() => read(doc)).toThrow(NotRead)
    const steps = stepsOf()
    const over = flowsOverLine(doc, 'between', steps)
    expect(over).toEqual(overLineAskedAlone(doc, 'between'))
    expect(over.length).toBeGreaterThan(1_000)
    expect(steps.taken).toBeLessThan(STEPS_BOUND / 5)
  })

  it('counts a line each time a flow meets it: along four lines that lie one on another through ten squares, forty meetings and four lines asked', () => {
    const doc = linesAlong(4, 5, 1, { shapes: 380 })
    const flow = read(doc).steps - read({ ...doc, edges: {} }).steps
    // Five columns by the two rows that share the edge z = 0: ten squares, and each keeps the four lines.
    expect(flow).toBe(10 * STEPS_TO_LOOK + 40 * STEPS_TO_MEET_A_LINE + 4 * STEPS_TO_ASK_A_LINE)
  })

  // The squares a flow looks into: 64 wide in two rows that share the edge z = 0, or 128 wide where the mean length is over 64, and one row where the flows run beside the lines.
  it.each([
    [316, 60, 23_000, 0, 2 * 60],
    [316, 62, 23_000, 0, 2 * 31],
    [316, 62, 23_000, 0.5, 31],
    [100, 190, 14_000, 0, 2 * 190],
    [316, 62, 39_200, 0, 2 * 31],
  ])('%i level lines of %i squares, one on another, among 20,000 shapes with %i flows along them, %d beside: every meeting is a counted step, and the drawing is not read', (lines, squares, flows, beside, looked) => {
    const doc = linesAlong(lines, squares, flows, { beside })
    const gathering = read({ ...doc, edges: {} }).steps
    // A hundredth of the flows, counted whole: each meets every line in every square it looks into.
    const few = Object.fromEntries(Object.entries(doc.edges).slice(0, flows / 100))
    expect(read({ ...doc, edges: few }).steps - gathering).toBeGreaterThanOrEqual((flows / 100) * lines * looked)
    expect(() => read(doc)).toThrow(NotRead)
  })

  it('reads 50 long lines among 18,000 shapes with 40,000 flows that each cross all fifty', () => {
    const steps = stepsOf()
    const { flows } = readingOf(fiftyLinesCrossed(), steps)
    expect(flows.reduce((sum, flow) => sum + flow.crosses.length, 0)).toBe(50 * 40_000)
    expect(steps.taken).toBeLessThan(STEPS_BOUND)
  })

  it('a far end costs a flow a few squares more and no longer way: it looks only where the lines of its layer lie', () => {
    const d = made()
    lineIn(d, 'line', 'ground', 0, 0)
    d.shape('west', 'ground', -100, 0)
    d.shape('east', 'ground', 100, 0)
    d.shape('far', 'ground', 1e15, 0)
    d.flow('west', 'east')
    const near = read(d.doc).steps
    d.doc.edges['west>east'].target.nodeId = 'far'
    const far = read(d.doc)
    expect(far.crossings).toBe(1)
    expect(far.steps).toBeLessThan(near + 100)
  })
})
