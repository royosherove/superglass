import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { idOn, LEVELS_STORY, levelsDrawing } from '../testing/idsOnLevels'
import type { IdsOnLevels } from '../testing/idsOnLevels'
import { applyOps } from './ops'

describe('setMovie on a drawing whose levels give their shapes the same ids', () => {
  const filmed = (ids: IdsOnLevels, at: unknown, shape: string): ArchDocument =>
    applyOps(levelsDrawing(ids), [
      { op: 'setMovie', movie: 'Filmed', story: LEVELS_STORY, make: 'auto' },
      { op: 'setMovie', movie: 'Filmed', addMark: { at, view: { frame: [shape] }, then: 'orbit', orbit: { about: shape } } },
    ] as never).doc
  const framed = (doc: ArchDocument): unknown[] => doc.factory!.movies![0].marks.flatMap(({ view, orbit }) => (typeof view === 'object' && 'frame' in view ? [view.frame, orbit?.about?.node] : []))

  it.each(['alike', 'apart'] as const)('finds a shape in the diagram of the step that the camera mark is at (ids %s)', (ids) => {
    expect(framed(filmed(ids, { step: 2, part: 0.5 }, 'Repair'))).toEqual([[idOn(ids, 'g1', 'n2')], idOn(ids, 'g1', 'n2')])
  })

  it('finds a shape of the main diagram for a mark that names no step', () => {
    expect(framed(filmed('alike', { time: 1 }, 'Front desk'))).toEqual([['n1'], 'n1'])
  })

  it('refuses a shape of the main diagram for a mark inside, where a shape there wears its id', () => {
    expect(() => filmed('alike', { step: 2 }, 'Front desk')).toThrow('"addMark.view.frame[0]" "Front desk" is a shape of the main diagram, and the step of this camera mark is in sub-diagram "g1" (g1): name a shape there.')
  })
})
