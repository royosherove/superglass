import { describe, expect, it } from 'vitest'
import { placeRoom } from './place'
import { READ_AS_FIXED } from './ranks'
import { BAR, BAR_PASSES_OVER, barOf, build, checkedRoom, diagonalRoom, emptyRoom, fixed, fromWindow, LOW_WINDOWS, lowPhasesRoom, lowStage, middleOf, middlesUnder, onALink, PHASES_BAR, phasesRoom, picturesUnder, plain, plate, ROOMS, selected, SHAPES, SIGN, touched, WINDOWS, withASign } from './testkit'
import type { LowWindow } from './testkit'
import type { Declared, FixedBox, Placed, RoomBox, RoomInput, RoomPlaces, RoomPoint, RoomSelection } from './types'

/** The answer rule 5 allows: a place that touches nothing it may never touch, or hidden and said. */
function expectAPlaceOrSaid(input: RoomInput): Placed {
  const bar = barOf(input)
  if (bar.hidden) {
    expect(bar.gave).toBe('hide')
    expect(bar.said).not.toBeNull()
  } else {
    expect(touched(bar.box, input, bar.gave === 'onShape')).toEqual([])
    expect(bar.box.width).toBe(input.things.find((thing) => thing.id === 'selection-bar')?.sizes[bar.size].width)
  }
  return bar
}

describe('the eight faults as input', () => {
  it('1: keeps the bar off a link plate under its wish, off the shape and off the pin', () => {
    const input = onALink()
    const wished = { x: 196, y: 155, width: 728, height: 38 }
    expect(touched(wished, input)).toEqual(['rim-plate'])
    const bar = expectAPlaceOrSaid(input)
    expect(bar.hidden).toBe(false)
    expect(bar.gave).toBe('sent')
    const pinned = { ...input, selection: selected('failed-build', input.selection!.shape!) }
    expect(expectAPlaceOrSaid(pinned).hidden).toBe(false)
  })

  it("1, to the digit: the bar beside that link's plate stands where it stood before the room stood a plate itself", () => {
    expect(barOf(onALink())).toMatchInlineSnapshot(`
      {
        "box": {
          "height": 38,
          "width": 728,
          "x": 196,
          "y": 299,
        },
        "gave": "sent",
        "hidden": false,
        "said": null,
        "side": "below",
        "size": 0,
        "stood": {
          "anchor": {
            "x": 560,
            "y": 271,
          },
          "clear": true,
          "ids": [
            "failed-build",
          ],
          "stage": {
            "height": 614,
            "width": 932,
          },
          "took": {
            "x": 560,
            "y": 271,
          },
        },
      }
    `)
  })

  it('3: stands still for 180 passes while the name steps aside for it and the pin hops for the name', () => {
    const shape = { x: 416, y: 60, width: 100, height: 60 }
    const usual = { x: 406, y: 124, width: 120, height: 16 }
    const lies = (a: RoomBox, b: RoomBox) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
    let before: RoomPlaces | null = null
    const seen = new Set<string>()
    for (let pass = 0; pass < 180; pass++) {
      const bar: Placed | undefined = before?.get('selection-bar')
      const aside: boolean = bar !== undefined && lies(bar.box, usual)
      const name: RoomBox = aside ? { ...usual, y: shape.y - 20 } : usual
      const pin = { x: 450, y: shape.y - 56 - (aside ? 8 : 0), width: 38, height: 48 }
      const selection: RoomSelection = { ...selected('a', shape), name, pin, box: { x: shape.x, y: pin.y, width: shape.width, height: shape.y + shape.height - pin.y } }
      before = placeRoom({ ...build(), selection, before }).places
      seen.add(JSON.stringify(before.get('selection-bar')!.box))
    }
    expect(seen.size).toBe(1)
  })

  it('4: answers the same fit with and without a selection, the phases bar at 92 px or at 126', () => {
    const pressed = phasesRoom('1440x820', 'Review')
    const none = { ...pressed, selection: null, pressed: null }
    expect(placeRoom(none).fit).toEqual(placeRoom(pressed).fit)
    expect(placeRoom(pressed).fit).toEqual({ x: 0, y: 194, width: 1092, height: 158 })
    for (const name of SHAPES) expect(placeRoom(phasesRoom('1440x820', name)).fit).toEqual(placeRoom(pressed).fit)
  })

  it('2: slides a link plate off the camera row it stood under (3D, 1280 x 720, after a zoom)', () => {
    const input = { ...build(), free: { x: 0, y: 0, width: 932, height: 564 }, things: [plate('to-unit-tests', fromWindow(827, 624, 81, 20))], fixed: [fixed('view-bar', fromWindow(714, 600, 258, 38))] }
    expect(touched(fromWindow(827, 624, 81, 20), input, false, 'rim-plate')).toEqual(['view-bar'])
    const stands = placeRoom(input).places.get('rim-plate:to-unit-tests')!
    expect(stands).toMatchObject({ box: { x: 775, y: 494, width: 81, height: 20 }, gave: 'sent', hidden: false })
    expect(touched(stands.box, input, false, 'rim-plate')).toEqual([])
  })

  it.each(WINDOWS.flatMap((window) => SHAPES.map((name) => [window, name] as const)))('5: at %s with the dock open, "%s" pressed: the bar is shown, on nothing pressed, and a second press finds the canvas', (window, name) => {
    const input = phasesRoom(window, name)
    const bar = expectAPlaceOrSaid(input)
    expect(bar.hidden).toBe(false)
    expect(middlesUnder(bar.box, input)).toEqual([])
    const press = input.pressed!
    expect(press.x > bar.box.x && press.x < bar.box.x + bar.box.width && press.y > bar.box.y && press.y < bar.box.y + bar.box.height).toBe(false)
  })

  it('5: a shape with no name under it that stands on the foot of the fit has the bar just under it, clear of the foot bars', () => {
    const framed = phasesRoom('1440x820', 'Review', 'inFit')
    const fit = placeRoom(framed).fit
    const shape = { x: 600, y: fit.y + fit.height - 50, width: 60, height: 50 }
    const input = { ...framed, selection: selected('review', shape), pressed: middleOf(shape), drawing: { names: [], shapes: [], middles: [] } }
    const bar = expectAPlaceOrSaid(input)
    expect(bar).toMatchObject({ side: 'below', hidden: false, box: { y: shape.y + shape.height + BAR.gap } })
  })

  it.each(WINDOWS)('5: at %s, the drawing framed in the fit the sum answers: the bar stands just under the pressed shape', (window) => {
    const input = phasesRoom(window, 'Review', 'inFit')
    const bar = expectAPlaceOrSaid(input)
    const shape = input.selection!.shape!
    expect(bar.side).toBe('below')
    expect(bar.box.y).toBe(Math.round(shape.y + shape.height + BAR.gap))
  })

  it('6: does not move the bar for a sign that grows from 248 x 94 to 460 x 163, nor for a sign at all', () => {
    const without = barOf(withASign(null))
    expect(without.gave).toBe('')
    expect(barOf(withASign([{ width: 248, height: 94 }]))).toEqual(without)
    expect(barOf(withASign([{ width: 460, height: 163 }, { width: 248, height: 94 }]))).toEqual(without)
  })

  it('7: on a stage of 414 px gives the bar the place it has without the sign: short, at 185,312, clear', () => {
    const without = expectAPlaceOrSaid(lowStage('off'))
    expect(without).toMatchObject({ box: { x: 185, y: 312, width: 583, height: 38 }, side: 'below', gave: 'shrink', hidden: false })
    expect(barOf(lowStage('declared'))).toEqual(without)
  })

  it('7: with the boxes the table of tries read on the built copy ("Checkpoint" selected, the microphone on), never stands the bar under the foot bars, where the bar of that build stood at 160,448', () => {
    const shape = fromWindow(505, 407, 37, 22)
    const selection: RoomSelection = { ids: ['checkpoint'], box: fromWindow(505, 357, 37, 72), shape, name: null, marker: null, pin: fromWindow(508, 357, 32, 42), own: [], ends: [] }
    const input: RoomInput = { ...lowStage('fixed'), things: [{ ...BAR, sizes: [{ width: 728, height: 38 }, { width: 583, height: 38 }] }], fixed: [...lowStage('fixed').fixed, fixed('view-card', fromWindow(64, 285, 360, 101))], selection }
    const bar = expectAPlaceOrSaid(input)
    expect(bar.hidden || bar.box.y + bar.box.height <= 364 - 6).toBe(true)
  })

  it('7: with the sign kept place read as a fixed box, never gives the bar back whole under the foot bars', () => {
    const input = lowStage('fixed')
    const bar = expectAPlaceOrSaid(input)
    expect(bar.hidden || bar.box.y + bar.box.height <= 364 - 6).toBe(true)
  })
})

