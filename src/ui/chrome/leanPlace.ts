import { useSyncExternalStore } from 'react'
import type { ArchDocument } from '../../model/types'
import { browserKey, savedFields, saveJson } from '../../store/browserMemory'
import { leanInUse } from '../../store/shellChoice'
import { typedLetters } from '../../store/typedLetters'
import type { TypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import type { AnyView, FactoryView, UIState } from '../../store/uiStore'

/*
 * WHERE A PERSON IS in the simple UI (UI-v2): one of the views of AI factory, or Basic, which has no views. The
 * place line's "More" lists what the open place holds, and the simple UI's own commands act on it. It is read
 * from the interface's store at the instant it is asked, never as this file loads, and this file imports
 * nothing of the simple UI's folder (src/ui/lean).
 */

/** The place that is no view of AI factory: the app's plain interface. */
export const BASIC_PLACE = 'basic'

export type Place = AnyView | typeof BASIC_PLACE

/** The place a state of the interface's store is in: the open view while the interface is AI factory, else Basic. */
export function placeOf(ui: Pick<UIState, 'appMode' | 'factoryView'>): Place {
  return ui.appMode === 'factory' ? ui.factoryView : BASIC_PLACE
}

/** The open place, now. */
export function placeNow(): Place {
  return placeOf(useUI.getState())
}

/** What a place is for the keys, one fact a column. */
export interface PlaceFacts {
  /** A drawing is made here, so names lead: Enter and a double press open a name in place. */
  readonly namesLead: boolean
  /** A run is watched here, so the arrow keys move the view, also while a shape is selected. */
  readonly arrowsMoveView: boolean
  /** A run is watched here, so the key that goes round the parts of the window lands, among the bars, on the control that plays the run. */
  readonly roundLandsOnPlay: boolean
}

const DRAWING_MADE: PlaceFacts = { namesLead: true, arrowsMoveView: false, roundLandsOnPlay: false }
const RUN_WATCHED: PlaceFacts = { namesLead: false, arrowsMoveView: true, roundLandsOnPlay: true }

/**
 * One row a place. In Phases a move of a shape counts from the phase shown on, so the arrow keys stay the shape's,
 * and the phases have a play of their own, which the round of the parts does not look for.
 */
const PLACE_FACTS: Readonly<Record<FactoryView | typeof BASIC_PLACE, PlaceFacts>> = {
  build: DRAWING_MADE,
  story: RUN_WATCHED,
  simulate: RUN_WATCHED,
  observe: RUN_WATCHED,
  bottleneck: RUN_WATCHED,
  movie: RUN_WATCHED,
  phases: { namesLead: false, arrowsMoveView: false, roundLandsOnPlay: false },
  [BASIC_PLACE]: DRAWING_MADE,
}

/** What `place` is for the keys. A view that was added while the app ran has no row: a run is watched there. */
export function placeFacts(place: Place): PlaceFacts {
  return Object.hasOwn(PLACE_FACTS, place) ? PLACE_FACTS[place as keyof typeof PLACE_FACTS] : RUN_WATCHED
}

/**
 * Whether names lead in the open place: the simple UI is in use and a drawing is made here. It asks the interface
 * and the place and not the selection: what is printed of Enter and said of it there holds whatever is pressed. A
 * key means one thing in a place: no line and no fault is asked. In the classic UI it is no before the store is read.
 */
export function nameLeadsHere(): boolean {
  return leanInUse() && placeFacts(placeNow()).namesLead
}

/**
 * Whether the arrow keys move the view in the open place: the simple UI is in use and a run is watched here. As
 * `nameLeadsHere`, it asks the interface and the place and not the selection, and in the classic UI it is no
 * before the store is read.
 */
export function arrowsMoveViewHere(): boolean {
  return leanInUse() && placeFacts(placeNow()).arrowsMoveView
}

/**
 * Whether the key that goes round the parts of the window lands on the control that plays the run in the open
 * place: the simple UI is in use and a run is watched here. As `arrowsMoveViewHere`, it asks the interface and
 * the place and not the selection, and in the classic UI it is no before the store is read.
 */
export function roundLandsOnPlayHere(): boolean {
  return leanInUse() && placeFacts(placeNow()).roundLandsOnPlay
}

/**
 * Whether the name leads: where names lead and with one thing selected (one shape and no connector, or one
 * connector and no shape), Enter and a double press open that thing's name in place, where everywhere else they
 * open its options. It is asked at the instant of the key or the press.
 */
export function nameLeads(): boolean {
  if (!nameLeadsHere()) return false
  const { nodeIds, edgeIds } = useUI.getState().selection
  return nodeIds.length + edgeIds.length === 1
}

/** What a typed letter does: it starts the name of a shape to add, it finds a shape of the drawing by its name, it runs its shortcut, or nothing. */
export type LetterDoes = 'name' | 'find' | 'shortcut' | 'nothing'

/** What a letter does in the simple UI with single-key shortcuts on, by a person's choice. */
const BY_CHOICE: Record<TypedLetters, LetterDoes> = { shape: 'name', find: 'find', shortcuts: 'shortcut' }

/**
 * What a typed letter does, in every place, by the switch of single-key shortcuts, the interface in use and a
 * person's choice (src/store/typedLetters.ts). With the switch off it does nothing, and in the classic UI it runs
 * its shortcut, whatever the choice: both are answered before the choice is asked. In the simple UI it does what
 * the choice gives the letters to: the name of a shape to add, the finding of a shape, or the shortcuts. No place
 * and no drawing is asked, so the interface's store is not read.
 */
function letterDoes(singleKeys: boolean): LetterDoes {
  if (!singleKeys) return 'nothing'
  if (!leanInUse()) return 'shortcut'
  return BY_CHOICE[typedLetters()]
}

/**
 * What a typed letter does in the open place, now. Whoever acts on a typed letter or prints one asks here, and
 * hands whether single-key shortcuts are on: that switch is the list of commands' own, and this file imports
 * nothing of the commands.
 */
export function letterDoesHere(singleKeys: boolean): LetterDoes {
  return letterDoes(singleKeys)
}

/*
 * ESCAPE'S DOOR. In the simple UI Escape says what it let go, and where the drawing has nothing left to let go
 * it closes the panel under the drawing, then the page at the right. Both are the folder's to do: the command
 * (src/commands/defs/tools.ts) asks here, the stage tells here of the tool that its own key handler puts down
 * (src/scene/interaction/controller.ts), and the folder lays its half as it starts (src/ui/lean/letsGo.ts).
 * With no door laid, in the classic UI and until the folder has come, nothing is closed and nothing is said.
 */

/** What the simple UI closed at a press of Escape: the panel under the drawing, or the page at the right. */
export type ClosedByEsc = 'panel' | 'page'

/**
 * What one press of Escape let go, one word a rung, in the command's own order: the shape that was held for the
 * armed one to join, the drag in progress, the tool, adding to the selection, the way out of a diagram, the
 * selection, "show only", the layers an agent set aside, the pinned cut; and last what the simple UI closed.
 */
export type LetGo = 'held' | 'gesture' | 'tool' | 'adding' | 'out' | 'selection' | 'shown' | 'aside' | 'cut' | ClosedByEsc

/** The folder's half of Escape. */
export interface EscDoor {
  /** The drawing has nothing left to let go: closes the one thing of the simple UI's that Escape lets go next, and answers what that was; null where nothing stood. */
  closeNext: () => ClosedByEsc | null
  /** Told what a press let go, with the document as it stood before the press: a way out names the diagram it left by it. */
  letGo: (what: LetGo, before: ArchDocument) => void
}

let escDoor: EscDoor | null = null

/** The folder lays its half as it starts. Null: no door, as where the folder never came. */
export function layEscDoor(door: EscDoor | null): void {
  escDoor = door
}

/** Asked by Escape once the drawing has nothing left to let go: what the simple UI closed; null where no door is laid or nothing stood. */
export function escCloses(): ClosedByEsc | null {
  return escDoor?.closeNext() ?? null
}

/** Hands the folder what a press of Escape let go. */
export function escLetGo(what: LetGo, before: ArchDocument): void {
  escDoor?.letGo(what, before)
}

/*
 * THE SIMPLE UI'S WORDS, OUTSIDE ITS TWO LINES. A sentence of the classic UI that names a part the simple UI
 * does not show is said in the simple UI's words by the table of rewordings, which the folder alone reads
 * (src/factory/words/reworded.ts, src/ui/lean/simpleWords.ts): what the place line and the foot line say passes
 * through it there. A few sentences are read elsewhere while the simple UI is in use: a command's second line
 * in the list of commands, and what a part draws itself (Story's note of the chat, the tip of the chip of a
 * drawing that is not meant to run, the Settings dialog's sentence, the tip of Simulate's line of what was
 * expected). Each of those readers asks here. With no rewording laid, in the classic UI and until the folder
 * has come, the sentence is answered as it is written: the classic UI reads every letter it read.
 */

let rewording: ((sentence: string) => string) | null = null

/** The folder lays its reading of the table as it starts. Null: none, as where the folder never came. */
export function layRewording(says: ((sentence: string) => string) | null): void {
  rewording = says
}

/** A sentence as the interface in use says it: the simple UI's words for it, or the sentence as it is written. A second line that is not there stays away. */
export function saidInUse(sentence: string): string
export function saidInUse(sentence: string | undefined): string | undefined
export function saidInUse(sentence: string | undefined): string | undefined {
  return sentence !== undefined && rewording !== null && leanInUse() ? rewording(sentence) : sentence
}

/*
 * WHAT THE SIMPLE UI KEEPS FOR A PLACE: one thing for each place under one key of the simple UI's own, as one
 * JSON object by place, in this browser. It is read when it is first asked for and never as a file loads, and
 * while the classic UI is in use nothing is read and nothing written: a page in the classic UI, and a lesson's,
 * never meets the simple UI's keys. Who draws by it is told when it changes.
 */

/** One thing kept for each place. */
export interface KeptByPlace<T> {
  /** What `place` keeps; undefined where it keeps nothing. */
  at: (place: Place) => T | undefined
  /** `place` keeps `value` from now on; undefined: it keeps nothing more. */
  keep: (place: Place, value: T | undefined) => void
  /** No place keeps anything more. */
  forget: () => void
  /** Tells `reader` whenever what is kept changes; returns what ends the telling. */
  onChange: (reader: () => void) => () => void
}

/** What is kept by place under `key`. `read` makes one place's thing of what the browser had for it, and answers undefined for what is none. */
export function keptByPlace<T>(key: string, read: (saved: unknown) => T | undefined): KeptByPlace<T> {
  let kept: Map<Place, T> | null = null
  const readers = new Set<() => void>()
  function all(): Map<Place, T> {
    if (kept) return kept
    kept = new Map()
    for (const [place, saved] of Object.entries(savedFields(key) ?? {})) {
      const value = read(saved)
      // Any name may be a place's: a view that was added while the app ran keeps under its own.
      if (value !== undefined) kept.set(place as Place, value)
    }
    return kept
  }
  function changed(): void {
    saveJson(key, Object.fromEntries(all()))
    for (const reader of [...readers]) reader()
  }
  return {
    at: (place) => (leanInUse() ? all().get(place) : undefined),
    keep: (place, value) => {
      if (!leanInUse()) return
      if (value === undefined) all().delete(place)
      else all().set(place, value)
      changed()
    },
    forget: () => {
      if (!leanInUse() || all().size === 0) return
      all().clear()
      changed()
    },
    onChange: (reader) => {
      readers.add(reader)
      return () => readers.delete(reader)
    },
  }
}

/*
 * THE CLASSIC BARS, BY PLACE. In the simple UI the rail of tools and shapes leaves the window's left
 * (./leanStands.ts), the zoom bar and the legend leave the drawing (src/ui/modes/parts.ts) and the tool line
 * holds words of what is pressed (./leanStands.ts). "Classic bars here" puts the three back and takes those
 * words off the line, in one place alone, and this browser keeps that place's choice.
 */
const bars = keptByPlace(browserKey('lean.bars'), (saved) => (saved === true ? true : undefined))

/** Whether `place` has its classic bars. */
export function classicBarsHere(place: Place = placeNow()): boolean {
  return bars.at(place) === true
}

/** Puts the classic bars of `place` on, or off. */
export function setClassicBars(place: Place, on: boolean): void {
  bars.keep(place, on ? true : undefined)
}

/** No place has classic bars any more. */
export function forgetClassicBars(): void {
  bars.forget()
}

/** `classicBarsHere` of the open place for a component: drawn again when the place changes, or its bars. */
export function useClassicBarsHere(): boolean {
  const place = useUI(placeOf)
  return useSyncExternalStore(bars.onChange, () => classicBarsHere(place))
}
