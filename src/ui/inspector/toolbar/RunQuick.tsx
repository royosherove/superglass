import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import type { ID } from '../../../model/types'
import type { InspectorSections } from '../../factory/slots'
import { ToolbarGroup } from '../../kit'
import type { Side } from '../placement'
import { useSameList } from '../sameList'

/**
 * The left end of the floating selection toolbar in the AI factory interface: the few run properties worth
 * changing at the shape, without a trip to the panel (docs/design/ai-factory-core.md, section 11).
 *
 * The group is the bar's: it has the hairline that parts it from the colours, and the bar measures it with the
 * rest. The controls are the Build view's, handed over through the slot registry (ui/factory/slots.ts): one
 * component for shapes and one for connectors. Until it has brought one, nothing stands here.
 *
 * What the controls can count on, as in the panel (RunSections.tsx): the ids of what is selected, in the order
 * it was selected, in one array for as long as the selection lasts; a fresh start with every selection; and
 * `opens`, the side of the bar its own popovers and tooltips open on, which is the side that faces away from the
 * selection. Should they fail, the rest of the bar carries on without them.
 */

interface RunQuickProps {
  /** What the Build view has brought. */
  parts: InspectorSections
  /** The selected shapes and connectors. */
  nodeIds: readonly ID[]
  edgeIds: readonly ID[]
  /** The side of the selection the bar stands on, which is where its popovers open. */
  opens: Side
}

export function RunQuick({ parts, nodeIds, edgeIds, opens }: RunQuickProps) {
  const sameNodes = useSameList(nodeIds)
  const sameEdges = useSameList(edgeIds)
  const { ShapeQuick, ConnectorQuick } = parts
  // Shapes and connectors together get neither: the bar then holds only what suits both kinds.
  const controls =
    sameEdges.length === 0 && ShapeQuick ? (
      <ShapeQuick nodeIds={sameNodes} opens={opens} />
    ) : sameNodes.length === 0 && ConnectorQuick ? (
      <ConnectorQuick edgeIds={sameEdges} opens={opens} />
    ) : null
  if (controls === null) return null
  return (
    <ToolbarGroup aria-label="In a run" className="seltool__run" data-testid="selection-toolbar-run">
      <Guard key={[...sameNodes, ...sameEdges].join(' ')}>{controls}</Guard>
    </ToolbarGroup>
  )
}

/**
 * Leaves the bar standing when the controls of the Build view fail: they are left out until the next selection,
 * which starts them afresh. (The panel says what went wrong, in the section that fails with them; the bar has
 * no room to.)
 */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Run properties on the selection toolbar] crashed', error, info.componentStack)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
