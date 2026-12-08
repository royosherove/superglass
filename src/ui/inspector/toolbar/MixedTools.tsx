import type { EdgeItem, ID, NodeItem } from '../../../model/types'
import { ToolbarGroup } from '../../kit'
import type { Side } from '../../kit'
import { ColoursChip } from '../../shapeColours/ColoursChip'
import { PutInButton } from '../../putIn/PutInButton'
import { WrapButton } from '../../wrap/WrapButton'
import { DirectionGroup, LineColorField, ReverseButton } from './ConnectorTools'
import { AlignMenu, DeleteButton, DuplicateButton, ShapeGroup } from './parts'

interface MixedToolProps {
  nodes: NodeItem[]
  edges: EdgeItem[]
  edgeIds: ID[]
  away: Side
}

/**
 * Shapes and connectors selected together (what a marquee usually catches): recolour either kind (the shapes by
 * the chip of their two colours, ui/shapeColours), change what the shapes are, line them up, turn the connectors
 * round, copy the lot or delete it.
 */
export function MixedTools({ nodes, edges, edgeIds, away }: MixedToolProps) {
  return (
    <>
      <ToolbarGroup aria-label="Colours">
        <ColoursChip nodes={nodes} away={away} />
        <LineColorField edges={edges} ids={edgeIds} away={away} label="Line colour of the connectors" />
      </ToolbarGroup>
      <ShapeGroup away={away} />
      {nodes.length > 1 && (
        <ToolbarGroup aria-label="Arrange">
          <AlignMenu count={nodes.length} away={away} />
        </ToolbarGroup>
      )}
      <DirectionGroup>
        <ReverseButton away={away} />
      </DirectionGroup>
      <ToolbarGroup aria-label="Actions">
        {nodes.length > 1 && <PutInButton away={away} />}
        {nodes.length > 1 && <WrapButton away={away} />}
        <DuplicateButton away={away} />
        <DeleteButton away={away} />
      </ToolbarGroup>
    </>
  )
}