describe('no room', () => {
  const tight = (stage: { width: number; height: number }, shape: RoomBox, more: Partial<RoomInput> = {}): RoomInput => ({ ...emptyRoom(stage), selection: selected('a', shape), pressed: middleOf(shape), ...more })

  it('(a) "Phases" at 1280 x 720 with the dock open, a stage of 414 px: a place, or hidden and said', () => {
    const row = { x: 400, y: 300, width: 50, height: 53 }
    const input = { ...lowStage('off'), selection: selected('ticket', row), pressed: middleOf(row), fixed: [...lowStage('off').fixed, fixed('view-card', fromWindow(64, 196, 360, 174))] }
    expectAPlaceOrSaid(input)
  })

  it('(c) "Phases" with the microphone on at 1280 x 720, a shape of the row pressed: a place, or hidden and said', () => {
    const row = { x: 600, y: 300, width: 50, height: 53 }
    expectAPlaceOrSaid({ ...lowStage('fixed'), selection: selected('build', row), pressed: middleOf(row) })
  })

  it('(d) a stage 676 px wide: the bar takes a size that fits its width, on nothing', () => {
    const bar = expectAPlaceOrSaid(tight({ width: 676, height: 414 }, { x: 300, y: 200, width: 60, height: 50 }))
    expect(bar).toMatchObject({ hidden: false, size: 2, gave: '' })
  })

  it('takes a size that leaves the stage its margins on both sides, as main does: a bar of 737 px on a stage of 740 px gives up what it only says', () => {
    const shape = { x: 300, y: 221, width: 60, height: 50 }
    const input: RoomInput = { ...emptyRoom({ width: 740, height: 414 }), selection: selected('a', shape), things: [{ ...BAR, sizes: [{ width: 737, height: 38 }, { width: 685, height: 38 }] }] }
    expect(barOf(input)).toMatchObject({ hidden: false, size: 1, gave: '', box: { width: 685 } })
  })

  it('(d) the smallest size stands whatever its width: with less than its margins to spare it is centred on the stage, as main shows "Task board" at 1024 x 720', () => {
    const shape = { x: 300, y: 221, width: 60, height: 50 }
    const input = tight({ width: 676, height: 414 }, shape, { pressed: null, selection: { ...selected('a', shape), box: shape, pin: null }, things: [{ ...BAR, sizes: [{ width: 954, height: 38 }, { width: 668, height: 38 }] }] })
    expect(expectAPlaceOrSaid(input)).toMatchObject({ hidden: false, size: 1, gave: '', box: { x: 4, y: 155, width: 668 } })
  })

  it('says "shrink" of a bar that is sent in a size smaller than its fullest, also where the stage is too narrow for the fullest', () => {
    const input = tight({ width: 676, height: 414 }, { x: 300, y: 200, width: 60, height: 50 })
    expect(barOf({ ...input, rested: middleOf(barOf(input).box) })).toMatchObject({ hidden: false, size: 2, gave: 'shrink' })
  })

  it('(e) links on both sides of a shape with its pin: off the pin, the shape and the links, or hidden and said', () => {
    const shape = { x: 400, y: 308, width: 120, height: 32 }
    const links = [fixed('rim-plate', { x: 300, y: 250, width: 400, height: 20 }, { fit: 'over' }), fixed('rim-plate', { x: 300, y: 360, width: 400, height: 20 }, { fit: 'over' })]
    const bar = expectAPlaceOrSaid(tight({ width: 932, height: 614 }, shape, { fixed: links }))
    expect(bar.hidden).toBe(false)
  })

  it("(e), to the digit: the bar between those links stands where it stood before the room stood a plate itself", () => {
    const links = [fixed('rim-plate', { x: 300, y: 250, width: 400, height: 20 }, { fit: 'over' }), fixed('rim-plate', { x: 300, y: 360, width: 400, height: 20 }, { fit: 'over' })]
    expect(barOf(tight({ width: 932, height: 614 }, { x: 400, y: 308, width: 120, height: 32 }, { fixed: links }))).toMatchInlineSnapshot(`
      {
        "box": {
          "height": 38,
          "width": 819,
          "x": 51,
          "y": 186,
        },
        "gave": "",
        "hidden": false,
        "said": null,
        "side": "above",
        "size": 1,
        "stood": {
          "anchor": {
            "x": 460,
            "y": 252,
          },
          "clear": true,
          "ids": [
            "a",
          ],
          "stage": {
            "height": 614,
            "width": 932,
          },
          "took": {
            "x": 460,
            "y": 252,
          },
        },
      }
    `)
  })

  it('(f) a young drawing at 200 per cent with the sign on: a place, or hidden and said', () => {
    const sign = fixed('voice-sign-room', { x: 12, y: 12, width: 460, height: 176 }, { pressable: false, fit: 'over' })
    expectAPlaceOrSaid(tight({ width: 932, height: 614 }, { x: 200, y: 150, width: 400, height: 300 }, { fixed: [sign], drawing: { names: [], shapes: [{ x: 620, y: 150, width: 300, height: 300 }], middles: [{ x: 770, y: 300 }] } }))
  })

  it('hides the bar and says what is open to close where nothing on the stage is a place', () => {
    const wall = fixed('view-card', { x: 0, y: 0, width: 400, height: 150 })
    const input = tight({ width: 400, height: 150 }, { x: 150, y: 60, width: 60, height: 40 }, { fixed: [wall], open: { dock: true, sidePanel: true }, things: [{ ...BAR, sizes: [{ width: 300, height: 38 }] }] })
    expect(barOf(input)).toMatchObject({ hidden: true, gave: 'hide', said: { close: 'dock', also: 'sidePanel' }, box: { width: 0, height: 0 } })
    expect(barOf({ ...input, open: { dock: false, sidePanel: true } }).said).toEqual({ close: 'sidePanel', also: null })
    expect(barOf({ ...input, open: { dock: false, sidePanel: false } }).said).toEqual({ close: 'window', also: null })
  })

  it('hides a bar that is wider than the stage at every size', () => {
    expect(barOf(tight({ width: 500, height: 400 }, { x: 200, y: 200, width: 60, height: 40 })).hidden).toBe(true)
  })

  it('stands on the selected shape only where the shape leaves no 66 px of the stage over or under it, and says so', () => {
    const filling = tight({ width: 932, height: 414 }, { x: 100, y: 40, width: 700, height: 330 }, { pressed: null, selection: { ...selected('a', { x: 100, y: 40, width: 700, height: 330 }), pin: null } })
    expect(barOf(filling)).toMatchObject({ gave: 'onShape', hidden: false, box: { y: 8 } })
    const pressedThere = { ...filling, pressed: { x: 450, y: 30 } }
    const off = barOf(pressedThere)
    expect(off.gave).toBe('onShape')
    expect(touched(off.box, pressedThere, true)).toEqual([])
    const roomy = tight({ width: 932, height: 614 }, { x: 100, y: 70, width: 700, height: 330 })
    expect(barOf(roomy).gave).not.toBe('onShape')
  })

  it('by the one leave stands just under the bars of the top in its fullest size, whatever of the drawing lies there (inside a shape at 1440 x 820: 138,50, as main)', () => {
    const shape = { x: -200, y: -100, width: 1500, height: 700 }
    const other = { x: 100, y: 40, width: 700, height: 200 }
    const input = tight({ width: 1092, height: 474 }, shape, {
      pressed: null,
      fixed: [fixed('breadcrumb', { x: 12, y: 12, width: 300, height: 32 })],
      selection: { ...selected('a', shape), box: shape, pin: null },
      drawing: { names: [], shapes: [other], middles: [middleOf(other)] },
      things: [{ ...BAR, sizes: [{ width: 817, height: 38 }, { width: 583, height: 38 }] }],
    })
    expect(barOf(input)).toMatchObject({ gave: 'onShape', hidden: false, size: 0, box: { x: 138, y: 50, width: 817 } })
  })

  it('in a room with nothing drawn the size never grows as the stage gets lower, but for the one leave: at the step where the shape stops leaving 66 px under it the bar goes from 583 px beside its shape to 954 px on it, whole, at the top edge (as main does: known)', () => {
    const shape = { x: 388, y: 30, width: 99, height: 170 }
    const standsAt = (height: number): Placed =>
      barOf({ ...emptyRoom({ width: 1110, height }), fixed: [fixed('playback-bar', { x: 0, y: height - 50, width: 1110, height: 38 })], selection: { ...selected('a', shape), box: shape, pin: null } })
    const steps = Array.from({ length: 13 }, (_, at) => standsAt(330 - 10 * at))
    const offShape = steps.filter((bar) => bar.gave !== 'onShape')
    const widths = offShape.map((bar) => bar.box.width)
    expect(widths).toEqual([954, 954, 954, 954, 583, 583, 583])
    expect(steps.slice(offShape.length).map((bar) => bar.gave)).toEqual(Array.from({ length: 6 }, () => 'onShape'))
    expect(offShape[offShape.length - 1]).toMatchObject({ gave: 'shrink', hidden: false })
    expect(steps[offShape.length]).toMatchObject({ hidden: false, size: 0, box: { y: 8, width: 954 } })
  })

  it('gives no answer for a selection that is wholly off the stage, or for none', () => {
    expect(placeRoom({ ...plain(), selection: selected('a', { x: 2000, y: 100, width: 50, height: 50 }) }).places.size).toBe(0)
    expect(placeRoom({ ...plain(), selection: null }).places.size).toBe(0)
  })
})

