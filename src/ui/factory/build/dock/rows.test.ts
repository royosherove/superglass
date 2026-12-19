import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adviseFactory, readDrawing } from '../../../../factory/advice'
import type { Finding, Fix } from '../../../../factory/advice'
import { gapsDoc, lineToFinishDoc } from '../../../../factory/advice/testkit'
import { readFactory, simulate } from '../../../../factory/engine'
import { doorway } from '../../../../factory/engine/testcases'
import { factoryDoc, scenario } from '../../../../factory/engine/testkit'
import type { ShapeSpec } from '../../../../factory/engine/testkit'
import { createDocument, createEdge, createLayer, createNode } from '../../../../model/defaults'
import { newSubDiagram } from '../../../../model/diagrams'
import { BUILT_IN_SCENARIOS, factoryOf } from '../../../../model/factory'
import type { ArchDocument, Scenario } from '../../../../model/types'
import {
  blockOf,
  emptyWords,
  endRow,
  findingKey,
  fixesShown,
  fixesThatFit,
  groupKey,
  listRows,
  nameOfRef,
  namesWords,
  NARROW_WINDOW,
  narrowWindow,
  nextRow,
  rowAfterChange,
  rowControls,
  runLine,
  stopsOf,
  whereWords,
} from './rows'
import type { DockRow, FindingRow, ListOptions } from './rows'

/**
 * The strip's sentence about a run is the runtime's (`runHeadline` of src/factory/words): the dock's line passes
 * it on and words nothing of it itself. So it is stood in for here, and these tests hold whatever it says.
 */
const strip = vi.hoisted(() => ({ says: 'Done in 58 min, $2.31', asked: [] as unknown[][] }))

vi.mock('../../../../factory/words', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runHeadline: (...given: unknown[]) => {
    strip.asked.push(given)
    return strip.says
  },
}))

/* --------------------------------------------------------- lists written by hand */

function fix(id: string, label = id, choices?: Fix[]): Fix {
  return { id, label, say: `${label}.`, apply: () => ({ nodes: [], edges: [] }), ...(choices ? { choices } : {}) }
}

function finding(id: string, level: Finding['level'], more: Partial<Finding> = {}): Finding {
  return {
    id,
    code: 'badEndsHere',
    level,
    title: 'No way on',
    say: `The sentence of ${id}.`,
    at: { node: id },
    all: [{ node: id }],
    involves: { nodes: [id], edges: [] },
    fixes: [fix(`${id}-first`), fix(`${id}-second`)],
    intendedAt: null,
    ...more,
  }
}

const many = (count: number) => Array.from({ length: count }, (_, index) => ({ node: `n${index + 1}` }))

/** Two that will not run, two worth fixing, three ideas: given out of order of their groups on purpose. */
const LIST: Finding[] = [
  finding('w1', 'warning'),
  finding('i1', 'hint', { all: many(6) }),
  finding('e1', 'error'),
  finding('w2', 'warning'),
  finding('i2', 'hint'),
  finding('e2', 'error'),
  finding('i3', 'hint'),
]

const options = (more: Partial<ListOptions> = {}): ListOptions => ({ showIdeas: false, unfolded: new Set(), ...more })
const said = (rows: readonly DockRow[]) =>
  rows.map((row) =>
    row.type === 'group' ? `${row.words} ${row.count}` : row.type === 'finding' ? row.finding.id : row.type === 'name' ? `- ${row.name}` : 'empty',
  )
const findingRow = (rows: readonly DockRow[], id: string) => rows.find((row): row is FindingRow => row.type === 'finding' && row.finding.id === id)!

