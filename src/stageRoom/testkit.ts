import { TOOLS_BAND } from './fit'
import { placeRoom } from './place'
import { passesOver, type RoomId } from './ranks'
import type { Declared, FixedBox, Placed, RoomBox, RoomInput, RoomPoint, RoomSelection, RoomSize } from './types'

/**
 * Rooms for the folder's unit cases: an empty room, the bar over a selection as it is declared, the rooms the
 * looks read on the built copies (two looks of the view "Phases" and one of the voice's sign:
 * the looks speak px of the window; the stage's corner stood at 52,80), the
 * rooms the rules' checker read, and the rooms of the faults, which the two files of the function's cases share.
 */

const STAGE_AT = { x: 52, y: 80 }

/** A box the looks give in px of the window, in px of the stage. */
export function fromWindow(x: number, y: number, width: number, height: number): RoomBox {
  return { x: x - STAGE_AT.x, y: y - STAGE_AT.y, width, height }
}

export const middleOf = (box: RoomBox): RoomPoint => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

/** The bar over a selection: whole, without what it only says, and short (the widths the looks read for "Review"). */
export const BAR: Declared = {
  id: 'selection-bar',
  kind: 'selection',
  sizes: [{ width: 954, height: 38 }, { width: 819, height: 38 }, { width: 583, height: 38 }],
  keeps: 'asIs',
  pinRoom: 0,
  anchor: { at: 'selection' },
  sides: ['above', 'below'],
  gap: 28,
  gives: ['flip', 'slide', 'shrink', 'hide'],
  pressable: true,
  fit: 'over',
  names: 'keepOff',
}

/** The room a medium pin takes over its shape: the tip's gap, the pin and its badge (src/hereMarker: 8 + 42 + 6). */
export const PIN_ROOM = 56

/** The phases' bar of the view "Phases" as its sitting will declare it: 92 px at rest, 126 with the row of what is selected. */
export const PHASES_BAR: Declared = {
  id: 'phases-bar',
  kind: 'card',
  sizes: [{ width: 640, height: 126 }, { width: 640, height: 92 }],
  keeps: 'largest',
  pinRoom: PIN_ROOM,
  anchor: { at: 'edge', edge: 'above', along: 'center' },
  sides: ['below'],
  gap: 12,
  gives: [],
  pressable: true,
  fit: 'out',
  names: 'keepOff',
}

export function fixed(id: FixedBox['id'], box: RoomBox, more: Partial<FixedBox> = {}): FixedBox {
  return { id, box, pressable: true, inSight: true, fit: 'out', names: 'keepOff', ...more }
}

/**
 * The read things the bar over a selection passes over, in the list's order: every one that is on main, that
 * main's bar never kept off (it kept off the toolbars and the declared stage bars alone) and that no look saw a
 * fault of.
 */
export const BAR_PASSES_OVER = ['phase-plate', 'showing-count', 'mode-note', 'open-card', 'watch-window', 'picture-viewer', 'layer-eyes', 'layer-sign', 'flag-count', 'offers', 'line-sign', 'hover-card', 'hover-card-held', 'watch-hover'] as const satisfies readonly FixedBox['id'][]

/** A room with nothing in it but the bar's declaration. */
export function emptyRoom(stage: RoomSize): RoomInput {
  return {
    stage,
    free: { x: 0, y: 0, ...stage },
    open: { dock: false, sidePanel: true },
    fixed: [],
    selection: null,
    drawing: { names: [], shapes: [], middles: [] },
    pressed: null,
    rested: null,
    things: [BAR],
    before: null,
  }
}

/** A medium pin with its badge over a shape. */
export function pinOver(shape: RoomBox): RoomBox {
  return { x: shape.x + shape.width / 2 - 16, y: shape.y - PIN_ROOM, width: 38, height: 48 }
}

function around(a: RoomBox, b: RoomBox): RoomBox {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
}

/** One selected shape with its pin over it. */
export function selected(id: string, shape: RoomBox): RoomSelection {
  const pin = pinOver(shape)
  return { ids: [id], box: around(shape, pin), shape, name: null, marker: null, pin, own: [], ends: [] }
}

export type LaptopWindow = '1366x768' | '1440x820' | '1512x860'

