import type { EdgeItem, ID } from '../model/types'
import { show } from './fields'
import type { Fail, Fields } from './fields'

/**
 * The connectors that the operation `layout` names to tidy: the field "connectors" beside "connectorsOnly" true,
 * a list of ids. An id is looked up as a key of the table of connectors, so a list is read in one pass whatever
 * the drawing holds, and a label is none: a connector is named here as it is for a selection.
 */

/**
 * The ids that "connectors" names in `edges`, each once; undefined where the operation does not write the field.
 * Whatever is not a list of one id or more of `where` is refused, and so is the field without `connectorsOnly`.
 */
export function connectorsNamed(f: Fields, connectorsOnly: boolean | undefined, edges: Readonly<Record<ID, EdgeItem>>, where: string, fail: Fail): ID[] | undefined {
  if (!f.wrote('connectors')) return undefined
  if (!connectorsOnly) return fail('"connectors" names the connectors to tidy and goes with "connectorsOnly": true: send both, or neither.')
  const written = f.isNull('connectors') ? null : f.peek('connectors')
  if (!Array.isArray(written) || written.length === 0) {
    return fail(`"connectors" must be a list of the ids of the connectors to tidy, one or more, not ${Array.isArray(written) ? 'an empty list' : show(written)}.`)
  }
  const named = new Set<ID>()
  for (const id of written as unknown[]) {
    if (typeof id !== 'string' || !Object.hasOwn(edges, id)) return fail(`"connectors" takes the ids of connectors in ${where}, and no label: ${show(id)} is none of them.`)
    named.add(id)
  }
  return [...named]
}