describe('listRows', () => {
  it('lists the three groups in their order, each with its count, and the ideas as a folded heading', () => {
    const rows = listRows(LIST, options())
    expect(said(rows)).toEqual(['Will not run 2', 'e1', 'e2', 'Worth fixing 2', 'w1', 'w2', 'Ideas 3'])
    const ideas = rows[rows.length - 1]
    expect(ideas).toMatchObject({ type: 'group', level: 'hint', folds: true, folded: true })
    expect(rows[0]).toMatchObject({ type: 'group', level: 'error', folds: false, folded: false })
  })

  it('keeps the order the findings are given in, inside each group', () => {
    const rows = listRows([finding('b', 'warning'), finding('a', 'warning'), finding('c', 'warning')], options())
    expect(said(rows)).toEqual(['Worth fixing 3', 'b', 'a', 'c'])
  })

  it('does not show a group with nothing in it', () => {
    expect(said(listRows([finding('w1', 'warning')], options()))).toEqual(['Worth fixing 1', 'w1'])
    expect(said(listRows([finding('e1', 'error'), finding('i1', 'hint')], options()))).toEqual(['Will not run 1', 'e1', 'Ideas 1'])
  })

  it('lists the ideas while "Show ideas" is on, under a heading that does not fold', () => {
    const rows = listRows(LIST, options({ showIdeas: true }))
    expect(said(rows).slice(-4)).toEqual(['Ideas 3', 'i1', 'i2', 'i3'])
    expect(rows.find((row) => row.key === groupKey('hint'))).toMatchObject({ folds: false, folded: false })
  })

  it('unfolds the ideas when their heading was pressed', () => {
    const rows = listRows(LIST, options({ unfolded: new Set([groupKey('hint')]) }))
    expect(said(rows).slice(-4)).toEqual(['Ideas 3', 'i1', 'i2', 'i3'])
    expect(rows.find((row) => row.key === groupKey('hint'))).toMatchObject({ folds: true, folded: false })
  })

  it('never folds the ideas over the finding that is open', () => {
    const rows = listRows(LIST, options({ open: 'i2' }))
    expect(said(rows).slice(-4)).toEqual(['Ideas 3', 'i1', 'i2', 'i3'])
    expect(rows.find((row) => row.key === groupKey('hint'))).toMatchObject({ folds: false, folded: false })
    // An open finding of another group leaves the ideas folded.
    expect(said(listRows(LIST, options({ open: 'w1' }))).slice(-1)).toEqual(['Ideas 3'])
  })

  it('says that a finding stands for more than four things, and unfolds it into their names', () => {
    const five = finding('five', 'warning', { all: many(5) })
    const four = finding('four', 'warning', { all: many(4) })
    const folded = listRows([five, four], options())
    expect(findingRow(folded, 'five')).toMatchObject({ unfolds: true, unfolded: false })
    expect(findingRow(folded, 'four')).toMatchObject({ unfolds: false, unfolded: false })

    const names = (ref: { node: string } | { edge: string }) => ('node' in ref ? `Shape ${ref.node}` : `Connector ${ref.edge}`)
    const rows = listRows([five, four], options({ unfolded: new Set([findingKey('five'), findingKey('four')]), nameOf: names }))
    expect(said(rows)).toEqual(['Worth fixing 2', 'five', '- Shape n1', '- Shape n2', '- Shape n3', '- Shape n4', '- Shape n5', 'four'])
    expect(findingRow(rows, 'five').unfolded).toBe(true)
    // Four things are named in the sentence itself: there is nothing to unfold.
    expect(findingRow(rows, 'four').unfolded).toBe(false)
  })

  it('says after the sentence where a finding is, when it is told', () => {
    const rows = listRows([finding('w1', 'warning'), finding('w2', 'warning')], options({ where: (f) => (f.id === 'w2' ? 'in Inside CI' : '') }))
    expect(findingRow(rows, 'w1').where).toBe('')
    expect(findingRow(rows, 'w2').where).toBe('in Inside CI')
  })

  it('leads with the empty state when no finding is in view', () => {
    expect(said(listRows([], options()))).toEqual(['empty'])
    expect(said(listRows([], options({ showIdeas: true })))).toEqual(['empty'])
    // Only ideas, folded: nothing is to fix, and the ideas wait under their heading.
    expect(said(listRows([finding('i1', 'hint')], options()))).toEqual(['empty', 'Ideas 1'])
    // Only ideas, shown: they are the list.
    expect(said(listRows([finding('i1', 'hint')], options({ showIdeas: true })))).toEqual(['Ideas 1', 'i1'])
  })

  it('gives every row a key of its own', () => {
    const rows = listRows(LIST, options({ showIdeas: true, unfolded: new Set([findingKey('i1')]) }))
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length)
  })
})

describe('the keys between rows', () => {
  const rows = listRows(LIST, options({ unfolded: new Set([findingKey('i1')]) }))
  const ideas = groupKey('hint')
  const key = findingKey

  it('stops at the findings and at a heading that folds, not at the other headings', () => {
    expect(stopsOf(rows)).toEqual([key('e1'), key('e2'), key('w1'), key('w2'), ideas])
  })

  it('does not stop at the names under a finding', () => {
    const open = listRows(LIST, options({ showIdeas: true, unfolded: new Set([findingKey('i1')]) }))
    expect(said(open)).toContain('- ')
    expect(stopsOf(open)).toEqual([key('e1'), key('e2'), key('w1'), key('w2'), key('i1'), key('i2'), key('i3')])
  })

  it('goes down and up a row at a time and stays at either end', () => {
    expect(nextRow(rows, key('e1'), 1)).toBe(key('e2'))
    expect(nextRow(rows, key('e2'), 1)).toBe(key('w1'))
    expect(nextRow(rows, key('w2'), 1)).toBe(ideas)
    expect(nextRow(rows, ideas, 1)).toBe(ideas)
    expect(nextRow(rows, key('w1'), -1)).toBe(key('e2'))
    expect(nextRow(rows, key('e1'), -1)).toBe(key('e1'))
  })

  it('starts at the first row going down and at the last going up', () => {
    expect(nextRow(rows, null, 1)).toBe(key('e1'))
    expect(nextRow(rows, null, -1)).toBe(ideas)
    expect(nextRow(rows, 'finding:gone', 1)).toBe(key('e1'))
    expect(endRow(rows, 'first')).toBe(key('e1'))
    expect(endRow(rows, 'last')).toBe(ideas)
  })

  it('stops at the empty state of a list with nothing to fix', () => {
    const empty = listRows([], options())
    expect(stopsOf(empty)).toEqual(['empty'])
    expect(nextRow(empty, null, 1)).toBe('empty')
    expect(endRow(empty, 'last')).toBe('empty')
  })
})

describe('blockOf', () => {
  const rows = listRows(LIST, options({ showIdeas: true, unfolded: new Set([findingKey('i1')]) }))

  it('is the findings of a group, with their names', () => {
    // Will not run, e1, e2, Worth fixing, w1, w2, Ideas, i1, its six names, i2, i3.
    expect(blockOf(rows, groupKey('error'))).toEqual({ from: 0, to: 2 })
    expect(blockOf(rows, groupKey('warning'))).toEqual({ from: 3, to: 5 })
    expect(blockOf(rows, groupKey('hint'))).toEqual({ from: 6, to: 15 })
  })

  it('is the names of a finding that is unfolded, and the finding alone when it is not', () => {
    expect(blockOf(rows, findingKey('i1'))).toEqual({ from: 7, to: 13 })
    expect(blockOf(rows, findingKey('i2'))).toEqual({ from: 14, to: 14 })
    expect(blockOf(rows, findingKey('w1'))).toEqual({ from: 4, to: 4 })
  })

  it('is nothing for a row that is not there', () => {
    expect(blockOf(rows, 'finding:gone')).toBeNull()
    expect(blockOf(listRows(LIST, options()), groupKey('hint'))).toEqual({ from: 6, to: 6 })
  })
})

