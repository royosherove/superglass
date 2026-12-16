import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { layOutNames, NAMES_MOST } from './nameRules'
import type { NameAsk, NameLayout, NameOptions, NameStage } from './nameRules'
import { layoutSaid } from './testkit'

/*
 * A layout holds a name against the shapes near it alone (the cells of `layOutNames`). These rows lay made
 * drawings out that way and by the walk over every shape (`everyShape`, which rows alone give) and find
 * everything that a layout answers equal; and they count how often a layout reads the box of a shape.
 */

interface Drawing {
  asks: NameAsk[]
  stage: NameStage
}

const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
/** A shape for each box, and a name of 48 x 19 px for each of them. */
const drawing = (frame: NameStage['frame'], boxes: readonly Box[]): Drawing => {
  const shapes = boxes.map((shape, at) => ({ id: `n${at}`, box: shape }))
  const asks = shapes.map(({ id, box: shape }): NameAsk => ({ id, width: 48, height: 19, lies: 'under', shape }))
  return { asks, stage: { frame, before: [], signs: [], tabs: [], lines: [], shapes } }
}
/** The same drawing with a line of 40 x 12 px under every seventh shape. */
const withLines = ({ asks, stage }: Drawing): Drawing => {
  const lined = asks.map((ask, at) => (at % 7 === 3 ? { ...ask, line: { width: 40, height: 12 } } : ask))
  const lines = lined.filter((ask) => ask.line).map((ask) => ({ id: ask.id, box: box(ask.shape.x + ask.shape.width / 2 - 20, ask.shape.y + ask.shape.height + 4, 40, 12) }))
  return { asks: lined, stage: { ...stage, lines } }
}

/** This many shapes of 24 x 24 px in rows of 25, on a stage that has room for the name of each. */
const roomy = (count: number): Drawing =>
  drawing(
    { width: 1600, height: 40 + Math.ceil(count / 25) * 58 },
    Array.from({ length: count }, (_, at) => box(20 + (at % 25) * 60, 20 + Math.floor(at / 25) * 58, 24, 24)),
  )
/** This many shapes of 12 x 12 px, 16 px apart: closer than a name is wide, as a drawing that is zoomed far out. */
const crowded = (count: number): Drawing =>
  drawing(
    { width: 1280, height: 720 },
    Array.from({ length: count }, (_, at) => box(8 + (at % 78) * 16, 8 + Math.floor(at / 78) * 16, 12, 12)),
  )
/** A grid as a lens sees it: every row further away is smaller and closer to the row before, until the boxes lie on each other. */
const underLens = (): Drawing => {
  const boxes: Box[] = []
  let y = 700
  for (let row = 0; row < 30; row++) {
    const scale = 1 / (1 + row * 0.35)
    y -= 44 * scale
    for (let column = 0; column < 30; column++) boxes.push(box(640 + (column - 15) * 70 * scale, y, 60 * scale, 60 * scale))
  }
  return drawing({ width: 1280, height: 720 }, boxes)
}
/** Two hundred shapes with one and the same box, and a hundred small shapes inside a large one. */
const onEachOther = (): Drawing =>
  drawing({ width: 1280, height: 720 }, [
    ...Array.from({ length: 200 }, () => box(300, 300, 24, 24)),
    box(600, 100, 500, 400),
    ...Array.from({ length: 100 }, (_, at) => box(620 + (at % 10) * 46, 120 + Math.floor(at / 10) * 36, 10, 10)),
  ])
/**
 * Boxes as a camera can make them, among the shapes of a grid: a box of a million pixels, a box with an endless
 * side, boxes with a side that is no number, and a shape beyond each edge of the frame. Their names are in hand,
 * so each is drawn, also where it has no place.
 */
const beyondTheFrame = (): Drawing => {
  const grid = roomy(150)
  const { width, height } = grid.stage.frame
  const far = [
    box(-500_000, -500_000, 1_000_000, 1_000_000),
    box(100, 100, Number.POSITIVE_INFINITY, 20),
    box(Number.NEGATIVE_INFINITY, 200, Number.POSITIVE_INFINITY, 20),
    box(300, Number.NaN, 24, 24),
    box(400, 300, Number.NaN, 24),
    box(-300, 150, 24, 24),
    box(width + 300, 150, 24, 24),
    box(700, -300, 24, 24),
    box(700, height + 300, 24, 24),
  ]
  const { asks, stage } = drawing(grid.stage.frame, [...far, ...grid.stage.shapes.map((shape) => shape.box)])
  return { asks: asks.map((ask, at) => (at < far.length ? { ...ask, hand: true } : ask)), stage }
}

const grown = (around: Box, by: number): Box => box(around.x - by, around.y - by, around.width + by * 2, around.height + by * 2)

