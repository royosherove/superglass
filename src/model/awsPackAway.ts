/**
 * Whether an id is of the pack of AWS while that pack is not in this copy of the app. The pack folder (builtin/aws)
 * brings the table of AWS's services with their parts and the list of resource types; a copy that is built without
 * it knows none of their ids, and a drawing that names one keeps it: the reader of a file and whatever else meets
 * such an id ask this one rule. In a copy that holds the pack it answers no for every text.
 *
 * It loads the two readers of the pack and nothing of the catalogue (`defaults.ts`), which loads it: whether a
 * shape of this copy holds an id is handed in by whoever asks.
 */
import { hasTypeForm } from '../packs/resourceTypes'
import { isShapeId } from '../packs/shape'
import { AWS_PART_ROWS, AWS_SERVICE_ROWS } from './awsRowsRead'
import { cfnTypes } from './cfn'

/** How every id of the table of rows begins. */
const ROW_BEGINS = 'aws-'

/** Whether the table gave no row: it is not there, or it holds a fault. */
const NO_ROWS = AWS_SERVICE_ROWS.length === 0 && AWS_PART_ROWS.length === 0

let typesRead: boolean | undefined

/** Whether the list of resource types gave no type. The list is read at the first question, as `cfn.ts` reads it. */
function noTypes(): boolean {
  typesRead ??= cfnTypes().length === 0
  return typesRead
}

/** An id as a row of the table has one: a shape's id that goes on after the letters every row begins with. */
function hasRowForm(id: string): boolean {
  return id.startsWith(ROW_BEGINS) && isShapeId(id) && id.length > ROW_BEGINS.length
}

/**
 * Whether `id` is an id of the pack of AWS that this copy cannot know: a name in the form of a resource type
 * where the list gave no type, or an id in the form of a row where the table gave no row and no shape of this
 * copy holds it (`held`). Anything that is no text is of neither form.
 */
export function isOfAwsPackAway(id: unknown, held: (id: string) => boolean): boolean {
  if (typeof id !== 'string') return false
  if (hasTypeForm(id)) return noTypes()
  return NO_ROWS && hasRowForm(id) && !held(id)
}