describe('rowAfterChange', () => {
  const key = findingKey
  const before = listRows(LIST, options())
  const stops = stopsOf(before)

  it('stays on the same row while it is there', () => {
    const after = listRows(
      LIST.filter((f) => f.id !== 'e1'),
      options(),
    )
    expect(rowAfterChange(stops, after, key('w1'))).toBe(key('w1'))
  })

  it('is on the row that took the place of the one that went', () => {
    const after = listRows(
      LIST.filter((f) => f.id !== 'e2'),
      options(),
    )
    expect(rowAfterChange(stops, after, key('e2'))).toBe(key('w1'))
    const first = listRows(
      LIST.filter((f) => f.id !== 'e1'),
      options(),
    )
    expect(rowAfterChange(stops, first, key('e1'))).toBe(key('e2'))
  })

  it('is on the last row when the one that went was the last', () => {
    const shown = listRows(LIST, options({ showIdeas: true }))
    const after = listRows(
      LIST.filter((f) => f.id !== 'i3'),
      options({ showIdeas: true }),
    )
    expect(rowAfterChange(stopsOf(shown), after, key('i3'))).toBe(key('i2'))
  })

  it('is on the empty state when the last finding went', () => {
    const one = [finding('w1', 'warning')]
    expect(rowAfterChange(stopsOf(listRows(one, options())), listRows([], options()), key('w1'))).toBe('empty')
  })

  it('is nowhere when the keyboard was nowhere', () => {
    expect(rowAfterChange(stops, before, null)).toBeNull()
  })
})

describe('rowControls', () => {
  const four = finding('w', 'warning', { fixes: [fix('a'), fix('b'), fix('c'), fix('d')] })
  const row = (f: Finding, unfolded = false) => findingRow(listRows([f], options({ unfolded: unfolded ? new Set([findingKey(f.id)]) : new Set() })), f.id)
  const kinds = (f: Finding, shown: number, unfolded = false) =>
    rowControls(row(f, unfolded), shown).map((control) =>
      control.type === 'fix' ? `${control.fix.id}${control.lead ? '!' : ''}` : control.type === 'more' ? `more(${control.fixes.map((x) => x.id).join(',')})` : `names(${control.unfolded})`,
    )

  it('shows every fix when all of them fit, the first one leading', () => {
    expect(kinds(four, 4)).toEqual(['a!', 'b', 'c', 'd'])
    expect(kinds(four, Number.POSITIVE_INFINITY)).toEqual(['a!', 'b', 'c', 'd'])
  })

  it('folds the fixes that do not fit into "More"', () => {
    expect(kinds(four, 2)).toEqual(['a!', 'b', 'more(c,d)'])
    expect(kinds(four, 1)).toEqual(['a!', 'more(b,c,d)'])
  })

  it('always shows the first fix', () => {
    expect(kinds(four, 0)).toEqual(['a!', 'more(b,c,d)'])
    expect(kinds(four, -3)).toEqual(['a!', 'more(b,c,d)'])
  })

  it('ends with the button that unfolds the names of a finding that stands for many', () => {
    const big = finding('w', 'hint', { all: many(6), fixes: [fix('a'), fix('b')] })
    const shown = listRows([big], options({ showIdeas: true }))
    expect(rowControls(findingRow(shown, 'w'), 1).map((control) => control.type)).toEqual(['fix', 'more', 'names'])
    const unfolded = listRows([big], options({ showIdeas: true, unfolded: new Set([findingKey('w')]) }))
    expect(rowControls(findingRow(unfolded, 'w'), 2)).toEqual([
      { type: 'fix', fix: big.fixes[0], lead: true },
      { type: 'fix', fix: big.fixes[1], lead: false },
      { type: 'names', unfolded: true },
    ])
  })

  it('has no control for a finding with no fix', () => {
    expect(kinds(finding('w', 'warning', { fixes: [] }), 3)).toEqual([])
  })

  it('says what the button that unfolds does', () => {
    expect(namesWords(false)).toBe('Show them')
    expect(namesWords(true)).toBe('Hide them')
  })
})

