import { describe, expect, it } from 'vitest'
import type { ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { amountsWithRoom, blockAt } from './amountUnderName'
import type { AmountLies } from './amountUnderName'
import type { NamePlace, NamePut, NameStage } from './nameRules'

/* The amount of a bar of a Sankey under its readable name: only where its room is free, and never at the cost of a name. */

const NAME = { width: 40, height: 16 }
const WITH_AMOUNT = { width: 40, height: 30 }
const at = (x: number, y: number, size = NAME): Box => ({ x, y, ...size })
const stands = (id: ID, box: Box, place: NamePlace = 'under', more: Partial<NamePut> = {}): NamePut => ({ id, place, box, hand: false, near: true, line: null, forced: false, ...more })
const stageOf = (more: Partial<NameStage> = {}): NameStage => ({ frame: { width: 400, height: 300 }, before: [], signs: [], tabs: [], lines: [], shapes: [], ...more })
const AT_REST = { moving: false, refresh: false }

/** The bars whose amount has room, for names that stand so. */
function amountsOf(names: NamePut[], stage = stageOf(), { stood = null as AmountLies | null, camera = AT_REST } = {}): ID[] {
  return [...amountsWithRoom(names.map(({ id }) => ({ id, ...WITH_AMOUNT, stood })), new Map(names.map((put) => [put.id, put])), stage, camera).keys()]
}

describe('the block of a name with its amount', () => {
  it('keeps the edge that is toward the shape: its top under the shape, its foot over it, its near side beside it', () => {
    const wide = { width: 50, height: 30 }
    const lies = [['under', 'down'], ['over', 'up'], ['right', 'about'], ['left', 'about'], ['left', 'down'], ['left', 'up']] as const
    const boxes = lies.map(([place, way]) => blockAt({ place, box: at(100, 100) }, wide, way))
    expect(boxes.map(({ x, y }) => [x, y])).toEqual([
      [95, 100],
      [95, 86],
      [100, 93],
      [90, 93],
      [90, 100],
      [90, 86],
    ])
  })
})

describe('an amount under a name', () => {
  it('stands where nothing is in its room, and not past the edge of the frame', () => {
    expect(amountsOf([stands('free', at(100, 100)), stands('low', at(200, 280))])).toEqual(['free'])
  })

  it('gives way to every name that stands, and the first amount to no later one', () => {
    // The third name stands in the room of the first amount; the two at the right have room for one amount between them.
    expect(amountsOf([stands('first', at(100, 100)), stands('below', at(100, 120)), stands('over', at(200, 100)), stands('under', at(200, 142), 'over')])).toEqual(['below', 'over'])
  })

  it('beside its bar lies about the middle of the name, and where that has no room down from its top or up from its foot', () => {
    const name = [stands('bar', at(100, 100), 'right')]
    const asks = [{ id: 'bar', ...WITH_AMOUNT, stood: null }]
    const over = at(100, 88, { width: 40, height: 8 })
    const below = at(100, 120, { width: 40, height: 8 })
    const lies = [[], [over], [below], [over, below]].map((before) => amountsWithRoom(asks, new Map([['bar', name[0]]]), stageOf({ before }), AT_REST).get('bar')?.lies)
    expect(lies).toEqual(['about', 'down', 'up', undefined])
  })

  it('with no room under the name stands on its last line after it, wider on the side away from the bar, where the name ends in its own words', () => {
    const over = [at(100, 88, { width: 40, height: 8 }), at(100, 120, { width: 40, height: 8 })]
    const said = (place: NamePlace, inRow?: number, before = over) => amountsWithRoom([{ id: 'bar', ...WITH_AMOUNT, inRow, stood: null }], new Map([['bar', stands('bar', at(100, 100), place)]]), stageOf({ before }), AT_REST).get('bar')
    expect([said('right', 70), said('left', 70), said('right'), said('right', 70, [...over, at(150, 100)])]).toEqual([{ box: { x: 100, y: 100, width: 70, height: 16 }, lies: 'in row' }, { box: { x: 70, y: 100, width: 70, height: 16 }, lies: 'in row' }, undefined, undefined])
  })

  it('stays off what stands before every name, off the words of connectors, signs and the lines under shapes', () => {
    const room = at(100, 120, { width: 40, height: 8 })
    const name = [stands('bar', at(100, 100))]
    const kept: Partial<NameStage>[] = [{ before: [room] }, { words: [room] }, { lines: [{ id: null, box: room }] }, { piles: [room] }, { covered: (_id, box) => box.height > NAME.height }]
    expect(kept.map((more) => amountsOf(name, stageOf(more)))).toEqual(kept.map(() => []))
  })

  it('takes the room clear of the boxes that a name avoids: beside the name where the block of both would lie under one, and none at all before the name goes under it', () => {
    const bar = at(100, 120, { width: 40, height: 8 })
    const lies = (before: Box[], inRow?: number) => amountsWithRoom([{ id: 'bar', ...WITH_AMOUNT, inRow, stood: null }], new Map([['bar', stands('bar', at(100, 100), 'right')]]), stageOf({ before, avoided: [bar] }), AT_REST).get('bar')?.lies
    // Its first way is about the middle of the name.
    const over = at(100, 88, { width: 40, height: 8 })
    expect([lies([]), lies([bar]), lies([bar, over], 70), lies([bar, over])]).toEqual(['about', 'up', 'in row', undefined])
    // A name that stands under one itself has its amount in its own line, and else none.
    const on = { ...bar, y: 110 }
    const ways = (inRow?: number) => amountsWithRoom([{ id: 'bar', ...WITH_AMOUNT, inRow, stood: null }], new Map([['bar', stands('bar', at(100, 100), 'right')]]), stageOf({ before: [on], avoided: [on] }), AT_REST).get('bar')?.lies
    expect([ways(70), ways()]).toEqual(['in row', undefined])
  })

  it('stays off the body of another shape, by its outline and not by the box round it', () => {
    const box = { x: 60, y: 110, width: 200, height: 100 }
    const body = (corners: number[][]) => corners.map(([x, y]) => ({ x, y }))
    const stageWith = (corners: number[][]) => stageOf({ shapes: [{ id: 'other', box, body: body(corners) }] })
    const name = [stands('bar', at(100, 100))]
    expect([amountsOf(name, stageWith([[60, 110], [260, 110], [260, 210], [60, 210]])), amountsOf(name, stageWith([[260, 110], [260, 210], [60, 210]]))]).toEqual([[], ['bar']])
  })

  it('is not refused for what lies on the name alone already', () => {
    expect(amountsOf([stands('bar', at(100, 100))], stageOf({ before: [at(90, 90)] }))).toEqual(['bar'])
  })

  it('while the camera moves stays where it stood until something lies on it, and comes only where names come', () => {
    const near = stageOf({ before: [at(100, 131, { width: 40, height: 10 })] })
    const on = stageOf({ before: [at(100, 125, { width: 40, height: 10 })] })
    const turns = { moving: true, refresh: false }
    const name = [stands('bar', at(100, 100))]
    expect([amountsOf(name, near), amountsOf(name, near, { stood: 'down', camera: turns }), amountsOf(name, on, { stood: 'down', camera: turns }), amountsOf(name, stageOf(), { camera: turns }), amountsOf(name, stageOf(), { camera: { moving: true, refresh: true } })]).toEqual([[], ['bar'], [], [], ['bar']])
  })

  it('lies another way in the same drawing where the way it lay is taken as the camera moves', () => {
    const turns = { moving: true, refresh: false }
    const lies = (before: Box[], place: NamePlace = 'right', stood: AmountLies = 'down') => amountsWithRoom([{ id: 'bar', ...WITH_AMOUNT, inRow: 70, stood }], new Map([['bar', stands('bar', at(100, 100), place)]]), stageOf({ before }), turns).get('bar')?.lies
    const [over, below, beside] = [at(100, 88, { width: 40, height: 8 }), at(100, 120, { width: 40, height: 8 }), at(150, 100)]
    expect([lies([]), lies([below]), lies([over, below]), lies([over, below, beside])]).toEqual(['down', 'up', 'in row', undefined])
    // The name has gone over its shape since: there it grows away from the shape.
    expect(lies([], 'over')).toBe('up')
  })

  it('does not come a moment after it went while the camera moves, and comes as the view rests', () => {
    const comes = (left: boolean, camera: { moving: boolean; refresh: boolean }) => amountsWithRoom([{ id: 'bar', ...WITH_AMOUNT, stood: null, left }], new Map([['bar', stands('bar', at(100, 100))]]), stageOf(), camera).has('bar')
    const fresh = { moving: true, refresh: true }
    expect([comes(true, fresh), comes(false, fresh), comes(true, AT_REST)]).toEqual([false, true, true])
  })

  it('is not under a name that has a line hung under it, nor under one that no place was free for', () => {
    expect(amountsOf([stands('lined', at(100, 100), 'under', { line: at(100, 120) }), stands('forced', at(200, 100), 'under', { forced: true })])).toEqual([])
  })
})
