import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import type { CheckNote, Finding } from './check'
import { checkSteps } from './checkBound'
import { saidTo } from './checkShared'
import { edgeNotes } from './edgeNotes'
import { joinNotes } from './joinNotes'
import { createFromOps } from './ops'

/** How the notes on connectors end: each in something to do. The drawings are of a made-up bakery. */

const box = (id: string, x: number, z: number) => ({ op: 'addShape', id, kind: 'box', label: '', position: { x, z }, size: { width: 100, depth: 80 } })
const drawn = (rows: number, row: (at: number) => object[]): ArchDocument => createFromOps('Bakery', Array.from({ length: rows }, (_, at) => row(at)).flat() as never).doc
/** The flour comes onto the line from the oven to the counter. */
const meeting = (rows: number): ArchDocument =>
  drawn(rows, (at) => [box(`o${at}`, 0, at * 800), box(`k${at}`, 400, at * 800), box(`m${at}`, 0, at * 800 - 300), { op: 'connect', id: `bread${at}`, from: `o${at}`, to: `k${at}`, label: 'bread', fromSide: 'e', toSide: 'w' }, { op: 'connect', id: `flour${at}`, from: `m${at}`, to: `k${at}`, fromSide: 'e', toSide: 'w' }])
/** The line from the oven to the shop runs along the upper edge of the counter. */
const passing = (rows: number): ArchDocument =>
  drawn(rows, (at) => [box(`o${at}`, 0, at * 300), box(`p${at}`, 800, at * 300), box(`k${at}`, 400, at * 300), { op: 'connect', id: `bread${at}`, from: `o${at}`, to: `p${at}`, waypoints: [{ x: 300, z: at * 300 - 40 }, { x: 500, z: at * 300 - 40 }] }])

/** The notes where nothing is found in any drawing, or where every try brings something to find. */
const FAULT: Finding = { kind: 'overlap', message: 'Two racks overlap.', shapes: ['o0', 'k0'], connectors: [] }
const joins = (rows: number, clear: boolean): CheckNote[] => joinNotes(meeting(rows), undefined, checkSteps(), [], () => (clear ? [] : [FAULT]), checkSteps(Infinity))
const edges = (rows: number, clear: boolean): CheckNote[] => edgeNotes(passing(rows), undefined, checkSteps(), [], () => (clear ? [] : [FAULT]), checkSteps(Infinity))
const last = (notes: readonly CheckNote[]): string => notes[notes.length - 1].message

describe('the last note on connectors, which counts those past five', () => {
  it('says to send the operations above where a note above has one', () => {
    expect(last(joins(7, true))).toBe('2 more pairs of connectors meet so. Send the operations above, then check again.')
    expect(last(edges(6, true))).toBe('1 more connector runs along the edge of a shape so. Send the operations above, then check again.')
  })

  it('says which the others are where none above has one', () => {
    expect(last(joins(7, false))).toBe('2 more pairs of connectors meet so: flour5 with bread5 at k5, flour6 with bread6 at k6. See to those above, then check again.')
    expect(last(edges(6, false))).toBe('1 more connector runs along the edge of a shape so: bread5 at k5. See to those above, then check again.')
    expect(last(edges(14, false))).toMatch(/^9 more connectors run along the edge of a shape so: bread5 at k5, .*, bread12 at k12 and 1 more \("connectors" has every id\)\. See to those above, then check again\.$/)
  })

  it('tells whoever reads the words alone what there is to do: the option of the command, and nothing of an answer that a tool does not give', () => {
    const said = last(edges(14, false))
    expect(saidTo('command', said)).toMatch(/bread12 at k12 and 1 more \(--json has every id\)\. See to those above, then check again\.$/)
    expect(saidTo('tool', said)).toMatch(/bread12 at k12 and 1 more\. See to those above, then check again\.$/)
  })

  it('holds the ids of all of them', () => {
    const [note] = edges(14, false).slice(-1)
    expect([note.shapes.length, note.connectors!.length]).toEqual([9, 9])
  })
})

describe('the operation that a note names', () => {
  const KINDS = [
    ['leads two connectors apart', meeting, joinNotes],
    ['leads a connector clear of an edge', passing, edgeNotes],
  ] as const
  const named = (notes: readonly CheckNote[]): boolean[] => notes.map(({ message }) => message.includes('Send {"op":'))

  it.each(KINDS)('%s: it is not one that takes a finding away and brings another', (_, draw, notesOn) => {
    const other = { ...FAULT, message: 'Two shelves overlap.' }
    expect(named(notesOn(draw(1), undefined, checkSteps(), [FAULT], () => [FAULT], checkSteps(Infinity)))).toEqual([true])
    expect(named(notesOn(draw(1), undefined, checkSteps(), [FAULT], () => [other], checkSteps(Infinity)))).toEqual([false])
  })

  it.each(KINDS)('%s: it brings nothing to find sent without those before it', (_, draw, notesOn) => {
    const given = draw(2)
    const turned = ({ nodes, edges }: ArchDocument, row: number): boolean => [`bread${row}`, `flour${row}`].some((id) => edges[id] !== given.edges[id]) || nodes[`k${row}`] !== given.nodes[`k${row}`]
    const alone = (tried: ArchDocument): Finding[] => (turned(tried, 1) && !turned(tried, 0) ? [FAULT] : [])
    expect(named(notesOn(given, undefined, checkSteps(), [], () => [], checkSteps(Infinity)))).toEqual([true, true])
    expect(named(notesOn(given, undefined, checkSteps(), [], alone, checkSteps(Infinity)))).toEqual([true, false])
  })
})

it('the note of two connectors that no turn leads apart says to move a shape', () => {
  expect(joins(1, false)).toHaveLength(1)
  expect(last(joins(1, false))).toMatch(/ so it seems to end at them\. No other side of one of them is clear: move a shape\.$/)
})
