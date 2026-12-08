import { describe, expect, it } from 'vitest'
import { frameOf } from './frame'
import type { Asked, Box, Drawn, Frame } from './frame'

/**
 * The frame of a going, on pictures made by hand: a stage of 900 x 600 whose first corner is at 100, 50 (a
 * rail and a bar take the rest), shapes of 30 x 20 in a drawing far zoomed out, and the fit's air of a tenth.
 */

const STAGE: Box = { x: 100, y: 50, width: 900, height: 600 }
const WHOLE: Box = { x: 0, y: 0, width: 2000, height: 1500 }
const AIR = 0.1

const shape = (id: string, x: number, y: number, width = 30, height = 20): Drawn => ({ id, box: { x, y, width, height } })
const GONE_TO = shape('s', 500, 300)

/** The rule's own figures: the shape no larger than a third of the free stage; nothing moves within a tenth. */
const LARGEST = 1 / 3
const HELD_WITHIN = 0.1

/** A going asked of a picture whose shapes have no name under them (the shape gone to is its own body) unless a case says so. */
const ask = (over: Partial<Asked> = {}): Asked => ({ shape: GONE_TO, body: (over.shape ?? GONE_TO).box, neighbours: [], whole: WHOLE, stage: STAGE, air: AIR, reads: 0, ...over })

/** A frame that sends the camera to shapes; a case that expects one fails here where the frame is another. */
function toShapes(frame: Frame): { ids: readonly string[]; into: Box } {
  if (typeof frame === 'string') throw new Error(`the frame is ${frame}`)
  return frame
}

/** By how much the picture grows: the box the fit places, against the same box as the picture has it now. */
const grows = (asked: Asked, held: readonly Drawn[] = asked.neighbours): number => {
  const boxes = [asked.shape.box, ...held.map((drawn) => drawn.box)]
  const left = Math.min(...boxes.map((box) => box.x))
  const right = Math.max(...boxes.map((box) => box.x + box.width))
  return toShapes(frameOf(asked)).into.width / ((right - left) * (1 + 2 * asked.air))
}

/** Where a point of the picture comes to stand: by the box the fit places. */
function standsAt(asked: Asked, point: { x: number; y: number }): { x: number; y: number } {
  const { into } = toShapes(frameOf(asked))
  const boxes = [asked.shape.box, ...asked.neighbours.map((drawn) => drawn.box)]
  const left = Math.min(...boxes.map((box) => box.x))
  const top = Math.min(...boxes.map((box) => box.y))
  const right = Math.max(...boxes.map((box) => box.x + box.width))
  const zoom = into.width / ((right - left) * (1 + 2 * asked.air))
  const airAcross = (right - left) * asked.air
  const bottom = Math.max(...boxes.map((box) => box.y + box.height))
  const airDown = (bottom - top) * asked.air
  return { x: into.x + (point.x - (left - airAcross)) * zoom, y: into.y + (point.y - (top - airDown)) * zoom }
}

const middleOf = (box: Box): { x: number; y: number } => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

describe('which shapes a going frames', () => {
  it('the shape gone to and the shapes its connectors join it to', () => {
    const asked = ask({ neighbours: [shape('n1', 600, 300), shape('n2', 500, 400)] })
    expect(toShapes(frameOf(asked)).ids).toEqual(['s', 'n1', 'n2'])
  })

  it('the shape first, then its neighbours from the nearest', () => {
    const asked = ask({ neighbours: [shape('far', 700, 300), shape('near', 540, 300)] })
    expect(toShapes(frameOf(asked)).ids).toEqual(['s', 'near', 'far'])
  })

  it('more than twelve neighbours: the twelve nearest', () => {
    const ring = Array.from({ length: 20 }, (_, i) => shape(`n${i}`, 500 + (i + 1) * 12, 300))
    const { ids } = toShapes(frameOf(ask({ neighbours: [...ring].reverse() })))
    expect(ids).toEqual(['s', ...ring.slice(0, 12).map((drawn) => drawn.id)])
  })

  it('a shape with no neighbour: itself', () => {
    expect(toShapes(frameOf(ask())).ids).toEqual(['s'])
  })
})

