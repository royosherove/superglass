import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import type { ID } from '../../model/types'
import { ARRIVE_MS, LEAVE_MS } from '../liveChanges'
import type { LayerCame, LayerWent, Slide, StackChanges } from './changes'
import { FIELD, fieldAt, inPlace } from './field'
import {
  beginLayerMotion,
  layerMotionActive,
  layerMotionFrame,
  layersToGo,
  nodeRise,
  onLayerMotion,
  placeLeft,
  resetLayerMotion,
  sheetField,
  sheetSlide,
  sheetsOnTheirWay,
  travelsNow,
  TRAVEL_MS,
} from './motion'

/** The keeper of layers on their way, for the layers themselves: sheets that form, leave and slide, and the shapes that ride. */

const origin = { x: 300, z: -120 }
const came = (id: ID = 'new'): LayerCame => ({ id, origin })
const went = (id: ID = 'old'): LayerWent => ({ layer: createLayer(id, 0, id), doc: createDocument('last'), origin })
/** One layer's height up: a sheet, or a shape on it, that stood at 240 and stands at 480. */
const up = (id: ID): Slide => ({ id, from: 240, to: 480 })

/** An act that changed the stack is told at `now` and the stage draws its first frame of it in the same moment. */
function begin(now: number, stack: Partial<StackChanges>): boolean {
  const began = beginLayerMotion({ travels: [], stack: { came: [], gone: [], slides: [], rides: [], ...stack } }, now)
  layerMotionFrame(now)
  return began
}

afterEach(() => resetLayerMotion())

describe('a sheet that forms', () => {
  it('runs the course of the field forwards over the time a shape takes to arrive, about its origin, and is at rest when the time is up', () => {
    begin(1000, { came: [came()] })
    expect(sheetField('new', 1000)).toEqual({ ...fieldAt(0), origin })
    expect(sheetField('new', 1000 + ARRIVE_MS / 2)).toEqual({ ...fieldAt(0.5), origin })
    expect(sheetField('new', 1000 + ARRIVE_MS - 1)?.reach).toBe(1)
    expect(sheetField('new', 1000 + ARRIVE_MS)).toBeNull()
  })

  it('shows nothing in its first frame, however late that frame comes, and takes its whole time from there', () => {
    beginLayerMotion({ travels: [], stack: { came: [came()], gone: [], slides: [], rides: [] } }, 1000)
    // The app's own work for the key: no frame for 90 ms. Nothing of the course is spent in it.
    expect(sheetField('new', 1090)).toEqual({ ...fieldAt(0), origin })
    layerMotionFrame(1090)
    expect(sheetField('new', 1090)?.strength).toBe(0)
    expect(sheetField('new', 1090 + ARRIVE_MS / 2)).toEqual({ ...fieldAt(0.5), origin })
    expect(sheetField('new', 1090 + ARRIVE_MS)).toBeNull()
  })

  it('forms in place where the act says so: at the sheet\'s size and whole from its first frame, by the same course and in the same time', () => {
    beginLayerMotion({ travels: [], stack: { came: [came()], gone: [], slides: [], rides: [] }, inPlace: true }, 1000)
    layerMotionFrame(1000)
    expect(sheetField('new', 1000)).toMatchObject({ reach: 1, strength: 1, rim: 1, echo: 1, origin })
    expect(sheetField('new', 1000 + ARRIVE_MS * 0.75)).toEqual({ ...inPlace(fieldAt(0.75)), origin })
    expect(sheetField('new', 1000 + ARRIVE_MS)).toBeNull()
  })

  it('closes a layer that goes while it forms in place by the course every sheet leaves by, from as far as it had formed', () => {
    beginLayerMotion({ travels: [], stack: { came: [came('old')], gone: [], slides: [], rides: [] }, inPlace: true }, 1000)
    layerMotionFrame(1000)
    begin(1000 + ARRIVE_MS / 2, { gone: [went()] })
    expect(sheetField('old', 1000 + ARRIVE_MS / 2)).toEqual({ ...fieldAt(0.5), origin })
  })

  it('is at rest for a sheet that neither forms nor leaves', () => {
    expect(sheetField('new', 1000)).toBeNull()
    expect(sheetSlide('new', 1000)).toBe(0)
  })

  it('takes the layers of one act by one clock', () => {
    begin(1000, { came: [came('a'), came('b')] })
    for (const t of [0, 100, 250, 400]) expect(sheetField('a', 1000 + t)).toEqual(sheetField('b', 1000 + t))
  })

  it('answers for the frame the stage last drew where no moment is named', () => {
    begin(1000, { came: [came()] })
    layerMotionFrame(1150)
    expect(sheetField('new')).toEqual(sheetField('new', 1150))
  })
})