interface PhasesLook {
  stage: RoomSize
  /** The card's foot, the legend's top and the play bar's left edge, in px of the window. */
  cardFoot: number
  legendTop: number
  playLeft: number
  barLeft: number
  /** The six shapes of "Ticket to pull request in three phases" at "Scale": the row and, over it, "Deploy pipeline". */
  shapes: Readonly<Record<string, RoomBox>>
}

/**
 * READ BY THE LOOK: every stage, every shape's corner and size (Deploy pipeline's size apart), the card and the
 * phases' bar; at 1440 and 1512 the legend and the play bar. READ SINCE ON THE BUILT COPY by the table of tries:
 * the card's foot, the view's two bars at the foot's right, and what was reckoned here
 * and stands to the px: the legend and the play bar at 1366, Deploy pipeline's size, the pin.
 */
export const PHASES_LOOKS: Readonly<Record<LaptopWindow, PhasesLook>> = {
  '1366x768': {
    stage: { width: 1018, height: 462 },
    cardFoot: 393,
    legendTop: 450,
    playLeft: 488,
    barLeft: 241,
    shapes: {
      Ticket: fromWindow(459, 402, 42, 39),
      Build: fromWindow(561, 398, 45, 47),
      'Reviewer agent': fromWindow(664, 398, 45, 47),
      Review: fromWindow(769, 397, 41, 48),
      'Deploy pipeline': fromWindow(850, 303, 86, 31),
      Production: fromWindow(956, 399, 79, 45),
    },
  },
  '1440x820': {
    stage: { width: 1092, height: 474 },
    cardFoot: 399,
    legendTop: 462,
    playLeft: 525,
    barLeft: 278,
    shapes: {
      Ticket: fromWindow(463, 410, 47, 43),
      Build: fromWindow(576, 406, 50, 53),
      'Reviewer agent': fromWindow(691, 406, 50, 53),
      Review: fromWindow(808, 405, 46, 54),
      'Deploy pipeline': fromWindow(898, 300, 96, 35),
      Production: fromWindow(1017, 407, 88, 50),
    },
  },
  '1512x860': {
    stage: { width: 1164, height: 514 },
    cardFoot: 405,
    legendTop: 502,
    playLeft: 561,
    barLeft: 314,
    shapes: {
      Ticket: fromWindow(466, 433, 52, 47),
      Build: fromWindow(591, 428, 55, 58),
      'Reviewer agent': fromWindow(718, 428, 55, 58),
      Review: fromWindow(847, 427, 51, 59),
      'Deploy pipeline': fromWindow(946, 311, 104, 38),
      Production: fromWindow(1077, 429, 97, 55),
    },
  },
}

/** What stands at the foot of every stage: the play bar's row, 38 px tall, 12 px over the foot. */
const FOOT_ROW = 50

/** The name under a shape, as wide as its letters at about 7 px each. */
function nameUnder(name: string, shape: RoomBox): RoomBox {
  const width = Math.max(shape.width, name.length * 7)
  return { x: shape.x + shape.width / 2 - width / 2, y: shape.y + shape.height + 4, width, height: 16 }
}

/**
 * The view "Phases" with the dock open at a laptop's window, one shape pressed at its middle. `framed`: the
 * drawing as the built copy framed it (`asLooked`), or framed in the fit the sum answers (`inFit`: the drawing
 * made smaller about the fit's top by as much as the fit is lower than the built copy's, as a fit bound by
 * its height does).
 */
