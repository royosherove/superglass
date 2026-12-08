import { describe, expect, it } from 'vitest'
import { placeRoom, PRESS_REACH, waitsForRest } from './place'
import { BAR, build, fixed, middleOf, middlesUnder, PHASES_BAR, picturesUnder, selected, touched } from './testkit'
import type { Declared, FixedBox, Placed, RoomBox, RoomInput, RoomPlaces } from './types'

/** The sign of what the app hears as src/ui/voice declares it at a desk: down the left edge from its top, whole or short, never asking to hide. */
const SIGN: Declared = {
  ...BAR,
  id: 'voice-sign',
  kind: 'sign',
  sizes: [{ width: 460, height: 176 }, { width: 248, height: 94 }],
  anchor: { at: 'edge', edge: 'left', along: 'start' },
  sides: ['left'],
  gap: 12,
  gives: ['slide', 'shrink'],
  names: 'pass',
}

const picture = (y: number, height = 60): RoomBox => ({ x: 60, y, width: 100, height })

/** Build with the sign alone and those shapes in sight, none selected. */
function withShapes(shapes: readonly RoomBox[], sign: Declared = SIGN): RoomInput {
  return { ...build(), things: [sign], drawing: { names: [], shapes, middles: shapes.map(middleOf) } }
}

const signOf = (input: RoomInput): Placed => placeRoom(input).places.get('voice-sign')!

describe('a sign keeps off the pictures of the shapes in sight, as the tools of a selection do', () => {
  it('takes the clear place down its edge, whole, where shapes lie under its corner', () => {
    const input = withShapes([picture(40), picture(150)])
    const sign = signOf(input)
    expect(sign).toMatchObject({ box: { x: 12, y: 210, width: 460, height: 176 }, size: 0, gave: 'sent', side: 'left' })
    expect(picturesUnder(sign.box, input)).toEqual([])
  })

  it('stands short on a clear place where its whole form has none', () => {
    const input = withShapes([picture(30), picture(200), picture(420)])
    const sign = signOf(input)
    expect(sign).toMatchObject({ box: { x: 12, y: 90, width: 248, height: 94 }, size: 1, gave: 'shrink' })
    expect(picturesUnder(sign.box, input)).toEqual([])
  })

  it('stands short at its corner, never whole, where no place of either form is clear', () => {
    const input = withShapes([{ x: 0, y: 0, width: 300, height: 614 }])
    expect(signOf(input)).toMatchObject({ box: { x: 12, y: 12, width: 248, height: 94 }, size: 1, gave: 'shrink', hidden: false })
  })

  it('stands short off the pressed shape, its pin and the tools where nothing is clear: it lies on another shape before it lies on them', () => {
    const input = { ...withShapes([{ x: 0, y: 0, width: 300, height: 614 }]), things: [SIGN, BAR], selection: selected('a', { x: 320, y: 60, width: 100, height: 60 }) }
    const sign = signOf(input)
    expect(sign).toMatchObject({ size: 1, hidden: false })
    expect(touched(sign.box, input, false, 'voice-sign')).toEqual([])
  })

  it('slides off the name of the pressed shape too: a place clear of the drawing\'s words is not missed beside one that meets a name', () => {
    const shape = { x: 40, y: 80, width: 100, height: 60 }
    const name = { x: 30, y: 136, width: 120, height: 14 }
    const input = { ...withShapes([picture(260), picture(400), picture(540)]), selection: { ...selected('a', shape), name } }
    expect(signOf(input)).toMatchObject({ box: { x: 12, y: 150, width: 248, height: 94 }, size: 1, gave: 'shrink' })
  })

  it('takes the next edge it says, whole, before it stands short', () => {
    const band = { x: 0, y: 100, width: 300, height: 514 }
    expect(signOf(withShapes([band]))).toMatchObject({ box: { x: 12, y: 12 }, size: 1 })
    const round = signOf(withShapes([band], { ...SIGN, sides: ['left', 'above'] }))
    expect(round).toMatchObject({ box: { x: 300, y: 12, width: 460, height: 176 }, size: 0, gave: 'sent', side: 'above' })
  })

  it('is asked for no picture under the shape that fills the stage, nor where none is in sight: its first wish', () => {
    expect(signOf(withShapes([]))).toMatchObject({ box: { x: 12, y: 12, width: 460, height: 176 }, size: 0, gave: '' })
  })
})