describe('fixesThatFit', () => {
  const widths = { sentence: 500, fixes: [150, 100, 100, 100], more: 60, names: 0, gap: 6 }

  it('shows every fix when the row has room for the sentence and all of them', () => {
    // 500 + (6 + 150) + (6 + 100) * 3 = 974
    expect(fixesThatFit({ ...widths, room: 974 })).toBe(4)
    expect(fixesThatFit({ ...widths, room: 2000 })).toBe(4)
  })

  it('folds from the end, counting the width of "More"', () => {
    // Three and "More": 500 + 156 + 106 + 106 + (6 + 60) = 934.
    expect(fixesThatFit({ ...widths, room: 973 })).toBe(3)
    expect(fixesThatFit({ ...widths, room: 934 })).toBe(3)
    // Two and "More": 500 + 156 + 106 + 66 = 828.
    expect(fixesThatFit({ ...widths, room: 933 })).toBe(2)
    expect(fixesThatFit({ ...widths, room: 828 })).toBe(2)
    // One and "More": 500 + 156 + 66 = 722.
    expect(fixesThatFit({ ...widths, room: 827 })).toBe(1)
    expect(fixesThatFit({ ...widths, room: 722 })).toBe(1)
  })

  it('gives nothing away: a row a fraction of a px too narrow folds a fix sooner than cut its sentence', () => {
    // The widths are whole px rounded up, the room is in fractions: 974 is needed for all four.
    expect(fixesThatFit({ ...widths, room: 973.98 })).toBe(3)
    expect(fixesThatFit({ ...widths, room: 973.5 })).toBe(3)
    expect(fixesThatFit({ ...widths, room: 974.02 })).toBe(4)
    // And for three and "More", 934.
    expect(fixesThatFit({ ...widths, room: 933.6 })).toBe(2)
  })

  it('keeps the first fix in a row too narrow even for the sentence', () => {
    expect(fixesThatFit({ ...widths, room: 721 })).toBe(1)
    expect(fixesThatFit({ ...widths, room: 300 })).toBe(1)
    expect(fixesThatFit({ ...widths, room: 0 })).toBe(1)
  })

  it('lets a short last fix stay where "More" in its place would not fit', () => {
    // Two fixes: the second is 20 wide, "More" 60. Both: 100 + 56 + 26 = 182; the first and "More": 222.
    expect(fixesThatFit({ room: 190, sentence: 100, fixes: [50, 20], more: 60, names: 0, gap: 6 })).toBe(2)
  })

  it('counts the button that unfolds the names, which is always there', () => {
    // 500 + 156 + 106 + 106 + 106 = 974, and 6 + 70 for the names.
    expect(fixesThatFit({ ...widths, names: 70, room: 1049 })).toBe(3)
    expect(fixesThatFit({ ...widths, names: 70, room: 1050 })).toBe(4)
  })

  it('is nothing for a row with no fix', () => {
    expect(fixesThatFit({ room: 100, sentence: 500, fixes: [], more: 60, names: 0, gap: 6 })).toBe(0)
  })
})

describe('fixesShown', () => {
  /** A row with room for its sentence and all four of its fixes. */
  const roomy = { room: 2000, sentence: 500, fixes: [150, 100, 100, 100], more: 60, names: 0, gap: 6 }

  it('is the first fix alone in a window of 1280 px, whatever would fit', () => {
    expect(fixesThatFit(roomy)).toBe(4)
    expect(fixesShown(roomy, 1280)).toBe(1)
    // The row then reads: its sentence, its first fix, "More" with the three others.
    const four = finding('w', 'warning', { fixes: [fix('a'), fix('b'), fix('c'), fix('intended')] })
    const controls = rowControls(findingRow(listRows([four], options()), 'w'), fixesShown(roomy, 1280))
    expect(controls).toEqual([
      { type: 'fix', fix: four.fixes[0], lead: true },
      { type: 'more', fixes: four.fixes.slice(1) },
    ])
  })

  it('is the first fix alone in any narrower window', () => {
    expect(fixesShown(roomy, 1279)).toBe(1)
    expect(fixesShown(roomy, 900)).toBe(1)
    expect(fixesShown(roomy, 0)).toBe(1)
  })

  it('is as many as fit in a wider window', () => {
    expect(fixesShown(roomy, 1281)).toBe(4)
    expect(fixesShown(roomy, 1600)).toBe(4)
    // Two and "More" fit in 828 (see above), and a row too narrow for its sentence keeps the first.
    expect(fixesShown({ ...roomy, room: 828 }, 1600)).toBe(2)
    expect(fixesShown({ ...roomy, room: 300 }, 1600)).toBe(1)
    // A width nobody could tell is no narrow window.
    expect(fixesShown(roomy, Number.NaN)).toBe(4)
    expect(fixesShown(roomy, Number.POSITIVE_INFINITY)).toBe(4)
  })

  it('is the one fix of a row that has one, and nothing for a row with none', () => {
    expect(fixesShown({ ...roomy, fixes: [150] }, 1280)).toBe(1)
    expect(fixesShown({ ...roomy, fixes: [150] }, 1600)).toBe(1)
    expect(fixesShown({ ...roomy, fixes: [] }, 1280)).toBe(0)
    expect(fixesShown({ ...roomy, fixes: [] }, 1600)).toBe(0)
    // One fix: no "More" beside it.
    const one = finding('w', 'warning', { fixes: [fix('a')] })
    expect(rowControls(findingRow(listRows([one], options()), 'w'), fixesShown({ ...roomy, fixes: [150] }, 1280)).map((control) => control.type)).toEqual(['fix'])
  })

  it('calls a window of 1280 px a narrow one, and one a px wider not', () => {
    expect(NARROW_WINDOW).toBe(1280)
    expect(narrowWindow(1280)).toBe(true)
    expect(narrowWindow(1281)).toBe(false)
  })
})

/* ------------------------------------------------------------------ the words */

/**
 * The line about a run is tried on records the engine makes (docs/design/ai-factory-spec.md, 15.3): a drawing
 * read by `readFactory`, a run of it worked out by `simulate`. No graph and no run is written here.
 */

/** "A working day": enough pieces of work that every way a drawing has is gone, whatever chance gives one of them. */
const DAY = BUILT_IN_SCENARIOS[0]
/** One piece of work. */
const ONE = scenario()

/** What the engine makes of a drawing: its graph, of the diagram `root` alone when one is named, and the record of a run on it. */
function worked(doc: ArchDocument, played: Scenario, root: string | null = null) {
  const graph = readFactory(doc, { root })
  return { graph, run: simulate(graph, played) }
}

/**
 * The engine's fixture "A doorway" as a document: five shapes in a line, Changes, Build, Build again, Shipped
 * and Someone looks, of which Build and Build again open one diagram of three, Start, Compile and Test.
 */
function doorwayDoc(more: readonly ShapeSpec[] = []): ArchDocument {
  const spec = doorway()
  return factoryDoc([...spec.shapes, ...more], spec.connectors, spec.inner)
}

