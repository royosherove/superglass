import { SHIPPED_PACKS } from './defaults'

/**
 * The packs of the services of one cloud maker each: every pack that comes with the app, ships shapes and whose small file says that it stays off
 * the left bar (`"bar": false`), in the order of their folders. The one place that says so: the Library and the simple UI read it for their area of
 * cloud services, and an operation that names a shape which the catalogue does not hold reads it for the maker of a shape, which is the pack that
 * holds it. It is answered from the packs as they are when it is asked. A pack that a person copied into a workspace is never one of them.
 */
export function cloudMakers(): (typeof SHIPPED_PACKS)[number][] {
  return SHIPPED_PACKS.filter((pack) => pack.bar === false && pack.shapes.length > 0)
}
