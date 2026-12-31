import { areDefaults } from '../../pointer/gestures'
import { DEFAULT_SCROLL } from '../../pointer/scroll'
import { SCROLL_ON_LINE } from '../../pointer/scrollWords'
import { dragOnLine } from '../../pointer/words'
import { isDefaultChoice } from '../../startEnd/flag/choice'
import { leanInUse } from '../../store/shellChoice'
import { AGENT_STYLE_PART } from './AgentStylePart'
import { AGENT_VOICE_PART } from './AgentVoicePart'
import { CARD_STAY_PART } from './CardStayPart'
import { CONNECTIONS_PART } from './ConnectionsPart'
import { DRAWING_LOOK_PART } from './DrawingLookPart'
import { gesturesInUse, onGesturesChange, resetGestures } from './choices'
import { HEARS_PART } from './HearsPart'
import { LAYER_NAMES_PART } from './LayerNamesPart'
import { LAYER_TEXT_SIZE_PART } from './LayerTextSizePart'
import { LINE_TEXT_SIZE_PART } from './LineTextSizePart'
import { LOOP_ARCH_PART } from './LoopArchPart'
import type { SettingsPart } from './part'
import { MARKER_PART } from './MarkerPart'
import { PointerPart } from './PointerPart'
import { SHAPE_TEXT_SIZE_PART } from './ShapeTextSizePart'
import { SHEET_FIT_PART } from './SheetFitPart'
import { onScrollChange, resetScroll, scrollInUse } from './scrollChoices'
import { flagChoice, onFlagChoiceChange, resetFlagChoice } from './startEndChoices'
import { START_END_TITLE, StartEndPart, StartEndShown } from './StartEndPart'
import { TEXT_SIZE_PART } from './TextSizePart'
import { TYPED_LETTERS_PART } from './TypedLettersPart'
import { isDefaultWalls } from './zoneWallChoice'
import { onZoneWallsChange, resetZoneWalls, zoneWalls } from './zoneWallChoices'
import { ZONE_WALLS_PART, ZONE_WALLS_TITLE, ZoneWallPart, ZoneWallsShown } from './ZoneWallPart'

/** The id of the part "Mouse and track pad": what a door that leads to the mouse asks Settings to open at. */
export const POINTER_PART = 'pointer'

/**
 * The parts of the dialog "Settings". The order of this list is drawn nowhere: the tabs give it (./tabs.ts). A new
 * part is one file, its rows, its id on a tab, and one row here: its heading, how the dialog's foot asks it and
 * resets it, how a person sees or hears what it does while they choose (`preview`), and the one interface it
 * stands in where it does not stand in both.
 */
export const SETTINGS_PARTS: readonly SettingsPart[] = [
  {
    id: POINTER_PART,
    title: 'Mouse and track pad',
    // Set once and then left: the gestures, their picture and the scrolling stand behind the heading, and the tab shows whole without them.
    folds: true,
    Body: PointerPart,
  preview: 'picture',
    // The three rows of gestures are one arrangement, said as what a plain drag does; then the scrolling.
    closedSays: () => [
      { words: dragOnLine(gesturesInUse()), usual: areDefaults(gesturesInUse()) },
      { words: SCROLL_ON_LINE[scrollInUse()], usual: scrollInUse() === DEFAULT_SCROLL },
    ],
    atDefaults: () => areDefaults(gesturesInUse()) && scrollInUse() === DEFAULT_SCROLL,
    reset: () => {
      resetGestures()
      resetScroll()
    },
    onChange: (reader) => {
      const stops = [onGesturesChange(reader), onScrollChange(reader)]
      return () => stops.forEach((stop) => stop())
    },
  },
  MARKER_PART,
  {
    id: ZONE_WALLS_PART,
    title: ZONE_WALLS_TITLE,
    Beside: ZoneWallsShown,
    folds: true,
    Body: ZoneWallPart,
  preview: 'picture',
    atDefaults: () => isDefaultWalls(zoneWalls()),
    reset: resetZoneWalls,
    onChange: onZoneWallsChange,
  },
  {
    id: 'startEnd',
    title: START_END_TITLE,
    Beside: StartEndShown,
    folds: true,
    Body: StartEndPart,
  preview: 'picture',
    atDefaults: () => isDefaultChoice(flagChoice()),
    reset: resetFlagChoice,
    onChange: onFlagChoiceChange,
  },
  LAYER_NAMES_PART,
  SHEET_FIT_PART,
  LOOP_ARCH_PART,
  CARD_STAY_PART,
  TYPED_LETTERS_PART,
  TEXT_SIZE_PART,
  LINE_TEXT_SIZE_PART,
  SHAPE_TEXT_SIZE_PART,
  LAYER_TEXT_SIZE_PART,
  DRAWING_LOOK_PART,
  CONNECTIONS_PART,
  HEARS_PART,
  AGENT_VOICE_PART,
  AGENT_STYLE_PART,
]

/**
 * The parts of the list that are there in the interface in use, in the order of the list: every part but one
 * that stands in the other interface only (`onlyIn`). Asked anew at each call: the interface may change.
 */
export function partsThere(): SettingsPart[] {
  const inUse = leanInUse() ? 'lean' : 'full'
  return SETTINGS_PARTS.filter(({ onlyIn = inUse }) => onlyIn === inUse)
}

/** Whether nothing in Settings differs from its defaults. */
export function allAtDefaults(): boolean {
  return partsThere().every((part) => part.atDefaults())
}

/** Brings every part's defaults back. */
export function resetAll(): void {
  for (const part of partsThere()) part.reset()
}

/** The parts that these ids name, of those that are there: those that stand together on one tab (./tabs.ts). */
function partsNamed(ids: readonly string[]): SettingsPart[] {
  return partsThere().filter((part) => ids.includes(part.id))
}

/** Whether none of these parts differs from its defaults, whatever another part holds. */
export function partsAtDefaults(ids: readonly string[]): boolean {
  return partsNamed(ids).every((part) => part.atDefaults())
}

/** Whether one of these parts says a value that the app does not open with (`closedSays`). */
export function partsSayUnusual(ids: readonly string[]): boolean {
  return partsNamed(ids).some((part) => part.closedSays?.().some(({ usual }) => !usual))
}

/** Brings the defaults of these parts back, and of no other part. */
export function resetParts(ids: readonly string[]): void {
  for (const part of partsNamed(ids)) part.reset()
}

/**
 * Has every part that is there keep what a person typed into it; the answer is whether all of it is kept, and
 * null where no part holds anything unkept.
 */
export function partsKeepTyped(): Promise<boolean> | null {
  const keeps = partsThere().flatMap((part) => part.keepsAtClosing?.() ?? [])
  return keeps.length > 0 ? Promise.all(keeps).then((kept) => kept.every(Boolean)) : null
}

/** Tells a reader whenever a choice of one of these parts changes; the answer ends the telling. */
export function onPartsChange(ids: readonly string[], reader: () => void): () => void {
  const ends = partsNamed(ids).map((part) => part.onChange(reader))
  return () => ends.forEach((end) => end())
}
