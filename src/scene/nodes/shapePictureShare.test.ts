import { describe, expect, it } from 'vitest'
import { MOST_PIXELS_OF_A_SHAPE } from '../../art/drawnSize'
import { avifHead, photoAddress, pngHead } from '../../art/testing/madePhotos'
import { HONEST, svgAddress } from '../../art/testing/madePictures'
import { BEFORE_EVERY_SHAPE, CANVAS_TWIN, drawingTurns, pictureNames, PIXELS_FIRST_DRAWN_A_FRAME, pixelsSaid, shapeAsks, shapePictures } from './shapePictureShare'

describe('the pixels that a picture says before it has loaded', () => {
  it('reads them out of the first bytes of a photo, as the card will be handed it', () => {
    expect(pixelsSaid(photoAddress(pngHead(256, 256)))).toBe(65_536)
    expect(pixelsSaid(photoAddress(pngHead(8192, 4096)))).toBe(4096 * 2048)
  })

  it('says none for a picture whose first bytes say no size: an SVG picture, a kind whose bytes are not read', () => {
    expect(pixelsSaid(svgAddress(HONEST))).toBeNull()
    expect(pixelsSaid(photoAddress(avifHead(), 'image/avif'))).toBeNull()
  })
})

describe('an image shape before the count of the pixels of its stage', () => {
  const LARGEST = MOST_PIXELS_OF_A_SHAPE
  const at = (far: number, inHand = false) => ({ inHand, far })

  it('is told nothing in the frame of its first ask and its share in the next', () => {
    const one = shapeAsks(shapePictures<string>(), 'one', 'a picture')
    expect(one.frame(at(1), 65_536)).toEqual({ share: null, asksAFrame: true })
    expect(one.frame(at(1), 65_536)).toEqual({ share: 65_536, asksAFrame: false })
  })

  it('tells the seventeenth of the largest pictures to wait, and gives it a share once the shape in hand is that one', () => {
    const stage = shapePictures<number>()
    const shapes = Array.from({ length: 17 }, (_, shape) => shapeAsks(stage, shape, `picture ${shape}`))
    const frame = (inHand: number | null): (number | null)[] => shapes.map((shape, place) => shape.frame(at(place + 1, place === inHand), LARGEST).share)
    frame(null)
    expect(frame(null)).toEqual([...Array.from({ length: 16 }, () => LARGEST), 0])
    frame(16)
    expect(frame(16)).toEqual([...Array.from({ length: 15 }, () => LARGEST), 0, LARGEST])
  })

  it('tells seventeen shapes of one of the largest pictures to draw, and the shapes of fifteen other pictures beside them', () => {
    const stage = shapePictures<number>()
    const shapes = Array.from({ length: 33 }, (_, shape) => shapeAsks(stage, shape, shape < 17 ? 'one picture' : `picture ${shape}`))
    const frame = (): (number | null)[] => shapes.map((shape, place) => shape.frame(at(place + 1), LARGEST).share)
    frame()
    expect(frame()).toEqual([...Array.from({ length: 32 }, () => LARGEST), 0])
  })

  it('weighs the picture of a shape with that of a shape which shows the same only while both are there', () => {
    const stage = shapePictures<number>()
    const copies = [shapeAsks(stage, 0, 'one picture'), shapeAsks(stage, 1, 'one picture')]
    const others = Array.from({ length: 16 }, (_, shape) => shapeAsks(stage, 2 + shape, `picture ${shape}`))
    const frame = (asking: typeof others): (number | null)[] => asking.map((shape, place) => shape.frame(at(place + 1), LARGEST).share)
    frame([...copies, ...others])
    expect(frame([...copies, ...others])).toEqual([...Array.from({ length: 17 }, () => LARGEST), 0])
    copies[0].release()
    frame([copies[1], ...others])
    expect(frame([copies[1], ...others])).toEqual([...Array.from({ length: 16 }, () => LARGEST), 0])
  })

  it('holds a picture that loaded heavier than it asked for only once the count has answered its true weight', () => {
    const stage = shapePictures<string>()
    const holders = Array.from({ length: 16 }, (_, shape) => shapeAsks(stage, `holds ${shape}`, `picture ${shape}`))
    const comes = shapeAsks(stage, 'comes', 'the picture that comes')
    const frame = (weight: number): number | null => {
      for (const holder of holders) holder.frame(at(1), LARGEST - 4_096)
      return comes.frame(at(2), weight).share
    }
    frame(65_536)
    expect(frame(65_536)).toBe(65_536)
    // The browser read the largest picture out of it: the share it holds is still that of the weight it said first.
    expect(frame(LARGEST)).toBe(65_536)
    expect(frame(LARGEST)).toBe(0)
  })

  it('asks for nothing once it is released, and anew at its next frame', () => {
    const one = shapeAsks(shapePictures<string>(), 'one', 'a picture')
    one.frame(at(1), LARGEST)
    one.frame(at(1), LARGEST)
    one.release()
    expect(one.frame(at(1), LARGEST)).toEqual({ share: null, asksAFrame: true })
    expect(one.frame(at(1), LARGEST).share).toBe(LARGEST)
  })
})

