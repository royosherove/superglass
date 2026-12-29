import { chordThatRuns, getCommand, onCommandRan } from '../commands/registry'
import type { ArchDocument, CameraPose, Selection } from '../model/types'
import { onPeeked, peekedNow } from '../peek/peeked'
import { bridge } from '../scene/bridge'
import { useVisuals } from '../scene/interaction/visuals'
import { modelInHand, modelShape, onModelStands } from '../scene/miniature/state'
import { layerStrengths } from '../scene/layerDive'
import type { StrengthsNow } from '../scene/layerDive'
import { bandPointedNow } from '../scene/sankey/bandPointed'
import type { Hover } from '../store/canvasToolsHidden'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { UIState } from '../store/uiStore'
import { MODES, RECORD_TAKE, RECORDINGS_COMMAND } from '../ui/modes/words'
import { cardStandingNow, onCardStanding } from './cardStanding'
import { sameLook, samePose, TAKE_GAP_MS, TAKE_MOST_MS, TAKE_POINTER_MOST } from './take'
import type { At, PointerPlace, Take, TakeCommand, TakeLook } from './take'
import { sameCard } from './takeCard'
import type { CardNoted } from './takeCard'
import { noteCommands, typesASign } from './takeCommands'
import { hearFlow } from './takeFlow'
import { hoverOf, noteHover, withBand, withLitLoop } from './takeHover'
import { noteLayer } from './takeLayer'
import { headOf, restOf } from './takeLooking'
import { sameModel } from './takeModel'
import type { ModelNoted } from './takeModel'
import { idsIn, NOTHING_SELECTED, sameSelected, TAKE_SELECTED_IDS_MOST, TAKE_SELECTED_MOST } from './takeSelected'
import { noteStanding, standingOf } from './takeStanding'
import type { StandingNoted } from './takeStanding'
import { noteStrengths } from './takeStrength'

/**
 * The recorder: from the press on Record to Stop it looks once a frame at the stage and notes what changed.
 * The drawing is noted as the document object of the store itself (a move of a shape, a new shape, Undo and a
 * batch of an agent all leave another object there), the camera as its pose, and the way of looking as flat or
 * 3D with the projection, the phase in hand, show only and the layers in focus. The theme and whether names are
 * readable are noted once, at the press. Of the data flow the run at the press is noted and then what is asked
 * of it: Play, Pause, Stop, a burst (./takeFlow.ts). Of the pointer it notes where a hand moved it over the
 * canvas since the press and whether a button was down, never where it rested and nothing while it is over a
 * bar or a window. Of the selection it notes the shapes and the connectors that the store holds selected, as the
 * object of the store itself, where they differ from the last that were noted. Of the commands it notes which
 * were chosen, by their ids, and whether a key ran each; none that a key ran which types a sign. Of what a hand
 * points at it notes the shape, the connector and the band of a Sankey under the pointer, the picked loop and the
 * loop that the resting pointer lights, by their ids, where one of them differs from the last that were noted
 * (./takeHover.ts). Of the layers it notes which one was in hand, by its id, at the press and at each change
 * (./takeLayer.ts). Of the card of an item it notes which one stood, how, and the neighbour that was pointed at in
 * it, by their ids and with the times of the changes (./takeCard.ts), and so of the small 3D model over which shape
 * it stood and whether it was in hand (./takeModel.ts). Of a person's take it notes how strong the stage draws each
 * layer that is not simply whole (./takeStrength.ts). Nothing else is copied. Nothing listens before the press
 * or after Stop.
 */

/** What a hand points at now: the hover of this store, with the loop that the resting pointer lights, which the store of the interaction holds, and the band of a Sankey, which the view of the bands finds. */
function hoverNow(ui: UIState): Hover {
  return withBand(withLitLoop(hoverOf(ui), useVisuals.getState().litHomeLoopId), bandPointedNow())
}

/** The card that stands now, with the neighbour that the hand points at in its small map: what the card and the map say of themselves. */
function cardNow(): CardNoted | null {
  const card = cardStandingNow()
  return card && { ...card, neighbour: peekedNow()?.shape ?? null }
}

