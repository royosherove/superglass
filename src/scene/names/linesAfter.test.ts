import { describe, expect, it } from 'vitest'
import { BADGE_UNDER_DOTS } from '../factory/badgeRules'
import type { Box } from '../factory/plateLayout'
import { lineHangs, lineOver, namesComeFirst, placeLines } from './linesAfter'
import type { LineAsk, LineStage } from './linesAfter'
import { NAME_STACK } from './nameRules'
import type { NamePlace, NamePut } from './nameRules'

const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
/** A readable name as a layout has it. */
const put = (id: string, at: Box, place: NamePlace = 'under'): NamePut => ({ id, place, box: at, hand: false, near: true, line: null, forced: false })
const namesOf = (...puts: NamePut[]): Map<string, NamePut> => new Map(puts.map((one) => [one.id, one]))
/** A line of numbers the choice prints, where the lines' own sums hang it. */
const line = (id: string, at: Box, more: Partial<LineAsk> = {}): LineAsk => ({ id, box: at, rim: 3, hand: false, selected: false, lit: false, own: false, ...more })
/** Where the lines of a stage hang: whose hang over their shapes, and whose wait. */
const placed = (lines: readonly LineAsk[], stage: Partial<LineStage> = {}): { over: string[]; waiting: string[] } => {
  const { over, waiting } = placeLines(lines, { frame: { width: 1280, height: 720 }, names: new Map(), shapes: [], signs: [], piles: [], wordsStay: false, ...stage })
  return { over: [...over.keys()].sort(), waiting: [...waiting].sort() }
}

// The readers' three shapes in one row at 54 per cent (flat, 1280 x 720), as the page laid them out with nothing
// chosen: every name under its shape, each line where the lines' own sums put it.
const shapes = [
  { id: 'agent', box: box(540, 303, 57, 60) },
  { id: 'person', box: box(477, 303, 52, 61) },
  { id: 'step', box: box(611, 311, 65, 44) },
]
const names = namesOf(put('agent', box(555, 366, 27, 16)), put('person', box(487, 367, 32, 16)), put('step', box(617, 358, 54, 16)))
const lines = [line('agent', box(529, 383, 78, 18)), line('person', box(457, 384, 92, 18)), line('step', box(633, 375, 22, 18))]
const row = { names, shapes }
/** Something that stands where the Person's line would hang over its shape: a name that stands over the shape. */
const roof = put('roof', box(470, 281, 40, 16), 'over')

describe('where the names come first and the lines after', () => {
  it('is so under a choice that a person has turned on: in a view that opens with nothing chosen', () => {
    expect(namesComeFirst('setup', 'none')).toBe(true)
    expect(namesComeFirst('load', 'none')).toBe(true)
    expect(namesComeFirst('none', 'none')).toBe(false)
  })

  it('is not so in a view that opens with a choice that reads a run, whatever is chosen there: the view is about its lines', () => {
    expect(namesComeFirst('time', 'time')).toBe(false)
    expect(namesComeFirst('waiting', 'waiting')).toBe(false)
    expect(namesComeFirst('setup', 'time')).toBe(false)
    expect(namesComeFirst('none', 'waiting')).toBe(false)
  })
})

describe('where a line hangs once the names stand', () => {
  it('hangs under its shape\'s readable name where that stands under the shape: picture, name, line', () => {
    expect(lineHangs(lines[0].box, names.get('agent'))).toEqual(box(529, 366 + 16 + NAME_STACK, 78, 18))
  })

  it('hangs where the lines\' own sums put it under a shape whose name stands elsewhere, or shows no readable name', () => {
    expect(lineHangs(lines[0].box, put('agent', box(555, 284, 27, 16), 'over'))).toBe(lines[0].box)
    expect(lineHangs(lines[0].box, undefined)).toBe(lines[0].box)
  })

  it('is never raised by a name that stands higher than the lines\' own sums hang it (a turned view: a corner of the shape is lower)', () => {
    expect(lineHangs(box(529, 400, 78, 18), names.get('agent'))).toEqual(box(529, 400, 78, 18))
  })

  it('hangs over its shape centred on the shape\'s box, its foot 6 px over the top; clear of the north connection dot while the shape shows its dots', () => {
    expect(lineOver(lines[0].box, shapes[0].box)).toEqual(box(530, 303 - NAME_STACK - 18, 78, 18))
    expect(lineOver(lines[0].box, shapes[0].box, BADGE_UNDER_DOTS)).toEqual(box(530, 303 - BADGE_UNDER_DOTS - 18, 78, 18))
  })
})