describe('what a sent thing lies on only where no place is free', () => {
  const shape = { x: 416, y: 240, width: 100, height: 60 }
  const sent = (more: Partial<RoomInput>): RoomInput => ({ ...build(), things: [{ ...BAR, sizes: [{ width: 583, height: 38 }, { width: 300, height: 38 }] }], selection: { ...selected('a', shape), box: shape, pin: null }, fixed: [fixed('view-card', { x: 100, y: 0, width: 700, height: 230 })], ...more })

  it('takes a shorter bar on nothing before a whole bar on another shape', () => {
    const neighbour = { x: 150, y: 320, width: 160, height: 60 }
    const bar = barOf(sent({ drawing: { names: [], shapes: [neighbour], middles: [middleOf(neighbour)] } }))
    expect(bar).toMatchObject({ gave: 'shrink', size: 1, side: 'below' })
  })

  it('lies on a name before it lies on a shape, and of two places on names takes the one that hides less, not the earlier', () => {
    const names = [{ x: 0, y: 340, width: 932, height: 30 }]
    const shapes = [{ x: 0, y: 380, width: 932, height: 226 }]
    const beside = fixed('side-door', { x: 900, y: 290, width: 20, height: 20 })
    const room = sent({ drawing: { names, shapes, middles: [] } })
    const bar = barOf({ ...room, things: [{ ...BAR, sizes: [{ width: 583, height: 38 }] }], fixed: [...room.fixed, beside] })
    expect(bar).toMatchObject({ box: { x: 175, y: 316 }, gave: 'sent', size: 0 })
  })

  it('lies on the middle of another shape last of all', () => {
    const shapes = [{ x: 0, y: 306, width: 932, height: 300 }]
    const bar = barOf(sent({ drawing: { names: [], shapes, middles: [{ x: 466, y: 347 }] } }))
    expect(bar.hidden).toBe(false)
    expect(bar.box.y > 347 || bar.box.y + 38 < 347).toBe(true)
  })

  it('never asks the drawing of a first wish that is a place', () => {
    const over = { x: 0, y: 0, width: 932, height: 614 }
    expect(barOf({ ...plain(), drawing: { names: [over], shapes: [over], middles: [{ x: 466, y: 250 }] } }).gave).toBe('')
  })
})

