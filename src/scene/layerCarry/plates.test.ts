import { beforeEach, describe, expect, it } from 'vitest'
import { planSend } from '../../commands/layerSend'
import type { SendPlan } from '../../commands/layerSend'
import { createDocument, createLayer, createNode, LAYER_COLORS } from '../../model/defaults'
import { harbourPiers } from '../../model/testing/harbourPiers'
import type { ArchDocument, ID } from '../../model/types'
import { ACTIVE } from '../stage/sheets/palette'
import { aheadOf, besideAt, landingsOf, layerOfPlate, nameRingAt, neighboursOf, plateKey, platesInTime, platesOf, samePlate, strengthOf, TARGET, TO_BE, withRoom, wordsBeside, wordsInside } from './plates'
import type { Plate, PlateInTime, StageBox } from './plates'

/** Three layers 240 apart, bottom to top Base (the ground, at 0), Mid and Top; `a` and `b` on Mid, `t` on Top. */
let doc: ArchDocument

beforeEach(() => {
  doc = createDocument('Plates')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  for (const [id, layerId] of [
    ['a', 'mid'],
    ['b', 'mid'],
    ['t', 'top'],
  ]) {
    doc.nodes[id] = createNode({ id, layerId })
  }
})

function plan(ids: ID[], steps: number, lead: ID): SendPlan {
  const made = planSend(doc, ids, steps, [lead])
  if (!made) throw new Error('no shape may move')
  return made
}

describe('the look of the two plates', () => {
  it('washes the target at least twice as strongly as the layer in hand, with a wider frame', () => {
    expect(TARGET).toEqual({ fill: { dark: 0.48, light: 0.44 }, frame: 6 })
    expect(TARGET.fill.dark).toBeGreaterThanOrEqual(2 * ACTIVE.fill.dark)
    expect(TARGET.fill.light).toBeGreaterThanOrEqual(2 * ACTIVE.fill.light)
    expect(TARGET.frame).toBeGreaterThan(ACTIVE.borderWidth)
  })

  it('washes a layer that is not there yet more faintly than the layer in hand, inside a frame of dashes', () => {
    expect(TO_BE.fill.dark).toBeCloseTo(0.18)
    expect(TO_BE.fill.light).toBeCloseTo(0.165)
    expect(TO_BE.fill.dark).toBeLessThan(ACTIVE.fill.dark)
    expect(TO_BE.fill.light).toBeLessThan(ACTIVE.fill.light)
    expect(TO_BE).toMatchObject({ frame: 4, dash: 48, gap: 32 })
  })
})

describe('the sheet a plate lies on', () => {
  it('is the sheet of the layer that takes the shape, also where a layer of another colour stands beside it at the same height', () => {
    const [, mid, top] = doc.layers
    const beside: ArchDocument = { ...doc, layers: [doc.layers[0], mid, { ...top, beside: true }] }
    const [onMid, onTop] = [mid, top].map((layer) => ({ height: 240, tint: layer.color, toBe: false }))
    expect(layerOfPlate(beside, onMid)?.id).toBe('mid')
    expect(layerOfPlate(beside, onTop)?.id).toBe('top')
  })

  it('is no layer for a layer that letting go would make', () => {
    expect(layerOfPlate(doc, { height: 240, tint: doc.layers[1].color, toBe: true })).toBeUndefined()
  })
})