describe('the names first, the lines after: under its shape, else over it, else it waits', () => {
  it('draws all three lines of the readers\' row: the Person\'s, whose words would cover the Agent\'s, hangs over its shape', () => {
    expect(placed(lines, row)).toEqual({ over: ['person'], waiting: [] })
    const { hung } = placeLines(lines, { frame: { width: 1280, height: 720 }, signs: [], piles: [], wordsStay: false, ...row })
    expect(hung.get('agent')).toEqual(box(529, 388, 78, 18))
    expect(hung.get('person')).toEqual(box(457, 279, 92, 18))
  })

  it('keeps three lines under a row of five close shapes, as the lines\' own rule does, and hangs the other two over their shapes', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({ id, box: box(100 + 68 * index, 303, 57, 60) }))
    const under = namesOf(...five.map((shape) => put(shape.id, box(shape.box.x + 15, 366, 27, 16))))
    const worn = five.map(({ id }, index) => line(id, box(90 + 68 * index, 383, 78, 18)))
    expect(placed(worn, { names: under, shapes: five })).toEqual({ over: ['b', 'd'], waiting: [] })
  })

  it('draws all three lines of the row seen in 3D under their names: each is held where the lines hang it, under its pin, not under the middle of its name', () => {
    const slanted = [
      { id: 'agent', box: box(572, 272, 81, 57) },
      { id: 'person', box: box(521, 250, 77, 57) },
      { id: 'step', box: box(637, 300, 82, 55) },
    ]
    const under = namesOf(put('agent', box(599, 332, 27, 16)), put('person', box(544, 310, 32, 16)), put('step', box(651, 358, 54, 16)))
    const worn = [line('agent', box(547, 337, 78, 18)), line('person', box(487, 316, 92, 18)), line('step', box(645, 365, 22, 18))]
    expect(placed(worn, { names: under, shapes: slanted })).toEqual({ over: [], waiting: [] })
  })

  it('takes no name\'s place: a line that would lie on a name under its shape hangs over the shape, and waits where a name stands there too', () => {
    // A shape with no name beside the agent: its line hangs under its picture, where the agent's long name stands.
    const nameless = line('nameless', box(500, 370, 92, 18))
    const beside = [...shapes, { id: 'nameless', box: box(520, 303, 52, 61) }]
    const long = put('agent', box(520, 366, 96, 16))
    expect(placed([nameless], { names: namesOf(long), shapes: beside })).toEqual({ over: ['nameless'], waiting: [] })
    expect(placed([nameless], { names: namesOf(long, put('other', box(505, 280, 60, 16), 'over')), shapes: beside })).toEqual({ over: [], waiting: ['nameless'] })
    // Two pixels of air, as a name keeps from what stands before it: the name ends at 382. (No place over: its shape is not on the stage.)
    expect(placed([line('near', box(500, 383, 92, 18))], { names: namesOf(long) })).toEqual({ over: [], waiting: ['near'] })
    expect(placed([line('clear', box(500, 384, 92, 18))], { names: namesOf(long) })).toEqual({ over: [], waiting: [] })
  })

  it('lies on no other shape\'s picture: over its own shape then, and waiting where a shape stands there too; under its shape its own box does not count', () => {
    const below = { id: 'swarm', box: box(520, 395, 60, 40) }
    expect(placed([lines[0]], { names, shapes: [...shapes, below] })).toEqual({ over: ['agent'], waiting: [] })
    expect(placed([lines[0]], { names, shapes: [...shapes, below, { id: 'top', box: box(520, 270, 60, 28) }] })).toEqual({ over: [], waiting: ['agent'] })
    // Under a turned shape its own box reaches lower than the pin its line hangs from.
    expect(placed([line('agent', box(529, 350, 78, 18))], { shapes: shapes.slice(0, 1) })).toEqual({ over: [], waiting: [] })
  })

  it('goes over its shape only where it is wholly on the stage, on no sign and on no work that rests there, and nearer its own shape than any other', () => {
    const below = { id: 'swarm', box: box(520, 395, 60, 40) }
    const crowded = { names, shapes: [...shapes, below] }
    expect(placed([lines[0]], { ...crowded, signs: [{ x: 560, y: 288, reach: 10, text: null }] })).toEqual({ over: [], waiting: ['agent'] })
    expect(placed([lines[0]], { ...crowded, signs: [{ x: 700, y: 288, reach: 10, text: box(540, 282, 67, 18) }] })).toEqual({ over: [], waiting: ['agent'] })
    expect(placed([lines[0]], { ...crowded, piles: [box(560, 280, 9, 9)] })).toEqual({ over: [], waiting: ['agent'] })
    // A shape whose middle is nearer the line than its own shape's is: nothing would say whose numbers they are.
    expect(placed([lines[0]], { names, shapes: [...shapes, below, { id: 'near', box: box(585, 245, 30, 30) }] })).toEqual({ over: [], waiting: ['agent'] })
    // At the head of the stage there is no room over a shape.
    const high = { id: 'high', box: box(540, 12, 57, 60) }
    expect(placed([line('high', box(529, 92, 78, 18))], { shapes: [high, { id: 'under', box: box(520, 100, 60, 40) }] })).toEqual({ over: [], waiting: ['high'] })
  })

  it('leaves none out that fits: of three whose middle one covers both its neighbours\' words the two outer stand', () => {
    const under = namesOf(put('left', box(120, 366, 27, 16)), put('middle', box(190, 366, 27, 16)), put('right', box(260, 366, 27, 16)))
    const worn = [line('middle', box(160, 383, 86, 18)), line('left', box(88, 383, 90, 18)), line('right', box(228, 383, 90, 18))]
    // (No place over: their shapes are not on the stage.)
    expect(placed(worn, { names: under })).toEqual({ over: [], waiting: ['middle'] })
  })

  it('treats the line of a shape a run lights as any other line, but that it stands before its neighbours\'', () => {
    const lit = lines.map((one) => (one.id === 'person' ? { ...one, lit: true } : one))
    expect(placed(lit, row)).toEqual({ over: ['agent'], waiting: [] })
    // With no room under its name nor over its shape it waits: a run that lights a shape covers no name.
    const below = { id: 'swarm', box: box(470, 395, 60, 40) }
    expect(placed([{ ...lines[1], lit: true }], { names: namesOf(...names.values(), roof), shapes: [...shapes, below] })).toEqual({ over: [], waiting: ['person'] })
  })

  it('keeps a line of the person\'s own numbers as it is with nothing chosen: it never waits and never goes over, and a line of the choice gives way to its words', () => {
    const own = lines.map((one) => (one.id === 'person' ? { ...one, own: true } : one))
    expect(placed(own, row)).toEqual({ over: ['agent'], waiting: [] })
    // The names were laid out with it: where it hangs is theirs to say, not this rule's.
    const below = { id: 'swarm', box: box(470, 395, 60, 40) }
    expect(placed([{ ...lines[1], own: true }], { names, shapes: [...shapes, below] })).toEqual({ over: [], waiting: [] })
  })

  it('keeps off a sign of what work waits for under its shape too, with Numbers chosen: there the sign\'s words do not step aside for a line', () => {
    const sign = { x: 640, y: 420, reach: 10, text: box(560, 395, 67, 18) }
    // The agent's line (529 to 607, from 388 down) lies on the words: it hangs over its shape, and with it out of the way the person's has room under its name.
    expect(placed(lines, { ...row, signs: [sign], wordsStay: true })).toEqual({ over: ['agent'], waiting: [] })
    expect(placed([lines[0]], { ...row, signs: [{ x: 600, y: 396, reach: 10, text: null }], wordsStay: true })).toEqual({ over: ['agent'], waiting: [] })
    // Under a choice that reads a run the words keep off the line, as before: the line hangs under its name.
    expect(placed([lines[0]], { ...row, signs: [sign] })).toEqual({ over: [], waiting: [] })
    // Not a line of the person's own numbers.
    expect(placed([{ ...lines[0], own: true }], { ...row, signs: [sign], wordsStay: true })).toEqual({ over: [], waiting: [] })
  })
})

