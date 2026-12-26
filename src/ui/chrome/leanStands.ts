import { useSyncExternalStore } from 'react'
import type { Selection } from '../../model/types'
import { leanInUse, onShellChange } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { Toast } from '../../store/uiStore'
import { partShown } from '../modes/parts'
import { classicBarsHere, useClassicBarsHere } from './leanPlace'

/*
 * WHO HAS THE VOICE in the simple UI (UI-v2): the place line, at whose right what the app says stands, or the
 * pop-ups over the drawing, as in the classic UI. It is asked at the instant of each saying, and of the stores
 * and the page alone, never of what is mounted: a deed lays its state and says its sentence in one turn, and
 * the page is drawn after the turn. This file is in the first download; the lines themselves live in a folder
 * that is fetched when first wanted (src/ui/lean), which tells this file that it has come and lays its doors
 * here. In a page where the folder never came every answer is no, and nothing is kept.
 */

/** An open dialog of the kit, as the page shows it: the pop-ups keep off it (../Toasts.tsx), and the place line does not speak under it. */
export const OPEN_DIALOG = '[role="dialog"][aria-modal="true"]'
/** The pop-ups' own list in the page (../Toasts.tsx): what is said while it stands, a screen reader hears from it. */
const POPUPS_LOG = '.chrome-toasts'

/** The lines of the simple UI that a fault can take away, each caught by a boundary of its own in its cell; and the words of what is pressed, which have a boundary of their own inside the tool line. */
type Line = 'place' | 'foot' | 'tool' | 'pressed'

let came = false
const failed: Record<Line, boolean> = { place: false, foot: false, tool: false, pressed: false }
const hearers = new Set<() => void>()

function tell(): void {
  for (const hearer of [...hearers]) hearer()
}

/** The place line stands: the simple UI is in use, its folder has come, the stores have the strip's part shown, and the line has not failed. */
export function placeLineStands(): boolean {
  return leanInUse() && came && !failed.place && partShown('strip')
}

/**
 * The dialogs that stood in the page at the instant the store's dialog closed: they are on their way out (the
 * page is drawn without them after the turn), and what is said meanwhile is said over no dialog.
 */
const leaving = new WeakSet<Element>()

/**
 * The place line speaks: it stands, and no dialog is open, of the store's or of the kit's in the page. What is said
 * then stands at its right, and no pop-up is drawn. Where no page stands it does not speak: the stores outlive a
 * page that is gone, and the time of a message can run out after it.
 */
export function lineSpeaks(): boolean {
  if (typeof document === 'undefined') return false
  return placeLineStands() && useUI.getState().dialog === null && [...document.querySelectorAll(OPEN_DIALOG)].every((dialog) => leaving.has(dialog))
}

/** The foot line stands: the simple UI is in use, its folder has come, and the line has not failed. */
export function footLineStands(): boolean {
  return leanInUse() && came && !failed.foot
}

/** The simple UI is in use and neither the foot line nor the tool line has failed: the tool line is the simple UI's to draw, and what the rail gave is on it. */
const toolLineIsItsOwn = (): boolean => leanInUse() && !failed.foot && !failed.tool

/**
 * The tool line has its place above the foot line in the status bar's cell: the simple UI is in use, the
 * interface is shown, and neither the foot line nor the tool line has failed. The place is held from the
 * instant the simple UI is chosen, before its folder has come, so that the drawing has its height at once and
 * does not move when the lines come. A tool line that failed is taken out of the cell with its boundary
 * (src/App.tsx), and the cell is the foot line's alone again.
 */
export function toolLineStands(): boolean {
  return toolLineIsItsOwn() && useUI.getState().showUI
}

/**
 * The rail at the window's left is away: the simple UI is in use, neither the foot line nor the tool line has
 * failed, and the open place has not its classic bars. The tool line holds what the rail gave, so the rail
 * leaves from the instant the simple UI is chosen, as that line's place stands, and is back where a fault took
 * the line out. It is not asked whether the interface is shown: a hidden interface draws no rail, and a rail
 * that came back there would be mounted for nothing.
 */
export function railAway(): boolean {
  return toolLineIsItsOwn() && !classicBarsHere()
}

/** Something is pressed: shapes, connectors, or both. The tool line holds the tools of whatever is pressed, and asks no kind. */
const somethingPressed = ({ nodeIds, edgeIds }: Selection): boolean => nodeIds.length > 0 || edgeIds.length > 0

/** The tool line is the simple UI's to draw, and the words of what is pressed have not failed on it. */
const wordsCanStand = (): boolean => toolLineIsItsOwn() && !failed.pressed

