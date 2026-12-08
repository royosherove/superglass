import { describe, expect, it } from 'vitest'
import { NEAR, placeRoom } from './place'
import { BAR, barOf, build, emptyRoom, fixed, middleOf, picturesUnder, plain, plate, selected, touched } from './testkit'
import type { RoomBox, RoomInput } from './types'

/**
 * THE TOOLS OF A SELECTION TAKE A PLACE THAT CROSSES ANOTHER SHAPE'S PICTURE ONLY WHERE NO PLACE NEAR THEIR SHAPE,
 * WHOLE OR SHORT, IS CLEAR OF PICTURES. The room of these cases is the view "Phases" at 1280 x 720 with
 * the dock open as the look measured it: a stage of 932 x 414, the phases' window over the pressed shape (so the
 * tools wish under it), a row of five shapes under that, the legend at the foot's left.
 */
const STAGE = { width: 932, height: 414 }
const PRESSED: RoomBox = { x: 580, y: 120, width: 95, height: 34 }
const WINDOW = fixed('phases-bar', { x: 146, y: 12, width: 640, height: 108 })
const LEGEND = fixed('legend', { x: 12, y: 276, width: 180, height: 126 })
/** Under the pressed shape the tools wish here: whole as far as this stage has room (819 px), 28 px under it. */
const WISH: RoomBox = { x: 105, y: 182, width: 819, height: 38 }

/** A row of five shapes whose pictures begin at `top`. */
function row(top: number): RoomBox[] {
  return [146, 259, 372, 485, 700].map((x) => ({ x, y: top, width: 86, height: 50 }))
}

function room(pictures: readonly RoomBox[]): RoomInput {
  return { ...emptyRoom(STAGE), fixed: [WINDOW, LEGEND], selection: selected('deploy', PRESSED), drawing: { names: [], shapes: pictures, middles: pictures.map(middleOf) } }
}

/** Shapes so close together, all over a stage, that tools of no size stand between them. */
function crowd(stage: RoomInput['stage'], but: RoomBox): RoomBox[] {
  const all: RoomBox[] = []
  for (let y = 20; y < stage.height; y += 80) for (let x = 6; x < stage.width; x += 110) all.push({ x, y, width: 100, height: 60 })
  return all.filter((box) => box.x > but.x + but.width + 10 || box.x + box.width < but.x - 10 || box.y > but.y + but.height + 10 || box.y + box.height < but.y - 10)
}

/** How far a box stands from another; 0 where they touch. */
const apart = (a: RoomBox, b: RoomBox): number => Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height))

/**
 * A crowded stage (Build at 1280 x 720): the pressed shape low on the right, a shape across the tools' wish over
 * it and one under it. The whole form (819 px on this stage) is clear of them only 130 px over the pressed shape;
 * the short form at the wished row, slid right, is clear 84 px over it.
 */
const LOW: RoomBox = { x: 600, y: 400, width: 100, height: 60 }
const ACROSS_THE_WISH: RoomBox = { x: 150, y: 270, width: 100, height: 60 }
const UNDER: RoomBox = { x: 300, y: 480, width: 100, height: 110 }
/** Two more, so that the short form too has no clear place beside the pressed shape. */
const BESIDE: RoomBox[] = [{ x: 760, y: 270, width: 100, height: 60 }, { x: 20, y: 340, width: 100, height: 140 }]

function crowded(pictures: readonly RoomBox[]): RoomInput {
  return { ...build(), selection: selected('dev', LOW), drawing: { names: [], shapes: pictures, middles: pictures.map(middleOf) } }
}

