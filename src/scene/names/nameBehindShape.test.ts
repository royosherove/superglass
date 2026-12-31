import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { layOutNames, NAME_BEHIND_MOST, NAME_FAR, namePlaces, sizeBehind } from './nameRules'
import type { NameAsk, NameStage } from './nameRules'

/** A name that the body of another shape hides where it lies: the bench of a bakery, and an oven that stands before it. */
const BENCH: Box = { x: 400, y: 300, width: 120, height: 90 }
const OVEN: Box = { x: 330, y: 380, width: 130, height: 100 }
const ask = (over: Partial<NameAsk> = {}): NameAsk => ({ id: 'bench', width: 60, height: 20, lies: 'under', shape: BENCH, behind: true, ...over })
const stage = (over: Partial<NameStage> = {}): NameStage => ({ frame: { width: 1000, height: 800 }, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: 'bench', box: BENCH }, { id: 'oven', box: OVEN }], ...over })
const placed = (asks: NameAsk[], on: NameStage) => [...layOutNames(asks, on).names.values()].map(({ id, place }) => [id, place])
const quad = ({ x, y, width, height }: Box) => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]

describe('the place of a name that a shape hides', () => {
  it('is over its shape first and under it last, and never on its face', () => {
    expect(namePlaces(ask()).map(({ place }) => place)).toEqual(['over', 'right', 'left', 'under'])
    expect(namePlaces(ask({ lies: 'face' })).map(({ place }) => place)).toEqual(['over', 'right', 'left', 'under'])
    expect(namePlaces(ask({ behind: undefined })).map(({ place }) => place)).toEqual(['under', 'over', 'right', 'left'])
    expect(placed([ask()], stage())).toEqual([['bench', 'over']])
  })

  it('is on no other shape while one of its places is free of them', () => {
    const shelf: Box = { x: 380, y: 200, width: 160, height: 90 }
    const on = stage({ shapes: [{ id: 'bench', box: BENCH }, { id: 'oven', box: OVEN }, { id: 'shelf', box: shelf }] })
    expect(placed([ask()], on)).toEqual([['bench', 'right']])
    // With no place clear of the shapes it stands where a small name may: on no more than a third of one.
    const wall: Box = { x: 523, y: 300, width: 400, height: 90 }
    const west: Box = { x: 0, y: 300, width: 397, height: 60 }
    expect(placed([ask()], { ...on, shapes: [...on.shapes, { id: 'wall', box: wall }, { id: 'west', box: west }] })).toHaveLength(1)
  })

  it('reads as its shape’s where it begins at the edge of it, also with the middle of another shape nearer; no small name does', () => {
    const near: Box = { x: 520, y: 400, width: 60, height: 60 }
    const long = { width: 170, was: 'right' as const }
    const on = stage({ shapes: [{ id: 'bench', box: BENCH }, { id: 'near', box: near }] })
    expect(placed([ask(long)], on)).toEqual([['bench', 'right']])
    expect(placed([ask({ ...long, hand: true })], on)).toEqual([['bench', 'right']])
    expect(placed([ask({ ...long, behind: undefined })], on)).toEqual([['bench', 'under']])
  })

  it('keeps clear of the names that stay as they are drawn; a small name is not asked that', () => {
    const [over] = namePlaces(ask())
    const asDrawn = [quad(over.box)]
    expect(placed([ask()], stage({ asDrawn }))).toEqual([['bench', 'right']])
    const small = ask({ behind: undefined, id: 'bench', was: 'over' })
    expect(placed([small], stage({ asDrawn }))).toEqual([['bench', 'over']])
  })

  it('leaves it hidden where no place is free', () => {
    const all = namePlaces(ask()).map(({ box }) => quad({ x: box.x - NAME_FAR, y: box.y - NAME_FAR, width: box.width + 2 * NAME_FAR, height: box.height + 2 * NAME_FAR }))
    const { names, why } = layOutNames([ask()], stage({ asDrawn: all }))
    expect(names.size).toBe(0)
    expect(why.get('bench')).toContain('a name that stays')
  })
})

describe('the size of a name that a shape hides', () => {
  it('is the size it is seen at where it lies, no smaller than any readable name and with a most', () => {
    expect(sizeBehind(13.4, 14)).toBe(13)
    expect(sizeBehind(8, 14)).toBe(11)
    expect(sizeBehind(40, 14)).toBe(NAME_BEHIND_MOST)
    // A name that the drawing has smaller than that is not made larger for being small.
    expect(sizeBehind(7, 9)).toBe(9)
  })
})