/**
 * The tool line holds the first tools of what is pressed in words: the simple UI is in use, neither the foot
 * line nor the tool line has failed, nor the words themselves, the open place has not its classic bars, and
 * something is pressed. The bar over the selection (../SelectionToolbar.tsx) asks nothing of this: it stands
 * beside the words, and alone where this says no. Asked of nothing, it answers for what is pressed now; in a
 * page in the classic UI the answer is no before anything else is read.
 */
export function pressedOnLine(selection?: Selection): boolean {
  return wordsCanStand() && !classicBarsHere() && somethingPressed(selection ?? useUI.getState().selection)
}

/** Tells `hearer` whenever one of the answers above may have turned at a switch, a fault, a hide or a dialog, for a listener that is no component. */
export function onVoiceChange(hearer: () => void): () => void {
  hearers.add(hearer)
  return () => void hearers.delete(hearer)
}

export const useLineSpeaks = (): boolean => useSyncExternalStore(onVoiceChange, lineSpeaks, lineSpeaks)
export const usePlaceLineStands = (): boolean => useSyncExternalStore(onVoiceChange, placeLineStands, placeLineStands)
export const useFootLineStands = (): boolean => useSyncExternalStore(onVoiceChange, footLineStands, footLineStands)
export const useToolLineStands = (): boolean => useSyncExternalStore(onVoiceChange, toolLineStands, toolLineStands)

/** `railAway` for a component: drawn again at a switch of the interface and at a fault, and at a change of place or of the place's classic bars, which their own hook tells. */
export function useRailAway(): boolean {
  const classicBars = useClassicBarsHere()
  return useSyncExternalStore(onVoiceChange, toolLineIsItsOwn, toolLineIsItsOwn) && !classicBars
}

/** `pressedOnLine` for a component: drawn again at a switch of the interface and at a fault, at a change of place or of the place's classic bars, and at a change of what is pressed. */
export function usePressedOnLine(): boolean {
  const classicBars = useClassicBarsHere()
  const pressed = useUI((s) => somethingPressed(s.selection))
  return useSyncExternalStore(onVoiceChange, wordsCanStand, wordsCanStand) && !classicBars && pressed
}

/** The folder says so once, as its file loads. */
export function folderHasCome(): void {
  if (came) return
  came = true
  tell()
}

function fails(line: Line): void {
  if (failed[line]) return
  failed[line] = true
  tell()
}

/** Whether the pop-ups' list is on the page at this instant, to say what is said to a screen reader. */
export const popupsLogStands = (): boolean => document.querySelector(POPUPS_LOG) !== null

/** The veto: a line that failed is caught by its cell's boundary (../Boundary.tsx), as it mounts or later, and does not speak. */
export const placeLineFailed = (): void => fails('place')
export const footLineFailed = (): void => fails('foot')
export const toolLineFailed = (): void => fails('tool')
/** Whether the place line stands failed now: it then stops speaking for good, until it says that it stands again. */
export const placeLineHasFailed = (): boolean => failed.place
/** Whether the tool line stands failed now: taken out of the window, it has nothing left that could say so, and the folder says it (src/ui/lean/toolLineFault.ts). */
export const toolLineHasFailed = (): boolean => failed.tool

/** The veto of the words of what is pressed: caught by their own boundary inside the tool line (src/ui/lean/ToolLine.tsx), they are taken out, and the bar over the selection stands on alone. */
export const pressedWordsFailed = (): void => fails('pressed')
/** Whether those words stand failed now: taken out of the line, they have nothing left that could say so, and the folder says it (src/ui/lean/toolLineFault.ts). */
export const pressedWordsHaveFailed = (): boolean => failed.pressed

/** A line says that it stands again, as it mounts: the veto ends. Said twice, it is said once. */
export function lineStandsAgain(line: Line): void {
  if (!failed[line]) return
  failed[line] = false
  tell()
}

// The tool line's veto, and that of the words on it, end where the interface is chosen anew: what was taken out mounts nothing that could say that it stands again.
onShellChange(() => {
  failed.tool = false
  failed.pressed = false
  tell()
})
useUI.subscribe((state, before) => {
  // (Where there is a page: the stores also run where there is none.)
  if (before.dialog !== null && state.dialog === null && typeof document !== 'undefined') for (const dialog of document.querySelectorAll(OPEN_DIALOG)) leaving.add(dialog)
  if (state.showUI !== before.showUI || state.buildOnly !== before.buildOnly || state.dialog !== before.dialog) tell()
})

