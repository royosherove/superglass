import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { variableValue } from '../../api/variables.mjs'
import { HOP_PX } from '../../hereMarker/place'
import { placeRoom } from '../../stageRoom'
import type { Declared, FixedBox, RoomBox, RoomInput, RoomSize } from '../../stageRoom'
import { placeToolbar, TOOLBAR_GAP, TOOLBAR_MARGIN } from '../inspector/placement'
import type { Placement } from '../inspector/placement'

/**
 * MAIN IS UNCHANGED WHERE MAIN HAD NO FAULT, counted.
 * Over a written list of rooms: where main's first wish keeps NEVER, and where main's rule
 * (`placeToolbar`, main's own file) sends the bar to a place that keeps NEVER and lies on nothing of rule 3,
 * the one function gives the bar that place to 0.5 px and that size. The other rooms are counted in two heaps:
 * main's place did not keep NEVER (the faults), or main was sent and lay on a thing of rule 3. There the room's
 * answer keeps NEVER, or is the one leave on a shape that fills the stage, or is hidden and says what to close.
 * A first wish stands only where it crosses no other shape's picture: the rooms
 * where main's first wish kept NEVER and lay across one are a third heap. There the room's place is clear of
 * every picture, or is main's wish where no place of any size is clear.
 *
 * `SUPERGLASS_ROOM_HEAPS=<file>` writes every room of the two heaps with both places, one line each: the cut's note
 * names them from there.
 */

const BAR: Declared = {
  id: 'selection-bar',
  kind: 'selection',
  sizes: [
    { width: 817, height: 38 },
    { width: 700, height: 38 },
    { width: 583, height: 38 },
  ],
  keeps: 'asIs',
  pinRoom: 0,
  anchor: { at: 'selection' },
  sides: ['above', 'below'],
  gap: TOOLBAR_GAP,
  gives: ['flip', 'slide', 'shrink', 'hide'],
  pressable: true,
  fit: 'over',
  names: 'keepOff',
}

/** The stages of the six windows with the side panel and the dock open, and of three of them with the dock closed. */
const STAGES: readonly RoomSize[] = [
  { width: 676, height: 414 },
  { width: 932, height: 414 },
  { width: 1018, height: 462 },
  { width: 1092, height: 474 },
  { width: 1164, height: 514 },
  { width: 1572, height: 774 },
  { width: 932, height: 614 },
  { width: 1092, height: 674 },
  { width: 1164, height: 714 },
]

const box = (x: number, y: number, width: number, height: number): RoomBox => ({ x, y, width, height })
const fixed = (id: FixedBox['id'], at: RoomBox): FixedBox => ({ id, box: at, pressable: true, inSight: true, fit: 'out', names: 'keepOff' })

/** What stands fixed on a stage: nothing; Build's bars and cards; the same inside a diagram (the breadcrumb at the top). */
const FURNITURE: Readonly<Record<string, (stage: RoomSize) => FixedBox[]>> = {
  bare: () => [],
  build: ({ width, height }) => [
    fixed('view-card', box(12, 12, 320, 200)),
    fixed('visited-arrows', box(344, 12, 72, 32)),
    fixed('legend', box(12, height - 182, 240, 170)),
    fixed('playback-bar', box(264, height - 50, Math.max(width - 264 - 384, 120), 38)),
    fixed('view-bar', box(width - 372, height - 50, 360, 38)),
  ],
  inside: ({ width, height }) => [
    fixed('breadcrumb', box(428, 12, 300, 32)),
    fixed('visited-arrows', box(344, 12, 72, 32)),
    fixed('legend', box(12, height - 182, 240, 170)),
    fixed('view-bar', box(width - 372, height - 50, 360, 38)),
  ],
}

/** The shapes pressed: the stage's corners, edges and middle, a small one, and one larger than the stage. */
function shapesOf({ width, height }: RoomSize): Record<string, RoomBox> {
  const out: Record<string, RoomBox> = {}
  const xs = { left: 20, centre: width / 2 - 60, right: width - 140 }
  const ys = { top: 16, middle: height / 2 - 30, foot: height - 76 }
  for (const [row, y] of Object.entries(ys)) for (const [column, x] of Object.entries(xs)) out[`${row} ${column}`] = box(x, y, 120, 60)
  out.small = box(width / 2 + 100, height / 2 - 80, 40, 24)
  out.huge = box(-50, -50, width + 100, height + 100)
  return out
}

interface Room {
  name: string
  input: RoomInput
}