describe('a sheet that leaves', () => {
  it('runs the same course backwards, quicker, from the sheet whole to nothing, and draws nothing more when its time is up', () => {
    begin(1000, { gone: [went()] })
    expect(sheetField('old', 1000)).toEqual({ ...fieldAt(1), origin })
    expect(sheetField('old', 1000 + LEAVE_MS / 2)).toEqual({ ...fieldAt(0.5), origin })
    expect(sheetField('old', 1000 + LEAVE_MS - 1)?.reach).toBeLessThan(FIELD.from + 0.01)
    expect(sheetField('old', 1000 + LEAVE_MS)).toBeNull()
  })

  it('leaves from as far as it had formed when the layer goes at 200 ms of its forming: nothing is shown whole first', () => {
    begin(1000, { came: [came('l')] })
    layerMotionFrame(1200)
    const had = sheetField('l', 1200)
    expect(had?.reach).toBeLessThan(1)
    begin(1200, { gone: [went('l')] })
    expect(sheetField('l', 1200)).toEqual(had)
    expect(sheetsOnTheirWay().forming).toEqual([])
    expect(sheetsOnTheirWay().leaving.map((sheet) => sheet.layer.id)).toEqual(['l'])
    // It closes in the share of a leave it had opened by: 200 of 420 ms forming are 114 of 240 ms leaving.
    const closes = (200 / ARRIVE_MS) * LEAVE_MS
    expect(sheetField('l', 1200 + closes - 1)).not.toBeNull()
    expect(sheetField('l', 1200 + closes + 1)).toBeNull()
  })

  it('forms again from as far as it had gone when the layer comes back while it leaves', () => {
    begin(1000, { gone: [went('l')] })
    layerMotionFrame(1060)
    const had = sheetField('l', 1060)
    begin(1060, { came: [came('l')] })
    expect(sheetField('l', 1060)).toEqual(had)
    expect(sheetsOnTheirWay().leaving).toEqual([])
    expect(sheetsOnTheirWay().forming).toEqual(['l'])
    expect(sheetField('l', 1060 + (60 / LEAVE_MS) * ARRIVE_MS + 1)).toBeNull()
  })

  it('keeps no sheet of a layer that goes before a frame has drawn anything of its forming', () => {
    beginLayerMotion({ travels: [], stack: { came: [came('l')], gone: [], slides: [], rides: [] } }, 1000)
    beginLayerMotion({ travels: [], stack: { came: [], gone: [went('l')], slides: [], rides: [] } }, 1000)
    expect(sheetsOnTheirWay()).toEqual({ forming: [], leaving: [] })
    expect(sheetField('l', 1000)).toBeNull()
  })
})

describe('the sheets React draws for a motion', () => {
  it('are the same object until a sheet begins or ends, and the listeners are told at both', () => {
    let told = 0
    const stop = onLayerMotion(() => told++)
    const atRest = sheetsOnTheirWay()
    expect(atRest).toEqual({ forming: [], leaving: [] })
    const gone = went()
    begin(1000, { came: [came()], gone: [gone] })
    const both = sheetsOnTheirWay()
    expect(both.forming).toEqual(['new'])
    expect(both.leaving).toEqual([gone])
    expect(told).toBe(1)
    // Frames while they are on their way change nothing.
    layerMotionFrame(1100)
    expect(sheetsOnTheirWay()).toBe(both)
    expect(told).toBe(1)
    // A shape that sets out is no sheet's beginning.
    beginLayerMotion({ travels: [{ id: 'a', from: 0, to: 240, layers: 1 }] }, 1100)
    expect(sheetsOnTheirWay()).toBe(both)
    // The sheet that leaves is gone first; the frame that finds it gone lets go of it.
    layerMotionFrame(1000 + LEAVE_MS)
    expect(sheetsOnTheirWay()).toEqual({ forming: ['new'], leaving: [] })
    layerMotionFrame(1000 + ARRIVE_MS)
    expect(sheetsOnTheirWay()).toEqual({ forming: [], leaving: [] })
    stop()
  })

  it('leave the list of travelling shapes as it is: the same array through a sheet\'s beginning and end', () => {
    const travelling = travelsNow()
    begin(1000, { came: [came()] })
    layerMotionFrame(1000 + ARRIVE_MS)
    expect(travelsNow()).toBe(travelling)
  })
})

