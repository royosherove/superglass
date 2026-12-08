import { NODE_ROLES, NODE_ROUTINGS } from './choices'
import type { FieldRule } from './runRow'
import type { NodeSim } from './types'

/**
 * What a shape's own file may say of the shape's data flow (its `sim`): the four settings a shape has in the
 * Basic interface, each with what its value may be.
 *
 * Like the fields of a run (./runRow.ts) they are read while the model loads, so they stand in a file that
 * loads no table. The bounds are the validator's (`buildNodeSim` in ./validate.ts): a file can say of a shape
 * what a drawing can store on one.
 */
export const SIM_FIELDS: { readonly [Field in keyof NodeSim]-?: FieldRule<NodeSim[Field]> } = {
  role: NODE_ROLES,
  rate: { most: 1000 },
  delay: { most: 3600 },
  routing: NODE_ROUTINGS,
}