describe('a sign at an edge and a thing at a place of the drawing', () => {
  it('gives the bar the place it has without the sign, and the sign its next size where the bar stands in its fullest', () => {
    const input = { ...plain(), things: [SIGN, BAR] }
    const { places } = placeRoom(input)
    expect(places.get('selection-bar')).toEqual(barOf(plain()))
    expect(touched({ x: 12, y: 12, width: 460, height: 176 }, { ...input, fixed: [fixed('view-card', barOf(plain()).box)] })).toEqual(['view-card'])
    expect(places.get('voice-sign')).toMatchObject({ box: { x: 12, y: 12, width: 248, height: 94 }, size: 1, gave: 'shrink', side: 'above' })
  })

  it('slides a sign along its edge off a card in its corner, stands it under the bars of the top, and does not bring it back when the card leaves', () => {
    const card = fixed('view-card', { x: 12, y: 52, width: 360, height: 150 })
    const input = { ...build(), free: { x: 0, y: 40, width: 932, height: 524 }, things: [SIGN], fixed: [card] }
    const sent = placeRoom(input)
    expect(sent.places.get('voice-sign')).toMatchObject({ box: { x: 378, y: 52, width: 460, height: 176 }, size: 0, gave: 'sent' })
    expect(placeRoom({ ...input, fixed: [], before: sent.places })).toEqual(sent)
    expect(placeRoom({ ...input, fixed: [] }).places.get('voice-sign')).toMatchObject({ box: { x: 12, y: 52 }, gave: '' })
  })

  it('hides a sign that has no place along its edge at any size, and says what is open', () => {
    const wall = fixed('phases-bar', { x: 0, y: 0, width: 932, height: 120 })
    expect(placeRoom({ ...build(), things: [SIGN], fixed: [wall] }).places.get('voice-sign')).toMatchObject({ hidden: true, gave: 'hide', said: { close: 'sidePanel', also: null } })
  })

  it('keeps a sign off the selected shape and its pin, which no rank under them lies on', () => {
    const shape = { x: 100, y: 80, width: 120, height: 70 }
    const input = { ...build(), things: [SIGN], selection: selected('a', shape) }
    const sign = placeRoom(input).places.get('voice-sign')!
    expect(sign.hidden).toBe(false)
    expect(touched(sign.box, input, false, 'voice-sign')).toEqual([])
  })

  it('places each plate of a row under its own key, the second off the first, inside the free part', () => {
    const free = { x: 0, y: 0, width: 932, height: 564 }
    const input = { ...build(), free, things: [plate('b', { x: 400, y: 560, width: 100, height: 20 }), plate('a', { x: 380, y: 560, width: 100, height: 20 })] }
    const { places } = placeRoom(input)
    expect([...places.keys()]).toEqual(['rim-plate:a', 'rim-plate:b'])
    expect(places.get('rim-plate:a')).toMatchObject({ box: { x: 380, y: 544 }, gave: '' })
    const second = places.get('rim-plate:b')!
    expect(touched(second.box, { ...input, fixed: [fixed('rim-plate', places.get('rim-plate:a')!.box)] }, false, 'rim-plate')).toEqual([])
    expect(second.box.y + second.box.height).toBeLessThanOrEqual(564)
  })

  it('keeps the bar off a declared plate as off a fixed one (fault 1, the plate declared), and the plate where it stood when the bar comes', () => {
    const read = onALink()
    const declared = { ...read, fixed: [], things: [...read.things, plate('to-coding-agent', fromWindow(564, 237, 123, 20))] }
    const { places } = placeRoom(declared)
    expect(places.get('rim-plate:to-coding-agent')).toMatchObject({ box: fromWindow(564, 237, 123, 20), gave: '' })
    expect(places.get('selection-bar')).toEqual(barOf(read))
  })

  it('gives a card or the messages no place: the room reads them', () => {
    const card: Declared = { ...BAR, id: 'view-card', kind: 'card' }
    const messages: Declared = { ...BAR, id: 'messages', kind: 'message' }
    expect([...placeRoom({ ...plain(), things: [card, messages] }).places.keys()]).toEqual([])
  })
})

