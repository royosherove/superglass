import type { BrandType, WordFont } from '../../look/brandType'
import type { EdgeItem, NodeItem } from '../../model/types'

/**
 * The font of the field in which a text is typed: that of the shape whose words they are, or that of the connector
 * whose label it is, or that of the brand of the drawing (`type`) where the style says none. The amount of a band of a Sankey is typed on the same connector and stands in the usual font.
 */
export function typedFont(node: Pick<NodeItem, 'style'> | undefined, edge: Pick<EdgeItem, 'style'> | undefined, amount: boolean, type?: BrandType): WordFont | undefined {
  return amount ? undefined : (node?.style.font ?? edge?.style.font ?? type)
}