/** The marker's pin over a shape, and the selection's box as main raises it for the pin (`HERE_CLEARANCE` of useFollowSelection.ts). */
function selectionOf(shape: RoomBox, pinned: boolean): RoomInput['selection'] {
  const pin = pinned ? box(shape.x + shape.width / 2 - 19, shape.y - 56, 38, 48) : null
  const top = pin ? Math.min(shape.y, pin.y - (HOP_PX + 16) + TOOLBAR_GAP) : shape.y
  return { ids: ['pressed'], box: box(shape.x, top, shape.width, shape.y + shape.height - top), shape, name: null, marker: null, pin, own: [], ends: [] }
}

function rooms(): Room[] {
  const out: Room[] = []
  for (const stage of STAGES) {
    for (const [furniture, of] of Object.entries(FURNITURE)) {
      const shapes = shapesOf(stage)
      for (const [where, shape] of Object.entries(shapes)) {
        const others = Object.entries(shapes).filter(([name]) => name !== where && name !== 'huge' && name !== 'small').map(([, other]) => other)
        for (const pinned of [true, false]) {
          for (const pressed of [true, false]) {
            out.push({
              name: `${stage.width} x ${stage.height}, ${furniture}, the shape at ${where}${pinned ? ', the marker on' : ''}${pressed ? ', by a press' : ''}`,
              input: {
                stage,
                free: box(0, 0, stage.width, stage.height),
                open: { dock: stage.height < 600, sidePanel: true },
                fixed: of(stage),
                selection: selectionOf(shape, pinned),
                drawing: {
                  names: others.map((other) => box(other.x + 15, other.y + other.height + 4, 90, 16)),
                  shapes: others,
                  middles: others.map((other) => ({ x: other.x + other.width / 2, y: other.y + other.height / 2 })),
                },
                pressed: pressed ? { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 } : null,
                rested: null,
                things: [BAR],
                before: null,
              },
            })
          }
        }
      }
    }
  }
  return out
}

const touches = (a: RoomBox, b: RoomBox, clearance = 0): boolean =>
  a.x < b.x + b.width + clearance && a.x + a.width > b.x - clearance && a.y < b.y + b.height + clearance && a.y + a.height > b.y - clearance

/** NEVER (the rules' brief, section 2, rule 2), by another hand than the function's. */
function keepsNever(at: RoomBox, room: RoomInput): boolean {
  if (at.x < 0 || at.y < 0 || at.x + at.width > room.stage.width || at.y + at.height > room.stage.height) return false
  if (room.fixed.some((thing) => thing.inSight && touches(at, thing.box, 6))) return false
  const selection = room.selection
  if (selection && [selection.pin, selection.marker, selection.shape].some((own) => own && touches(at, own))) return false
  return ![room.pressed, room.rested].some((point) => point && touches(at, box(point.x - 16, point.y - 16, 32, 32)))
}

/** Rule 3: what a sent bar lies on only where no place is free of it. */
function liesOnTheDrawing(at: RoomBox, room: RoomInput): boolean {
  const { names, shapes, middles } = room.drawing
  return [...names, ...shapes, ...(room.selection?.ends ?? [])].some((thing) => touches(at, thing)) || middles.some((point) => touches(at, box(point.x, point.y, 0, 0)))
}

const asBox = (at: Placement, size: RoomSize): RoomBox => ({ x: at.x, y: at.y, ...size })
const near = (a: RoomBox, b: RoomBox): boolean => Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5 && Math.abs(a.width - b.width) <= 0.5

const area = (at: RoomBox, on: RoomBox): number =>
  Math.max(0, Math.min(at.x + at.width, on.x + on.width) - Math.max(at.x, on.x)) * Math.max(0, Math.min(at.y + at.height, on.y + on.height) - Math.max(at.y, on.y))

/** How much of the other shapes and their names a bar hides, in px². */
const hides = (at: RoomBox, room: RoomInput): number => [...room.drawing.names, ...room.drawing.shapes].reduce((sum, thing) => sum + area(at, thing), 0)

/** One room of a heap: what main did, and what the room answers. */
interface Differs {
  name: string
  /** What the room's answer is: hidden and said, the one leave, a place that keeps NEVER, or (a fault of the function) a place that does not. */
  how: 'hidden' | 'the leave' | 'clear' | 'on NEVER'
  main: RoomBox
  mine: RoomBox | null
  input: RoomInput
}

/** The pictures of the other shapes a bar crosses. */
const picturesUnder = (at: RoomBox, room: RoomInput): RoomBox[] => room.drawing.shapes.filter((picture) => touches(at, picture))