describe('a sign and the pointer', () => {
  const pressed = { x: 300, y: 60 }

  it('does not leave where it stands for a press beside it', () => {
    const first = placeRoom(withShapes([]))
    expect(first.places.get('voice-sign')).toMatchObject({ box: { x: 12, y: 12 }, size: 0 })
    expect(signOf({ ...withShapes([]), pressed, before: first.places })).toMatchObject({ box: { x: 12, y: 12 }, size: 0 })
  })

  it('keeps off the pointer that has just pressed where it arrives', () => {
    const sign = signOf({ ...withShapes([]), pressed })
    expect(sign.box.y).toBeGreaterThanOrEqual(pressed.y + PRESS_REACH)
  })
})

describe('a sign at rest while its words change', () => {
  const grown = (short: { width: number; height: number }): Declared => ({ ...SIGN, sizes: [SIGN.sizes[0], short] })

  it('keeps the place of its form as the form grows: a place is taken for the form, not for each sentence', () => {
    const shapes = [picture(30), picture(280), picture(440)]
    const card = fixed('view-card', { x: 12, y: 90, width: 200, height: 40 })
    const first = placeRoom({ ...withShapes(shapes), fixed: [card] })
    const stood = first.places.get('voice-sign')!
    expect(stood).toMatchObject({ box: { x: 12, y: 136, width: 248, height: 94 }, size: 1 })
    // The card has left and the words have grown: a whole place has come free higher up, and nothing moves.
    const later = signOf({ ...withShapes(shapes, grown({ width: 262, height: 119 })), before: first.places })
    expect(later).toMatchObject({ box: { x: 12, y: 136, width: 262, height: 119 }, size: 1, stood: stood.stood })
  })

  it('chooses again only where the grown form would lie on a picture', () => {
    const shapes = [picture(30), picture(200), picture(420)]
    const first = placeRoom(withShapes(shapes))
    expect(first.places.get('voice-sign')).toMatchObject({ box: { x: 12, y: 90 }, size: 1 })
    const input = { ...withShapes(shapes, grown({ width: 262, height: 120 })), before: first.places }
    const later = signOf(input)
    expect(later).toMatchObject({ box: { x: 12, y: 260, width: 262, height: 120 }, size: 1 })
    expect(picturesUnder(later.box, input)).toEqual([])
  })
})

/**
 * THE FIRST NOTCH OF A ZOOM WITH THE MICROPHONE ON AND A SHAPE PRESSED INSIDE A DIAGRAM,
 * as the page told the room at 1280 x 720 in 3D, inside "Coding agent" with "Handoff" pressed (the passes as
 * they were recorded, to a tenth of a px, with what decides of what the
 * room read): at rest the tools stand over their shape and the sign whole down the left edge; at the notch the
 * links' plates move, the tools are sent onto the sign's place, and the sign must give way to them at once.
 */
