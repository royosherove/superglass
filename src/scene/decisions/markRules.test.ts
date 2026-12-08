import { describe, expect, it } from 'vitest'
import { addDecision, changeDecision, decisionsOf } from '../../model/decisions'
import { about, drawing, fields } from '../../model/decisions.testkit'
import type { ArchDocument } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { taggedShapes, tagLetters, tagRoom, tagSeats, tagSize, tagsStand } from './markRules'

const FRAME = { width: 1280, height: 720 }
/** A shape seen with its south-west corner at (400, 300) and its north-east at (520, 240). */
const CORNERS = [{ x: 400, y: 300 }, { x: 520, y: 240 }]
/** A tag at its full size, as it is at 100 per cent and nearer. */
const FULL = { ...tagSize('D1'), plain: false }
const seats = () => tagSeats(CORNERS, FULL)
const boxAt = (place: number): Box => seats()[place]!.box
/** The room a shape of 160 by 100 units takes on the page where one unit takes `unit` pixels. */
const shapeAt = (unit: number): Box => ({ x: 400, y: 200, width: 160 * unit, height: 100 * unit })
/** Something that stands on a place: a flag, a breakpoint's mark, a wait's sign, a readable name, the cloud. */
const on = (place: number): Box => ({ x: boxAt(place).x + 4, y: boxAt(place).y + 4, width: 30, height: 12 })

/** The place one tag takes among what is taken and the shapes of the drawing; `was`: the place it held. */
const stands = (of: ReturnType<typeof tagSeats>, taken: Box[], was: number | null = null, rooms: Array<[string, Box]> = []) =>
  tagsStand([{ id: 'a', room: FULL, seats: of }], { taken, rooms: new Map(rooms), frame: FRAME }, new Map(was === null ? [] : [['a', { place: was, room: FULL }]]), new Set()).get('a')?.place ?? null
/** The tag of the shape "a", as the stage reads it. */
const tagOfA = (doc: ArchDocument) => taggedShapes(doc).find(({ node }) => node.id === 'a')?.tag ?? null

function recorded() {
  const doc = structuredClone(drawing())
  for (const id of ['k1', 'k2', 'k3']) addDecision(doc, id, fields(id, { about: [about(doc, { node: 'a' })] }))
  addDecision(doc, 'k4', fields('k4', { state: 'proposed', about: [about(doc, { node: 'b' }), about(doc, { edge: 'ab' })] }))
  addDecision(doc, 'k5', fields('whole drawing'))
  return doc
}

describe('what a tag says', () => {
  it('"D1" for one decision, "D1 +2" for three; the lowest number that is not replaced leads', () => {
    const first = structuredClone(drawing())
    addDecision(first, 'k1', fields('k1', { about: [about(first, { node: 'a' })] }))
    expect(tagOfA(first)?.words).toBe('D1')
    const doc = recorded()
    expect(tagOfA(doc)).toMatchObject({ words: 'D1 +2', record: { id: 'k1' } })
    changeDecision(doc, 'k1', { ...decisionsOf(doc)[0], state: 'replaced', replacedBy: 'k2' })
    expect(tagOfA(doc)).toMatchObject({ words: 'D2 +1', record: { id: 'k2' } })
  })

  it('a shape whose decisions are all replaced wears none', () => {
    const doc = structuredClone(drawing())
    addDecision(doc, 'k1', fields('k1', { state: 'replaced', about: [about(doc, { node: 'a' })] }))
    expect(tagOfA(doc)).toBeNull()
  })

  it('shapes wear tags: no connector, nothing for the whole drawing, no shape of a hidden layer', () => {
    const doc = recorded()
    expect(taggedShapes(doc).map(({ node, tag }) => `${node.id} ${tag.words} ${tag.record.state}`)).toEqual(['a D1 +2 decided', 'b D4 proposed'])
    doc.layers[0].visible = false
    expect(taggedShapes(doc)).toEqual([])
  })
})

