import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, layOutNames, NAME_AIR, NAME_FAR, namePlaces, overlapArea } from './nameRules'
import type { NameAsk, NameOptions, NameStage } from './nameRules'

/** Names of a bakery in the 3D view, and the words of the connectors that run between its shapes. */
const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const solid = (id: string, at: Box): NameStage['shapes'][number] => ({ id, box: at, body: [{ x: at.x, y: at.y }, { x: at.x + at.width, y: at.y }, { x: at.x + at.width, y: at.y + at.height }, { x: at.x, y: at.y + at.height }] })
const BENCH = box(400, 300, 120, 90)
const ask = (over: Partial<NameAsk> = {}): NameAsk => ({ id: 'bench', width: 60, height: 20, lies: 'under', shape: BENCH, ...over })
const among = (words: Box[], over: Partial<NameStage> = {}): NameStage => ({ frame: { width: 1000, height: 800 }, before: [], signs: [], tabs: [], lines: [], shapes: [solid('bench', BENCH)], words, ...over })
const put = (asks: NameAsk[], on: NameStage, opts: NameOptions = {}) => layOutNames(asks, on, opts).names.get('bench')
const place = (of: string) => namePlaces(ask()).find((one) => one.place === of)!.box
/** Words that lie on every place of the name, near and further out. */
const everywhere = box(BENCH.x - 200, BENCH.y - 200, BENCH.width + 400, BENCH.height + 400)

describe('a name and the words of a connector', () => {
  it('keeps the air of the names from them while another of its places is free', () => {
    for (const over of [{}, { hand: true }]) {
      expect(put([ask(over)], among([]))).toMatchObject({ place: 'under' })
      expect(put([ask(over)], among([place('under')]))).toMatchObject({ place: 'over' })
      expect(put([ask(over)], among([place('under'), place('over')]))).toMatchObject({ place: 'right' })
      const near = place('under')
      expect(put([ask(over)], among([{ ...near, y: near.y + near.height + NAME_AIR - 1 }]))).toMatchObject({ place: 'over' })
      expect(put([ask(over)], among([{ ...near, y: near.y + near.height + NAME_AIR }]))).toMatchObject({ place: 'under' })
    }
    expect(put([ask({ behind: true })], among([place('over')]))).toMatchObject({ place: 'right' })
  })

  it('lies where it covers least of them before it is left out', () => {
    const right = place('right')
    const all = [place('under'), place('over'), place('left'), { ...right, width: 8 }].map((words) => ({ ...words, x: words.x - NAME_FAR, width: words.width + NAME_FAR, y: words.y - NAME_FAR, height: words.height + NAME_FAR * 2 }))
    for (const over of [{}, { behind: true }, { hand: true }]) {
      const stands = put([ask(over)], among(all))!
      const covers = ({ box: at }: { box: Box }) => all.reduce((sum, words) => sum + overlapArea(at, words), 0)
      expect(stands).toMatchObject({ forced: false })
      for (const one of namePlaces(ask())) expect(covers(stands)).toBeLessThanOrEqual(covers(one))
    }
    expect(put([ask()], among([everywhere]))).toBeDefined()
  })

  it('takes that place in its own turn: no later name has its room, and none is left out for the words', () => {
    const oven = ask({ id: 'oven', shape: box(400, 440, 120, 60) })
    const on = among([everywhere], { shapes: [solid('bench', BENCH), solid('oven', oven.shape)] })
    const { names } = layOutNames([ask(), oven], on)
    expect(names.get('bench')).toEqual(put([ask()], among([everywhere])))
    expect(boxesMeet(names.get('bench')!.box, names.get('oven')!.box, NAME_AIR)).toBe(false)
  })

  it('stays on them while the view turns, and leaves them once it rests', () => {
    const on = among([place('under')])
    for (const over of [{}, { behind: true }, { hand: true }]) {
      const stood = ask({ was: 'under', ...over })
      expect(put([stood], on, { moving: true })).toMatchObject({ place: 'under' })
      expect(put([stood], on)).toMatchObject({ place: 'over' })
    }
  })

  it('stands still on them: laid out again, and pointed at, it is where it was', () => {
    const on = among([everywhere, { ...place('over'), height: 40 }])
    const first = put([ask()], on)!
    const stood = ask({ was: first.place, wasOut: first.out ?? 0, home: first.place })
    expect(put([stood], on)).toEqual(first)
    expect(put([stood], on, { goHome: true })).toEqual(first)
    expect(put([{ ...stood, hand: true }], on, { goHome: true })).toMatchObject({ place: first.place, box: first.box })
  })

  it('is as it was in the flat view, where no such words are handed in', () => {
    const flat = { ...among([]), words: undefined, shapes: [{ id: 'bench', box: BENCH }] }
    expect(put([ask()], flat)).toMatchObject({ place: 'under' })
  })
})