describe('a first wish where the view frames the drawing itself (a fit is worked)', () => {
  /** The three rooms of the checker where the first wish hid a shape, with that wish. */
  const HID_A_SHAPE = [
    { window: '1440x820', pressed: 'Production', wish: { x: 386, y: 206, width: 698, height: 38 } },
    { window: '1512x860', pressed: 'Manual deploy', wish: { x: 204, y: 234, width: 951.8, height: 38 } },
    { window: '1512x860', pressed: 'Production', wish: { x: 428, y: 228, width: 728, height: 38 } },
  ] as const

  it.each(HID_A_SHAPE)('"Phases" at $window as the checker read it, "$pressed" pressed: the tools are shown, and the middle of no other shape is under them', ({ window, pressed }) => {
    const input = checkedRoom(window, pressed, 'worked')
    const bar = expectAPlaceOrSaid(input)
    expect(bar.hidden).toBe(false)
    expect(bar.gave).not.toBe('')
    expect(middlesUnder(bar.box, input)).toEqual([])
  })

  it.each(HID_A_SHAPE)('the room at $window, "$pressed" pressed, with no fit worked: the first wish as it always was lies on "Deploy pipeline", and the tools are sent whole to a place clear of every picture', ({ window, pressed, wish }) => {
    const input = checkedRoom(window, pressed, 'none')
    expect(touched(wish, input)).toEqual([])
    expect(middlesUnder(wish, input)).toHaveLength(1)
    const bar = barOf(input)
    expect(bar).toMatchObject({ gave: 'sent', size: 0, hidden: false })
    expect(touched(bar.box, input)).toEqual([])
    expect(picturesUnder(bar.box, input)).toEqual([])
  })

  it('leaves a first wish that hides no middle where it is, and sends one that hides a middle off it', () => {
    const worked = { ...plain(), things: [BAR, PHASES_BAR] }
    const wish = barOf(worked)
    expect(wish).toEqual(barOf(plain()))
    const hidden = { names: [], shapes: [], middles: [middleOf(wish.box)] }
    const sent = barOf({ ...worked, drawing: hidden })
    expect(sent.gave).not.toBe('')
    expect(middlesUnder(sent.box, { ...worked, drawing: hidden })).toEqual([])
    expect(barOf({ ...plain(), drawing: hidden })).toEqual(wish)
  })

  it('does not follow onto the middle of another shape where a fit is worked: the thing chooses again, and where no fit is worked it follows as it always did', () => {
    const shape = { x: 88, y: 434, width: 55, height: 59 }
    const empty = { ...emptyRoom({ width: 1164, height: 554 }), selection: selected('a', shape) }
    const wish = barOf(empty).box
    const drawing = { names: [], shapes: [], middles: [{ x: wish.x + wish.width + 6, y: wish.y + 6 }] }
    const nudged = selected('a', { ...shape, x: shape.x + 12 })
    const followed = (things: typeof empty.things) => {
      const room = { ...empty, drawing, things }
      const first = placeRoom(room)
      expect(first.places.get('selection-bar')).toMatchObject({ gave: '', box: wish })
      return barOf({ ...room, selection: nudged, before: first.places })
    }
    expect(followed([BAR]).box).toEqual({ ...wish, x: wish.x + 12 })
    expect(followed([BAR, PHASES_BAR])).toEqual(barOf({ ...empty, drawing, things: [BAR, PHASES_BAR], selection: nudged }))
    expect(followed([BAR, PHASES_BAR])).toMatchObject({ gave: '', box: wish })
  })

  it('does not ask the middles by the one leave: the bar stands whole on the shape that fills the stage, at the top edge', () => {
    const shape = { x: -200, y: -100, width: 1500, height: 700 }
    const input = { ...emptyRoom({ width: 1092, height: 474 }), things: [BAR, PHASES_BAR], selection: { ...selected('a', shape), box: shape, pin: null }, drawing: { names: [], shapes: [], middles: [{ x: 546, y: 27 }] } }
    expect(barOf(input)).toMatchObject({ gave: 'onShape', size: 0, box: { x: 69, y: 8, width: 954 } })
  })
})

