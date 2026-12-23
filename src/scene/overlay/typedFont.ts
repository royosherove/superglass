import type { EdgeItem, NodeItem, ShapeFont } from '../../model/types'

/**
 * The font of the field in which a text is typed: that of the shape whose words they are, or that of the connector
 * whose label it is. The amount of a band of a Sankey is typed on the same connector and stands in the usual font.
 */
export function typedFont(node: Pick<NodeItem, 'style'> | undefined, edge: Pick<EdgeItem, 'style'> | undefined, amount: boolean): ShapeFont | undefined {
  return node?.style.font ?? (amount ? undefined : edge?.style.font)
}