describe('the hand comes last, and moves as little as it can', () => {
  it('leaves a line that is drawn where it is when its shape is pointed at: under its name, and over its shape, where it steps clear of the north connection dot', () => {
    for (const id of ['agent', 'step', 'person']) {
      const held = lines.map((one) => (one.id === id ? { ...one, hand: true } : one))
      expect(placed(held, row), id).toEqual({ over: ['person'], waiting: [] })
    }
    const { hung } = placeLines(lines.map((one) => (one.id === 'person' ? { ...one, hand: true } : one)), { frame: { width: 1280, height: 720 }, signs: [], piles: [], wordsStay: false, ...row })
    expect(hung.get('person')).toEqual(box(457, 303 - BADGE_UNDER_DOTS - 18, 92, 18))
    expect(hung.get('agent')).toEqual(box(529, 388, 78, 18))
  })

  it('brings the line that hangs over a selected shape under its name: the place over a selected shape is its marker\'s; a line under its name stays', () => {
    const selected = (id: string): LineAsk[] => lines.map((one) => (one.id === id ? { ...one, hand: true, selected: true } : one))
    // The Person's line comes under its name and covers the Agent's words: the Agent's waits for as long.
    expect(placed(selected('person'), row)).toEqual({ over: [], waiting: ['agent'] })
    const { hung } = placeLines(selected('person'), { frame: { width: 1280, height: 720 }, signs: [], piles: [], wordsStay: false, ...row })
    expect(hung.get('person')).toEqual(box(457, 389, 92, 18))
    expect(placed(selected('agent'), row)).toEqual({ over: ['person'], waiting: [] })
  })

  it('brings a line that waits under its shape\'s name, over whatever stands there; a line whose words it covers waits for as long, and does not go over for it', () => {
    const crowded = { names: namesOf(...names.values(), roof), shapes }
    expect(placed(lines, crowded)).toEqual({ over: [], waiting: ['person'] })
    const held = lines.map((one) => (one.id === 'person' ? { ...one, hand: true } : one))
    expect(placed(held, crowded)).toEqual({ over: [], waiting: ['agent'] })
    // On a name, on a shape: its numbers are read at once, and no name moves for them.
    const below = { id: 'swarm', box: box(470, 395, 60, 40) }
    expect(placed([{ ...lines[1], hand: true }], { names: namesOf(put('agent', box(520, 380, 96, 16)), roof), shapes: [...shapes, below] })).toEqual({ over: [], waiting: [] })
  })
})