export function phasesRoom(window: LaptopWindow, pressed: string, framed: 'asLooked' | 'inFit' = 'asLooked'): RoomInput {
  const look = PHASES_LOOKS[window]
  const { stage } = look
  const foot = STAGE_AT.y + stage.height
  const room = emptyRoom(stage)
  const free = { x: 0, y: 0, width: stage.width, height: stage.height - FOOT_ROW }
  const things = [BAR, PHASES_BAR]
  const top = PHASES_BAR.gap + PHASES_BAR.sizes[0].height + PIN_ROOM
  const by = framed === 'inFit' ? (free.height - TOOLS_BAND - top) / (free.height - top) : 1
  const middle = stage.width / 2
  const inFrame = (box: RoomBox): RoomBox => ({ x: middle + (box.x - middle) * by, y: top + (box.y - top) * by, width: box.width * by, height: box.height * by })
  const shapes = Object.entries(look.shapes).map(([name, box]) => ({ name, box: inFrame(box) }))
  const others = shapes.filter((shape) => shape.name !== pressed)
  const hit = shapes.find((shape) => shape.name === pressed)
  if (!hit) throw new Error(`The look has no shape "${pressed}".`)
  return {
    ...room,
    free,
    open: { dock: true, sidePanel: true },
    fixed: [
      fixed('phases-bar', fromWindow(look.barLeft, 92, 640, 126)),
      fixed('view-card', fromWindow(64, 230, 360, look.cardFoot - 230)),
      fixed('legend', fromWindow(64, look.legendTop, 154, 34)),
      fixed('playback-bar', fromWindow(look.playLeft, foot - FOOT_ROW, 146, 38)),
      fixed('view-bar', fromWindow(STAGE_AT.x + stage.width - 12 - 332, foot - FOOT_ROW, 68, 38)),
      fixed('view-bar', fromWindow(STAGE_AT.x + stage.width - 12 - 258, foot - FOOT_ROW, 258, 38)),
    ],
    selection: selected(pressed, hit.box),
    drawing: {
      names: others.map((shape) => nameUnder(shape.name, shape.box)),
      shapes: others.map((shape) => shape.box),
      middles: others.map((shape) => middleOf(shape.box)),
    },
    pressed: middleOf(hit.box),
    things,
  }
}

const lies = (a: RoomBox, b: RoomBox, within: number): boolean =>
  a.x < b.x + b.width + within && a.x + a.width > b.x - within && a.y < b.y + b.height + within && a.y + a.height > b.y - within

/**
 * What a box may never touch and does, by name: the judge of the unit cases, written apart from the function's
 * own, but for which read things a thing passes over: the list alone says that. Empty for a place. `onShape`:
 * the one leave was taken, so the selected shape is not asked. `thing`: whose place the box is.
 */
export function touched(box: RoomBox, input: RoomInput, onShape = false, thing: RoomId = 'selection-bar'): string[] {
  const found: string[] = []
  if (box.x < 0 || box.y < 0 || box.x + box.width > input.stage.width || box.y + box.height > input.stage.height) found.push('outside the stage')
  for (const one of input.fixed) if (one.inSight && !passesOver(thing, one.id) && lies(box, one.box, 6)) found.push(one.id)
  const selection = input.selection
  if (selection?.shape && !onShape && lies(box, selection.shape, 0)) found.push('the selected shape')
  if (thing === 'selection-bar' && selection?.several?.some((shape) => lies(box, shape, 0))) found.push('a shape of the selection')
  if (selection?.pin && lies(box, selection.pin, 0)) found.push('the pin')
  if (selection?.marker && lies(box, selection.marker, 0)) found.push('the marker')
  for (const point of [input.pressed, input.rested]) if (point && lies(box, { ...point, width: 0, height: 0 }, 16)) found.push('the pointer')
  return found
}

/** Every box and point of a room moved by so many px. */
export function moved(input: RoomInput, by: number): RoomInput {
  const box = <T extends RoomPoint>(one: T): T => ({ ...one, x: one.x + by, y: one.y + by })
  const selection = input.selection
  return {
    ...input,
    fixed: input.fixed.map((one) => ({ ...one, box: box(one.box) })),
    selection: selection && {
      ...selection,
      box: box(selection.box),
      shape: selection.shape && box(selection.shape),
      ...(selection.several ? { several: selection.several.map(box) } : {}),
      name: selection.name && box(selection.name),
      marker: selection.marker && box(selection.marker),
      pin: selection.pin && box(selection.pin),
      own: selection.own.map(box),
      ends: selection.ends.map(box),
    },
    drawing: { names: input.drawing.names.map(box), shapes: input.drawing.shapes.map(box), middles: input.drawing.middles.map(box) },
    pressed: input.pressed && box(input.pressed),
    rested: input.rested && box(input.rested),
  }
}

const px = (x: number, y: number, width: number, height: number): RoomBox => ({ x, y, width, height })

interface CheckedLook {
  stage: RoomSize
  fixed: readonly FixedBox[]
  shapes: Readonly<Record<string, RoomBox>>
  names: readonly RoomBox[]
  /** By the shape pressed: its pin, and how wide the tools were read. */
  pressed: Readonly<Record<string, { pin: RoomBox; tools: number }>>
}