/** The small 3D model that stands now, as the scene says it. */
function modelNow(): ModelNoted | null {
  const shape = modelShape()
  return shape === null ? null : { shape, inHand: modelInHand() }
}

/** The way of looking that the stage has now. */
export function lookNow(): TakeLook {
  const ui = useUI.getState()
  return { flat: ui.viewMode === '2d', projection: ui.projection, rest: restOf(ui) }
}

/** Whether a track may take another entry at `ms`: its last one is a whole gap old. */
function due<T>(track: ReadonlyArray<At<T>>, ms: number): boolean {
  return track.length === 0 || ms - track[track.length - 1].ms >= TAKE_GAP_MS
}

/** A share of the box of the stage is kept to this many steps: a fifth of a pixel of a stage 2,000 wide. */
const PLACE_STEPS = 10_000

/** A length along the box of the stage as a share of it, or null where it is outside the box. */
function shareOf(length: number, whole: number): number | null {
  const share = length / whole
  return share >= 0 && share <= 1 ? Math.round(share * PLACE_STEPS) / PLACE_STEPS : null
}

/** What the canvas says of a button: a press, a letting go, and the buttons that are down as the pointer comes onto it. */
const BUTTON_EVENTS = ['pointerdown', 'pointerup', 'pointercancel', 'pointerenter'] as const

interface Hand {
  /**
   * Where the pointer is over the canvas, with a button down where one is, or was pressed since the last place
   * that was `noted`. Null where the pointer is elsewhere, and until a hand has moved it since the press.
   */
  now: () => PointerPlace | null
  /** The place was noted: a press that was let go already is spent. */
  noted: () => void
  stop: () => void
}

/**
 * The hand over the canvas, from the press on Record. The stage says where the pointer is and whether it is over
 * the canvas (`bridge.pointer`); the canvas itself is heard for its buttons, and nothing else of the page is.
 * The box of the stage is read only when the pointer or a button has moved.
 */
function hearHand(): Hand {
  const canvas = bridge.root?.gl.domElement ?? null
  const rested = { ...bridge.pointer }
  let moved = false
  let down = false
  let pressed = false
  const heard = (event: PointerEvent): void => {
    moved = true
    down = event.buttons !== 0
    if (event.type === 'pointerdown') pressed = true
  }
  for (const kind of BUTTON_EVENTS) canvas?.addEventListener(kind, heard, { passive: true })
  let last: { clientX: number; clientY: number; held: boolean; place: PointerPlace | null } | null = null
  return {
    now() {
      const { clientX, clientY, overStage } = bridge.pointer
      moved ||= clientX !== rested.clientX || clientY !== rested.clientY
      if (!canvas || !overStage || !moved) return null
      const held = down || pressed
      if (last?.clientX === clientX && last.clientY === clientY && last.held === held) return last.place
      const box = canvas.getBoundingClientRect()
      const x = shareOf(clientX - box.left, box.width)
      const y = shareOf(clientY - box.top, box.height)
      last = { clientX, clientY, held, place: x === null || y === null ? null : { x, y, down: held } }
      return last.place
    },
    noted: () => void (pressed = false),
    stop() {
      for (const kind of BUTTON_EVENTS) canvas?.removeEventListener(kind, heard)
    },
  }
}

function samePlace(a: PointerPlace | null, b: PointerPlace | null): boolean {
  return a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.down === b.down)
}

/** The commands of Record itself: a take says what was done to the drawing, not how the take was made. */
const RECORDS_OWN: ReadonlySet<string> = new Set([MODES.record.command, RECORD_TAKE.command, RECORDINGS_COMMAND.command])

interface CommandsHeard {
  track: ReadonlyArray<At<TakeCommand>>
  /** The recorder looked at the stage. */
  looked: () => void
  stop: () => void
}

/**
 * The commands that are chosen, from the press on Record: the one place that tells that a command ran is heard
 * (../commands/registry.ts), whatever ran it: a menu, a button, the list of commands, a key. A hidden command is
 * not noted, nor Record's own, nor one that a key ran which types a sign (`typesASign`): the registry says which
 * chord runs a command, and a letter typed on the page is no command chosen for a take.
 */
