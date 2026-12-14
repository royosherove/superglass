import { keepFolder } from '../model/factoryFolder'
import { drawFactory } from '../openFactory/draw'
import type { FactoryDrawing } from '../openFactory/draw'
import { isKeptPath } from '../openFactory/keptPath'
import { FACTORY_DRAWING_LIMITS } from '../openFactory/limits'
import type { FactoryDrawingLimits } from '../openFactory/limits'
import type { Factory } from '../openFactory/model'
import { createFromOps } from './ops'
import type { ApplyResult } from './ops'

/** A factory folder that would be drawn with more shapes or more lines than a drawing of one may have: nothing of it is drawn. */
export interface TooLargeToDraw {
  tooLarge: true
  shapes: number
  lines: number
}

/**
 * The one way from a factory folder (Open Factory Spec) that was read to a drawing: the operations that make
 * it, for whoever makes a diagram from operations, with what stays in the folder. A folder past the bounds is
 * not drawn in part: it is refused whole, with its counts.
 */
export function factoryDrawing(factory: Factory, limits: FactoryDrawingLimits = FACTORY_DRAWING_LIMITS): FactoryDrawing | TooLargeToDraw {
  const drawing = drawFactory(factory, limits)
  if (drawing.shapes > limits.shapes || drawing.lines > limits.lines) return { tooLarge: true, shapes: drawing.shapes, lines: drawing.lines }
  return drawing
}

/** The files of a factory that a drawing cannot keep under their paths (`isKeptPath`), by path: a name with a backslash, a colon or a mark that is not seen. */
export const notKept = (factory: Factory): string[] => factory.files.filter((file) => !isKeptPath(file.path)).map((file) => file.path)

/**
 * The drawing of a factory folder: made from its operations, and keeping every file that was read and that a
 * drawing can keep (`notKept` names the others), byte for byte and in the reader's order. THE ONE WAY a drawing
 * comes to keep a folder: every door is handed this whole drawing, with what the operations answered.
 */
export function drawnKeepingItsFolder(name: string | undefined, drawing: FactoryDrawing, factory: Factory): ApplyResult {
  const made = createFromOps(name, drawing.ops)
  return { ...made, doc: { ...made.doc, factoryFolder: keepFolder(factory.files.filter((file) => isKeptPath(file.path))) } }
}
