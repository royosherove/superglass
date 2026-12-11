import type { ProductClass } from './sharedWords'

/**
 * The real products that the examples drawn with the pack "Abstract bindings" name, each by its own name as
 * checked on 10 December 2026. A row says which slot the product fills, in which way of filling the slots, and
 * its kind of stack. Nothing else is said of a product, and no example names a product that is not a row here.
 */

/** A way to fill the slots: a phase of an example, and its row of products. */
export type Way = 'picked' | 'laptop'

export interface Product {
  /** The key of the slot that it fills. */
  slot: string
  way: Way
  name: string
  class: ProductClass
}

export const PRODUCTS: readonly Product[] = [
  { slot: 'sandbox', way: 'picked', name: 'E2B', class: 'specialist' },
  { slot: 'agent', way: 'picked', name: 'Claude Code', class: 'specialist' },
  { slot: 'model', way: 'picked', name: 'Claude Platform', class: 'specialist' },
  { slot: 'sandbox', way: 'laptop', name: 'Docker Sandboxes', class: 'local' },
  { slot: 'agent', way: 'laptop', name: 'OpenCode', class: 'local' },
  { slot: 'model', way: 'laptop', name: 'Ollama', class: 'local' },
]

/** What every row of products says of its names: the day they stood. */
export const NAMES_AS_OF = 'The names are as they stood on 10 December 2026.'