describe('which plates a plan shows', () => {
  // Before, these two showed no plate: a hand that pulled a shape up saw nothing lit until the first
  // layer let go. The layer that holds the shape is lit in every frame of a carry now, its own too.
  it('shows the shape own layer where the shape stays: the layer that holds it', () => {
    expect(platesOf(doc, plan(['a'], 0, 'a'))).toEqual([{ height: 240, tint: doc.layers[1].color, toBe: false }])
  })

  it('shows the shape own layer where a locked layer keeps the shape', () => {
    doc.layers[2].locked = true
    expect(platesOf(doc, plan(['a'], 1, 'a'))).toEqual([{ height: 240, tint: doc.layers[1].color, toBe: false }])
  })

  it('shows the target at the height of its layer, in its colour', () => {
    expect(platesOf(doc, plan(['a'], 1, 'a'))).toEqual([{ height: 480, tint: doc.layers[2].color, toBe: false }])
    expect(platesOf(doc, plan(['a'], -1, 'a'))).toEqual([{ height: 0, tint: doc.layers[0].color, toBe: false }])
  })

  it('shows a layer to be one spacing beyond the end of the stack, in the colour a fourth layer gets', () => {
    expect(platesOf(doc, plan(['t'], 1, 't'))).toEqual([{ height: 720, tint: LAYER_COLORS[3], toBe: true }])
    expect(platesOf(doc, plan(['a'], -2, 'a'))).toEqual([{ height: -240, tint: LAYER_COLORS[3], toBe: true }])
  })

  it('shows the layer to be also when it is another shape that lands on it', () => {
    expect(platesOf(doc, plan(['a', 't'], 1, 'a'))).toEqual([
      { height: 480, tint: doc.layers[2].color, toBe: false },
      { height: 720, tint: LAYER_COLORS[3], toBe: true },
    ])
  })
})

describe('what a plan that makes an island shows', () => {
  /** The harbour drawing (two kept sheets side by side 240 up, open ground between them) and a plan of a send on it. */
  const harbour = harbourPiers()
  const sent = (ids: ID[], steps: number): SendPlan => {
    const made = planSend(harbour, ids, steps, [ids[0]])
    if (!made) throw new Error('no shape may move')
    return made
  }
  /** The plate of the island for the shape under the middle of the open ground. */
  const ISLAND: Plate = { height: 240, tint: LAYER_COLORS[4], toBe: true, box: { minX: -200, maxX: 200, minZ: -160, maxZ: 160 } }

  it('shows one plate to be, at the height of the floor, on the box that the island will keep, and lights no layer', () => {
    expect(platesOf(harbour, sent(['buoy'], 1))).toEqual([ISLAND])
    expect(platesOf(harbour, sent(['hook'], -1))).toEqual([ISLAND])
    expect(layerOfPlate(harbour, ISLAND)).toBeUndefined()
  })

  it('stands every carried shape at the height of that floor, beside no shape of a layer', () => {
    const three = sent(['buoy', 'underWest', 'underEast'], 1)
    expect(landingsOf(harbour, three)).toEqual(['buoy', 'underWest', 'underEast'].map((id) => ({ id, height: 240 })))
    expect(neighboursOf(harbour, three)).toEqual([])
  })

  it('warms the same plate as the layer ahead', () => {
    expect(aheadOf(harbour, sent(['buoy'], 0), sent(['buoy'], 1))).toEqual([ISLAND])
  })

  it('is told by its box from the plate of a layer made past an end at the same height, and from an island elsewhere', () => {
    const pastAnEnd: Plate = { height: 240, tint: LAYER_COLORS[4], toBe: true }
    const elsewhere: Plate = { ...ISLAND, box: { ...ISLAND.box!, minX: -240 } }
    expect([samePlate(ISLAND, pastAnEnd), samePlate(ISLAND, elsewhere), samePlate(ISLAND, { ...ISLAND, box: { ...ISLAND.box! } })]).toEqual([false, false, true])
    expect(new Set([ISLAND, pastAnEnd, elsewhere].map(plateKey)).size).toBe(3)
  })
})

