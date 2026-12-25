import type { ID, Layer, NodeItem } from '../../model/types'

/**
 * The rule of a name as the reader of view commands read it before it kept tables: every shape of a diagram
 * and every layer is walked again for every name. Kept to the letter, to hold the tables against; nothing of the app reads it.
 */

function normal(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** The shapes of one diagram that a reference names: the one with that id, else those with that label as written, else whatever the case and the spacing. */
export function shapesNamedAsItStood(nodes: Record<ID, NodeItem>, reference: string): NodeItem[] {
  if (Object.hasOwn(nodes, reference)) return [nodes[reference]]
  const all = Object.values(nodes)
  const exact = all.filter((n) => n.label === reference)
  return exact.length > 0 ? exact : all.filter((n) => normal(n.label) !== '' && normal(n.label) === normal(reference))
}

/** The layer that a reference names, by id or by name. */
export function layerNamedAsItStood(layers: Layer[], reference: string): Layer | undefined {
  return layers.find((l) => l.id === reference) ?? layers.find((l) => normal(l.name) === normal(reference))
}
