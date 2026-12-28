import { CUBIC } from '../../freehand/line'
import { FREEHAND_NAME_LINES, FREEHAND_NAMES, freehandNames, nameByHand } from '../../freehand/on'
import type { FreehandPlan, NameText } from '../../freehand/on'
import { nameSeed, penWidth, penWords } from '../../freehand/penWords'
import type { ArchDocument } from '../../model/types'
import { bundledAdvance, UNITS_PER_EM } from '../../scene/nodes/fontMetrics'
import { fontVariant } from '../../scene/nodes/textFit'
import { baselineOf } from '../text'
import type { TextMeasurer } from '../text'
import { cubicsPath } from './freehand'
import type { PathCommand } from './path'
import type { FlatLabel } from './types'

/*
 * The names that a saved drawing writes by the pen: the name of a shape and the label of a connector, where the
 * one place says so (src/freehand/on.ts). The flat drawing asks here whether a name is the pen's and measures
 * such a name by the advances that the pen stands its signs in; its label then says the seed text of the name
 * and holds no stroke. A writer asks here for the strokes of such a label, as the commands of one path.
 */

/** What a flat drawing knows of the names of its drawing: the plan of its lines and what its names weigh by the pen. */
export interface PenNames {
  plan: FreehandPlan
  weight: number
}

/** The names of a drawing for its flat drawing, weighed once; null for a drawing without a plan, whose names all keep the usual letters. */
export function penNamesOf(plan: FreehandPlan | null, doc: Pick<ArchDocument, 'nodes' | 'edges'>): PenNames | null {
  return plan && { plan, weight: freehandNames(doc) }
}

/**
 * The seed text of a name where the pen writes it, by the id of its shape or of its connector: the same text in
 * every file, so the name has the same strokes in each. Undefined where the name keeps the usual letters.
 */
export function penSeedOf(names: PenNames | null, id: string, text: NameText): string | undefined {
  return names && nameByHand(names.plan, names.weight, text) ? nameSeed(id) : undefined
}

/** The width of one line of a pen name: the sum of the advances that the pen stands its signs in. No canvas is asked. */
export const measurePenName: TextMeasurer = (text, fontSize, bold, italic) => {
  const cut = fontVariant(bold, italic)
  let units = 0
  for (let at = 0; at < text.length; at++) units += bundledAdvance(text.charCodeAt(at), cut) ?? 0
  return units * (fontSize / UNITS_PER_EM)
}

/** A name as it was fitted, who measured it, and its seed text where the pen writes it. */
export interface FittedName<Fit> {
  fitted: Fit
  measure: TextMeasurer
  penSeed?: string
}

/**
 * The fit of the name of a shape. A name that the pen writes at the size that its style says is fitted by the
 * measure of the pen, and asked for again as it was fitted: one that the fit made too small for the pen, or broke
 * into more lines than the pen lays, is fitted anew by `usual`, as every name in the usual letters is.
 */
export function fitName<Fit extends { fontSize: number; lines: readonly string[] }>(
  names: PenNames | null,
  id: string,
  text: NameText,
  usual: TextMeasurer,
  fit: (measure: TextMeasurer) => Fit,
): FittedName<Fit> {
  if (penSeedOf(names, id, text) !== undefined) {
    const fitted = fit(measurePenName)
    const penSeed = fitted.lines.length > FREEHAND_NAME_LINES ? undefined : penSeedOf(names, id, { ...text, size: fitted.fontSize })
    if (penSeed !== undefined) return { fitted, measure: measurePenName, penSeed }
  }
  return { fitted: fit(usual), measure: usual }
}

/** How many cubics the pen names of one written file may still hold: together no more than the names of a drawing may weigh. */
export interface PenRoom {
  left: number
}

/** The room of the pen names of a file that is about to be written. */
export function penRoom(): PenRoom {
  return { left: FREEHAND_NAMES }
}

/** A pen name as a writer lays it: all its lines as one path, and the width of the pen that strokes it. */
export interface PenNamePath {
  path: PathCommand[]
  width: number
}

/**
 * The strokes of a label that says the pen, as one path: each of `lines` where its text would stand from `top`,
 * its left end by the width that the pen answers (centred on the place of a centred label), its base line where
 * a text has it. The pen counts up from the base line and a file counts down.
 *
 * Null where the label is written in the usual letters, whole: it does not say the pen, it has no place, the pen
 * does not lay it or lays no stroke, or its cubics do not fit the room that the file has left; from that name on
 * the file has no room, so no later name of it is the pen's.
 */
export function penNamePath(label: Pick<FlatLabel, 'penSeed' | 'x' | 'align' | 'fontSize' | 'lineHeight' | 'bold' | 'italic'>, lines: readonly string[], top: number, room: PenRoom): PenNamePath | null {
  if (label.penSeed === undefined || room.left <= 0 || !Number.isFinite(label.x) || !Number.isFinite(top)) return null
  const laid = penWords(lines, label.fontSize, fontVariant(label.bold, label.italic), label.penSeed, bundledAdvance)
  if (!laid) return null
  const cubics = laid.reduce((sum, line) => sum + line.cubics.length / CUBIC, 0)
  if (cubics === 0) return null
  if (cubics > room.left) {
    room.left = 0
    return null
  }
  room.left -= cubics
  const path: PathCommand[] = []
  laid.forEach((line, at) => {
    const left = label.align === 'middle' ? label.x - line.width / 2 : label.x
    const base = baselineOf(at, top, label.fontSize, label.lineHeight)
    for (const command of cubicsPath(line.cubics.map((value, index) => (index % 2 === 0 ? left + value : base - value)))) path.push(command)
  })
  return { path, width: penWidth(label.fontSize, label.bold) }
}