/**
 * The view "Phases" with the dock open as the rules' checker READ it on the built copy at two laptop windows
 * (the rooms `phases-1440` and `phases-1512`: px of the stage, to
 * 0.1 px; every box in sight but the room then kept for the phases' bar, a thing the tree no longer has; the
 * phases' band was read whole then).
 */
const CHECKED_LOOKS: Readonly<Record<'1440x820' | '1512x860', CheckedLook>> = {
  '1440x820': {
    stage: { width: 1092, height: 474 },
    fixed: [
      fixed('view-bar', px(748, 424, 68, 38)),
      fixed('view-bar', px(822, 424, 258, 38)),
      fixed('visited-arrows', px(508, -32.5, 58, 28)),
      fixed('playback-bar', px(473, 424, 146, 38)),
      fixed('phases-bar', px(0, 12, 1092, 108)),
      fixed('view-card', px(12, 132, 360, 90.4)),
      fixed('legend', px(12, 382, 154, 34)),
    ],
    shapes: {
      Ticket: px(410.6, 321.4, 47, 43.1),
      Build: px(524.2, 316.6, 49.9, 52.7),
      'Reviewer agent': px(639.2, 316.6, 49.9, 52.7),
      Review: px(756.2, 316.1, 46, 53.7),
      'Manual deploy': px(865.5, 323.7, 57.5, 38.4),
      'Deploy pipeline': px(846.3, 210.6, 95.9, 34.5),
      Production: px(965.2, 318, 88.2, 49.9),
    },
    names: [px(419, 368, 30, 16), px(538, 373, 23, 16), px(630, 373, 68, 16), px(763, 374, 33, 16), px(864, 366, 60, 16), px(862, 249, 65, 16), px(985, 372, 49, 16)],
    pressed: { Production: { pin: px(993.3, 268, 32, 42), tools: 698 } },
  },
  '1512x860': {
    stage: { width: 1164, height: 514 },
    fixed: [
      fixed('view-bar', px(820, 464, 68, 38)),
      fixed('view-bar', px(894, 464, 258, 38)),
      fixed('visited-arrows', px(508, -32.5, 58, 28)),
      fixed('playback-bar', px(509, 464, 146, 38)),
      fixed('phases-bar', px(0, 12, 1164, 108)),
      fixed('view-card', px(12, 132, 360, 90.4)),
      fixed('legend', px(12, 422, 154, 34)),
    ],
    shapes: {
      Ticket: px(414.4, 343.8, 51.7, 47.5),
      Build: px(539.4, 338.5, 54.8, 58),
      'Reviewer agent': px(666, 338.5, 54.8, 58),
      Review: px(794.6, 338, 50.6, 59.1),
      'Manual deploy': px(914.9, 346.4, 63.3, 42.2),
      'Deploy pipeline': px(893.8, 222, 105.5, 38),
      Production: px(1024.5, 340.1, 97, 54.8),
    },
    names: [px(425, 395, 30, 16), px(555, 401, 23, 16), px(659, 401, 68, 16), px(803, 401, 33, 16), px(916, 393, 60, 16), px(914, 203, 65, 16), px(1049, 399, 49, 16)],
    pressed: { 'Manual deploy': { pin: px(930.5, 296.4, 32, 42), tools: 951.8 }, Production: { pin: px(1057.1, 290.1, 32, 42), tools: 728 } },
  },
}

/** The selection as the bar's own lines make it for a shape under its pin: from 4 px under the pin's top (the bar keeps 24 px from a pin, 28 from a shape) to the shape's foot. */
function underPin(id: string, shape: RoomBox, pin: RoomBox): RoomSelection {
  const top = Math.min(shape.y, pin.y + 4)
  return { ids: [id], box: { x: shape.x, y: top, width: shape.width, height: shape.y + shape.height - top }, shape, name: null, marker: null, pin, own: [], ends: [] }
}

/** The tools as a page showed them: so many px wide at each of their sizes, the fullest first. */
const toolsOf = (widths: readonly number[]): Declared => ({ ...BAR, sizes: widths.map((width) => ({ width, height: 38 })) as unknown as Declared['sizes'] })