describe('layers that slide, and the shapes that ride on them', () => {
  it('keeps a sheet and the shapes on it on one course: the travel\'s own, from rest gently', () => {
    begin(1000, { slides: [up('mid')], rides: [up('a'), up('b')] })
    expect(sheetSlide('mid', 1000)).toBe(-240)
    for (const t of [0, 16, 100, 170, 300, TRAVEL_MS]) {
      expect(nodeRise('a', 1000 + t)).toBe(sheetSlide('mid', 1000 + t))
      expect(nodeRise('b', 1000 + t)).toBe(sheetSlide('mid', 1000 + t))
    }
    expect(sheetSlide('mid', 1016)).toBeLessThan(-239)
    expect(sheetSlide('mid', 1000 + TRAVEL_MS / 2)).toBeCloseTo(-120, 6)
    expect(sheetSlide('mid', 1000 + TRAVEL_MS)).toBe(0)
  })

  it('draws no mark for a shape whose layer only slid: it is no travel, it left no place and has no layer to go', () => {
    begin(1000, { slides: [up('mid')], rides: [up('a')] })
    expect(nodeRise('a', 1000)).toBe(-240)
    expect(travelsNow()).toEqual([])
    expect(placeLeft('a', 1000)).toBeNull()
    expect(layersToGo('a', 1000)).toBe(0)
  })

  it('joins a ride to a travel under way: the shape goes on from where the eye has it and keeps the place it left', () => {
    beginLayerMotion({ travels: [{ id: 'a', from: 240, to: 480, layers: 1 }] }, 1000)
    layerMotionFrame(1000)
    const had = nodeRise('a', 1170)
    layerMotionFrame(1170)
    begin(1170, { slides: [up('top')], rides: [{ id: 'a', from: 480, to: 720 }] })
    expect(nodeRise('a', 1170)).toBeCloseTo(had - 240, 9)
    expect(travelsNow()).toEqual(['a'])
    expect(placeLeft('a', 1170)).toBe(240)
    expect(nodeRise('a', 1170 + TRAVEL_MS)).toBe(0)
  })

  it('makes a travel of a ride when an act sends the riding shape to another layer: it left the place the act found it at', () => {
    begin(1000, { slides: [up('mid')], rides: [up('a')] })
    layerMotionFrame(1100)
    beginLayerMotion({ travels: [{ id: 'a', from: 480, to: 720, layers: 1 }] }, 1100)
    expect(travelsNow()).toEqual(['a'])
    expect(placeLeft('a', 1100)).toBe(480)
  })

  it('has more than nine hundredths of its way to go when a sheet that left with the same act has gone out', () => {
    begin(1000, { gone: [went()], slides: [{ id: 'top', from: 480, to: 240 }] })
    expect(sheetField('old', 1000 + LEAVE_MS)).toBeNull()
    expect(sheetSlide('top', 1000 + LEAVE_MS) / 240).toBeGreaterThan(0.09)
  })

  it('turns a sheet round from where it is drawn when the act is taken back', () => {
    begin(1000, { slides: [up('mid')] })
    layerMotionFrame(1170)
    const had = sheetSlide('mid', 1170)
    begin(1170, { slides: [{ id: 'mid', from: 480, to: 240 }] })
    expect(sheetSlide('mid', 1170)).toBeCloseTo(had + 240, 9)
    expect(sheetSlide('mid', 1170 + TRAVEL_MS)).toBe(0)
  })
})

describe('the frames a change of the stack asks for', () => {
  it('says that something began, for a sheet that forms, one that leaves and one that slides alike', () => {
    expect(begin(1000, {})).toBe(false)
    expect(layerMotionActive()).toBe(false)
    expect(begin(1000, { came: [came()] })).toBe(true)
    resetLayerMotion()
    expect(begin(1000, { gone: [went()] })).toBe(true)
    resetLayerMotion()
    expect(begin(1000, { slides: [up('mid')] })).toBe(true)
    expect(layerMotionActive()).toBe(true)
  })

  it('asks for a frame while a sheet forms, for one more after, and for none at rest', () => {
    begin(1000, { came: [came()] })
    expect(layerMotionFrame(1200)).toBe(true)
    expect(layerMotionFrame(1000 + ARRIVE_MS - 1)).toBe(true)
    expect(layerMotionFrame(1000 + ARRIVE_MS)).toBe(true)
    expect(layerMotionActive()).toBe(true)
    expect(layerMotionFrame(1000 + ARRIVE_MS + 4)).toBe(false)
    expect(layerMotionActive()).toBe(false)
  })

  it('is under way until a frame has found the leaving sheet gone and told React, and the frame at rest has been drawn after', () => {
    let told = 0
    const stop = onLayerMotion(() => told++)
    begin(1000, { gone: [went()] })
    expect(told).toBe(1)
    // The clock alone ends nothing: the leaving sheet is in the scene until a frame has found its end.
    expect(sheetField('old', 1000 + LEAVE_MS + 50)).toBeNull()
    expect(sheetsOnTheirWay().leaving).toHaveLength(1)
    expect(layerMotionActive()).toBe(true)
    expect(layerMotionFrame(1000 + LEAVE_MS + 50)).toBe(true)
    expect(sheetsOnTheirWay().leaving).toEqual([])
    expect(told).toBe(2)
    expect(layerMotionActive()).toBe(true)
    expect(layerMotionFrame(1000 + LEAVE_MS + 66)).toBe(false)
    expect(layerMotionActive()).toBe(false)
    stop()
  })

  it('is over at once after a reset: no sheet forms, leaves or slides, no shape rides, and React is told', () => {
    let told = 0
    const stop = onLayerMotion(() => told++)
    begin(1000, { came: [came()], gone: [went()], slides: [up('mid')], rides: [up('a')] })
    resetLayerMotion()
    expect(told).toBe(2)
    expect(sheetsOnTheirWay()).toEqual({ forming: [], leaving: [] })
    expect(sheetField('new', 1001)).toBeNull()
    expect(sheetField('old', 1001)).toBeNull()
    expect(sheetSlide('mid', 1001)).toBe(0)
    expect(nodeRise('a', 1001)).toBe(0)
    expect(layerMotionActive()).toBe(false)
    stop()
  })
})

