import { describe, expect, it, vi } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { layOutNames, nameBlock, namePlaces } from './nameRules'
import type { NameAsk, NameLayout, NameStage } from './nameRules'
import { roomBeforeMark, titleLines } from './titleMark'

/*
 * A zone that opens a diagram wears a mark in its north-east corner. Its readable title keeps clear of that
 * mark: it breaks again before it, and where not even a word fits before it the title takes another place.
 */

vi.mock('../bridge', () => ({ bridge: { root: null }, invalidate: vi.fn() }))

const FRAME = { width: 932, height: 614 }
/** A zone of 100 x 60 px whose north-west corner is seen at (200, 200), and its title of 85 x 16 px. */
const ZONE: Box = { x: 200, y: 200, width: 100, height: 60 }
/** The mark of that zone as it is seen: 20 px across, tucked into the zone's north-east corner. */
const MARK: Box = { x: 277, y: 203, width: 20, height: 20 }
/** What a title is asked with where its zone wears the mark: the mark, and the block of the lines the document breaks. */
const worn = (drawn = { width: 85, height: 16 }): Pick<NameAsk, 'mark'> => ({ mark: { box: MARK, drawn } })
const title = (more: Partial<NameAsk> = {}): NameAsk => ({
  id: 'zone',
  width: 85,
  height: 16,
  lies: 'corner',
  shape: ZONE,
  corners: [
    { x: 200, y: 200 },
    { x: 300, y: 200 },
    { x: 300, y: 260 },
    { x: 200, y: 260 },
  ],
  ...more,
})
const stage = (given: Partial<NameStage> = {}): NameStage => ({ frame: FRAME, before: [], signs: [], tabs: [], lines: [], shapes: [], ...given })
/** A drawing's two layouts, as the stage runs them: the names in hand, then every other name. */
const laidOut = (asks: readonly NameAsk[], on: NameStage): NameLayout => layOutNames(asks, on, { phase: 'second', from: layOutNames(asks, on, { phase: 'first' }) })
const placesOf = (ask: NameAsk): string[] => namePlaces(ask).map(({ place }) => place)

/** Words of 6 px a letter at a size of 11 px. */
const SIZE = 11
const widthOf = (line: string): number => line.length * 6
/** The block that lines take on the stage. */
const blockOf = (lines: readonly string[]) => nameBlock(lines.map(widthOf), SIZE)

describe('the readable title of a zone that wears a picture before it', () => {
  const cornerOf = (ask: NameAsk) => namePlaces(ask).find(({ place }) => place === 'corner')?.box

  it('begins in its corner past the picture as it is seen, and at its other places where it did', () => {
    const [bare, signed] = [title(), title({ picture: 22 })]
    expect(cornerOf(signed)).toEqual({ ...cornerOf(bare), x: cornerOf(bare)!.x + 22 })
    expect(namePlaces(signed).filter(({ place }) => place !== 'corner')).toEqual(namePlaces(bare).filter(({ place }) => place !== 'corner'))
  })

  it('has that much less room before the mark of a zone that opens a diagram', () => {
    expect(roomBeforeMark(title(worn()))).toBe(70)
    expect(roomBeforeMark(title({ picture: 22, ...worn() }))).toBe(48)
  })
})

