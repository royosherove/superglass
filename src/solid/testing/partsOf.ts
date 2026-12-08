import { readParts } from '../parts'
import type { ShapeParts } from '../parts'

/** The parts of a figure as `readParts` answers them: for tests that need a shape, not the reading. */
export function partsOf(figure: unknown): ShapeParts {
  const read = readParts(figure)
  if (!read.ok) throw new Error(read.problems.join(' '))
  return read.parts
}
