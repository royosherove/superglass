import { browserKey, savedFields, saveJson } from '../../store/browserMemory'
import type { CaptureFraming } from '../capture'
import { EXPORT_WHAT, exportsAs, isExportFormat, isExportWhat } from '../index'
import type { ExportWhat } from '../index'
import {
  CAMERA_TURNS,
  DEFAULT_SETTINGS,
  GIF_RATES,
  GIF_SIZES,
  MAX_CUSTOM_SIDE,
  MAX_DURATION,
  MIN_CUSTOM_SIDE,
  MIN_DURATION,
  PAGE_SIZES,
  PICTURE_SCALES,
  PICTURE_SHAPES,
  RECORD_SPEEDS,
  VIDEO_RATES,
  VIDEO_SIZES,
} from './settings'
import type { BackgroundChoice, ExportSettings, RecordChoice, RunSettings } from './settings'

/**
 * The choices of the export dialog as this browser keeps them: one object under one key. They are taken once in
 * the life of a page, when the dialog first opens in it, and written whenever one of them changes after that.
 * They are the person's own: no drawing, no file and no address carries them.
 *
 * What the browser kept may be anyone's text (another page at the same address, another copy of the app, a hand
 * in the browser's tools), so each field is taken only where the dialog itself could have laid it, and is its
 * default otherwise, by itself.
 *
 * This file and settings.ts import each other: neither reads the other as it loads.
 */

const KEY = browserKey('export')

/** The settings that are kept. The ticks and a range of steps are not: every dialog begins with its own. */
export const KEPT_FIELDS = ['what', 'format', 'lastFormat', 'background', 'backgroundColor', 'picture', 'drawing', 'pages', 'video', 'model', 'run'] as const

export type KeptChoices = Pick<ExportSettings, (typeof KEPT_FIELDS)[number]>

/** Whether a kept value is one the dialog could have laid in a field. */
type Takes<T> = (value: unknown) => value is T

// The choices that settings.ts says as types alone, and the bounds of the quality's slider.
const BACKGROUNDS: readonly BackgroundChoice[] = ['shown', 'transparent', 'white', 'custom']
const FRAMINGS: readonly CaptureFraming[] = ['view', 'fit']
const RECORDS: readonly RecordChoice[] = ['auto', 'steps', 'time', 'still']
const STRETCHES: ReadonlyArray<RunSettings['stretch']> = ['whole', 'playhead']
const QUALITY = { least: 0.5, most: 1 }

const oneOf =
  <T>(list: readonly T[]): Takes<T> =>
  (value): value is T =>
    list.includes(value as T)

const within =
  (least: number, most: number, whole = false): Takes<number> =>
  (value): value is number =>
    typeof value === 'number' && value >= least && value <= most && (!whole || Number.isInteger(value))

const isSwitch = oneOf([true, false])
const isSwitchOrUnset = oneOf([true, false, null])
/** A colour is handed to the writers of the files as it is: # and six hex digits, nothing else. */
const isColour: Takes<string> = (value): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

function fieldsOf(kept: unknown): Record<string, unknown> {
  return typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {}
}

/** A field as it was kept: a name of the prototype chain is no field. */
function own(kept: Record<string, unknown>, name: string): unknown {
  return Object.hasOwn(kept, name) ? kept[name] : undefined
}

/** One group of choices: each as it was kept where its rule takes it, else its default. */
function group<T extends object>(defaults: T, kept: unknown, takes: { [K in keyof T]: Takes<T[K]> }): T {
  const fields = fieldsOf(kept)
  const choices = { ...defaults }
  for (const name of Object.keys(takes) as Array<keyof T & string>) {
    const value = own(fields, name)
    if (takes[name](value)) choices[name] = value
  }
  return choices
}

/** The format last chosen for each entry that has it. */
function lastFormats(kept: unknown): KeptChoices['lastFormat'] {
  const fields = fieldsOf(kept)
  const last: KeptChoices['lastFormat'] = {}
  for (const what of Object.keys(EXPORT_WHAT) as ExportWhat[]) {
    const format = own(fields, what)
    if (isExportFormat(format) && exportsAs(what, format)) last[what] = format
  }
  return last
}

/** The choices that were kept, read field by field: the ONE reader of what the browser kept. Nothing kept: the defaults. */
export function keptChoices(kept: Record<string, unknown> | null): KeptChoices {
  const { what, format, background, backgroundColor, picture, drawing, pages, video, model, run } = DEFAULT_SETTINGS
  const fields = fieldsOf(kept)
  const side = within(MIN_CUSTOM_SIDE, MAX_CUSTOM_SIDE, true)
  return {
    ...group({ what, format, background, backgroundColor }, fields, { what: isExportWhat, format: isExportFormat, background: oneOf(BACKGROUNDS), backgroundColor: isColour }),
    lastFormat: lastFormats(own(fields, 'lastFormat')),
    picture: group(picture, own(fields, 'picture'), {
      shape: oneOf(PICTURE_SHAPES.map((shape) => shape.id)),
      scale: oneOf<number>(PICTURE_SCALES),
      width: side,
      height: side,
      quality: within(QUALITY.least, QUALITY.most),
      framing: oneOf(FRAMINGS),
    }),
    drawing: group(drawing, own(fields, 'drawing'), { embedFont: isSwitch }),
    pages: group(pages, own(fields, 'pages'), { includeView: isSwitchOrUnset, perLayer: isSwitch, includeSubDiagrams: isSwitch, pageSize: oneOf(PAGE_SIZES.map((size) => size.id)) }),
    video: group(video, own(fields, 'video'), {
      size: oneOf(VIDEO_SIZES.map((size) => size.id)),
      gifSize: oneOf(GIF_SIZES.map((size) => size.id)),
      duration: within(MIN_DURATION, MAX_DURATION),
      fps: oneOf<number>(VIDEO_RATES),
      gifFps: oneOf<number>(GIF_RATES),
      turn: oneOf<number | null>([null, ...CAMERA_TURNS.map((turn) => turn.degrees)]),
      flow: isSwitchOrUnset,
      spread: isSwitch,
      dive: isSwitch,
    }),
    model: group(model, own(fields, 'model'), { sheets: isSwitchOrUnset, labels: isSwitch, base: isSwitch }),
    run: group(run, own(fields, 'run'), { hidden: isSwitch, record: oneOf(RECORDS), stretch: oneOf(STRETCHES), speed: oneOf<number>(RECORD_SPEEDS), clipName: isSwitchOrUnset, pictureName: isSwitchOrUnset }),
  }
}

let taken = false

/** What this browser kept, the first time a page asks: null where it kept nothing, and at every later asking. */
export function keptAtFirstOpening(): KeptChoices | null {
  if (taken) return null
  taken = true
  const kept = savedFields(KEY)
  return kept && keptChoices(kept)
}

/** Keeps the choices when one of them has changed. Until the dialog first opened nothing is written: what the browser keeps is still to be taken. */
export function keepChoices(now: ExportSettings, before: ExportSettings): void {
  if (!taken || KEPT_FIELDS.every((field) => now[field] === before[field])) return
  saveJson(KEY, Object.fromEntries(KEPT_FIELDS.map((field) => [field, now[field]])))
}