describe('where each carried shape would stand', () => {
  it('stands the shape in hand first, at the height of the layer it would land on', () => {
    expect(landingsOf(doc, plan(['a'], 1, 'a'))).toEqual([{ id: 'a', height: 480 }])
    expect(landingsOf(doc, plan(['a'], 2, 'a'))).toEqual([{ id: 'a', height: 720 }])
  })

  it('stands it on its own sheet where it stays', () => {
    expect(landingsOf(doc, plan(['a'], 0, 'a'))).toEqual([{ id: 'a', height: 240 }])
    doc.layers[2].locked = true
    expect(landingsOf(doc, plan(['a'], 1, 'a'))).toEqual([{ id: 'a', height: 240 }])
  })

  it('stands the other carried shapes where each would land', () => {
    expect(landingsOf(doc, plan(['b', 't', 'a'], 1, 'a'))).toEqual([
      { id: 'a', height: 480 },
      { id: 'b', height: 480 },
      { id: 't', height: 720 },
    ])
  })

  // A plan lists only the shapes that go, so the carry names every shape it holds. Before it did, two shapes that
  // leaned with the hand had one outline between them until the first layer let go.
  it('stands every shape the carry names on its own sheet while none of them goes', () => {
    expect(landingsOf(doc, plan(['a', 'b', 't'], 0, 'a'), ['a', 'b', 't'])).toEqual([
      { id: 'a', height: 240 },
      { id: 'b', height: 240 },
      { id: 't', height: 480 },
    ])
  })

  it('stands a carried shape that a locked layer keeps on its own sheet, after the ones that go', () => {
    doc.nodes.g = createNode({ id: 'g', layerId: 'base' })
    doc.layers[2].locked = true
    expect(landingsOf(doc, plan(['g', 'a'], 1, 'g'), ['g', 'a'])).toEqual([
      { id: 'g', height: 240 },
      { id: 'a', height: 240 },
    ])
  })

  it('passes over a shape the carry names that the document no longer has', () => {
    expect(landingsOf(doc, plan(['a'], 0, 'a'), ['a', 'gone'])).toEqual([{ id: 'a', height: 240 }])
  })
})

describe('the plates of a carry in time', () => {
  const MID: Plate = { height: 240, tint: '#3b82f6', toBe: false }
  const TOP: Plate = { height: 480, tint: '#22c55e', toBe: false }
  const MS = 260
  /** The carry begins on Mid; a second later Top takes the shape. */
  const begun = (): PlateInTime[] => platesInTime([], [MID], 0, MS)
  const changed = (): PlateInTime[] => platesInTime(begun(), [TOP], 1000, MS)
  const strengths = (list: PlateInTime[], now: number) => list.map((one) => [one.plate, one.shown, strengthOf(one, now, MS)])

  it('brings the first plate of a carry on whole: nothing lets go for it', () => {
    expect(strengths(begun(), 0)).toEqual([[MID, 1, 1]])
  })

  it('fades the plate that lets go as the plate that takes the shape comes, both there meanwhile', () => {
    expect(strengths(changed(), 1000)).toEqual([
      [MID, 0, 1],
      [TOP, 1, 0],
    ])
    expect(strengths(changed(), 1130)).toEqual([
      [MID, 0, 0.5],
      [TOP, 1, 0.5],
    ])
    expect(strengths(changed(), 1260)).toEqual([
      [MID, 0, 0],
      [TOP, 1, 1],
    ])
    expect(strengths(changed(), 9000)).toEqual(strengths(changed(), 1260))
  })

  it('turns a plate that comes back before it has gone from the strength it has: no jump', () => {
    const back = platesInTime(changed(), [MID], 1065, MS)
    expect(strengths(back, 1065)).toEqual([
      [MID, 1, 0.75],
      [TOP, 0, 0.25],
    ])
    expect(strengths(back, 1065 + MS / 2)).toEqual([
      [MID, 1, 0.875],
      [TOP, 0, 0.125],
    ])
  })

  it('keeps a plate that stays as it is, and leaves out one that has gone altogether', () => {
    const [, top] = changed()
    expect(platesInTime(changed(), [TOP], 1100, MS)).toHaveLength(2)
    expect(platesInTime(changed(), [TOP], 2000, MS)).toEqual([top])
  })

  it('changes at once where the change takes no time (less motion asked)', () => {
    const atOnce = platesInTime(platesInTime([], [MID], 0, 0), [TOP], 1000, 0)
    expect(atOnce.map((one) => [one.plate, strengthOf(one, 1000, 0)])).toEqual([[TOP, 1]])
  })

  it('brings a plate that was warmed as the layer ahead on from that strength, not from nothing', () => {
    const taken = platesInTime(begun(), [TOP], 1000, MS, () => 0.9)
    expect(strengths(taken, 1000)).toEqual([
      [MID, 0, 1],
      [TOP, 1, 0.9],
    ])
    expect(strengths(taken, 1260)[1]).toEqual([TOP, 1, 1])
  })

  it('brings the plate of the layer a shape comes BACK to on from the strength it was warmed to as well: it has long faded, and does not fall to come on again', () => {
    // Top took the shape a second ago; two seconds on the hand is back at the edge and Mid, the layer ahead now, is warm.
    const back = platesInTime(changed(), [MID], 3000, MS, (plate) => (plate === MID ? 0.96 : 0))
    expect(strengths(back, 3000)).toEqual([
      [MID, 1, 0.96],
      [TOP, 0, 1],
    ])
    // One that turns back while it still fades comes on from the stronger of the two: what a frame drew of it.
    const soon = platesInTime(changed(), [MID], 1065, MS, () => 0.4)
    expect(strengths(soon, 1065)[0]).toEqual([MID, 1, 0.75])
  })
})

