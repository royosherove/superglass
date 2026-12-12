import { drawFactory } from '../openFactory/draw'
import type { FactoryDrawing } from '../openFactory/draw'
import { FACTORY_DRAWING_LIMITS } from '../openFactory/limits'
import type { FactoryDrawingLimits } from '../openFactory/limits'
import type { Factory } from '../openFactory/model'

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