/**
 * One of the checker's read rooms, a shape of it pressed at its middle. `fit`: `worked`, the phases' bar is
 * declared as its sitting will declare it, so the view frames the drawing itself; `none`, the room as the
 * checker gave it to the function: nothing declared but the tools.
 */
export function checkedRoom(window: keyof typeof CHECKED_LOOKS, pressed: string, fit: 'worked' | 'none'): RoomInput {
  const look = CHECKED_LOOKS[window]
  const hit = look.shapes[pressed]
  const read = look.pressed[pressed]
  if (!hit || !read) throw new Error(`The checker read no room at ${window} with "${pressed}" pressed.`)
  const others = Object.entries(look.shapes).filter(([name]) => name !== pressed).map(([, box]) => box)
  return {
    ...emptyRoom(look.stage),
    open: { dock: true, sidePanel: true },
    fixed: look.fixed,
    selection: underPin(pressed, hit, read.pin),
    drawing: { names: look.names, shapes: others, middles: others.map(middleOf) },
    pressed: middleOf(hit),
    things: [toolsOf([read.tools, ...[819, 583].filter((width) => width < read.tools - 1)]), ...(fit === 'worked' ? [PHASES_BAR] : [])],
  }
}

export type LowWindow = '1024x720' | '1280x720'

interface LowLook {
  stage: RoomSize
  /** What the card and the foot's bars leave free. */
  free: RoomBox
  /** Every read box in sight. */
  fixed: readonly FixedBox[]
  /** The six shapes at "Scale" at rest, as the page framed them in the fit the sum answers there: 138 to 292 px of the stage. */
  shapes: Readonly<Record<string, RoomBox>>
  /** By the shape pressed: how tall the page says it in hand, and the flag it says with a shape that starts or ends the work. */
  inHand: Readonly<Record<string, { height: number; flag?: RoomBox }>>
}

/** The sizes of each shape's tools as the page declared them at both windows (the third is as wide as the second: two steps of one width). */
const LOW_TOOLS: Readonly<Record<string, readonly number[]>> = {
  Ticket: [835, 805, 805, 601],
  Build: [817, 787, 787, 583],
  'Reviewer agent': [734, 704, 704, 500],
  Review: [819, 789, 789, 585],
  'Deploy pipeline': [817, 787, 787, 583],
  Production: [728, 698, 698, 494],
}

/**
 * The view "Phases" on a stage of 414 px: the dock open at 1024 x 720 and at 1280 x 720, the phase "Scale". READ
 * on the tree's page, the marker on, each shape pressed by a real pointer: the room the page handed the function
 * (`window.__arch3d.stageRoom.input`, to 0.1 px). LEFT OUT, and no
 * answer of the twelve moves by it: the name in hand and the layer's sign, which was out of sight.
 */
const LOW_LOOKS: Readonly<Record<LowWindow, LowLook>> = {
  '1024x720': {
    stage: { width: 676, height: 414 },
    free: px(304.2, 0, 371.8, 364),
    fixed: [
      fixed('view-bar', px(406, 364, 258, 38)),
      fixed('playback-bar', px(132, 364, 146, 38)),
      fixed('phases-bar', px(18, 12, 640, 126.2)),
      fixed('view-card', px(12, 150, 292.2, 77.8)),
      fixed('legend', px(12, 322, 154, 34)),
    ],
    shapes: {
      Ticket: px(324.1, 227.6, 24.3, 22.3),
      Build: px(382.8, 225.1, 25.7, 27.2),
      'Reviewer agent': px(442.2, 225.1, 25.7, 27.2),
      Review: px(502.6, 224.9, 23.8, 27.7),
      'Deploy pipeline': px(549.1, 170.4, 49.5, 17.8),
      Production: px(610.5, 225.8, 45.6, 25.7),
    },
    inHand: {
      Ticket: { height: 29.3, flag: px(324.1, 195.7, 26, 32) },
      Build: { height: 34.3 },
      'Reviewer agent': { height: 34.3 },
      Review: { height: 34.8 },
      'Deploy pipeline': { height: 24.9 },
      Production: { height: 32.8, flag: px(611.1, 193.8, 26, 32) },
    },
  },
  '1280x720': {
    stage: { width: 932, height: 414 },
    free: px(372, 0, 560, 364),
    fixed: [
      fixed('view-bar', px(588, 364, 68, 38)),
      fixed('view-bar', px(662, 364, 258, 38)),
      fixed('playback-bar', px(393, 364, 146, 38)),
      fixed('phases-bar', px(146, 12, 640, 126.2)),
      fixed('view-card', px(12, 150, 360, 156)),
      fixed('legend', px(12, 322, 154, 34)),
    ],
    shapes: {
      Ticket: px(402, 233.9, 36.5, 33.6),
      Build: px(490.4, 230.2, 38.8, 41),
      'Reviewer agent': px(579.9, 230.2, 38.8, 41),
      Review: px(670.8, 229.8, 35.8, 41.8),
      'Deploy pipeline': px(740.9, 147.8, 74.6, 26.8),
      Production: px(833.4, 231.3, 68.6, 38.8),
    },
    inHand: {
      Ticket: { height: 44.1, flag: px(402.5, 202.4, 26, 32) },
      Build: { height: 51.6 },
      'Reviewer agent': { height: 51.6 },
      Review: { height: 52.3 },
      'Deploy pipeline': { height: 37.4 },
      Production: { height: 49.4, flag: px(834, 185.6, 38, 46) },
    },
  },
}