describe('the view "Phases" on a stage of 414 px, the dock open: the band kept, the pin room given up', () => {
  const PRESSED = LOW_WINDOWS.flatMap((window) => SHAPES.map((name) => [window, name] as const))
  const footOf = (box: RoomBox): number => box.y + box.height
  /** How far two boxes lie on each other, across and down, in whole px. */
  const lapOf = (a: RoomBox, b: RoomBox): number[] => [Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), Math.min(footOf(a), footOf(b)) - Math.max(a.y, b.y)].map(Math.round)

  it.each(LOW_WINDOWS)('at %s the fit is 138 to 292, as the tree\'s page said it', (window) => {
    const { fit } = placeRoom(lowPhasesRoom(window, 'Review'))
    expect([fit.y, footOf(fit)]).toEqual([138, 292])
  })

  it.each(PRESSED)('at %s, "%s" pressed: the tools are shown 18 to 41 px under the row as the page hands it (a shape in hand is 7 to 11 px taller there than at rest), on no shape, pin, bar, card or press', (window, name) => {
    const input = lowPhasesRoom(window, name)
    const tools = expectAPlaceOrSaid(input)
    expect(tools.hidden).toBe(false)
    const under = tools.box.y - Math.max(...[input.selection!.shape!, ...input.drawing.shapes].map(footOf))
    expect(under).toBeGreaterThanOrEqual(18)
    expect(under).toBeLessThanOrEqual(41)
  })

  it.each([['1024x720', [32, 18]], ['1280x720', [24, 40]]] as const)('at %s the phases bar lies on the pin of the top shape by %j px while that shape is pressed, the known cost of this sum, and on the pin of no other shape', (window, known) => {
    for (const name of SHAPES) {
      const input = lowPhasesRoom(window, name)
      const [across, down] = lapOf(input.selection!.pin!, input.fixed.find((one) => one.id === 'phases-bar')!.box)
      expect(across > 0 && down > 0 ? [across, down] : null).toEqual(name === 'Deploy pipeline' ? known : null)
    }
  })

  /**
   * Where the tools stand: x, y and width in px of the stage: where the page showed them,
   * each of the 12.
   */
  const STAND: Readonly<Record<LowWindow, Readonly<Record<string, readonly [number, number, number]>>>> = {
    '1024x720': { Ticket: [36, 278, 601], Build: [85, 278, 583], 'Reviewer agent': [168, 278, 500], Review: [83, 278, 585], 'Deploy pipeline': [85, 278, 583], Production: [174, 287, 494] },
    '1280x720': { Ticket: [172, 312, 601], Build: [218, 312, 583], 'Reviewer agent': [190, 312, 734], Review: [339, 312, 585], 'Deploy pipeline': [341, 312, 583], Production: [196, 312, 728] },
  }

  it.each(PRESSED)('at %s, "%s" pressed: the tools stand where the page showed them', (window, name) => {
    const { box } = barOf(lowPhasesRoom(window, name))
    expect([Math.round(box.x), Math.round(box.y), box.width]).toEqual(STAND[window][name])
  })
})

