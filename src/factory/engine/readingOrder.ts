import type { DiagramContent, ID, NodeItem } from '../../model/types'

/**
 * The reading order of a diagram (docs/design/ai-factory-spec.md, 3.2 e), written once. Three read it: the graph
 * (`graph.ts`: which shape takes the work first, and every shape's rank), advice (`../advice/read.ts`: the order
 * findings are listed in) and the picker of a way in or out (`src/ui/inside/ends.ts`: the order it lists the
 * shapes inside in). A leaf: it imports the model's types and nothing of the engine, so that a reader outside the
 * engine takes no run with it.
 */

/** Shapes less than this far south of a row's northernmost shape are read in that row, from west to east (3.2, e). */
const ROW_DEPTH = 200

/**
 * The shapes of a diagram in reading order (3.2, e), which is the order Build lists them in: the layers from the
 * top one down; on a layer, rows of 200 units from north to south, each from west to east, ties by id. A row
 * begins at the northernmost shape not yet read on its layer and holds every shape less than 200 units south of
 * it, so moving the whole drawing changes nothing. Shapes on a layer the diagram does not have come last.
 */
export function inReadingOrder(content: DiagramContent): NodeItem[] {
  const byId = (a: NodeItem, b: NodeItem): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const onLayer = new Map<ID, NodeItem[]>()
  for (const node of Object.values(content.nodes)) {
    const there = onLayer.get(node.layerId)
    if (there) there.push(node)
    else onLayer.set(node.layerId, [node])
  }
  const out: NodeItem[] = []
  const read = (nodes: NodeItem[]): void => {
    nodes.sort((a, b) => a.position.z - b.position.z || a.position.x - b.position.x || byId(a, b))
    let row: NodeItem[] = []
    let north = 0
    const close = (): void => {
      row.sort((a, b) => a.position.x - b.position.x || a.position.z - b.position.z || byId(a, b))
      for (const node of row) out.push(node)
      row = []
    }
    for (const node of nodes) {
      if (row.length > 0 && node.position.z - north >= ROW_DEPTH) close()
      if (row.length === 0) north = node.position.z
      row.push(node)
    }
    close()
  }
  // Layers are kept bottom to top: the top one is read first.
  const layers = Array.isArray(content.layers) ? content.layers : []
  for (let i = layers.length - 1; i >= 0; i--) {
    const nodes = onLayer.get(layers[i].id)
    if (nodes) read(nodes)
    onLayer.delete(layers[i].id)
  }
  for (const nodes of onLayer.values()) read(nodes)
  return out
}