describe('the plates of the layer ahead', () => {
  it('are the ones the plan would show once the layer the pull is toward had taken the shape', () => {
    expect(aheadOf(doc, plan(['a'], 0, 'a'), plan(['a'], 1, 'a'))).toEqual([{ height: 480, tint: doc.layers[2].color, toBe: false }])
    expect(aheadOf(doc, plan(['a'], 1, 'a'), plan(['a'], 0, 'a'))).toEqual([{ height: 240, tint: doc.layers[1].color, toBe: false }])
    expect(aheadOf(doc, plan(['t'], 0, 't'), plan(['t'], 1, 't'))).toEqual([{ height: 720, tint: LAYER_COLORS[3], toBe: true }])
  })

  it('are none where nothing is ahead, and none where a locked layer ahead would keep the shape', () => {
    expect(aheadOf(doc, plan(['a'], 0, 'a'), null)).toEqual([])
    doc.layers[2].locked = true
    expect(aheadOf(doc, plan(['a'], 0, 'a'), plan(['a'], 1, 'a'))).toEqual([])
  })

  it('leave out a plate the plan in hand shows already', () => {
    // `a` and `t` one up: Top and a layer to be. Two up: the layer to be alone, which is lit already.
    expect(aheadOf(doc, plan(['a', 't'], 1, 'a'), plan(['a', 't'], 2, 'a'))).toEqual([])
  })
})