describe('the view "Phases" in 3D at 1280 x 720, the six shapes on a diagonal: the band under the fit is tried, and holds no place (held against the page\'s rooms)', () => {
  const PRESSED = ['Reviewer agent', 'Production'] as const
  /** The row of the band where the tools stand: their gap under the fit's foot, 6 px over the foot's bars. */
  const bandRow = (input: RoomInput): number => {
    const { fit } = placeRoom(input)
    return fit.y + fit.height + BAR.gap
  }
  /** How many other shapes a box lies on. */
  const bodiesUnder = (box: RoomBox, input: RoomInput): number =>
    input.drawing.shapes.filter((shape) => box.x < shape.x + shape.width && box.x + box.width > shape.x && box.y < shape.y + shape.height && box.y + box.height > shape.y).length

  it.each(PRESSED)('"%s" pressed: the legend and the camera\'s row leave the band\'s row no place for the tools at their least size', (name) => {
    const input = diagonalRoom(name, true)
    const least = input.things[0].sizes.at(-1)!
    const row = bandRow(input)
    const places = Array.from({ length: input.stage.width - least.width + 1 }, (_, x) => x).filter((x) => touched({ x, y: row, ...least }, input).length === 0)
    expect([row, places]).toEqual([320, []])
  })

  describe("where a fit is worked a sent thing never lies on the middle of another shape: there it is hidden and says so", () => {
    /** The same room in a view that works no fit, as every view of main. */
    const noFitWorked = (input: RoomInput): RoomInput => ({ ...input, things: input.things.filter((thing) => thing.fit !== 'out') })
    /** Where the tools stand, how they came there and what of the other shapes lies under them. */
    const stand = (input: RoomInput): unknown[] => {
      const { box, gave } = barOf(input)
      return [box.x, box.y, box.width, gave, bodiesUnder(box, input), middlesUnder(box, input).length]
    }

    it('"Production" pressed: the only places left lie on the middle of "Ticket": the tools are hidden and say what is open to close', () => {
      expect(barOf(diagonalRoom('Production', true))).toMatchObject({ hidden: true, gave: 'hide', said: { close: 'dock', also: 'sidePanel' } })
    })

    it('"Production" pressed where no fit is worked: the middles are given up last, as on main: the tools at 430,145 and 494 px, on two shapes and the middle of one', () => {
      expect(stand(noFitWorked(diagonalRoom('Production', true)))).toEqual([430, 145, 494, 'shrink', 2, 1])
    })

    it.each([['a fit worked', (input: RoomInput) => input], ['no fit worked', noFitWorked]] as const)('"Reviewer agent" pressed, %s: the tools lie on the body of "Production" and on no middle: shown where the page showed them, at 378,276 and 500 px', (_fit, room) => {
      expect(stand(room(diagonalRoom('Reviewer agent', true)))).toEqual([378, 276, 500, 'shrink', 1, 0])
    })

    it.each([
      [{ dock: true, sidePanel: true }, { close: 'dock', also: 'sidePanel' }],
      [{ dock: true, sidePanel: false }, { close: 'dock', also: null }],
      [{ dock: false, sidePanel: true }, { close: 'sidePanel', also: null }],
      [{ dock: false, sidePanel: false }, { close: 'window', also: null }],
    ] as const)('hidden for a middle with %j open, the tools say %j: nothing that is closed is named', (open, said) => {
      expect(barOf({ ...diagonalRoom('Production', true), open }).said).toEqual(said)
    })

    it('hidden for a middle and fed its own answer: the same answer, hidden still', () => {
      const input = diagonalRoom('Production', true)
      const first = placeRoom(input)
      expect(placeRoom({ ...input, before: first.places })).toEqual(first)
    })

    it('"Production" pressed and the tools placed before the view framed the drawing, on the middle of "Ticket": once the fit is worked they do not stay there: hidden and said', () => {
      const input = diagonalRoom('Production', true)
      const before = placeRoom(noFitWorked(input)).places
      expect(barOf({ ...input, before })).toMatchObject({ hidden: true, gave: 'hide', said: { close: 'dock', also: 'sidePanel' } })
    })

    it('"Reviewer agent" pressed and the middle of another shape comes under the standing tools, the selection still: they do not stay on it: asked again they stand at 378,229, on three shapes and no middle; a middle less than half a px inside their edge moves nothing', () => {
      const input = diagonalRoom('Reviewer agent', true)
      const first = placeRoom(input)
      const tools = barOf(input).box
      const withAMiddleAt = (middle: RoomPoint): RoomInput => ({ ...input, drawing: { ...input.drawing, middles: [...input.drawing.middles, middle] }, before: first.places })
      expect(stand(withAMiddleAt(middleOf(tools)))).toEqual([378, 229, 500, 'shrink', 3, 0])
      expect(barOf(withAMiddleAt({ x: tools.x + 0.4, y: tools.y + 10 })).box).toEqual(tools)
    })
  })

  it.each(PRESSED)('"%s" pressed, the band without the camera\'s row: the tools stand whole under the fit\'s foot, on no shape, before any place on a shape', (name) => {
    const input = diagonalRoom(name, false)
    const tools = expectAPlaceOrSaid(input)
    expect(tools).toMatchObject({ gave: 'sent', size: 0, hidden: false })
    expect(tools.box.y).toBeGreaterThanOrEqual(bandRow(input) - BAR.gap)
    expect(bodiesUnder(tools.box, input)).toBe(0)
  })
})

