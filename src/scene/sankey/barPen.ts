import { nameByHand } from '../../freehand/on'
import type { FreehandPlan } from '../../freehand/on'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import type { ID } from '../../model/types'
import type { BarWords } from './labelPlace'

/**
 * Whether the pen writes the words beside a bar of a Sankey, for the stage and for a saved file alike: the one
 * place is asked (src/freehand/on.ts) of all the words of the bar at once, so its name and its amount are both
 * by the pen or both in the usual letters. `names` is what the names of the drawing weigh by the pen.
 *
 * The answer is an id for each line, which names its strokes: that of the bar for the first line, so that the
 * larger copy of the name has the same strokes, and one of its own for an amount under it. Null for the usual
 * letters. The words are placed by the widths that the pen stands its signs in, so no line outgrows its room.
 */
export function barPenIds(plan: FreehandPlan | null, names: number, { id, lines }: Pick<BarWords, 'id' | 'lines'>): readonly ID[] | null {
  const words = lines.map((line) => line.text).join('\n')
  if (!nameByHand(plan, names, { words, inks: false, size: SANKEY_PICTURE.words.size })) return null
  return lines.map((_, nth) => (nth === 0 ? id : `${id}|amount`))
}