export const LOW_WINDOWS = Object.keys(LOW_LOOKS) as LowWindow[]

/**
 * One of the rooms of `LOW_LOOKS`, a shape pressed at its middle. The pin (32 x 42, its top 50 px over the
 * shape) and the selection's box under it are worked out here: the page's own to 0.1 px in the twelve.
 */
export function lowPhasesRoom(window: LowWindow, pressed: string): RoomInput {
  const look = LOW_LOOKS[window]
  const rest = look.shapes[pressed]
  const hand = look.inHand[pressed]
  if (!rest || !hand) throw new Error(`The page showed no shape "${pressed}".`)
  const hit = { ...rest, height: hand.height }
  const others = Object.entries(look.shapes).filter(([name]) => name !== pressed).map(([, box]) => box)
  const selection = underPin(pressed, hit, { x: hit.x + hit.width / 2 - 16, y: hit.y - 50, width: 32, height: 42 })
  return {
    ...emptyRoom(look.stage),
    free: look.free,
    open: { dock: true, sidePanel: true },
    fixed: look.fixed,
    selection: { ...selection, own: hand.flag ? [hand.flag] : [] },
    drawing: { names: [], shapes: others, middles: others.map(middleOf) },
    pressed: middleOf(rest),
    things: [toolsOf(LOW_TOOLS[pressed]), PHASES_BAR],
  }
}

/** The camera's row "Top, Front, Side, Iso", which 3D alone has: at 1280 x 720 it stands over the foot's bars, in the band the sum keeps for the tools. */
const CAMERA_ROW = fixed('view-bar', px(662, 320, 258, 38))

/** The six shapes of "Scale" in 3D at 1280 x 720, at rest: they stand on a diagonal, so just under one shape lies the next. */
const DIAGONAL: Readonly<Record<string, RoomBox>> = {
  Ticket: px(487.9, 159.5, 29, 19.5),
  Build: px(531.9, 175.7, 33.4, 21.9),
  'Reviewer agent': px(581.3, 191, 34.7, 25.2),
  Review: px(635.8, 208.4, 34.6, 28),
  'Deploy pipeline': px(703.4, 200.1, 55.7, 29.4),
  Production: px(746.5, 247.5, 61.2, 39.5),
}

/** The two of the six whose tools have a size narrower than the free part: the shape in hand, its pin and the press, as the page handed them. */
const DIAGONAL_PRESSED = {
  'Reviewer agent': { hit: px(578.3, 191, 37.8, 28.5), pin: px(582.7, 141, 32, 42), pressed: { x: 599, y: 202 } },
  Production: { hit: px(746.5, 247.5, 61.2, 39.5), pin: px(761.1, 197.5, 32, 42), pressed: { x: 777, y: 266 } },
}

/**
 * The view "Phases" in 3D at 1280 x 720, the dock open, "Scale", a shape pressed by a real pointer: the room the
 * tree's page handed the function, on the stage, the free part and the
 * bars of `LOW_LOOKS`; with the camera's row as the page has it, or without. LEFT OUT, and neither answer moves
 * by it: the name in hand, the layer's sign (out of sight) and the layer's eye (the tools pass over it).
 */