function hearCommands(ms: () => number): CommandsHeard {
  const { track, chosen, looked } = noteCommands()
  const stop = onCommandRan((id) => {
    const command = getCommand(id)
    if (!command || command.hidden || RECORDS_OWN.has(id)) return
    const chord = chordThatRuns()
    if (chord !== null && typesASign(chord)) return
    chosen(ms(), { id, byKey: chord !== null })
  })
  return { track, looked, stop }
}

interface StandingHeard<T> extends StandingNoted<T> {
  stop: () => void
}

/** What comes to stand and goes, from the press on Record: heard at each of its changes by what `tells` of them. */
function hearStanding<T>(ms: () => number, now: () => T | null, same: (a: T, b: T) => boolean, tells: ReadonlyArray<(listener: () => void) => () => void>): StandingHeard<T> {
  const noted = noteStanding(now, same)
  const stops = tells.map((tell) => tell(() => noted.changed(ms())))
  return { ...noted, stop: () => stops.forEach((stop) => stop()) }
}

export interface Taking {
  /** Notes what changed since the last look. True once the take is as long as a take may be, or holds as many controls of the flow as one may. */
  look: () => boolean
  /** Milliseconds since the press, never more than a take may hold. */
  elapsed: () => number
  /** The take as it stands now: the flow is heard no more. `withDrawing: false` leaves out what the drawing has come to since the last look. */
  end: (withDrawing?: boolean) => Take
}

/** How strong the layers stand on the stage, by the time since the press. */
function strengthsNow(began: number): StrengthsNow | null {
  const now = layerStrengths()
  return now && { ...now, at: now.at - began }
}

/**
 * Begins a take of the stage as it stands. `now` is the clock, in milliseconds. With `strengths` the take notes how
 * strong each layer is drawn: the stage eases a layer by the clock of the page, so only a take on that clock can.
 */