/** Every room, sorted: main's first wish stood; main was sent to a clear place; and the three heaps. */
function sorted() {
  const firstWish: string[] = []
  const sentClear: string[] = []
  const notTheSame: string[] = []
  const mainOnNever: Differs[] = []
  const mainOnDrawing: Differs[] = []
  const wishOnAPicture: Differs[] = []
  for (const { name, input } of rooms()) {
    const selection = input.selection as NonNullable<RoomInput['selection']>
    // Main shows the fullest of the bar that the stage's width has room for.
    const size = BAR.sizes.find((one) => one.width <= input.stage.width - 2 * TOOLBAR_MARGIN) ?? BAR.sizes[BAR.sizes.length - 1]
    const bounds = { left: selection.box.x, top: selection.box.y, right: selection.box.x + selection.box.width, bottom: selection.box.y + selection.box.height }
    const bars = input.fixed.map(({ box: bar }) => ({ left: bar.x, top: bar.y, right: bar.x + bar.width, bottom: bar.y + bar.height }))
    const wished = placeToolbar({ bounds, bar: size, stage: input.stage })
    const main = placeToolbar({ bounds, bar: size, stage: input.stage, bars, aside: true })
    if (!wished || !main) continue
    const mine = placeRoom(input).places.get('selection-bar')
    const shown = mine && !mine.hidden ? mine.box : null
    const said = shown ? `${shown.x},${shown.y} ${shown.width} wide (${mine?.gave || 'first wish'})` : 'hidden'
    const mains = asBox(main, size)
    const how = !shown ? 'hidden' : mine?.gave === 'onShape' ? 'the leave' : keepsNever(shown, input) ? 'clear' : 'on NEVER'
    if (keepsNever(asBox(wished, size), input) && picturesUnder(asBox(wished, size), input).length > 0) {
      wishOnAPicture.push({ name, how, main: asBox(wished, size), mine: shown, input })
    } else if (keepsNever(asBox(wished, size), input)) {
      firstWish.push(name)
      if (!shown || !near(shown, asBox(wished, size))) notTheSame.push(`${name}: main's first wish ${wished.x},${wished.y} keeps NEVER; the room says ${said}`)
    } else if (keepsNever(mains, input) && !liesOnTheDrawing(mains, input)) {
      sentClear.push(name)
      if (!shown || !near(shown, mains)) notTheSame.push(`${name}: main was sent to ${main.x},${main.y}, clear; the room says ${said}`)
    } else {
      const heap = keepsNever(mains, input) ? mainOnDrawing : mainOnNever
      heap.push({ name, how, main: mains, mine: shown, input })
    }
  }
  return { firstWish, sentClear, notTheSame, mainOnNever, mainOnDrawing, wishOnAPicture }
}

describe('the bar over a selection stands where main put it, wherever main had no fault', () => {
  const { firstWish, sentClear, notTheSame, mainOnNever, mainOnDrawing, wishOnAPicture } = sorted()

  it('is given main’s place to 0.5 px, in main’s size, where main’s first wish keeps NEVER and crosses no other shape’s picture, and where main was sent to a clear place', () => {
    expect(notTheSame).toEqual([])
  })

  it('counts the rooms: 772 of 1,188 are main’s to the px; in 216 main’s place did not keep NEVER; in 144 main was sent onto the drawing; in 56 main’s first wish lay across another shape’s picture', () => {
    expect({ firstWish: firstWish.length, sentClear: sentClear.length, mainOnNever: mainOnNever.length, mainOnDrawing: mainOnDrawing.length, wishOnAPicture: wishOnAPicture.length }).toEqual({ firstWish: 646, sentClear: 126, mainOnNever: 216, mainOnDrawing: 144, wishOnAPicture: 56 })
    const file = variableValue(process.env, 'ROOM_HEAPS')
    const line = (heap: string, room: Differs): string => `${heap} | ${room.how} | ${room.name} | main ${room.main.x},${room.main.y} ${room.main.width} wide | the room ${room.mine ? `${room.mine.x},${room.mine.y} ${room.mine.width} wide` : 'hidden'}`
    if (file) writeFileSync(file, [...mainOnNever.map((room) => line('main not on NEVER', room)), ...mainOnDrawing.map((room) => line('main on the drawing', room))].join('\n') + '\n')
  })

  it('answers every room where main’s place did not keep NEVER with a place that does, the one leave, or no place and what to close', () => {
    expect(mainOnNever.filter((room) => room.how === 'on NEVER').map((room) => room.name)).toEqual([])
  })

  it('answers every room where main’s first wish lay across another shape’s picture with a place clear of every picture, or with main’s wish where no place of any size is clear', () => {
    const across = wishOnAPicture.filter((room) => room.mine && picturesUnder(room.mine, room.input).length > 0)
    expect(across.filter((room) => !room.mine || !near(room.mine, room.main)).map((room) => room.name)).toEqual([])
    expect(wishOnAPicture.filter((room) => room.how !== 'clear').map((room) => room.name)).toEqual([])
  })

  it('answers every room where main was sent onto the drawing with a clear place that hides no more of it than main’s did', () => {
    expect(mainOnDrawing.filter((room) => room.how !== 'clear' || !room.mine || hides(room.mine, room.input) > hides(room.main, room.input)).map((room) => room.name)).toEqual([])
  })
})
