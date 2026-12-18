import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { countingItems } from '../testing/countingItems'
import { BOUNDARY_LINE, flowsOverLine, isBoundaryLine } from './lines'
import { lineIn, rowWithLines } from './linesTesting'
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

  it('is read on the plan: an end on another layer stands on the side it stands over', () => {
    const d = divided()
    d.shape('above east', 'top', 200, 0)
    d.shape('above west', 'top', -200, 0)
    d.flow('west', 'above east')
    d.flow('above west', 'above east')
    d.flow('west', 'above west')
    expect(crossing(d)).toEqual(['west>above east', 'above west>above east'])
  })

  it('leaves out a line of an attack tree, as the reading of boundaries does', () => {
    const d = divided()
    d.doc.nodes.west.concept = TREE_STEP
    d.flow('west', 'east')
    d.flow('east', 'west')
    expect(crossing(d)).toEqual([])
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

describe('what one boundary line costs to ask', () => {
  /** How often the asking reads a field of a shape of this drawing, and what it answers. */
  function asked(doc: ArchDocument, line: string): { reads: number; flows: string[] } {
    let reads = 0
    const flows = flowsOverLine({ ...doc, nodes: countingItems(doc.nodes, () => (reads += 1)) }, line).map((flow) => flow.connector)
    return { reads, flows }
  }

  it('in 20,000 shapes with 1,000 lines: under ten reads a connector, and no more than with one line', () => {
    const among = asked(rowWithLines(20_000, 1_000), 'l500')
    expect(among.flows).toEqual(['s500>s501'])
    expect(among.reads).toBeLessThan(10 * 19_999)
    // The one line that `rowWithLines` lays alone is `l0`: asked of it, the reads are the same but for the line's own.
    expect(asked(rowWithLines(20_000, 1_000), 'l0').reads).toBe(asked(rowWithLines(20_000, 1), 'l0').reads)
  })

  it('twice as many shapes take under 2.5 times the reads, as the reading of boundaries does', () => {
    expect(asked(rowWithLines(2_000, 100), 'l50').reads).toBeLessThan(2.5 * asked(rowWithLines(1_000, 100), 'l50').reads)
  })
})