describe("a read thing the bar over a selection passes over, as it always did: a layer's eye", () => {
  const EYE = { width: 20, height: 20 }
  /**
   * The four cells of the page in 3D where an eye sent the bar (in
   * whole px): the selection's box, how wide the tools are, the eye in sight, and where main's bar stands. The
   * stage's height is reckoned; nothing here stands near it.
   */
  const CELLS = [
    { said: 'Basic at 1024 x 720, "Dev": 2 px clear of the eye', stage: { width: 676, height: 614 }, box: { x: 416, y: 414, width: 48, height: 79 }, tools: 569, eye: { x: 97, y: 388, ...EYE }, main: { x: 99, y: 348 } },
    { said: 'Basic at 1024 x 720, "Production": on the eye', stage: { width: 676, height: 614 }, box: { x: 346, y: 417, width: 48, height: 81 }, tools: 569, eye: { x: 97, y: 388, ...EYE }, main: { x: 85, y: 351 } },
    { said: 'AI factory at 1366 x 768, "Production": on the eye', stage: { width: 1018, height: 662 }, box: { x: 521, y: 442, width: 58, height: 89 }, tools: 728, eye: { x: 215, y: 391, ...EYE }, main: { x: 186, y: 376 } },
    { said: 'AI factory at 1366 x 768, "Deploy pipeline": 4 px clear of the eye', stage: { width: 1018, height: 662 }, box: { x: 551, y: 415, width: 55, height: 82 }, tools: 734, eye: { x: 215, y: 391, ...EYE }, main: { x: 212, y: 349 } },
  ]
  const cell = ({ stage, box, tools, eye }: (typeof CELLS)[number]): RoomInput => ({
    ...emptyRoom(stage),
    things: [{ ...BAR, sizes: [{ width: tools, height: 38 }, { width: 494, height: 38 }] }],
    fixed: [fixed('layer-eyes', eye, { fit: 'over', names: 'pass' })],
    selection: { ...selected('a', box), box, pin: null },
  })

  it.each(CELLS)('$said: the tools stand at their first wish, whole, where main has them', (one) => {
    const tools = barOf(cell(one))
    expect(tools).toMatchObject({ gave: '', size: 0, hidden: false, box: { y: one.main.y, width: one.tools } })
    expect(Math.abs(tools.box.x - one.main.x)).toBeLessThanOrEqual(1)
  })
})

describe("the read things of main that the bar over a selection passes over, as main's bar did", () => {
  const room: RoomInput = { ...build(), things: [{ ...BAR, sizes: [{ width: 583, height: 38 }, { width: 300, height: 38 }] }], selection: selected('a', { x: 416, y: 300, width: 100, height: 60 }) }
  const wish = barOf(room)

  /** A thing as the page reads it, by its row, at a place. */
  const read = (id: FixedBox['id'], at: RoomPoint): FixedBox => {
    const row = READ_AS_FIXED.find((one) => one.id === id)!
    return fixed(id, { ...at, width: 60, height: 20 }, { pressable: row.pressable, fit: row.fit, names: row.names })
  }
  const underTheWish = (id: FixedBox['id']): RoomInput => ({ ...room, fixed: [read(id, { x: wish.box.x + 200, y: wish.box.y + 9 })] })

  it.each(BAR_PASSES_OVER)('%s under the first wish: the tools stand there whole, as with nothing under them', (id) => {
    expect(barOf(underTheWish(id))).toEqual({ ...wish, gave: '' })
  })

  it.each(BAR_PASSES_OVER)("%s under the tools: the cases' judge passes over it for the tools, as the function does, and names it for a sign there", (id) => {
    const input = underTheWish(id)
    expect(touched(wish.box, input)).toEqual([])
    expect(touched(wish.box, input, false, 'voice-sign')).toEqual([id])
  })

  it.each(BAR_PASSES_OVER)("%s at a link's plate: the plate stands off it", (id) => {
    const input = { ...room, fixed: [read(id, { x: 400, y: 500 })], things: [plate('a', { x: 380, y: 500, width: 100, height: 20 })] }
    const stands = placeRoom(input).places.get('rim-plate:a')!
    expect(stands.hidden).toBe(false)
    expect(touched(stands.box, input, false, 'rim-plate')).toEqual([])
  })

  it.each(BAR_PASSES_OVER)('%s where a sign wishes to stand: the sign stands off it', (id) => {
    const input = { ...room, fixed: [read(id, { x: 300, y: 60 })], things: [SIGN] }
    const stands = placeRoom(input).places.get('voice-sign')!
    expect(stands.hidden).toBe(false)
    expect(touched(stands.box, input, false, 'voice-sign')).toEqual([])
  })

  it.each(['run-debug-card', 'from-file-plate', 'legend', 'phases-bar', 'rim-plate', 'voice-sign-room'] as const)('%s under the first wish, whose row does not say the word: the tools are sent off it', (id) => {
    const input = underTheWish(id)
    const tools = barOf(input)
    expect(tools.gave).not.toBe('')
    expect(tools.hidden).toBe(false)
    expect(touched(tools.box, input)).toEqual([])
  })
})

describe('the list of layers hidden here and what a fit frames', () => {
  it('leaves the room of a fit to the px in every room: the view frames the drawing as if the list were not there', () => {
    const row = READ_AS_FIXED.find((one) => one.id === 'layers-hidden')!
    for (const [name, room] of ROOMS) {
      const list = fixed('layers-hidden', { x: room.stage.width - 168, y: 120, width: 156, height: 87 }, { fit: row.fit, names: row.names, pressable: row.pressable })
      expect(placeRoom({ ...room, fixed: [...room.fixed, list] }).fit, name).toEqual(placeRoom(room).fit)
    }
  })
})