describe('the place of a carry\'s words, chosen once among six', () => {
  const STAGE = { width: 1000, height: 600 }
  const BOX = { width: 300, height: 60 }
  /** The shape in hand's place, and how far its way reaches to either side of it. */
  const at = { x: 500, y: 300 }
  const REACH = 60
  /** A shape or a name of the stage beside the place: level with it on a side, or a card's height higher or lower there. */
  const beside = (side: 'left' | 'right', shift: -1 | 0 | 1) => {
    const left = side === 'right' ? 600 : 250
    return { left, top: 290 + shift * 60, right: left + 100, bottom: 310 + shift * 60 }
  }
  const choice = (drawn: Parameters<typeof wordsBeside>[4], first: 'left' | 'right' = 'right', bars: Parameters<typeof wordsBeside>[5] = []) => wordsBeside(at, REACH, BOX, STAGE, drawn, bars, first)

  it('is level with the shape, on the side the words took before, where no place hides a shape or a name', () => {
    expect(choice([])).toEqual({ side: 'right', shift: 0 })
    expect(choice([], 'left')).toEqual({ side: 'left', shift: 0 })
  })

  it('goes to the other side, level still, where that hides fewer shapes and names', () => {
    expect(choice([beside('right', 0)])).toEqual({ side: 'left', shift: 0 })
  })

  it('is raised or lowered by the card\'s height where both level places hide something and one of those hides nothing', () => {
    const level = [beside('right', 0), beside('left', 0)]
    // The level card reaches 30 px over and under the place: a shape 40 px and more above it is clear of a lowered card.
    expect(choice(level)).toEqual({ side: 'right', shift: -1 })
    expect(choice([...level, { left: 600, top: 215, right: 700, bottom: 235 }])).toEqual({ side: 'right', shift: 1 })
    expect(choice([...level, { left: 600, top: 215, right: 700, bottom: 235 }, { left: 600, top: 365, right: 700, bottom: 385 }])).toEqual({ side: 'left', shift: -1 })
  })

  /** A thing of the stage: 100 px wide and 20 px high where no size is said. */
  const thing = (left: number, top: number, width = 100, height = 20) => ({ left, top, right: left + width, bottom: top + height })

  it('counts shapes and names before how much of each is hidden: one shape wholly under the card is fewer than two it touches', () => {
    // Right and level the card lies whole on one thing (11,200 px²); left and level it grazes two (1,200 px² in all).
    const whole = thing(600, 280, 280, 40)
    const grazed = [thing(100, 268, 320, 4), thing(100, 328, 320, 4)]
    // And two things stand a card's height over and under each level place, so no raised or lowered place is better.
    const about = [215, 365].flatMap((top) => [thing(600, top), thing(720, top), thing(130, top), thing(250, top)])
    expect(choice([whole, ...grazed, ...about])).toEqual({ side: 'right', shift: 0 })
  })

  it('of places that hide as many, takes the one that hides the fewest px of them, before a level one', () => {
    // As T1 at 1920 x 1080: right and level the card lies whole on the shape next to the hand; left and raised it
    // grazes another by 2 px; every other place hides two.
    const whole = thing(600, 290)
    const grazed = thing(250, 268, 100, 4)
    const others = [thing(120, 290), thing(250, 300), thing(600, 215), thing(720, 215), thing(600, 365), thing(720, 365), thing(130, 365), thing(250, 365)]
    expect(choice([whole, grazed, ...others])).toEqual({ side: 'left', shift: -1 })
    // Two places that hide as many and as much: the level one, on the side taken before.
    const twoAbout = [215, 365].flatMap((top) => [thing(600, top), thing(720, top), thing(130, top), thing(250, top)])
    expect(choice([thing(600, 290), thing(250, 290), ...twoAbout])).toEqual({ side: 'right', shift: 0 })
    expect(choice([thing(600, 290), thing(250, 290), ...twoAbout], 'left')).toEqual({ side: 'left', shift: 0 })
  })

  it('of two places that hide as many, takes the one off the bars of the interface, then the level one', () => {
    const bar = [{ left: 590, top: 280, right: 900, bottom: 320 }]
    expect(choice([], 'right', bar)).toEqual({ side: 'left', shift: 0 })
    expect(choice([beside('left', 0)], 'right', bar)).toEqual({ side: 'right', shift: -1 })
  })

  it('never takes a place that is not whole inside the stage, and never one on the shape\'s way', () => {
    // At the stage's right edge the right side has no room: the left, raised off what stands level there.
    const nearEdge = { x: 900, y: 300 }
    expect(wordsBeside(nearEdge, REACH, BOX, STAGE, [], [], 'right')).toEqual({ side: 'left', shift: 0 })
    expect(wordsBeside(nearEdge, REACH, BOX, STAGE, [{ left: 520, top: 290, right: 800, bottom: 310 }], [], 'right')).toEqual({ side: 'left', shift: -1 })
    // Words too wide for either side: level, on the side they took before.
    expect(wordsBeside(at, REACH, { width: 700, height: 60 }, STAGE, [], [], 'left')).toEqual({ side: 'left', shift: 0 })
    for (const side of ['left', 'right'] as const) {
      for (const shift of [-1, 0, 1] as const) {
        const [left] = besideAt(at, REACH, BOX, STAGE, { side, shift })
        expect(left >= at.x + REACH || left + BOX.width <= at.x - REACH).toBe(true)
      }
    }
  })

  it('stands at its place: beyond the reach of the shape\'s way, level with the shape, or a card\'s height higher or lower', () => {
    expect(besideAt(at, REACH, BOX, STAGE, { side: 'right', shift: 0 })).toEqual([588, 270])
    expect(besideAt(at, REACH, BOX, STAGE, { side: 'left', shift: -1 })).toEqual([112, 210])
    expect(besideAt(at, REACH, BOX, STAGE, { side: 'left', shift: 1 })).toEqual([112, 330])
    // Words that have grown since the choice are brought whole inside the stage.
    expect(besideAt(at, REACH, { width: 500, height: 60 }, STAGE, { side: 'right', shift: 0 })).toEqual([492, 270])
  })

  it('the room of a name is where the shape\'s name is written under it, on its sheet; none for a shape with no name there', () => {
    const named = createNode({ layerId: 'mid', kind: 'person', label: 'Customer', x: 300, z: 100 })
    const ring = nameRingAt(named, 240)
    expect(ring).toHaveLength(4)
    expect(ring!.every(([, y]) => y === 240)).toBe(true)
    // Under the shape: every corner south of its middle, about its middle from west to east.
    expect(ring!.every(([, , z]) => z > 100)).toBe(true)
    expect(ring![0][0] + ring![1][0]).toBeCloseTo(600)
    // A name on the shape's face is hidden with the shape: no room of its own.
    expect(nameRingAt(createNode({ layerId: 'mid', kind: 'box', label: 'Service' }), 240)).toBeNull()
  })
})

