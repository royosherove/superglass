import { factoryOf } from '../factory'
import type { ArchDocument } from '../types'

/**
 * The same drawing with one kind of work of its own, by which it says how work runs (src/model/saysWork.ts)
 * whatever its shapes are: for a row that needs a drawing of plain shapes read as a factory. The drawing handed
 * in is left as it is.
 */
export function madeToSayWork<D extends ArchDocument>(doc: D): D {
  const factory = factoryOf(doc)
  return { ...doc, factory: { ...factory, kinds: [...factory.kinds, { id: 'kind-for-rows', name: 'ticket', color: '#4f8cff', glyph: 'ticket' }] } }
}