describe('a sign that must give way at once to the tools of the selection in hand, sent onto its place as the view moves', () => {
  const stage = { width: 932, height: 614 }
  const ids = ['n_inside_agent_handoff']
  const TOOLS: Declared = { ...BAR, sizes: [{ width: 825, height: 38 }, { width: 795, height: 38 }, { width: 795, height: 38 }, { width: 591, height: 38 }] }
  const WHOLE = { width: 460, height: 171 }
  /** The short sign's own size: what the voice says last (src/ui/voice/VoiceOnStage.tsx). */
  const SHORT = { width: 235, height: 66 }
  /** The sentence before the browser's question on one line: what the voice said last until the sign was measured anew after it. */
  const SENTENCE = { width: 1355, height: 86 }
  const signSaying = (short: Declared['sizes'][number]): Declared => ({ ...SIGN, sizes: [WHOLE, short], sides: ['left', 'above'], pressable: true })
  const read = (plates: readonly RoomBox[]): FixedBox[] => [
    fixed('breadcrumb', { x: 12, y: 12, width: 292, height: 38 }),
    fixed('layer-eyes', { x: 140.9, y: 208.1, width: 20, height: 20 }, { fit: 'over', names: 'pass' }),
    ...plates.map((box) => fixed('rim-plate', box, { fit: 'over' })),
  ]
  const room = (short: Declared['sizes'][number]): Omit<RoomInput, 'fixed' | 'selection' | 'drawing' | 'before'> => ({
    stage,
    free: { x: 0, y: 50, width: 932, height: 514 },
    open: { dock: false, sidePanel: true },
    pressed: null,
    rested: null,
    things: [TOOLS, signSaying(short)],
  })
  const pin = { x: 601.3, y: 178.3, width: 32, height: 42 }
  const handoff = (box: RoomBox, shape: RoomBox, name: RoomBox): RoomInput['selection'] => ({ ids, box, shape, name, marker: null, pin, own: [], ends: [] })
  const drawn = (shapes: readonly RoomBox[]): RoomInput['drawing'] => ({ names: [], shapes, middles: shapes.map(middleOf) })
  const stoodAt = (took: RoomBox | { x: number; y: number }) => ({ ids, stage, took, anchor: took, clear: true as const })

  /** At rest, after the room moved: the tools over their shape, the sign whole and kept down its edge. */
  const atRest = (short: Declared['sizes'][number]): RoomInput => ({
    ...room(short),
    moving: false,
    fixed: read([{ x: 111.9, y: 101.4, width: 126, height: 20 }, { x: 679.7, y: 354.8, width: 89, height: 20 }]),
    selection: handoff({ x: 589.4, y: 182.3, width: 55.7, height: 77.5 }, { x: 589.4, y: 228.3, width: 55.7, height: 31.5 }, { x: 599, y: 263, width: 36, height: 16 }),
    drawing: drawn([{ x: 238.6, y: 127.5, width: 37.3, height: 21.1 }, { x: 303, y: 134.6, width: 42.4, height: 22 }, { x: 485, y: 300.6, width: 44.9, height: 32.4 }, { x: 215.6, y: 244.3, width: 42.5, height: 27.1 }]),
    before: new Map<string, Placed>([
      ['selection-bar', { box: { x: 99, y: 57, width: 825, height: 38 }, side: 'above', size: 0, gave: 'sent', hidden: false, said: null, stood: stoodAt({ x: 617.3, y: 182.3 }) }],
      ['voice-sign', { box: { x: 12, y: 342, ...WHOLE }, side: 'left', size: 0, gave: 'sent', hidden: false, said: null, stood: { ...stoodAt({ x: 12, y: 62, ...WHOLE }), unrested: 'kept' } }],
    ]),
  })

  /** The first notch of the wheel: the room moves, and what it read has moved. */
  const atTheNotch = (short: Declared['sizes'][number], before: RoomPlaces | null): RoomInput => ({
    ...room(short),
    moving: true,
    fixed: read([{ x: 97.4, y: 90.1, width: 126, height: 20 }, { x: 698.8, y: 357.2, width: 89, height: 20 }]),
    selection: handoff({ x: 599.1, y: 182.3, width: 60.1, height: 73.8 }, { x: 599.1, y: 222.3, width: 60.1, height: 33.8 }, { x: 611, y: 259, width: 36, height: 16 }),
    drawing: drawn([{ x: 224, y: 116.1, width: 39.8, height: 22.2 }, { x: 292.4, y: 123.6, width: 45.2, height: 23.1 }, { x: 486.4, y: 300.1, width: 48.3, height: 34.8 }, { x: 198.3, y: 240, width: 45.6, height: 28.8 }]),
    before,
  })

  /** The answers of the pass at rest, the notch, the pass after it and the first pass at rest again, each on the one before. */
  function passes(short: Declared['sizes'][number]): { tools: Placed; sign: Placed }[] {
    const answers: RoomPlaces[] = []
    const ask = (input: RoomInput): void => void answers.push(placeRoom(input).places)
    ask(atRest(short))
    ask(atTheNotch(short, answers[0]))
    ask(atTheNotch(short, answers[1]))
    ask({ ...atTheNotch(short, answers[2]), moving: false })
    return answers.map((places) => ({ tools: places.get('selection-bar')!, sign: places.get('voice-sign')! }))
  }

  it('is placed short in that same pass, off the tools, and is never hidden: the voice says its short sign’s own size last', () => {
    const [rest, notch] = passes(SHORT)
    expect(rest).toMatchObject({ tools: { box: { x: 99, y: 57 } }, sign: { box: { x: 12, y: 342, ...WHOLE }, size: 0, hidden: false } })
    expect(notch.tools).toMatchObject({ box: { x: 99, y: 384, width: 825, height: 38 }, gave: 'sent' })
    expect(notch.sign).toMatchObject({ box: { x: 12, y: 275, ...SHORT }, size: 1, gave: 'shrink', hidden: false, stood: { unrested: 'kept' } })
    expect(notch.sign.stood).not.toHaveProperty('under')
    expect(touched(notch.sign.box, atTheNotch(SHORT, null), false, 'voice-sign')).toEqual([])
    expect(notch.sign.box.y + notch.sign.box.height).toBeLessThan(notch.tools.box.y)
  })

  it('takes one step for the notch: it keeps that place in the next pass and when the room rests', () => {
    const [, notch, next, rested] = passes(SHORT)
    expect([next.sign.box, rested.sign.box]).toEqual([notch.sign.box, notch.sign.box])
    expect([notch, next, rested].map(({ sign }) => sign.hidden)).toEqual([false, false, false])
    expect(waitsForRest(new Map([['voice-sign', rested.sign]]))).toBe(false)
  })

  it('has no place while a size no stage holds is said last (the sentence before the browser’s question on one line): why the voice measures its sign anew', () => {
    const [rest, notch, next] = passes(SENTENCE)
    expect(rest.sign).toMatchObject({ box: { x: 12, y: 342, ...WHOLE }, hidden: false })
    expect([notch.sign.gave, next.sign.gave]).toEqual(['hide', 'hide'])
  })
})

