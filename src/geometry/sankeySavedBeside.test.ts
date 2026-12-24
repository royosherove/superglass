import { describe, expect, it } from 'vitest'
import type { ArchDocument, SankeyHand, Vec2 } from '../model/types'
import { hundredth } from './sankeyLaid'
import { at, evenly, notAsLaid, putAt, said, sandPlaced } from './testing/kilnSankey'
import { opened } from './testing/sankeys'

/**
 * A saved drawing is opened with no hand, so it opens as it was saved: a bar that stands by hand a hair beside
 * where its Sankey would lay it stays by hand there, and so does one whose entry says a hundredth.
 */

/** The kiln as a file says it: Sand at a place, with an entry that says how far that is across the flow from its place in the even stack. */
function saved(place: (start: ArchDocument) => Vec2): { file: string; entry: SankeyHand; place: Vec2 } {
  const { start, placed } = sandPlaced()
  const stands = place(start)
  const entry = { z: hundredth(stands.z - evenly(start, 'Sand')) }
  const written = putAt(placed, 'Sand', stands)
  const drawing = opened({ ...written, sankeys: { sk1: { ...written.sankeys!.sk1, hand: { Sand: entry } } } })
  return { file: JSON.stringify(drawing), entry, place: stands }
}

describe.each([
  { what: 'stands by hand a hair beside where its Sankey would lay it', place: (start: ArchDocument): Vec2 => ({ x: at(start, 'Sand').x, z: at(start, 'Sand').z + 4 }) },
  { what: 'says a hundredth across the flow from its place in the even stack', place: (start: ArchDocument): Vec2 => ({ x: at(start, 'Sand').x, z: hundredth(evenly(start, 'Sand') + 0.01) }) },
])('a saved drawing whose bar $what', ({ place }) => {
  it('opens to the letter as it was saved, twice: the bar stands by hand where the file has it', () => {
    const { file, entry, place: stands } = saved(place)
    const first = opened(JSON.parse(file) as ArchDocument)
    expect(JSON.stringify(first)).toBe(file)
    expect(said(first)).toEqual({ Sand: entry })
    expect(at(first, 'Sand')).toEqual(stands)
    expect(notAsLaid(first)).toEqual([])
    const second = opened(JSON.parse(JSON.stringify(first)) as ArchDocument)
    expect(JSON.stringify(second)).toBe(file)
  })
})