export function diagonalRoom(pressed: keyof typeof DIAGONAL_PRESSED, cameraRow: boolean): RoomInput {
  const look = LOW_LOOKS['1280x720']
  const hand = DIAGONAL_PRESSED[pressed]
  const others = Object.entries(DIAGONAL).filter(([name]) => name !== pressed).map(([, box]) => box)
  return {
    ...emptyRoom(look.stage),
    free: look.free,
    open: { dock: true, sidePanel: true },
    fixed: cameraRow ? [...look.fixed, CAMERA_ROW] : look.fixed,
    selection: underPin(pressed, hand.hit, hand.pin),
    drawing: { names: [], shapes: others, middles: others.map(middleOf) },
    pressed: hand.pressed,
    things: [toolsOf(LOW_TOOLS[pressed]), PHASES_BAR],
  }
}

/** The answer for the bar over a selection. */
export const barOf = (input: RoomInput): Placed => {
  const bar = placeRoom(input).places.get('selection-bar')
  if (!bar) throw new Error('The bar was given no answer.')
  return bar
}

export const WINDOWS = Object.keys(PHASES_LOOKS) as LaptopWindow[]
export const SHAPES = Object.keys(PHASES_LOOKS['1440x820'].shapes)

/** Build at 1280 x 720, the side panel open, the dock closed: a stage of 932 x 614. */
export const build = (): RoomInput => emptyRoom({ width: 932, height: 614 })

/** Fault 1: inside "CI pipeline", "Failed build" selected, the marker off: the bar wished 248,235 of the window, a link's plate stood at 564,237. */
export function onALink(): RoomInput {
  const shape = { x: 520, y: 221, width: 80, height: 50 }
  return {
    ...build(),
    things: [{ ...BAR, sizes: [{ width: 728, height: 38 }, { width: 583, height: 38 }] }],
    fixed: [fixed('rim-plate', fromWindow(564, 237, 123, 20), { fit: 'over' })],
    selection: { ...selected('failed-build', shape), box: shape, pin: null },
  }
}

/** Fault 6: Build, a young drawing, "Builder" selected: the bar stood at 60,135 of the window, the sign at 64,92. */
export function withASign(sizes: Declared['sizes'] | null): RoomInput {
  const sign: Declared = { ...BAR, id: 'voice-sign', kind: 'sign', sizes: sizes ?? BAR.sizes, anchor: { at: 'edge', edge: 'above', along: 'start' }, sides: ['above'], gap: 12, pressable: false }
  const shape = { x: 366, y: 177, width: 100, height: 70 }
  return {
    ...build(),
    things: [{ ...BAR, sizes: [{ width: 817, height: 38 }, { width: 583, height: 38 }] }, ...(sizes ? [sign] : [])],
    selection: { ...selected('builder', shape), box: shape, pin: null },
  }
}

/**
 * Fault 7: "Phases" with phases made at 1280 x 720, the dock open: a stage of 932 x 414, the phases' bar 181 px
 * tall, the foot's bars from 444 of the window. `sign`: the microphone's kept place (64,285 to y 461), read as
 * a fixed box as the tree reads it, declared as the voice's sitting will, or off.
 */
export function lowStage(sign: 'fixed' | 'declared' | 'off'): RoomInput {
  const shape = { x: 430, y: 224, width: 92, height: 60 }
  const place = fromWindow(64, 285, 460, 176)
  const declared: Declared = { ...BAR, id: 'voice-sign', kind: 'sign', sizes: [{ width: 460, height: 176 }], anchor: { at: 'edge', edge: 'above', along: 'start' }, sides: ['above'], gap: 12, pressable: false }
  return {
    ...emptyRoom({ width: 932, height: 414 }),
    open: { dock: true, sidePanel: true },
    things: [{ ...BAR, sizes: [{ width: 817, height: 38 }, { width: 583, height: 38 }] }, ...(sign === 'declared' ? [declared] : [])],
    fixed: [
      fixed('phases-bar', fromWindow(198, 92, 640, 181)),
      fixed('legend', fromWindow(64, 402, 154, 34)),
      fixed('playback-bar', fromWindow(445, 444, 146, 38)),
      fixed('view-bar', fromWindow(640, 444, 68, 38)),
      fixed('view-bar', fromWindow(714, 444, 258, 38)),
      ...(sign === 'fixed' ? [fixed('voice-sign-room', place, { pressable: false, fit: 'over' })] : []),
    ],
    selection: { ...selected('builder', shape), box: shape, pin: null },
  }
}