describe('a stack that closes when the shapes of an act have landed', () => {
  /** How the stack closes after the last shape of the middle layer went up: the sheet above comes down, with `a` on it by then and with `b`, which stood on it. */
  const closing = { slides: [{ id: 'top', from: 480, to: 240 }], rides: [{ id: 'a', from: 480, to: 240 }, { id: 'b', from: 480, to: 240 }] }

  /** The act is told at `now`: `a` goes up to the sheet above as the act found it; the stage draws its first frame of it in the same moment. */
  function sendUp(now: number): boolean {
    const began = beginLayerMotion({ travels: [{ id: 'a', from: 240, to: 480, layers: 1 }], closing }, now)
    layerMotionFrame(now)
    return began
  }

  it('shows the shape going first: it starts where it stood, and what closes stands where the act found it while the shape travels', () => {
    expect(sendUp(1000)).toBe(true)
    expect(travelsNow()).toEqual(['a'])
    expect([nodeRise('a'), sheetSlide('top'), nodeRise('b')]).toEqual([0, 240, 240])
    layerMotionFrame(1000 + TRAVEL_MS / 2)
    expect(nodeRise('a')).toBeCloseTo(120, 6)
    expect(layersToGo('a')).toBeCloseTo(-0.5, 6)
    expect([sheetSlide('top'), nodeRise('b')]).toEqual([240, 240])
  })

  it('closes the stack from the frame that finds the shape landed, the shape with it, and rests where the document has everything', () => {
    sendUp(1000)
    layerMotionFrame(1000 + TRAVEL_MS)
    expect(travelsNow()).toEqual([])
    expect([nodeRise('a'), sheetSlide('top'), nodeRise('b')]).toEqual([240, 240, 240])
    layerMotionFrame(1000 + TRAVEL_MS * 1.5)
    expect(nodeRise('a')).toBeCloseTo(120, 6)
    expect([sheetSlide('top'), nodeRise('b')]).toEqual([nodeRise('a'), nodeRise('a')])
    expect(layerMotionFrame(1000 + TRAVEL_MS * 2)).toBe(true)
    expect([nodeRise('a'), sheetSlide('top'), nodeRise('b')]).toEqual([0, 0, 0])
    expect(layerMotionFrame(1000 + TRAVEL_MS * 2 + 16)).toBe(false)
    expect(layerMotionActive()).toBe(false)
  })

  it('lets nothing queue: an act that opens the stack again while the shape travels finds what waited where it is drawn', () => {
    sendUp(1000)
    layerMotionFrame(1100)
    const drawn = nodeRise('a')
    // Undo of the layer's going: the layer above stands a spacing higher again, and so do the shapes on it.
    beginLayerMotion({ travels: [], stack: { came: [], gone: [], slides: [up('top')], rides: [up('a'), up('b')] } }, 1100)
    expect([sheetSlide('top', 1100), nodeRise('b', 1100)]).toEqual([0, 0])
    expect(nodeRise('a', 1100)).toBeCloseTo(drawn - 240, 6)
    layerMotionFrame(1100 + TRAVEL_MS)
    layerMotionFrame(1100 + TRAVEL_MS * 2)
    expect([nodeRise('a'), sheetSlide('top'), nodeRise('b')]).toEqual([0, 0, 0])
  })
})