describe('runLine', () => {
  beforeEach(() => {
    strip.says = 'Done in 58 min, $2.31'
    strip.asked.length = 0
  })

  it('says the run in the strip’s own sentence, asked for that run on its graph, then how far work got', () => {
    // "A line to finish": nothing leads to Staging, so in a whole day no work comes there or to Production behind it.
    const { graph, run } = worked(lineToFinishDoc(), DAY)
    expect(runLine(run, graph)).toBe('From this run: Done in 58 min, $2.31. Work came to 9 of 11 shapes.')
    expect(strip.asked).toHaveLength(1)
    expect(strip.asked[0][0]).toBe(run)
    expect(strip.asked[0][1]).toBe(graph)
  })

  it('where nothing in the drawing says how work runs, asks the strip so and says how far work got once', () => {
    const { graph, run } = worked(lineToFinishDoc(), DAY)
    strip.says = 'Work came to 9 of 11 shapes'
    expect(runLine(run, graph, false)).toBe('From this run: Work came to 9 of 11 shapes.')
    expect(strip.asked).toEqual([[run, graph, false]])
  })

  it('ends the strip’s sentence with a full stop only where it has no end of its own', () => {
    const { graph, run } = worked(doorwayDoc(), ONE, 'in')
    strip.says = '1 failed after 9 min.'
    expect(runLine(run, graph)).toBe('From this run: 1 failed after 9 min. Work came to 3 of 3 shapes.')
    strip.says = 'Working it out…'
    expect(runLine(run, graph)).toBe('From this run: Working it out… Work came to 3 of 3 shapes.')
    strip.says = 'Done in 1 min, $2'
    expect(runLine(run, graph)).toBe('From this run: Done in 1 min, $2. Work came to 3 of 3 shapes.')
  })

  it('counts the shapes of the main diagram that take part, and no others', () => {
    // The doorway with a zone beside it, and a shape that nothing leads to.
    const { graph, run } = worked(doorwayDoc([{ id: 'zone', kind: 'zone', label: 'A zone' }, { id: 'spare', label: 'Spare', by: 'system' }]), DAY)
    const stations = [...graph.stations.values()]
    const named = (label: string) => stations.find((station) => station.label === label)!
    // The zone is read and takes no part: it is not one of the six.
    expect(named('A zone').role).toBe('none')
    // The three shapes inside Build and the three inside Build again all have work in the record: none is counted.
    const inside = stations.filter((station) => station.parent !== null)
    expect(inside.map((station) => graph.stations.get(station.parent ?? '')?.label).sort()).toEqual(['Build', 'Build', 'Build', 'Build again', 'Build again', 'Build again'])
    for (const station of inside) expect(run.stations[station.id].arrived).toBeGreaterThan(0)
    // The five of the line are all come to in a day, what fails inside too; the spare shape is counted and never come to.
    expect(run.stations[named('Someone looks').id].arrived).toBeGreaterThan(0)
    expect(run.stations[named('Spare').id].arrived).toBe(0)
    expect(runLine(run, graph)).toBe('From this run: Done in 58 min, $2.31. Work came to 5 of 6 shapes.')
  })

  it('counts the shapes of an inner diagram that was run alone: it is that run’s main diagram', () => {
    // The diagram inside Build, read by itself: its three shapes are inside no other shape, and none of the five outside is there.
    const { graph, run } = worked(doorwayDoc(), ONE, 'in')
    expect([...graph.stations.values()].map((station) => [station.label, station.diagram, station.parent])).toEqual([
      ['Start', 'in', null],
      ['Compile', 'in', null],
      ['Test', 'in', null],
    ])
    expect(runLine(run, graph)).toBe('From this run: Done in 58 min, $2.31. Work came to 3 of 3 shapes.')
  })

  it('says one shape as one shape', () => {
    // The doorway's first shape alone: work starts there and ends there.
    const { graph, run } = worked(factoryDoc(doorway().shapes.slice(0, 1), []), ONE)
    expect(runLine(run, graph)).toBe('From this run: Done in 58 min, $2.31. Work came to 1 of 1 shape.')
  })

  it('leaves the count out when no shape takes part', () => {
    // A zone and nothing else: the engine reads it, and no work enters.
    const { graph, run } = worked(factoryDoc([{ id: 'zone', kind: 'zone', label: 'A zone' }], []), ONE)
    expect(graph.stations.size).toBe(1)
    expect(run.items).toEqual([])
    strip.says = 'No work entered.'
    expect(runLine(run, graph)).toBe('From this run: No work entered.')
    strip.says = 'No work entered'
    expect(runLine(run, graph)).toBe('From this run: No work entered.')
  })

  it('counts what the engine worked out on the factory with gaps', () => {
    const doc = gapsDoc()
    const graph = readFactory(doc)
    const run = simulate(graph, BUILT_IN_SCENARIOS[0])
    const part = [...graph.stations.values()].filter((s) => s.diagram === null && s.role !== 'none')
    const reached = part.filter((s) => (run.stations[s.id]?.arrived ?? 0) > 0)
    expect(part.length).toBe(11)
    expect(reached.length).toBeGreaterThan(0)
    expect(runLine(run, graph)).toMatch(new RegExp(`^From this run: .+ Work came to ${reached.length} of 11 shapes\\.$`))
  })
})