describe('the readable title of a zone that wears a mark', () => {
  it('does not stand in its corner where its box would reach the mark: it takes the next of its places', () => {
    expect(placesOf(title(worn()))).toEqual(['above', 'south-west'])
    expect(laidOut([title(worn())], stage()).names.get('zone')?.place).toBe('above')
  })

  it('never stands in the north-east corner, which is the mark’s', () => {
    expect(placesOf(title({ width: 40, ...worn() }))).toEqual(['corner', 'above', 'south-west'])
    // Something stands on its corner and over its zone: the title goes south-west, not to the mark.
    const taken: Box[] = [
      { x: 196, y: 196, width: 60, height: 30 },
      { x: 150, y: 170, width: 100, height: 25 },
    ]
    expect(laidOut([title({ width: 40, ...worn({ width: 40, height: 16 }) })], stage({ before: taken })).names.get('zone')?.place).toBe('south-west')
  })

  it('has room in its corner up to the names’ air before the mark', () => {
    // The corner’s box begins at x 204 and the mark at 277: 2 px of air, and half a pixel for the whole pixel the box begins on.
    expect(roomBeforeMark(title(worn()))).toBe(70)
    expect(roomBeforeMark(title({ width: 40, ...worn() }))).toBe(Number.POSITIVE_INFINITY)
  })

  it('fits after one more break: the line that would reach the mark breaks before it, and the title stands in its corner', () => {
    const drawn = ['Dock', 'in the street']
    const room = roomBeforeMark(title({ ...blockOf(drawn), ...worn(blockOf(drawn)) }))
    const lines = titleLines(drawn, room, 'corner', SIZE, widthOf)
    expect(lines).toEqual(['Dock', 'in the', 'street'])
    // Before it is drawn anywhere it has the same lines: its corner is the first place it tries.
    expect(titleLines(drawn, room, null, SIZE, widthOf)).toEqual(lines)
    const again = title({ ...blockOf(lines ?? drawn), ...worn(blockOf(drawn)) })
    expect(again.width).toBeLessThanOrEqual(room)
    expect(laidOut([again], stage()).names.get('zone')?.place).toBe('corner')
  })

  it('is not cut inside a word: where its longest word finds no room before the mark it keeps its lines', () => {
    expect(titleLines(['Kubernetes cluster'], 50, null, SIZE, widthOf)).toEqual(['Kubernetes cluster'])
    expect(titleLines(['Kubernetes cluster'], 62, null, SIZE, widthOf)).toEqual(['Kubernetes', 'cluster'])
  })

  it('goes from its corner as it is: while it is still drawn there it is not given lines that would reach the mark', () => {
    expect(titleLines(['Kubernetes cluster'], 50, 'corner', SIZE, widthOf)).toBeNull()
  })

  it('at another of its places it has the lines the document breaks: the mark is not in their way there', () => {
    expect(titleLines(['Dock', 'in the street'], 70, 'above', SIZE, widthOf)).toEqual(['Dock', 'in the street'])
  })

  it('away from its corner is asked by the block of the lines the document breaks, whatever its block in the corner', () => {
    // In its corner on three short lines, 40 x 42 px; as the document breaks it, 85 x 16 px.
    expect(namePlaces(title({ width: 40, height: 42, ...worn() }))).toEqual([
      { place: 'corner', box: { x: 204, y: 203, width: 40, height: 42 } },
      { place: 'above', box: { x: 158, y: 181, width: 85, height: 16 } },
      { place: 'south-west', box: { x: 204, y: 263, width: 85, height: 16 } },
    ])
  })

  it('has the lines the document breaks where they keep clear of the mark as they are', () => {
    expect(titleLines(['Dock', 'in the street'], Number.POSITIVE_INFINITY, 'corner', SIZE, widthOf)).toEqual(['Dock', 'in the street'])
  })
})

describe('the readable title of a zone that wears no mark', () => {
  it('has its four places, each where it was', () => {
    expect(namePlaces(title())).toEqual([
      { place: 'corner', box: { x: 204, y: 203, width: 85, height: 16 } },
      { place: 'above', box: { x: 158, y: 181, width: 85, height: 16 } },
      { place: 'north-east', box: { x: 211, y: 203, width: 85, height: 16 } },
      { place: 'south-west', box: { x: 204, y: 263, width: 85, height: 16 } },
    ])
  })

  it('is asked for no room and stands in its corner', () => {
    expect(roomBeforeMark(title())).toBe(Number.POSITIVE_INFINITY)
    expect(laidOut([title()], stage()).names.get('zone')?.place).toBe('corner')
  })
})