describe('how large a tag is', () => {
  it('at 100 per cent and nearer it has its full size, wider for more words', () => {
    expect(tagRoom('D1', 1, shapeAt(1))).toEqual({ width: 29, height: 18, plain: false })
    expect(tagRoom('D1', 2.5, shapeAt(2.5))).toEqual({ width: 29, height: 18, plain: false })
    expect(tagRoom('D1 +2', 1, shapeAt(1)).width).toBeGreaterThan(29)
  })

  it('is never larger than at 100 per cent, at every zoom from 5 to 400 per cent, whatever it says', () => {
    const larger = ['D1', 'D12 +3'].flatMap((words) => {
      const full = tagSize(words)
      return Array.from({ length: 396 }, (_, n) => n + 5).filter((percent) => {
        const room = tagRoom(words, percent / 100, shapeAt(percent / 100))
        return room.width > full.width || room.height > full.height
      })
    })
    expect(larger).toEqual([])
  })

  it.each([
    [0.75, { width: 22, height: 14, plain: false }],
    [0.5, { width: 15, height: 9, plain: false }],
  ])('zoomed out it shrinks with its shape and still says its words: where a unit takes %f px', (unit, room) => {
    expect(tagRoom('D1', unit, shapeAt(unit))).toEqual(room)
    expect(tagLetters(room.height)).toBeGreaterThanOrEqual(6)
  })

  it.each([
    [0.3, 'D1', { width: 9, height: 6, plain: true }],
    [0.15, 'D1', { width: 8, height: 5, plain: true }],
    [0.15, 'D1 +2', { width: 8, height: 5, plain: true }],
  ])('where its letters could not be read it is a plain plate of one form, 8 px across at the least: a unit of %f px, "%s"', (unit, words, room) => {
    expect(tagRoom(words, unit, shapeAt(unit))).toEqual(room)
  })

  it('zoomed out it is never wider than half its shape', () => {
    const narrow: Box = { x: 400, y: 200, width: 20, height: 40 }
    expect(tagRoom('D1', 0.5, narrow).width).toBe(10)
  })

  it('beside a shape under 16 px across it is a plain mark that never goes entirely', () => {
    expect(tagRoom('D1', 0.05, shapeAt(0.05))).toEqual({ width: 4, height: 2, plain: true })
  })

  it('beside a zone, which has no room of its own, it follows the drawing\'s scale alone', () => {
    expect(tagRoom('D1', 1, undefined)).toEqual({ width: 29, height: 18, plain: false })
    expect(tagRoom('D1', 0.2, undefined)).toEqual({ width: 8, height: 5, plain: true })
  })
})

describe('where a tag stands', () => {
  it('beside the south-west corner, outside, level with it: clear of the corner\'s handle', () => {
    const [southWest] = seats()
    const { x, y, width, height } = southWest!.box
    expect(x + width).toBeLessThan(CORNERS[0].x - 4)
    expect(y + height / 2).toBe(CORNERS[0].y)
    expect(stands(seats(), [])).toBe(0)
  })

  it('beside the north-east corner where the south-west is taken', () => {
    const [, northEast] = seats()
    expect(northEast!.box.x).toBeGreaterThan(CORNERS[1].x + 4)
    expect(stands(seats(), [on(0)])).toBe(1)
  })

  it('is not drawn where both places are taken, whatever stands there', () => {
    expect(stands(seats(), [on(0), on(1)])).toBeNull()
  })

  it('is not drawn at a place the stage\'s edge cuts', () => {
    const cut = tagSeats([{ x: 6, y: 300 }, { x: 1278, y: 240 }], FULL)
    expect(stands(cut, [])).toBeNull()
  })

  it('keeps the place it holds while that is clear, and leaves it when it is taken', () => {
    expect(stands(seats(), [], 1)).toBe(1)
    expect(stands(seats(), [on(1)], 1)).toBe(0)
  })

  it('a corner behind the camera is no place', () => {
    expect(stands(tagSeats([null, null], FULL), [])).toBeNull()
    expect(stands(tagSeats([null, CORNERS[1]], FULL), [])).toBe(1)
  })

  it('keeps off a neighbour\'s shape, and not off its own', () => {
    expect(stands(seats(), [], null, [['a', on(0)]])).toBe(0)
    expect(stands(seats(), [], null, [['a', on(0)], ['b', on(0)]])).toBe(1)
    expect(stands(seats(), [], null, [['b', on(0)], ['c', on(1)]])).toBeNull()
  })

  it('two tags never lie on each other, and in 3D a shape in hand wears none', () => {
    const tags = ['a', 'b', 'c'].map((id) => ({ id, room: FULL, seats: seats() }))
    const among = { taken: [], rooms: new Map(), frame: FRAME }
    const places = (inHand: string[]) => [...tagsStand(tags, among, new Map(), new Set(inHand))].map(([id, { place }]) => [id, place])
    expect(places([])).toEqual([['a', 0], ['b', 1]])
    expect(places(['a'])).toEqual([['b', 0], ['c', 1]])
  })
})