describe('the tools of a selection keep clear of the other shapes’ pictures where a place is clear of them', () => {
  it('takes the short form clear under a row of shapes before the whole form across their pictures', () => {
    const input = room(row(190))
    expect(touched(WISH, input)).toEqual([])
    expect(picturesUnder(WISH, input)).toHaveLength(5)
    const bar = barOf(input)
    expect(bar).toMatchObject({ box: { x: 336, y: 240, width: 583, height: 38 }, gave: 'shrink', hidden: false })
    expect(picturesUnder(bar.box, input)).toEqual([])
    expect(touched(bar.box, input)).toEqual([])
  })

  it('takes a whole place clear of the pictures before a short one: 5 px over its wish, between its shape and the row', () => {
    const input = room(row(215))
    expect(picturesUnder(WISH, input)).toHaveLength(5)
    expect(barOf(input)).toMatchObject({ box: { ...WISH, y: 177 }, gave: 'shrink', size: 1, hidden: false })
  })

  it('stands at its first wish, as ever, where that crosses no picture', () => {
    const input = room(row(220))
    expect(barOf(input)).toMatchObject({ box: WISH, gave: '', stood: { clear: true } })
    expect(barOf({ ...input, drawing: emptyRoom(STAGE).drawing }).box).toEqual(WISH)
  })

  it('answers as it did, to the px, where no place of any size is clear of pictures', () => {
    const input = { ...plain(), drawing: { names: [], shapes: crowd(plain().stage, plain().selection!.shape!), middles: [] } }
    const bar = barOf(input)
    expect(bar).toMatchObject({ box: { x: 57, y: 178, width: 819, height: 38 }, gave: '', hidden: false })
    expect(bar.stood?.clear).toBeUndefined()
    expect(picturesUnder(bar.box, input).length).toBeGreaterThan(0)
  })

  it('keeps a place it took across pictures when a clear one comes free: nothing moves until the selection or the shape does', () => {
    const crowded = { ...plain(), drawing: { names: [], shapes: crowd(plain().stage, plain().selection!.shape!), middles: [] } }
    const took = placeRoom(crowded).places
    const thinned = { ...crowded, drawing: { ...crowded.drawing, shapes: crowded.drawing.shapes.filter((box) => box.y > 200) } }
    expect(picturesUnder(barOf(thinned).box, thinned)).toEqual([])
    expect(barOf({ ...thinned, before: took })).toEqual(took.get('selection-bar'))
    const other = { ...thinned, selection: selected('b', thinned.selection!.shape!), before: took }
    expect(picturesUnder(barOf(other).box, other)).toEqual([])
  })

  it('leaves a place it took clear when a shape’s picture comes under it, and not when one comes beside it', () => {
    const input = room(row(220))
    const took = placeRoom(input).places
    const beside = { ...input, drawing: { ...input.drawing, shapes: [...input.drawing.shapes, { x: 300, y: 130, width: 60, height: 40 }] }, before: took }
    expect(barOf(beside)).toEqual(took.get('selection-bar'))
    const under = { ...input, drawing: { ...input.drawing, shapes: row(190) }, before: took }
    expect(barOf(under).box).toEqual({ x: 336, y: 240, width: 583, height: 38 })
  })

  it('stays where it stands when it is fed its own answer, clear or across', () => {
    for (const input of [room(row(190)), room(row(215)), room(row(220)), { ...plain(), drawing: { names: [], shapes: crowd(plain().stage, plain().selection!.shape!), middles: [] } }]) {
      const first = placeRoom(input)
      expect(placeRoom({ ...input, before: first.places })).toEqual(first)
    }
  })

  it('takes a short place near its shape before a whole one far from it', () => {
    const input = crowded([ACROSS_THE_WISH, UNDER])
    const wholeFar = { x: 105, y: 232, width: 819, height: 38 }
    expect([touched(wholeFar, input), picturesUnder(wholeFar, input)]).toEqual([[], []])
    expect(apart(wholeFar, LOW)).toBeGreaterThan(NEAR)
    const bar = barOf(input)
    expect(bar).toMatchObject({ box: { x: 341, y: 278, width: 583, height: 38 }, gave: 'shrink', hidden: false })
    expect(apart(bar.box, LOW)).toBeLessThanOrEqual(NEAR)
    expect(picturesUnder(bar.box, input)).toEqual([])
  })

  it('stands as it stood, by its shape and across pictures, where no place near it is clear: it takes no clear place far from it', () => {
    const input = crowded([ACROSS_THE_WISH, UNDER, ...BESIDE])
    const wholeFar = { x: 105, y: 232, width: 819, height: 38 }
    expect([touched(wholeFar, input), picturesUnder(wholeFar, input)]).toEqual([[], []])
    expect(apart(wholeFar, LOW)).toBe(130)
    const bar = barOf(input)
    expect(bar).toMatchObject({ box: { x: 105, y: 278, width: 819, height: 38 }, gave: '', hidden: false })
    expect(bar.stood?.clear).toBeUndefined()
    expect(apart(bar.box, LOW)).toBe(84)
    expect(picturesUnder(bar.box, input)).toEqual([ACROSS_THE_WISH, BESIDE[0]])
  })

  it('asks it of the tools of a selection alone: a link’s plate stands at its home on a picture', () => {
    const home = { x: 500, y: 200, width: 81, height: 20 }
    const input = { ...room(row(190)), things: [BAR, plate('to-review', home)] }
    expect(picturesUnder(home, input)).toHaveLength(1)
    expect(placeRoom(input).places.get('rim-plate:to-review')).toMatchObject({ box: home, gave: '' })
  })
})