/** A link's plate as the links' sitting will declare it: at its home on the drawing, along the foot's rim. */
export function plate(key: string, home: RoomBox): Declared {
  return { ...BAR, id: 'rim-plate', key, kind: 'drawing', sizes: [{ width: home.width, height: home.height }], anchor: { at: 'box', box: home }, sides: ['below'], gap: 0, gives: ['slide', 'hide'], fit: 'over' }
}

/** The sign of what the app hears as the voice's sitting will declare it: at the top left of the free part, 460 x 176 at its fullest, 248 x 94 at rest. */
export const SIGN: Declared = { ...BAR, id: 'voice-sign', kind: 'sign', sizes: [{ width: 460, height: 176 }, { width: 248, height: 94 }], anchor: { at: 'edge', edge: 'above', along: 'start' }, sides: ['above'], gap: 12, gives: ['slide', 'shrink', 'hide'], pressable: false }

/** A room with nothing but one selected shape in the middle of a wide stage: the first wish is free. */
export function plain(): RoomInput {
  return { ...build(), selection: selected('a', { x: 416, y: 300, width: 100, height: 60 }) }
}

/** The rooms of this file, for the cases that hold of every room. */
export const ROOMS: ReadonlyArray<[string, RoomInput]> = [
  ['plain', plain()],
  ['fault 1', onALink()],
  ['fault 6', withASign([{ width: 460, height: 163 }, { width: 248, height: 94 }])],
  ['fault 7, the sign read', lowStage('fixed')],
  ['fault 7, the sign declared', lowStage('declared')],
  ['a sign, two plates and the bar', { ...plain(), free: { x: 0, y: 0, width: 932, height: 564 }, things: [SIGN, BAR, plate('a', { x: 380, y: 560, width: 100, height: 20 }), plate('b', { x: 400, y: 560, width: 100, height: 20 })] }],
  ...WINDOWS.flatMap((window) => SHAPES.map((name): [string, RoomInput] => [`fault 5 ${window} ${name}`, phasesRoom(window, name)])),
  ...WINDOWS.map((window): [string, RoomInput] => [`fault 5 in the fit ${window}`, phasesRoom(window, 'Review', 'inFit')]),
]

/** The middles of the other shapes that lie under a box: a shape whose middle is under a thing cannot be pressed. */
export const middlesUnder = (box: RoomBox, input: RoomInput): RoomPoint[] =>
  input.drawing.middles.filter((point) => point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height)

/** The pictures of the other shapes that a box crosses: the tools of a selection cross one only where they have no place clear of them all. */
export const picturesUnder = (box: RoomBox, input: RoomInput): RoomBox[] => input.drawing.shapes.filter((picture) => lies(box, picture, 0))

/** Rooms from one seed: a stage, a selected shape with its pin, fixed boxes, other shapes, sometimes a press. */
export function seededRooms(count: number): RoomInput[] {
  let seed = 1287
  const next = (most: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor((seed / 2147483648) * most)
  }
  const boxIn = (stage: { width: number; height: number }, wide: number, tall: number): RoomBox => ({ x: next(stage.width), y: next(stage.height), width: 20 + next(wide), height: 20 + next(tall) })
  return Array.from({ length: count }, () => {
    const stage = { width: 640 + next(1000), height: 300 + next(500) }
    const shape = boxIn(stage, 200, 120)
    const others = Array.from({ length: next(8) }, () => boxIn(stage, 160, 90))
    const ids = ['view-card', 'legend', 'playback-bar', 'rim-plate', 'voice-sign-room'] as const
    return {
      ...emptyRoom(stage),
      open: { dock: next(2) === 1, sidePanel: next(2) === 1 },
      fixed: Array.from({ length: next(6) }, (_, at) => fixed(ids[at % ids.length], boxIn(stage, 400, 160))),
      selection: selected('a', shape),
      drawing: { names: others.map((box) => ({ ...box, y: box.y + box.height + 4, height: 16 })), shapes: others, middles: others.map(middleOf) },
      pressed: next(2) === 1 ? middleOf(shape) : null,
    }
  })
}