describe('never so close that the shape gone to is larger than a third of the free stage', () => {
  it('a shape with no neighbour stands in a frame three of its widths wide, or three of its heights tall: whichever is further out', () => {
    // 30 x 20 in 900 x 600: three widths across would grow it tenfold, and so would three heights down.
    expect(grows(ask())).toBeCloseTo(10)
    const tall = ask({ shape: shape('s', 500, 300, 20, 60) })
    expect(grows(tall)).toBeCloseTo(600 / 180)
  })

  it('a shape with one near neighbour does not fill the window', () => {
    const asked = ask({ neighbours: [shape('n', 535, 300)] })
    const zoom = grows(asked)
    expect(GONE_TO.box.width * zoom).toBeLessThanOrEqual(STAGE.width * LARGEST + 1e-9)
    expect(GONE_TO.box.height * zoom).toBeLessThanOrEqual(STAGE.height * LARGEST + 1e-9)
  })

  it('neighbours further off are held whole, with the fit’s air round them: the box the fit places lies in the stage', () => {
    const asked = ask({ neighbours: [shape('n1', 200, 100), shape('n2', 800, 500)] })
    const { into } = toShapes(frameOf(asked))
    expect(into.x).toBeGreaterThanOrEqual(STAGE.x - 1e-9)
    expect(into.y).toBeGreaterThanOrEqual(STAGE.y - 1e-9)
    expect(into.x + into.width).toBeLessThanOrEqual(STAGE.x + STAGE.width + 1e-9)
    expect(into.y + into.height).toBeLessThanOrEqual(STAGE.y + STAGE.height + 1e-9)
  })
})

describe('the item is in the middle third of the free stage', () => {
  it.each([
    { where: 'to its right alone', neighbours: [shape('n1', 700, 300), shape('n2', 900, 300)] },
    { where: 'below it alone', neighbours: [shape('n1', 500, 500), shape('n2', 500, 700)] },
    { where: 'to its left and above it', neighbours: [shape('n1', 100, 100), shape('n2', 300, 200)] },
    { where: 'all round it', neighbours: [shape('n1', 300, 300), shape('n2', 700, 300), shape('n3', 500, 100), shape('n4', 500, 500)] },
  ])('with its neighbours $where', ({ neighbours }) => {
    const at = standsAt(ask({ neighbours }), middleOf(GONE_TO.box))
    expect(at.x).toBeGreaterThanOrEqual(STAGE.x + STAGE.width / 3 - 1e-6)
    expect(at.x).toBeLessThanOrEqual(STAGE.x + (2 * STAGE.width) / 3 + 1e-6)
    expect(at.y).toBeGreaterThanOrEqual(STAGE.y + STAGE.height / 3 - 1e-6)
    expect(at.y).toBeLessThanOrEqual(STAGE.y + (2 * STAGE.height) / 3 + 1e-6)
  })

  it('by the middle of the shape itself: a name under it, which a fit frames too, does not lift the shape into the upper third', () => {
    // The shape with its name is 30 x 44; the shape itself is its upper 20, and its neighbours stand below it.
    const named = shape('s', 500, 300, 30, 44)
    const asked = ask({ shape: named, body: GONE_TO.box, neighbours: [shape('n1', 500, 500), shape('n2', 500, 700)] })
    expect(standsAt(asked, middleOf(GONE_TO.box)).y).toBeCloseTo(STAGE.y + STAGE.height / 3)
    expect(standsAt(asked, middleOf(named.box)).y).toBeGreaterThan(STAGE.y + STAGE.height / 3)
  })
})

describe('never further out than the whole drawing', () => {
  it('neighbours at both ends of the drawing: the whole drawing is fitted', () => {
    expect(frameOf(ask({ neighbours: [shape('n1', 0, 0), shape('n2', 1970, 1480)] }))).toBe('whole')
  })

  it('a drawing of one shape: its frame of three widths would be further out than the drawing', () => {
    expect(frameOf(ask({ whole: GONE_TO.box }))).toBe('whole')
  })

  it('a shape at the drawing’s corner keeps its own frame: the room round it reaches past the drawing and is still closer', () => {
    expect(toShapes(frameOf(ask({ shape: shape('s', 0, 0) }))).ids).toEqual(['s'])
  })
})