describe('whereWords and nameOfRef', () => {
  function docWithInside() {
    const doc = createDocument('Test')
    const hidden = createLayer('Delivery', 1, 'hidden')
    hidden.visible = false
    doc.layers.push(hidden)
    const base = doc.layers[0].id
    doc.nodes.ci = createNode({ id: 'ci', concept: 'ci-pipeline', layerId: base, x: 0, z: 0, label: 'CI\npipeline' })
    doc.nodes.staging = createNode({ id: 'staging', concept: 'staging', layerId: 'hidden', x: 200, z: 0, label: 'Staging' })
    doc.nodes.blank = createNode({ id: 'blank', kind: 'box', layerId: base, x: 400, z: 0, label: '   ' })
    doc.edges.plain = createEdge({ id: 'plain', source: 'ci', target: 'staging' })
    doc.edges.named = createEdge({ id: 'named', source: 'staging', target: 'ci', label: 'rolled  back' })
    doc.edges.toBlank = createEdge({ id: 'toBlank', source: 'ci', target: 'blank' })
    const inside = newSubDiagram('Inside CI', 'g1')
    const quiet = createLayer('Quiet', 1, 'quiet')
    quiet.visible = false
    inside.layers.push(quiet)
    inside.nodes.lint = createNode({ id: 'lint', concept: 'linter', layerId: inside.layers[0].id, x: 0, z: 0, label: 'Lint' })
    inside.nodes.build = createNode({ id: 'build', concept: 'build', layerId: 'quiet', x: 200, z: 0, label: 'Build' })
    inside.edges.step = createEdge({ id: 'step', source: 'lint', target: 'build' })
    doc.diagrams = { g1: inside }
    doc.nodes.ci.explodesTo = 'g1'
    return doc
  }
  const at = (ref: Finding['at']) => finding('x', 'warning', { at: ref })

  it('says nothing for a finding in plain view, or about a scenario', () => {
    const doc = docWithInside()
    expect(whereWords(doc, at({ node: 'ci' }))).toBe('')
    expect(whereWords(doc, at({ edge: 'toBlank' }))).toBe('')
    expect(whereWords(doc, at({ scenario: 's1', step: 't1' }))).toBe('')
  })

  it('names the hidden layer a finding is on', () => {
    const doc = docWithInside()
    expect(whereWords(doc, at({ node: 'staging' }))).toBe('on the hidden layer Delivery')
    // A connector is where it starts.
    expect(whereWords(doc, at({ edge: 'named' }))).toBe('on the hidden layer Delivery')
    expect(whereWords(doc, at({ edge: 'plain' }))).toBe('')
  })

  it('names the diagram a finding is inside, and its hidden layer too', () => {
    const doc = docWithInside()
    expect(whereWords(doc, at({ node: 'lint', diagram: 'g1' }))).toBe('in Inside CI')
    expect(whereWords(doc, at({ edge: 'step', diagram: 'g1' }))).toBe('in Inside CI')
    expect(whereWords(doc, at({ node: 'build', diagram: 'g1' }))).toBe('in Inside CI, on the hidden layer Quiet')
  })

  it('names shapes on one line, and a connector by its label or by its two ends', () => {
    const doc = docWithInside()
    expect(nameOfRef(doc, { node: 'ci' })).toBe('CI pipeline')
    expect(nameOfRef(doc, { node: 'blank' })).toBe('A shape with no name')
    expect(nameOfRef(doc, { node: 'gone' })).toBe('A shape with no name')
    expect(nameOfRef(doc, { node: 'lint', diagram: 'g1' })).toBe('Lint')
    expect(nameOfRef(doc, { edge: 'plain' })).toBe('CI pipeline to Staging')
    expect(nameOfRef(doc, { edge: 'named' })).toBe('rolled back')
    expect(nameOfRef(doc, { edge: 'toBlank' })).toBe('CI pipeline to a shape with no name')
    expect(nameOfRef(doc, { edge: 'step', diagram: 'g1' })).toBe('Lint to Build')
    expect(nameOfRef(doc, { edge: 'gone' })).toBe('A connector')
  })
})