/**
 * A drawing laid out as the stage lays one out: in one go; in its two layouts, without the stack and with it,
 * some shapes wearing a line; once more at rest from the places the layout before left; while the camera
 * moves; and with names in hand, one of which has no place. What each layout answered, in that order.
 */
function laidAsTheStageLays({ asks, stage }: Drawing, way: NameOptions): unknown[] {
  const said: unknown[] = []
  const lay = (names: readonly NameAsk[], on: NameStage, opts: NameOptions): NameLayout => {
    const layout = layOutNames(names, on, { ...way, ...opts })
    said.push(layoutSaid(layout))
    return layout
  }
  const twoLayouts = (names: readonly NameAsk[], on: NameStage, stack: boolean): void => {
    const first = lay(names, on, { most: NAMES_MOST, phase: 'first', stack })
    lay(names, on, { most: NAMES_MOST, phase: 'second', stack, from: first })
  }
  const rest = lay(asks, stage, {})
  const lined = withLines({ asks, stage })
  twoLayouts(lined.asks, lined.stage, false)
  twoLayouts(lined.asks, lined.stage, true)
  const stood = asks.map((ask): NameAsk => {
    const put = rest.names.get(ask.id)
    return { ...ask, was: put?.place ?? null, wasOut: put?.out ?? 0, home: put?.place ?? null }
  })
  lay(stood, stage, { most: NAMES_MOST })
  lay(stood, stage, { most: NAMES_MOST, goHome: true })
  lay(stood, stage, { most: NAMES_MOST, moving: true })
  lay(stood, stage, { most: NAMES_MOST, moving: true, refresh: true })
  // A plate lies on every place of the first name in hand and as far out as a name in hand may stand: it has no place.
  const held = stood.map((ask, at) => (at % 37 === 5 ? { ...ask, hand: true } : ask))
  const plated = { ...stage, before: [...stage.before, grown(held[5].shape, 120)] }
  lay(held, plated, { most: NAMES_MOST })
  twoLayouts(held, plated, true)
  return said
}

describe('a layout that holds a name against the shapes near it alone', () => {
  it.each<[string, () => Drawing]>([
    ['150 shapes where every name has room', () => roomy(150)],
    ['400 shapes where every name has room', () => roomy(400)],
    ['1,000 shapes where every name has room', () => roomy(1000)],
    ['150 shapes closer than a name is wide', () => crowded(150)],
    ['400 shapes closer than a name is wide', () => crowded(400)],
    ['1,000 shapes closer than a name is wide', () => crowded(1000)],
    ['a grid as a lens sees it', underLens],
    ['shapes with one and the same box, and small shapes inside a large one', onEachOther],
    ['boxes far larger than the frame, endless, no number and beyond each edge', beyondTheFrame],
  ])('answers what the walk over every shape answers, as the stage lays a drawing out: %s', (_, make) => {
    const made = make()
    expect(laidAsTheStageLays(made, {})).toEqual(laidAsTheStageLays(made, { everyShape: true }))
  })

  it.each<[string, () => Drawing]>([
    ['where every name has room', () => roomy(2500)],
    ['closer than a name is wide', () => crowded(2500)],
  ])('answers what the walk over every shape answers for 2,500 shapes %s', (_, make) => {
    const { asks, stage } = make()
    expect(layoutSaid(layOutNames(asks, stage))).toEqual(layoutSaid(layOutNames(asks, stage, { everyShape: true })))
  })

  /** How often a layout of the drawing reads the box of a shape of the stage: each shape counts the reads of its own box. */
  const reads = ({ asks, stage }: Drawing, opts: NameOptions = {}): number => {
    let count = 0
    const shapes = stage.shapes.map(({ id, box: own }) => ({
      id,
      get box(): Box {
        count += 1
        return own
      },
    }))
    layOutNames(asks, { ...stage, shapes }, { most: NAMES_MOST, ...opts })
    return count
  }
  /** A layout reads the box of a shape no more often than this for each name it is asked for, however many shapes the drawing has. */
  const READS_A_NAME = 50

  it.each([150, 400, 1000, 2500])('reads the boxes of the shapes a bounded number of times for each name, on a drawing of %i shapes', (count) => {
    expect(reads(roomy(count))).toBeLessThanOrEqual(READS_A_NAME * count)
    expect(reads(crowded(count))).toBeLessThanOrEqual(READS_A_NAME * count)
  })

  it('reads no more than the walk over every shape where boxes are far larger than the frame, endless or no number', () => {
    const made = beyondTheFrame()
    expect(reads(made)).toBeLessThanOrEqual(reads(made, { everyShape: true }))
  })
})
