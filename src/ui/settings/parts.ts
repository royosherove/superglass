import { areDefaults } from '../../pointer/gestures'
import { DEFAULT_SCROLL } from '../../pointer/scroll'
import { isDefaultChoice } from '../../startEnd/flag/choice'
import { AGENT_STYLE_PART } from './AgentStylePart'
import { AGENT_VOICE_PART } from './AgentVoicePart'
import { CARD_STAY_PART } from './CardStayPart'
import { CONNECTIONS_PART } from './ConnectionsPart'
import { DRAWING_LOOK_PART } from './DrawingLookPart'
import { gesturesInUse, onGesturesChange, resetGestures } from './choices'
import { LAYER_NAMES_PART } from './LayerNamesPart'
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
import { isDefaultWalls } from './zoneWallChoice'
import { onZoneWallsChange, resetZoneWalls, zoneWalls } from './zoneWallChoices'
import { ZONE_WALLS_PART, ZONE_WALLS_TITLE, ZoneWallPart, ZoneWallsShown } from './ZoneWallPart'

/**
 * The parts of the dialog "Settings", in the order they stand in it. A new part is one file, its rows, and one
 * row here: its heading, and how the dialog's foot asks it and resets it.
 */
export const SETTINGS_PARTS: readonly SettingsPart[] = [
  {
    id: 'pointer',
    title: 'Mouse and track pad',
    Body: PointerPart,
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
    atDefaults: () => isDefaultChoice(flagChoice()),
    reset: resetFlagChoice,
    onChange: onFlagChoiceChange,
  },
  LAYER_NAMES_PART,
  SHEET_FIT_PART,
  LOOP_ARCH_PART,
  CARD_STAY_PART,
  TEXT_SIZE_PART,
  LINE_TEXT_SIZE_PART,
  SHAPE_TEXT_SIZE_PART,
  DRAWING_LOOK_PART,
  CONNECTIONS_PART,
  AGENT_VOICE_PART,
  AGENT_STYLE_PART,
]

/** Whether nothing in Settings differs from its defaults. */
export function allAtDefaults(): boolean {
  return SETTINGS_PARTS.every((part) => part.atDefaults())
}

/** Brings every part's defaults back. */
export function resetAll(): void {
  for (const part of SETTINGS_PARTS) part.reset()
}

/** The parts of the list that these ids name: those that stand together on one tab (./tabs.ts). */
function partsNamed(ids: readonly string[]): SettingsPart[] {
  return SETTINGS_PARTS.filter((part) => ids.includes(part.id))
}

/** Whether none of these parts differs from its defaults, whatever another part holds. */
export function partsAtDefaults(ids: readonly string[]): boolean {
  return partsNamed(ids).every((part) => part.atDefaults())
}

/** Brings the defaults of these parts back, and of no other part. */
export function resetParts(ids: readonly string[]): void {
  for (const part of partsNamed(ids)) part.reset()
}

/** Tells a reader whenever a choice of one of these parts changes; the answer ends the telling. */
export function onPartsChange(ids: readonly string[], reader: () => void): () => void {
  const ends = partsNamed(ids).map((part) => part.onChange(reader))
  return () => ends.forEach((end) => end())
}