describe("a sign at an event of the stage: asked afresh once, when the room has come to rest", () => {
  const SHORT = SIGN.sizes[1]
  /** The phases' window where a person moved it, over the stage's upper left. */
  const windowAt = (y: number): FixedBox => fixed('phases-window-moved', { x: 12, y, width: 500, height: 120 }, { fit: 'over' })
  const moving = (input: RoomInput): RoomInput => ({ ...input, moving: true })

  /** One call after another, each fed the answer before it: the sign's place after each. */
  function through(calls: readonly RoomInput[], before: RoomPlaces | null = null): Placed[] {
    let places = before
    return calls.map((input) => {
      places = placeRoom({ ...input, before: places }).places
      return places.get('voice-sign')!
    })
  }

  const boxes = (places: readonly Placed[]): RoomBox[] => places.map((place) => place.box)

  it('takes no place while a window is dragged over it, and one when the window is let go', () => {
    const [stood, ...dragged] = through([withShapes([]), ...[0, 40, 80].map((y) => moving({ ...withShapes([]), fixed: [windowAt(y)] }))])
    expect(stood).toMatchObject({ box: { x: 12, y: 12 }, size: 0 })
    expect(boxes(dragged)).toEqual([stood.box, stood.box, stood.box])
    const dropped = { ...withShapes([]), fixed: [windowAt(80)] }
    const [atTheDrop, later] = through([dropped, dropped], new Map([['voice-sign', dragged[2]]]))
    expect(atTheDrop).toMatchObject({ size: 0, hidden: false })
    expect(touched(atTheDrop.box, dropped, false, 'voice-sign')).toEqual([])
    expect(later).toEqual(atTheDrop)
  })

  it("gives way at once to a selection that is made where it stands: never under the tools, the pin or the pressed shape while the room moves", () => {
    const chosen = { ...withShapes([]), things: [SIGN, BAR], selection: selected('a', { x: 200, y: 110, width: 100, height: 60 }) }
    const [stood, atOnce, atRest] = through([withShapes([]), moving(chosen), chosen])
    expect(touched(stood.box, chosen, false, 'voice-sign')).not.toEqual([])
    expect(touched(atOnce.box, chosen, false, 'voice-sign')).toEqual([])
    expect(atOnce.hidden).toBe(false)
    expect(atRest.box).toEqual(atOnce.box)
  })

  it('where the view frames the drawing, leaves at once the middle of a shape that comes under it while the room moves: every shape can be pressed', () => {
    const framed = (shapes: readonly RoomBox[]): RoomInput => ({ ...withShapes(shapes), things: [SIGN, PHASES_BAR] })
    const [stood] = through([framed([])])
    const under = { x: stood.box.x + 40, y: stood.box.y + 20, width: 60, height: 40 }
    const [atOnce] = through([moving(framed([under]))], new Map([['voice-sign', stood]]))
    expect(middlesUnder(stood.box, framed([under]))).not.toEqual([])
    expect(middlesUnder(atOnce.box, framed([under]))).toEqual([])
  })

  it('leaves the picture it came to rest on once a clear place is in sight at an event', () => {
    const shapes = [picture(130), picture(250), picture(370), picture(490)]
    const pushed = { ...withShapes(shapes), fixed: [windowAt(0)] }
    const [onAPicture, whileItGoes, atRest] = through([pushed, moving(withShapes(shapes)), withShapes(shapes)])
    expect(picturesUnder(onAPicture.box, pushed)).not.toEqual([])
    expect(whileItGoes.box).toEqual(onAPicture.box)
    expect(atRest).toMatchObject({ box: { x: 12, y: 12, ...SHORT }, size: 1 })
    expect(picturesUnder(atRest.box, pushed)).toEqual([])
  })

  /** The sign with a shape selected far from it: the other shapes in sight as given. */
  const withOneSelected = (shapes: readonly RoomBox[]): RoomInput => ({ ...withShapes(shapes), selection: selected('a', { x: 700, y: 300, width: 100, height: 60 }) })

  it('goes whole once the selection it went short for is let go and its whole form has a clear place', () => {
    const [short, whileItGoes, atRest] = through([withOneSelected([picture(30), picture(200), picture(420)]), moving(withShapes([picture(420)])), withShapes([picture(420)])])
    expect(short).toMatchObject({ box: { x: 12, y: 90 }, size: 1 })
    expect(whileItGoes.box).toEqual(short.box)
    expect(atRest).toMatchObject({ box: { x: 12, y: 12, ...SIGN.sizes[0] }, size: 0 })
  })

  it('short for a selection that is let go where nothing better is in sight, stays, and goes whole at the next event that opens its whole place', () => {
    const three = [picture(30), picture(200), picture(420)]
    const places = through([withOneSelected(three), moving(withShapes(three)), withShapes(three), moving(withShapes([picture(420)])), withShapes([picture(420)])])
    expect(places.map((place) => `${place.box.x},${place.box.y} ${place.size}`)).toEqual(['12,90 1', '12,90 1', '12,90 1', '12,90 1', '12,12 0'])
  })

  it('does not move between events: not for its words, not for a press beside it, not in a room that rests again', () => {
    const shapes = [picture(30), picture(200), picture(420)]
    const spoken = withShapes(shapes, { ...SIGN, sizes: [SIGN.sizes[0], { width: 248, height: 100 }] })
    const pressed = { ...spoken, pressed: { x: 270, y: 120 } }
    const places = through([withShapes(shapes), moving(spoken), spoken, moving(pressed), pressed, moving(spoken), spoken, spoken])
    expect(new Set(places.map((place) => `${place.box.x},${place.box.y} ${place.size}`))).toEqual(new Set(['12,90 1']))
  })

  it("short on a clear place, stays short for its selection whatever an event opens: a read thing that goes does not make it grow", () => {
    const [short, ...later] = through([withOneSelected([picture(30), picture(200), picture(420)]), moving(withOneSelected([picture(420)])), withOneSelected([picture(420)]), moving(withOneSelected([picture(186), picture(420)])), withOneSelected([picture(186), picture(420)])])
    expect(short).toMatchObject({ box: { x: 12, y: 90 }, size: 1 })
    expect(boxes(later)).toEqual(later.map(() => short.box))
  })

  it('does not arrive under the hand that has just pressed: it waits for the press to end and takes its place then, once', () => {
    const three = withOneSelected([picture(30), picture(200), picture(420)])
    const one = withShapes([picture(420)])
    const pressed = { ...one, pressed: { x: 300, y: 60 } }
    const places = through([three, moving(pressed), pressed, pressed, moving(one), one, one])
    expect(places.map((place) => `${place.box.x},${place.box.y} ${place.size}`)).toEqual(['12,90 1', '12,90 1', '12,90 1', '12,90 1', '12,90 1', '12,12 0', '12,12 0'])
  })

  it('from a place it may not keep it does not wait for a press to end: it takes the next place off the pointer at once', () => {
    const dropped = { ...withShapes([]), fixed: [windowAt(0)], pressed: { x: 300, y: 200 } }
    const [, , atRest] = through([withShapes([]), moving(dropped), dropped])
    expect(touched(atRest.box, dropped, false, 'voice-sign')).toEqual([])
    expect(atRest.box.y).toBeGreaterThanOrEqual(dropped.pressed.y + PRESS_REACH)
  })

  it('whole on a clear place, keeps it through an event that leaves it clear, though its first wish has come free', () => {
    const card = fixed('view-card', { x: 12, y: 12, width: 200, height: 40 })
    const [beside, whileItGoes, atRest] = through([{ ...withShapes([]), fixed: [card] }, moving(withShapes([])), withShapes([])])
    expect(beside).toMatchObject({ size: 0 })
    expect(beside.box).not.toMatchObject({ x: 12, y: 12 })
    expect(boxes([whileItGoes, atRest])).toEqual([beside.box, beside.box])
  })

  it('is placed call by call while it arrives, until the room first rests', () => {
    const [arrived, told, atRest] = through([moving(withShapes([])), moving(withShapes([picture(40)])), withShapes([picture(40)])])
    expect(arrived).toMatchObject({ box: { x: 12, y: 12 }, size: 0 })
    expect(told).toMatchObject({ box: { x: 12, y: 100 }, size: 0 })
    expect(atRest.box).toEqual(told.box)
  })

  it("says which read thing that takes a press lies on the place it keeps while the room moves, call by call, and nothing once it rests: the press is that thing's", () => {
    const dragged = (y: number): RoomInput => moving({ ...withShapes([]), fixed: [windowAt(y)] })
    const [stood, beside, under, lower, besideAgain] = through([withShapes([]), dragged(300), dragged(40), dragged(80), dragged(300)])
    expect(boxes([beside, under, lower, besideAgain])).toEqual([stood.box, stood.box, stood.box, stood.box])
    expect([stood, beside, under, lower, besideAgain].map((place) => place.stood?.under)).toEqual([undefined, undefined, [windowAt(40)], [windowAt(80)], undefined])
    const dropped = { ...withShapes([]), fixed: [windowAt(80)] }
    const [atTheDrop] = through([dropped], new Map([['voice-sign', lower]]))
    expect(atTheDrop.stood).not.toHaveProperty('under')
    expect(touched(atTheDrop.box, dropped, false, 'voice-sign')).toEqual([])
  })

  it('says nothing of a read thing on its kept place that takes no press, that is out of sight, or that only meets its edge: the sign keeps its presses', () => {
    const lying = (more: Partial<FixedBox>, y = 40): RoomInput => moving({ ...withShapes([]), fixed: [{ ...windowAt(y), ...more }] })
    const [stood, noPress, outOfSight, atItsEdge] = through([withShapes([]), lying({ pressable: false }), lying({ inSight: false }), lying({}, 12 + SIGN.sizes[0].height)])
    expect(boxes([noPress, outOfSight, atItsEdge])).toEqual([stood.box, stood.box, stood.box])
    for (const kept of [noPress, outOfSight, atItsEdge]) expect(kept.stood).toMatchObject({ unrested: 'kept' })
    for (const kept of [noPress, outOfSight, atItsEdge]) expect(kept.stood).not.toHaveProperty('under')
  })

  it('says that it waits for the room to rest, and no longer once it was asked there', () => {
    const [stood, kept, atRest] = through([withShapes([]), moving(withShapes([])), withShapes([])])
    const waits = (place: Placed): boolean => waitsForRest(new Map([['voice-sign', place]]))
    expect([stood, kept, atRest].map(waits)).toEqual([false, true, false])
  })

  /** A link's plate as the room hands it to the function: a fixed box of this frame, which takes a press. */
  const linkAt = (x: number, y: number): FixedBox => fixed('rim-plate', { x, y, width: 120, height: 20 }, { fit: 'over' })

  it("keeps its place while the room moves and a link's plate comes onto it: the same box, and it says the plate lies on it", () => {
    const plate = linkAt(100, 60)
    const [stood, kept] = through([withShapes([]), moving({ ...withShapes([]), fixed: [plate] })])
    expect(touched(stood.box, { ...withShapes([]), fixed: [plate] }, false, 'voice-sign')).toEqual(['rim-plate'])
    expect(kept.box).toEqual(stood.box)
    expect(kept.stood?.under).toEqual([plate])
  })

  it("steps off a link's plate in the first call at rest, once", () => {
    const withPlate = { ...withShapes([]), fixed: [linkAt(100, 60)] }
    const [stood, kept, atRest, later] = through([withShapes([]), moving(withPlate), withPlate, withPlate])
    expect(kept.box).toEqual(stood.box)
    expect(atRest.box).not.toEqual(stood.box)
    expect(touched(atRest.box, withPlate, false, 'voice-sign')).toEqual([])
    expect(later).toEqual(atRest)
  })

  it("stands box for box as with no link in sight where a link's plate stands elsewhere: a window dragged over it and let go, a clear place in sight at an event", () => {
    // At the stage's foot: the rows just off it are no nearer to the sign than the places it takes.
    const elsewhere = linkAt(700, 590)
    const beside = (input: RoomInput): RoomInput => ({ ...input, fixed: [...input.fixed, elsewhere] })
    const dragged = [withShapes([]), ...[0, 40, 80].map((y) => moving({ ...withShapes([]), fixed: [windowAt(y)] })), { ...withShapes([]), fixed: [windowAt(80)] }, { ...withShapes([]), fixed: [windowAt(80)] }]
    expect(boxes(through(dragged.map(beside)))).toEqual(boxes(through(dragged)))
    const shapes = [picture(130), picture(250), picture(370), picture(490)]
    const atAnEvent = [{ ...withShapes(shapes), fixed: [windowAt(0)] }, moving(withShapes(shapes)), withShapes(shapes)]
    expect(boxes(through(atAnEvent.map(beside)))).toEqual(boxes(through(atAnEvent)))
  })
})
