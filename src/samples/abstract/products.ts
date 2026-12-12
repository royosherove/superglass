import type { ProductClass } from './sharedWords'

/**
 * The real products that the examples drawn with the pack "Abstract bindings" name, each by its own name as
 * checked on 10 December 2026. A row says which slot the product fills, in which way of filling the slots, its
 * kind of stack and, where the Library has a shape by the very name of the product, that shape. Nothing else is
 * said of a product, and no example names a product that is not a row here.
 */

/** A way to fill the slots: a phase of an example, and its row of products. */
export type Way = 'picked' | 'laptop'

export interface Product {
  /** The key of the slot that it fills. */
  slot: string
  way: Way
  name: string
  class: ProductClass
  /** The id of the shape of the Library whose name is the name of the product, to the letter. A product with none stands on a plain name plate. */
  shape?: string
}

export const PRODUCTS: readonly Product[] = [
  { slot: 'tracker', way: 'picked', name: 'GitHub Issues', class: 'developer-platform', shape: 'github-issues' },
  { slot: 'spec_store', way: 'picked', name: 'Notion', class: 'specialist', shape: 'notion' },
  { slot: 'sandbox', way: 'picked', name: 'E2B', class: 'specialist', shape: 'e2b' },
  { slot: 'agent', way: 'picked', name: 'Claude Code', class: 'specialist', shape: 'claude-code' },
  { slot: 'gateway', way: 'picked', name: 'OpenRouter', class: 'specialist', shape: 'openrouter' },
  { slot: 'model', way: 'picked', name: 'Claude Platform', class: 'specialist', shape: 'claude-platform' },
  { slot: 'ci', way: 'picked', name: 'GitHub Actions', class: 'developer-platform', shape: 'github-actions' },
  { slot: 'code_host', way: 'picked', name: 'GitHub', class: 'developer-platform', shape: 'github' },
  { slot: 'deployer', way: 'picked', name: 'Octopus Deploy', class: 'specialist', shape: 'octopus-deploy' },
  { slot: 'monitoring', way: 'picked', name: 'Datadog', class: 'specialist', shape: 'datadog' },
  { slot: 'sandbox', way: 'laptop', name: 'Docker Sandboxes', class: 'local' },
  { slot: 'agent', way: 'laptop', name: 'OpenCode', class: 'local', shape: 'opencode' },
  { slot: 'model', way: 'laptop', name: 'Ollama', class: 'local' },
]

/** What every row of products says of its names: the day they stood. */
export const NAMES_AS_OF = 'The names are as they stood on 10 December 2026.'