describe('where the words stand on the stage', () => {
  const STAGE = { width: 1000, height: 600 }
  const BOX = { width: 300, height: 60 }
  const WIDE = { width: 700, height: 60 }
  /** Where the words stand beside a point at which nothing stands, among these ranked lists and bars. */
  const besidePoint = (at: { x: number; y: number }, keepOff: StageBox[][] = [], bars: StageBox[] = [], box = BOX) => wordsInside(at, box, STAGE, keepOff, bars, 0)

  it('stands them beside the point, to the right, level with it', () => {
    expect(besidePoint({ x: 400, y: 300 })).toEqual([428, 270])
  })

  it('stands them to the left of the point where the right edge leaves no room', () => {
    expect(besidePoint({ x: 900, y: 300 })).toEqual([572, 270])
  })

  it('brings words that are too wide for either side inside the stage from its right, level with the point', () => {
    expect(besidePoint({ x: 500, y: 300 }, [], [], WIDE)).toEqual([292, 270])
    // Wider than the stage: they start at its left edge.
    expect(besidePoint({ x: 400, y: 300 }, [], [], { width: 1400, height: 60 })).toEqual([8, 270])
  })

  it('stands the words of a carry beside the way of its shape, clear of the body, and never over or under it', () => {
    // A shape that stays, 60 px wide to either side of its place, with room on both sides of it.
    const at = { x: 500, y: 300 }
    expect(wordsInside(at, BOX, STAGE, [], [], 60)).toEqual([588, 270])
    // What the words would hide on the right sends them to the left, level with the place still: not over it.
    const onTheRight = [{ left: 580, top: 250, right: 700, bottom: 350 }]
    expect(wordsInside(at, BOX, STAGE, [onTheRight], [], 60)).toEqual([112, 270])
  })

  it.each([
    ['the right edge', { x: 990, y: 300 }, BOX],
    ['the left edge', { x: 4, y: 300 }, BOX],
    ['the top edge', { x: 400, y: 4 }, BOX],
    ['the bottom edge', { x: 400, y: 598 }, BOX],
    ['the top right corner', { x: 996, y: 2 }, BOX],
    ['the bottom left corner', { x: 2, y: 598 }, WIDE],
  ])('keeps both lines whole inside the stage, and off the point, at %s', (_where, at, box) => {
    const [left, top] = besidePoint(at, [], [], box)
    expect(left).toBeGreaterThanOrEqual(8)
    expect(top).toBeGreaterThanOrEqual(8)
    expect(left + box.width).toBeLessThanOrEqual(STAGE.width - 8)
    expect(top + box.height).toBeLessThanOrEqual(STAGE.height - 8)
    const over = at.x > left && at.x < left + box.width && at.y > top && at.y < top + box.height
    expect(over).toBe(false)
  })

  /** A shape of the layer the shape would land on, as it stands on the stage beside the point (400, 300). */
  const TO_THE_RIGHT = { left: 450, top: 285, right: 510, bottom: 315 }
  const TO_THE_LEFT = { left: 290, top: 285, right: 350, bottom: 315 }

  it('takes the side where the words hide none of the shapes the shape would land beside', () => {
    expect(besidePoint({ x: 400, y: 300 }, [[TO_THE_RIGHT]])).toEqual([72, 270])
  })

  it('takes the side that hides the least where both hide something, and the right where they hide as much', () => {
    const alsoRight = { left: 600, top: 285, right: 660, bottom: 315 }
    expect(besidePoint({ x: 400, y: 300 }, [[TO_THE_RIGHT, alsoRight, TO_THE_LEFT]])).toEqual([72, 270])
    expect(besidePoint({ x: 400, y: 300 }, [[TO_THE_RIGHT, TO_THE_LEFT]])).toEqual([428, 270])
  })

  it('keeps 12 px of room round a box that is handed over with its room: a name is written under a shape', () => {
    const near = { left: 738, top: 280, right: 800, bottom: 320 }
    const clear = { ...near, left: 741 }
    expect(besidePoint({ x: 400, y: 300 }, [[withRoom(near)]])).toEqual([72, 270])
    expect(besidePoint({ x: 400, y: 300 }, [[withRoom(clear)]])).toEqual([428, 270])
    expect(besidePoint({ x: 400, y: 300 }, [[near]])).toEqual([428, 270])
  })

  it('keeps off the other carried shapes before the shapes of the landing layer, and after the shape in hand', () => {
    const carried = TO_THE_RIGHT
    // Each side hides a shape. The one on the left is of the landing layer: it is the one to give way.
    expect(besidePoint({ x: 400, y: 300 }, [[], [carried], [TO_THE_LEFT]])).toEqual([72, 270])
    // The same shapes with the one on the left in hand: now the carried shape on the right gives way.
    expect(besidePoint({ x: 400, y: 300 }, [[TO_THE_LEFT], [carried], []])).toEqual([428, 270])
  })

  it('hides a sliver of two shapes rather than the whole of one', () => {
    const whole = { left: 500, top: 280, right: 560, bottom: 320 }
    const slivers = [
      { left: 60, top: 262, right: 120, bottom: 273 },
      { left: 200, top: 327, right: 260, bottom: 340 },
    ]
    expect(besidePoint({ x: 400, y: 300 }, [[whole, ...slivers]])).toEqual([72, 270])
  })

  /** The bars of the interface along the foot of the stage: 38 px tall, 12 px above the foot. */
  const PLAYBACK = { left: 350, top: 550, right: 650, bottom: 588 }
  const ZOOM = { left: 780, top: 550, right: 988, bottom: 588 }
  /** A bar that floats beside the point (400, 300), to its right. */
  const FLOATING = { left: 450, top: 280, right: 650, bottom: 318 }

  it('stands the words above the bars at the foot of the stage, for a shape that is carried down past them', () => {
    const at = { x: 470, y: 676 }
    expect(besidePoint(at)).toEqual([498, 532])
    // 8 px above the bars, and still beside the point.
    expect(besidePoint(at, [], [PLAYBACK, ZOOM])).toEqual([498, 482])
  })

  it('raises the words off a bar that floats beside the point', () => {
    expect(besidePoint({ x: 400, y: 300 }, [], [FLOATING])).toEqual([428, 212])
  })

  it('lies on a bar rather than on the shape in hand', () => {
    // The shape in hand's: to the left of the point, and where the words would stand raised and lowered off the bar.
    const raised = { left: 370, top: 200, right: 430, bottom: 240 }
    const lowered = { left: 370, top: 350, right: 430, bottom: 390 }
    expect(besidePoint({ x: 400, y: 300 }, [[TO_THE_LEFT, raised, lowered]], [FLOATING])).toEqual([428, 270])
  })
})

describe('the shapes the words keep off', () => {
  const ids = (p: SendPlan) => neighboursOf(doc, p).map((shape) => shape.id)

  it('are the ones the shape in hand would land beside, on the layer it is bound for', () => {
    expect(ids(plan(['a'], 1, 'a'))).toEqual(['t'])
  })

  it('are the shapes of its own layer where it stays', () => {
    expect(ids(plan(['a'], 0, 'a'))).toEqual(['b'])
  })

  it('leave out the carried shapes: they leave the layer', () => {
    expect(ids(plan(['a', 't'], 1, 'a'))).toEqual([])
  })

  it('leave out a carried shape that stays on the layer with the shape in hand: it is in hand too', () => {
    expect(neighboursOf(doc, plan(['a', 'b'], 0, 'a'), ['a', 'b'])).toEqual([])
  })

  it('are none on a layer that is not there yet, and none on a hidden one', () => {
    expect(ids(plan(['t'], 1, 't'))).toEqual([])
    doc.layers[2].visible = false
    expect(ids(plan(['a'], 1, 'a'))).toEqual([])
  })
})