/* --------------------------------------------------------------------- the ear */

/** A message the store was told to say before the folder had come, as the ear kept it. */
export interface HeardEarly extends Toast {
  /** When it was said (milliseconds since 1970). */
  at: number
  /** Whether the pop-ups' list was on the page at that instant, to say it to a screen reader. */
  logged: boolean
}

/** How many the ear keeps: the last ones. */
const EARLY_KEPT = 20
let early: HeardEarly[] = []

/** True while the page's start speaks and has not read which interface is in use: the ear cannot know yet whose the words are, and keeps them. */
let startUnread = false

/**
 * The page's start calls this before it speaks, and calls what it is handed once it has read which interface is
 * in use. What the ear kept meanwhile stays for the simple UI's hearer, however long its folder takes and
 * whatever the store's timer does with the message; in the classic UI it is let go at that instant, where the
 * pop-ups show it.
 */
export function startSpeaks(): () => void {
  startUnread = true
  return () => {
    startUnread = false
    if (!leanInUse()) early = []
  }
}

// A page that loads in the simple UI is not drawn until the folder has come, and the page's start speaks
// before that, part of it before it has read which interface is in use: what is said meanwhile is kept for the
// folder's hearer. At no other time: in a page in the classic UI whose start has read the interface this
// returns at its first condition.
useUI.subscribe((state, before) => {
  if (!(startUnread || leanInUse()) || came || state.toasts === before.toasts) return
  const now = Date.now()
  const logged = popupsLogStands()
  // Once each: where a listener speaks inside a change of the store, the later listeners are told of its message twice.
  for (const toast of state.toasts) if (!before.toasts.some((was) => was.id === toast.id) && !early.some((kept) => kept.id === toast.id)) early.push({ ...toast, at: now, logged })
  early = early.slice(-EARLY_KEPT)
})

/** What the ear kept, handed over once: the hearer takes it as it starts. */
export function takeHeardEarly(): HeardEarly[] {
  const taken = early
  early = []
  return taken
}

/* ------------------------------------------------------------------- the doors */

/** A pop-up as the pop-ups hand it over at the moment the line speaks. */
export interface HandedOver extends Toast {
  /** When it was last said (milliseconds since 1970). */
  saidAt: number
  /** It waits to be dismissed: an error, or one brought back to be read again. */
  waits: boolean
}

/** Four doors, each laid by the folder and called from the first download. */
interface Doors {
  /** Opens the list "Said earlier". */
  saidEarlier?: () => void
  /** Opens what the tool line's "Shape…" opens, with a first text in its field where one is given: laid only while that line is in the page. */
  shapes?: (text?: string) => void
  /** Takes what stood as a pop-up at the moment the line speaks. */
  handedOver?: (popups: readonly HandedOver[]) => void
  /** Takes the key of a pop-up that a person pressed away. */
  pressedAway?: (key: number) => void
}

const doors: Doors = {}

/** The folder lays its doors, or takes one away again (undefined): whoever asks whether a door stands hears of it. */
export function layDoors(laid: Doors): void {
  Object.assign(doors, laid)
  tell()
}

/** Opens "Said earlier" where its door is laid, and answers whether it was. */
export function openSaidEarlier(): boolean {
  doors.saidEarlier?.()
  return doors.saidEarlier !== undefined
}

/** Opens what the tool line's "Shape…" opens where that line has laid its door, and answers whether it was: where it was not, the asker opens a list of its own. With a `text` the list opens with it in its field, the first kind that it finds lit: the list is then in the page, with the keyboard in that field, when this returns. */
export function openShapes(text?: string): boolean {
  doors.shapes?.(text)
  return doors.shapes !== undefined
}

/** Whether the tool line's "Shape…" has laid its door, asked without opening anything: only then can another list hand what was typed to the list of shapes. */
export const shapesDoorStands = (): boolean => doors.shapes !== undefined
export const useShapesDoorStands = (): boolean => useSyncExternalStore(onVoiceChange, shapesDoorStands, shapesDoorStands)

export function handOver(popups: readonly HandedOver[]): void {
  doors.handedOver?.(popups)
}

export function pressedAway(key: number): void {
  doors.pressedAway?.(key)
}

/** For a test alone: the page as it is where the folder never came, with no line failed, nothing kept and no door laid. */
export function asWhereNoFolderCame(): void {
  came = false
  failed.place = false
  failed.foot = false
  failed.tool = false
  failed.pressed = false
  early = []
  startUnread = false
  for (const door of Object.keys(doors) as (keyof Doors)[]) delete doors[door]
  tell()
}