export function beginTake(now: () => number = () => performance.now(), { strengths: notesStrengths = false }: { strengths?: boolean } = {}): Taking {
  const began = now()
  const drawing = useDoc.getState().doc
  const pose = bridge.camera?.getPose() ?? null
  const look = lookNow()
  const head = headOf(useUI.getState())
  const states: Array<At<ArchDocument>> = []
  const poses: Array<At<CameraPose>> = []
  const looks: Array<At<TakeLook>> = []
  const pointer: Array<At<PointerPlace | null>> = []
  const hand = hearHand()
  /** The last place of the pointer that was noted, and when: the track holds whole milliseconds, and its pace is held by the clock. */
  let pointed: PointerPlace | null = null
  let pointedAt = -TAKE_GAP_MS
  let state = drawing
  let posed = pose
  let looked = look
  const selection: Array<At<Selection>> = []
  /** The selection that was noted last (before that, the one at the press), when, and how many ids the track holds. */
  let selected = useUI.getState().selection
  let selectedAt = -TAKE_GAP_MS
  let ids = 0
  /** The track met a bound: it ended with an entry that holds nothing, and nothing more is noted. */
  let closed = false
  const noteSelected = (ms: number, held: Selection): void => {
    const fits = selection.length < TAKE_SELECTED_MOST - 1 && ids + idsIn(held) <= TAKE_SELECTED_IDS_MOST
    selection.push({ ms: Math.floor(ms), is: fits ? held : NOTHING_SELECTED })
    if (fits) ids += idsIn(held)
    closed = !fits
    selected = held
    selectedAt = ms
  }
  // What stands selected at the press is the first entry.
  if (idsIn(selected) > 0) noteSelected(0, selected)
  const hover = noteHover(hoverNow(useUI.getState()))
  const layer = noteLayer(useUI.getState().activeLayerId)
  const strengths = notesStrengths ? noteStrengths() : null
  strengths?.looked(0, strengthsNow(began), false)

  const elapsed = (): number => Math.min(now() - began, TAKE_MOST_MS)
  const flow = hearFlow(elapsed)
  const commands = hearCommands(elapsed)
  const card = hearStanding(elapsed, cardNow, sameCard, [onCardStanding, onPeeked])
  const model = hearStanding(elapsed, modelNow, sameModel, [onModelStands])
  /** `last`: the look at Stop, which is noted however short the time since the entry before it. */
  const note = (ms: number, last: boolean, withDrawing: boolean): void => {
    const way = lookNow()
    const turned = !sameLook(way, looked)
    // The drawing and the pose are noted with every change of the way of looking: a replay lays them together.
    const doc = useDoc.getState().doc
    if (withDrawing && doc !== state && (last || turned || due(states, ms))) {
      states.push({ ms, is: doc })
      state = doc
    }
    if (turned) {
      looks.push({ ms, is: way })
      looked = way
    }
    const at = bridge.camera?.getPose() ?? null
    if (at && !(posed && samePose(at, posed)) && (last || turned || due(poses, ms))) {
      poses.push({ ms, is: at })
      posed = at
    }
    const place = hand.now()
    if (!samePlace(place, pointed) && ms - pointedAt >= TAKE_GAP_MS && pointer.length < TAKE_POINTER_MOST) {
      pointer.push({ ms: Math.floor(ms), is: place })
      pointed = place
      pointedAt = ms
      hand.noted()
    }
    const ui = useUI.getState()
    const held = ui.selection
    if (!closed && !sameSelected(held, selected) && (last || ms - selectedAt >= TAKE_GAP_MS)) noteSelected(ms, held)
    hover.looked(ms, hoverNow(ui), last)
    layer.looked(ms, ui.activeLayerId, last)
    commands.looked()
    card.looked()
    model.looked()
    strengths?.looked(ms, strengthsNow(began), last)
  }
  return {
    look: () => {
      const ms = elapsed()
      note(ms, false, true)
      return ms >= TAKE_MOST_MS || flow.full()
    },
    elapsed,
    end: (withDrawing = true) => {
      const length = elapsed()
      note(length, true, withDrawing)
      flow.stop()
      hand.stop()
      commands.stop()
      card.stop()
      model.stop()
      const pointed = hover.track.length > 0
      const cards = standingOf(card, pointed)
      const models = standingOf(model, pointed)
      const strong = strengths?.track() ?? []
      return {
        head,
        drawing,
        pose,
        look,
        states,
        poses,
        looks,
        flow: flow.flow,
        ...(pointer.length > 0 && { pointer }),
        ...(selection.length > 0 && { selection }),
        ...(commands.track.length > 0 && { commands: commands.track }),
        ...(hover.track.length > 0 && { hover: hover.track }),
        ...(layer.track.length > 0 && { layer: layer.track }),
        ...(cards.length > 0 && { card: cards }),
        ...(models.length > 0 && { model: models }),
        ...(strong.length > 0 && { strengths: strong }),
        length,
        full: length >= TAKE_MOST_MS,
      }
    },
  }
}

export interface Recording {
  /** Stop, as the button says it. Nothing where the take has ended already. */
  stop: () => void
  elapsed: () => number
}

/**
 * Records until `stop` is called, and stops by itself as if it had been: when the take is as long as a take may
 * be or holds as many controls of the flow as one may, when Record is left, when presenting or an export starts, and when another drawing comes to the stage (of
 * that drawing nothing is taken). `ended` is told the take, once.
 */
export function record(ended: (take: Take) => void): Recording {
  const taking = beginTake(undefined, { strengths: true })
  const drawingId = useDoc.getState().doc.id
  let frame = 0
  let over = false
  const finish = (withDrawing: boolean): void => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    stopWatchingUI()
    stopWatchingDrawing()
    ended(taking.end(withDrawing))
  }
  const step = (): void => {
    if (taking.look()) finish(true)
    else frame = requestAnimationFrame(step)
  }
  const stopWatchingUI = useUI.subscribe((ui) => {
    if (!ui.record || ui.appMode !== 'basic' || ui.presenting || ui.exporting) finish(true)
  })
  const stopWatchingDrawing = useDoc.subscribe((store) => {
    if (store.doc.id !== drawingId) finish(false)
  })
  frame = requestAnimationFrame(step)
  return { stop: () => finish(true), elapsed: taking.elapsed }
}