describe('some of its surroundings: a neighbour is held only where the name of the shape gone to is still read', () => {
  // The picture has to grow fourfold for the name to be read: a frame may be 225 x 150 of it at the most.
  const reads = 4

  it('the near neighbours are held, the far ones are left to their connectors', () => {
    const asked = ask({ reads, neighbours: [shape('near', 560, 300), shape('far', 1500, 300), shape('below', 500, 350)] })
    expect(toShapes(frameOf(asked)).ids).toEqual(['s', 'below', 'near'])
    expect(grows(asked, [shape('near', 560, 300), shape('below', 500, 350)])).toBeGreaterThanOrEqual(reads)
  })

  it('a neighbour beyond one that does not fit is still held where it fits', () => {
    // A frame may be 180 x 120 at the most. The nearest, below, would make it 142 tall; the next, at the right, makes it 176 wide.
    const asked = ask({ reads: 5, neighbours: [shape('right', 590, 300), shape('below', 500, 385)] })
    expect(toShapes(frameOf(asked)).ids).toEqual(['s', 'right'])
    expect(toShapes(frameOf({ ...asked, reads: 2.5 })).ids).toEqual(['s', 'below', 'right'])
  })

  it('where no neighbour fits the shape is framed by itself, as one with no neighbour', () => {
    const asked = ask({ reads, neighbours: [shape('far', 1500, 300)] })
    expect(toShapes(frameOf(asked)).ids).toEqual(['s'])
    expect(grows(asked, [])).toBeCloseTo(10)
  })

  it('a picture in which every name is read already holds every neighbour', () => {
    const asked = ask({ reads: 0.5, neighbours: [shape('far', 1500, 300)] })
    expect(toShapes(frameOf(asked)).ids).toEqual(['s', 'far'])
  })
})

describe('nothing moves where the view already holds the frame', () => {
  /** A picture in which the shape with no neighbour stands as its frame would have it: a third of the stage tall, in its middle. */
  const framed = (zoom = 1, across = 0, down = 0): Asked => {
    const width = 300 * zoom
    const height = 200 * zoom
    return ask({ shape: shape('s', STAGE.x + STAGE.width / 2 - width / 2 + across, STAGE.y + STAGE.height / 2 - height / 2 + down, width, height) })
  }

  it('to the pixel', () => {
    expect(frameOf(framed())).toBe('held')
  })

  it.each([
    { how: 'a tenth closer', asked: framed(1 + HELD_WITHIN * 0.9) },
    { how: 'a tenth further out', asked: framed(1 / (1 + HELD_WITHIN * 0.9)) },
    { how: 'a tenth of the stage to one side', asked: framed(1, STAGE.width * HELD_WITHIN * 0.9) },
    { how: 'a tenth of the stage down', asked: framed(1, 0, -STAGE.height * HELD_WITHIN * 0.9) },
  ])('within $how', ({ asked }) => {
    expect(frameOf(asked)).toBe('held')
  })

  it.each([
    { how: 'closer by more than a tenth', asked: framed(1 + HELD_WITHIN * 1.5) },
    { how: 'further out by more than a tenth', asked: framed(1 / (1 + HELD_WITHIN * 1.5)) },
    { how: 'more than a tenth of the stage to one side', asked: framed(1, STAGE.width * HELD_WITHIN * 1.5) },
    { how: 'more than a tenth of the stage down', asked: framed(1, 0, STAGE.height * HELD_WITHIN * 1.5) },
  ])('the camera goes where it is $how', ({ asked }) => {
    expect(toShapes(frameOf(asked)).ids).toEqual(['s'])
  })

  it('and the frame a going asks for is one the next going holds: the picture as the fit leaves it', () => {
    const asked = ask({ neighbours: [shape('n1', 700, 300), shape('n2', 500, 420)] })
    const at = (drawn: Drawn): Drawn => {
      const first = standsAt(asked, { x: drawn.box.x, y: drawn.box.y })
      const last = standsAt(asked, { x: drawn.box.x + drawn.box.width, y: drawn.box.y + drawn.box.height })
      return { id: drawn.id, box: { x: first.x, y: first.y, width: last.x - first.x, height: last.y - first.y } }
    }
    expect(frameOf(ask({ shape: at(GONE_TO), neighbours: asked.neighbours.map(at), whole: { x: -5000, y: -5000, width: 20000, height: 15000 } }))).toBe('held')
  })
})