describe('emptyWords', () => {
  /** A drawing of concept shapes on layers given bottom to top, joined by hand-offs. */
  function drawing(layers: string[], shapes: Array<[id: string, concept: string, layer: string, x: number, z: number]>, handOffs: Array<[string, string]>) {
    const doc = createDocument('Test')
    doc.layers = layers.map((name, index) => createLayer(name, index, name))
    doc.groundLayerId = doc.layers[0].id
    for (const [id, concept, layerId, x, z] of shapes) doc.nodes[id] = createNode({ id, concept, layerId, x, z, label: id })
    for (const [source, target] of handOffs) {
      const edge = createEdge({ id: `${source}-${target}`, source, target })
      edge.factory = { role: 'flow' }
      doc.edges[edge.id] = edge
    }
    return doc
  }

  it('invites to draw on a diagram with no shape', () => {
    const doc = createDocument('Test')
    expect(emptyWords(doc, readFactory(doc))).toEqual({
      title: 'Nothing to check yet',
      hint: 'Draw a few parts, or open an example.',
      action: 'examples',
      invites: false,
    })
  })

  it('has nothing to check either on a diagram where no shape takes part in a run', () => {
    const doc = createDocument('Notes only')
    const layerId = doc.layers[0].id
    doc.nodes.note = createNode({ id: 'note', kind: 'note', layerId, x: 0, z: 0, label: 'A note' })
    doc.nodes.zone = createNode({ id: 'zone', kind: 'zone', layerId, x: 300, z: 0, label: 'A zone' })
    const graph = readFactory(doc)
    expect(readDrawing(doc, graph)).toEqual(['No shape takes part in a run yet.'])
    expect(emptyWords(doc, graph)).toEqual({
      title: 'Nothing to check yet',
      hint: 'Draw a few parts, or open an example.',
      action: 'examples',
      invites: false,
    })
  })

  it('names where work starts and where it can get to', () => {
    const doc = gapsDoc()
    expect(emptyWords(doc, readFactory(doc))).toEqual({
      title: 'Nothing to fix',
      hint: 'Work starts at Chat message and can reach Production.',
      action: 'try',
      invites: true,
    })
  })

  it('says the same with the mark `factory.picture` as without it: where work starts and ends, and offers to try it', () => {
    const doc = gapsDoc()
    const unmarked = emptyWords(doc, readFactory(doc))
    doc.factory = { ...factoryOf(doc), picture: true }
    expect(emptyWords(doc, readFactory(doc))).toEqual(unmarked)
    expect(unmarked).toMatchObject({ action: 'try', invites: true })
  })

  it('says on a marked drawing where nothing starts work that nothing does, as without the mark', () => {
    const doc = createDocument('Test')
    doc.nodes.box = createNode({ id: 'box', kind: 'box', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A box' })
    doc.factory = { ...factoryOf(doc), picture: true }
    expect(emptyWords(doc, readFactory(doc))).toEqual({ title: 'Nothing to fix', hint: 'Nothing starts work yet.', action: 'try', invites: false })
  })

  it('still offers the examples on a marked drawing where no shape takes part in a run', () => {
    const doc = createDocument('Test')
    doc.factory = { ...factoryOf(doc), picture: true }
    expect(emptyWords(doc, readFactory(doc)).action).toBe('examples')
  })

  it('says so when nothing starts work, and does not invite to try it', () => {
    const doc = createDocument('Test')
    doc.nodes.note = createNode({ id: 'note', kind: 'box', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A box' })
    const graph = readFactory(doc)
    expect(readDrawing(doc, graph)[1]).toBe('Nothing starts work yet.')
    expect(emptyWords(doc, graph)).toEqual({ title: 'Nothing to fix', hint: 'Nothing starts work yet.', action: 'try', invites: false })
  })

  it('names a shape a person made the start, as the line above it does, and invites to try it', () => {
    const doc = drawing(
      ['Line'],
      [
        ['Coding agent', 'ephemeral-agent', 'Line', 0, 0],
        ['Pull request', 'pull-request', 'Line', 240, 0],
        ['Reviewer', 'reviewer', 'Line', 480, 0],
      ],
      [
        ['Coding agent', 'Pull request'],
        ['Pull request', 'Reviewer'],
      ],
    )
    // No trigger: the agent only stands in as the start, which the list says as a thing to fix.
    const before = readFactory(doc)
    expect(before.problems.map((problem) => problem.code)).toContain('noSource')
    expect(readDrawing(doc, before)[1]).toBe('Nothing starts work yet.')
    expect(emptyWords(doc, before)).toEqual({ title: 'Nothing to fix', hint: 'Nothing starts work yet.', action: 'try', invites: false })

    // The advice's own fix, "Make Coding agent the start": the person says it is meant to start work.
    const found = adviseFactory(doc, before, BUILT_IN_SCENARIOS[0]).find((one) => one.code === 'noSource')
    const make = found?.fixes.find((one) => one.id === 'makeStart')
    expect(make?.label).toBe('Make Coding agent the start')
    make!.apply(doc)

    // The engine goes on knowing the shape as one that stands in; the drawing reads as one that starts there.
    const graph = readFactory(doc)
    expect(graph.problems.map((problem) => problem.code)).toContain('noSource')
    expect(adviseFactory(doc, graph, BUILT_IN_SCENARIOS[0]).filter((one) => one.code === 'noSource')).toEqual([])
    expect(readDrawing(doc, graph)[1]).toBe('Work starts at Coding agent and ends at Reviewer.')
    expect(emptyWords(doc, graph)).toEqual({
      title: 'Nothing to fix',
      hint: 'Work starts at Coding agent and can reach Reviewer.',
      action: 'try',
      invites: true,
    })
  })

  it('names several starts as the line above it does: with the comma that parts the two "and"', () => {
    const doc = drawing(
      ['Line'],
      [
        ['Chat', 'chat-message', 'Line', 0, 0],
        ['Hook', 'webhook', 'Line', 240, 0],
        ['Clock', 'schedule', 'Line', 480, 0],
        ['Live', 'production', 'Line', 720, 0],
      ],
      [
        ['Chat', 'Live'],
        ['Hook', 'Live'],
        ['Clock', 'Live'],
      ],
    )
    const graph = readFactory(doc)
    expect(readDrawing(doc, graph)[1]).toBe('Work starts at Chat, Hook and Clock, and ends at Live.')
    expect(emptyWords(doc, graph).hint).toBe('Work starts at Chat, Hook and Clock, and can reach Live.')
  })

  it('counts more than four ends, as the line above it does', () => {
    const ends = ['End 1', 'End 2', 'End 3', 'End 4', 'End 5', 'End 6']
    const doc = drawing(
      ['Line'],
      [['Chat', 'chat-message', 'Line', 0, 0], ...ends.map((id, index): [string, string, string, number, number] => [id, 'traces', 'Line', 240 * (index + 1), 200])],
      ends.map((id): [string, string] => ['Chat', id]),
    )
    const graph = readFactory(doc)
    expect(readDrawing(doc, graph)[1]).toBe('Work starts at Chat and ends at 6 shapes.')
    expect(emptyWords(doc, graph).hint).toBe('Work starts at Chat and can reach 6 shapes.')
  })

  it('names starts and ends in reading order: the top layer first, whatever was drawn first', () => {
    // The ground layer's trigger and end are drawn first and stand further north than the top layer's.
    const doc = drawing(
      ['Ground', 'Top'],
      [
        ['Ground trigger', 'chat-message', 'Ground', 0, -400],
        ['Ground end', 'production', 'Ground', 480, -400],
        ['Top trigger', 'webhook', 'Top', 0, 0],
        ['Top end', 'production', 'Top', 480, 0],
      ],
      [
        ['Ground trigger', 'Ground end'],
        ['Top trigger', 'Top end'],
      ],
    )
    const graph = readFactory(doc)
    expect(readDrawing(doc, graph)[1]).toBe('Work starts at Top trigger and Ground trigger, and ends at Top end and Ground end.')
    expect(emptyWords(doc, graph).hint).toBe('Work starts at Top trigger and Ground trigger, and can reach Top end and Ground end.')
  })
})

/* --------------------------------------------------- the real list of the walk */

describe('"A line to finish", through the real advice', () => {
  /** The starter made with gaps (docs/design/ai-factory-spec.md, 7.4, H), read afresh: ids are the advice's own. */
  function listed(doc = lineToFinishDoc()) {
    const findings = adviseFactory(doc, readFactory(doc), BUILT_IN_SCENARIOS[0])
    const rows = listRows(findings, options({ where: (f) => whereWords(doc, f) }))
    const worth = rows.filter((row): row is FindingRow => row.type === 'finding' && row.finding.level === 'warning')
    return { findings, rows, worth }
  }

  it('lists three rows under "Worth fixing", in the order of the line, and nothing that will not run', () => {
    const { rows, worth } = listed()
    expect(rows.filter((row) => row.type === 'group' && row.level === 'error')).toEqual([])
    expect(rows[0]).toMatchObject({ type: 'group', level: 'warning', words: 'Worth fixing', count: 3, folds: false })
    expect(worth.map((row) => row.finding.say)).toEqual([
      'Work can go round Coding agent, Pull request, CI pipeline and Reviewer for ever.',
      'CI pipeline can end as failed, and failed work has no way on: it would end there, failed.',
      'No work can get to Staging and Production.',
    ])
    // The three are the first rows after their heading, as the list shows them.
    expect(rows.slice(1, 4)).toEqual(worth)
    // All in plain view, and each names what it is about in its sentence: nothing to say after it, nothing to unfold.
    expect(worth.map((row) => [row.where, row.unfolds])).toEqual([
      ['', false],
      ['', false],
      ['', false],
    ])
  })

  it('leads each row with the fix of the specification: the one a row always shows', () => {
    const { worth } = listed()
    expect(worth.map((row) => rowControls(row, 1)[0])).toMatchObject([
      { type: 'fix', lead: true, fix: { label: 'Give up after 3 laps at Coding agent' } },
      { type: 'fix', lead: true, fix: { label: 'Send failed work back to Coding agent' } },
      { type: 'fix', lead: true, fix: { label: 'Hand work to Staging from Main branch' } },
    ])
  })

  it('keeps each of the three to its first fix in a window of 1280 px, the others in "More" in their order', () => {
    const { worth } = listed()
    for (const row of worth) {
      const { fixes } = row.finding
      expect(fixes.length).toBeGreaterThan(1)
      // Widths with room for every fix: it is the window that folds them, not the row.
      const shown = fixesShown({ room: 5000, sentence: 600, fixes: fixes.map(() => 200), more: 60, names: 0, gap: 6 }, 1280)
      expect(rowControls(row, shown)).toEqual([
        { type: 'fix', fix: fixes[0], lead: true },
        { type: 'more', fixes: fixes.slice(1) },
      ])
    }
  })

  it('stops the keys at the three rows, and at the heading of the ideas when the drawing has any', () => {
    const { findings, rows, worth } = listed()
    const ideas = findings.filter((f) => f.level === 'hint')
    const stops = stopsOf(rows)
    expect(stops.slice(0, 3)).toEqual(worth.map((row) => row.key))
    expect(stops).toHaveLength(ideas.length > 0 ? 4 : 3)
    if (ideas.length > 0) expect(rows.at(-1)).toMatchObject({ type: 'group', level: 'hint', words: 'Ideas', count: ideas.length, folded: true })
  })

  it('says where a finding is once its layer is hidden', () => {
    const hidden = lineToFinishDoc()
    hidden.layers[0].visible = false
    const { worth } = listed(hidden)
    expect(worth).toHaveLength(3)
    for (const row of worth) expect(row.where).toBe('on the hidden layer The line')
  })
})

describe('the ideas of the factory with gaps, through the real advice', () => {
  function listed(more: Partial<ListOptions> = {}) {
    const doc = gapsDoc()
    const findings = adviseFactory(doc, readFactory(doc), BUILT_IN_SCENARIOS[0])
    return { findings, ideas: findings.filter((f) => f.level === 'hint'), rows: listRows(findings, options(more)) }
  }

  it('keeps them folded under one heading with their count, until they are asked for', () => {
    const { ideas, rows } = listed()
    expect(ideas.length).toBeGreaterThan(0)
    expect(rows.find((row) => row.type === 'group' && row.level === 'hint')).toMatchObject({ words: 'Ideas', count: ideas.length, folds: true, folded: true })
    expect(rows.filter((row) => row.type === 'finding' && row.finding.level === 'hint')).toEqual([])
  })

  it('shows them when asked, each a row the keys stop at', () => {
    const { findings, ideas, rows } = listed({ showIdeas: true })
    const shown = rows.filter((row): row is FindingRow => row.type === 'finding')
    expect(shown.map((row) => row.finding.id)).toEqual(expect.arrayContaining(ideas.map((f) => f.id)))
    expect(shown).toHaveLength(findings.length)
    expect(stopsOf(rows)).toEqual(shown.map((row) => row.key))
  })
})
