import { browserKey, savedFields, writeItem } from '../../store/browserMemory'
import { snapToStep } from '../../ui/kit/numeric'
import type { CaptureFraming } from '../capture'
import { EXPORT_WHAT, exportsAs, isExportFormat, isExportWhat } from '../index'
import type { ExportWhat } from '../index'
import { TAKE_KINDS, TAKE_SIZES } from '../recording'
import type { VideoFormat } from '../video'
import {
  CAMERA_TURNS,
  DEFAULT_SETTINGS,
  DURATION_STEP,
  GIF_RATES,
  GIF_SIZES,
  MAX_CUSTOM_SIDE,
  MAX_DURATION,
  MAX_QUALITY,
  MIN_CUSTOM_SIDE,
  MIN_DURATION,
  MIN_QUALITY,
  PAGE_SIZES,
  PICTURE_SCALES,
  PICTURE_SHAPES,
  QUALITY_STEP,
  RECORD_SPEEDS,
  VIDEO_RATES,
  VIDEO_SIZES,
} from './settings'
import type { BackgroundChoice, ExportSettings, RecordChoice, RunSettings } from './settings'

/**
 * The choices of the export dialog as this browser keeps them: one object under one key. They are read whenever
 * the dialog opens, so a choice made in another tab since is there, and written when a choice differs from what
 * the browser holds. They are the person's own: no drawing, no file and no address carries them.
 *
 * What the browser kept may be anyone's text (another page at the same address, another copy of the app, a hand
 * in the browser's tools), so each field is taken only where the dialog itself could have laid it, and is its
 * default otherwise, by itself.
 *
 * This file and settings.ts import each other: neither reads the other as it loads.
 */

const KEY = browserKey('export')

/** The settings that are kept. The ticks and a range of steps are not: every dialog begins with its own. */
export const KEPT_FIELDS = ['what', 'format', 'lastFormat', 'background', 'backgroundColor', 'picture', 'drawing', 'pages', 'video', 'model', 'run', 'recording'] as const

export type KeptChoices = Pick<ExportSettings, (typeof KEPT_FIELDS)[number]>

/** Whether a kept value is one the dialog could have laid in a field. */
type Takes<T> = (value: unknown) => value is T

// The choices that settings.ts says as types alone.
const BACKGROUNDS: readonly BackgroundChoice[] = ['shown', 'transparent', 'white', 'custom']
const FRAMINGS: readonly CaptureFraming[] = ['view', 'fit']
const RECORDS: readonly RecordChoice[] = ['auto', 'steps', 'time', 'still']
const STRETCHES: ReadonlyArray<RunSettings['stretch']> = ['whole', 'playhead']

const oneOf =
  <T>(list: readonly T[]): Takes<T> =>
  (value): value is T =>
    list.includes(value as T)

/** A number that a slider or a number field of these bounds and this step lays: the kit snaps it to itself. */
const within =
  (least: number, most: number, step: number): Takes<number> =>
  (value): value is number =>
    typeof value === 'number' && snapToStep(value, least, most, step) === value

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
export function keptChoices(kept: object | null): KeptChoices {
  const { what, format, background, backgroundColor, picture, drawing, pages, video, model, run, recording } = DEFAULT_SETTINGS
  const fields = fieldsOf(kept)
  const side = within(MIN_CUSTOM_SIDE, MAX_CUSTOM_SIDE, 1)
  return {
    ...group({ what, format, background, backgroundColor }, fields, { what: isExportWhat, format: isExportFormat, background: oneOf(BACKGROUNDS), backgroundColor: isColour }),
    lastFormat: lastFormats(own(fields, 'lastFormat')),
    picture: group(picture, own(fields, 'picture'), {
      shape: oneOf(PICTURE_SHAPES.map((shape) => shape.id)),
      scale: oneOf<number>(PICTURE_SCALES),
      width: side,
      height: side,
      quality: within(MIN_QUALITY, MAX_QUALITY, QUALITY_STEP),
      framing: oneOf(FRAMINGS),
    }),
    drawing: group(drawing, own(fields, 'drawing'), { embedFont: isSwitch }),
    pages: group(pages, own(fields, 'pages'), { includeView: isSwitchOrUnset, perLayer: isSwitch, includeSubDiagrams: isSwitch, pageSize: oneOf(PAGE_SIZES.map((size) => size.id)) }),
    video: group(video, own(fields, 'video'), {
      size: oneOf(VIDEO_SIZES.map((size) => size.id)),
      gifSize: oneOf(GIF_SIZES.map((size) => size.id)),
      duration: within(MIN_DURATION, MAX_DURATION, DURATION_STEP),
      fps: oneOf<number>(VIDEO_RATES),
      gifFps: oneOf<number>(GIF_RATES),
      turn: oneOf<number | null>([null, ...CAMERA_TURNS.map((turn) => turn.degrees)]),
      flow: isSwitchOrUnset,
      spread: isSwitch,
      dive: isSwitch,
    }),
    model: group(model, own(fields, 'model'), { sheets: isSwitchOrUnset, labels: isSwitch, base: isSwitch }),
    run: group(run, own(fields, 'run'), { hidden: isSwitch, record: oneOf(RECORDS), stretch: oneOf(STRETCHES), speed: oneOf<number>(RECORD_SPEEDS), clipName: isSwitchOrUnset, pictureName: isSwitchOrUnset }),
    recording: group(recording, own(fields, 'recording'), { kind: oneOf<VideoFormat>(TAKE_KINDS), size: oneOf(TAKE_SIZES), hover: isSwitch, pointer: isSwitch, canvasTools: isSwitch, labels: isSwitch }),
  }
}

/** The kept choices of some settings as text: what is written, and what tells one state of them from another. */
const textOf = (settings: ExportSettings): string => JSON.stringify(keptChoices(settings))

/**
 * The kept choices as the dialog last opened with them in this page, or as the browser last took them from it;
 * null until the dialog first opens. While the choices of the page are this text, the page has chosen nothing
 * that the browser does not hold.
 */
let held: string | null = null

/**
 * What the dialog opens with: what `open` lays, over what the browser holds at this moment. Where this page chose
 * something that the browser did not take, its own choices stand and the browser is not read. What an opening
 * itself lays is no choice: it is written with the next one.
 */
export function atOpening(settings: ExportSettings, open: (from: ExportSettings) => Partial<ExportSettings>): Partial<ExportSettings> {
  if (held !== null && textOf(settings) !== held) return open(settings)
  const fields = savedFields(KEY)
  const kept = fields && keptChoices(fields)
  const opened = { ...kept, ...open({ ...settings, ...kept }) }
  held = textOf({ ...settings, ...opened })
  return opened
}

/** Keeps the choices where they differ from what the browser holds. Until the dialog first opened nothing is written: what the browser keeps is still to be read. */
export function keepChoices(now: ExportSettings): void {
  if (held === null) return
  const text = textOf(now)
  if (text !== held && writeItem(KEY, text) === 'ok') held = text
}