describe('the names of the pictures of a stage', () => {
  it('names a picture once for all who hold it, and anew once each of them gave it back', () => {
    const names = pictureNames()
    const one = names.hold('one picture')
    expect(names.hold('one picture')).toBe(one)
    expect(names.hold('another')).not.toBe(one)
    names.giveBack('one picture')
    expect(names.hold('one picture')).toBe(one)
    names.giveBack('one picture')
    names.giveBack('one picture')
    expect(names.hold('one picture')).not.toBe(one)
  })
})

describe('the turns in which the pictures of a stage are first drawn', () => {
  it('draws one of the largest pictures a frame, and the next in the frame after', () => {
    expect(PIXELS_FIRST_DRAWN_A_FRAME).toBe(MOST_PIXELS_OF_A_SHAPE)
    const turns = drawingTurns(PIXELS_FIRST_DRAWN_A_FRAME)
    expect([turns.takes(1, MOST_PIXELS_OF_A_SHAPE), turns.takes(1, MOST_PIXELS_OF_A_SHAPE), turns.takes(1, 65_536)]).toEqual([true, false, false])
    expect(turns.takes(2, MOST_PIXELS_OF_A_SHAPE)).toBe(true)
  })

  it('draws five hundred pictures of 256 by 256 in two frames', () => {
    const turns = drawingTurns(PIXELS_FIRST_DRAWN_A_FRAME)
    const taken = (frame: number, pictures: number): number => Array.from({ length: pictures }, () => turns.takes(frame, 65_536)).filter(Boolean).length
    expect(taken(1, 500)).toBe(256)
    expect(taken(2, 244)).toBe(244)
  })

  it('draws the first picture of a frame whatever it weighs', () => {
    expect(drawingTurns(1_000).takes(1, 2_000)).toBe(true)
  })
})

describe('the canvas picture before the count of the picture shapes of its stage', () => {
  const LARGEST = MOST_PIXELS_OF_A_SHAPE
  const at = (far: number, inHand = false) => ({ inHand, far })

  it('asks first: beside sixteen of the largest pictures it is drawn, and the farthest shape waits, a shape in hand too', () => {
    const stage = shapePictures<number | string>()
    const shapes = Array.from({ length: 16 }, (_, shape) => shapeAsks(stage, shape, `picture ${shape}`))
    const canvas = shapeAsks(stage, 'canvas', CANVAS_TWIN)
    const frame = (inHand: number | null) => ({ shapes: shapes.map((shape, place) => shape.frame(at(place + 1, place === inHand), LARGEST).share), canvas: canvas.frame(BEFORE_EVERY_SHAPE, LARGEST).share })
    frame(null)
    expect(frame(null)).toEqual({ shapes: [...Array.from({ length: 15 }, () => LARGEST), 0], canvas: LARGEST })
    frame(15)
    expect(frame(15)).toEqual({ shapes: [...Array.from({ length: 14 }, () => LARGEST), 0, LARGEST], canvas: LARGEST })
  })

  it('is weighed beside a shape that shows the same picture: its twin that repeats is a copy of its own on the card', () => {
    const stage = shapePictures<number | string>()
    const same = shapeAsks(stage, 0, 'one picture')
    const others = Array.from({ length: 15 }, (_, shape) => shapeAsks(stage, 1 + shape, `picture ${shape}`))
    const canvas = shapeAsks(stage, 'canvas', CANVAS_TWIN)
    const shapesAsk = () => [same, ...others].map((shape, place) => shape.frame(at(place + 1), LARGEST).share)
    const frame = () => ({ canvas: canvas.frame(BEFORE_EVERY_SHAPE, LARGEST).share, shapes: shapesAsk() })
    frame()
    // Seventeen copies are asked of a card that holds sixteen: the one shape with the picture of the canvas does not ride on the canvas.
    expect(frame()).toEqual({ canvas: LARGEST, shapes: [...Array.from({ length: 15 }, () => LARGEST), 0] })
    canvas.release()
    shapesAsk()
    expect(shapesAsk()).toEqual(Array.from({ length: 16 }, () => LARGEST))
  })
})
