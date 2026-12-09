import { useMemo, useRef } from 'react'
import { useSelectedEdges, useSelectedNodes } from '../store/selectors'
import { useUI } from '../store/uiStore'
import { usePressedOnLine } from './chrome/leanStands'
import { useInspectorSections } from './factory/slots'
import { ConnectorTools } from './inspector/toolbar/ConnectorTools'
import { MixedTools } from './inspector/toolbar/MixedTools'
import { RunQuick } from './inspector/toolbar/RunQuick'
import { ShapeTools } from './inspector/toolbar/ShapeTools'
import { useFollowSelection } from './inspector/useFollowSelection'
import { FoldedTools } from './stageRoom/FoldedTools'
import { Toolbar } from './kit'
import './inspector/inspector.css'

/**
 * The floating toolbar that sits just above the selection on the stage: the handful of things people do to
 * what they just clicked, one click away. Everything else lives in the properties panel.
 *
 * It gets out of the way whenever the stage is being worked on directly: during a drag, while text is being
 * typed into a shape, during an export, while a shape explodes into its diagram or folds back (the bar would
 * hang alone over the veil), and when the interface is hidden. Like the handles on the selection it
 * belongs to the Select tool: in the Hand tool, and while a connector is being drawn or a shape is armed to be
 * dropped, every press on the stage has another meaning and a bar floating there would only catch it.
 *
 * In the AI factory interface it leads with the Build view's few run properties, when that view has brought
 * them (inspector/toolbar/RunQuick.tsx). In Basic it is what it always was.
 *
 * In the simple UI it is not mounted over what is pressed: the tool line holds the tools of what is pressed in
 * words (`pressedOnLine` of chrome/leanStands.ts), and where the line does not, this bar stands as it does here.
 */
export function SelectionToolbar() {
  const wanted = useUI(
    (s) =>
      s.showUI &&
      !s.exporting &&
      s.gesture === null &&
      s.editing === null &&
      s.diagramTransition === null &&
      s.tool === 'select' &&
      (s.selection.nodeIds.length > 0 || s.selection.edgeIds.length > 0),
  )
  const onLine = usePressedOnLine()
  // Unmounted rather than hidden: an open palette or menu closes with it, and it fades in again when it returns.
  return wanted && !onLine ? <SelectionBar /> : null
}

function SelectionBar() {
  const nodes = useSelectedNodes()
  const edges = useSelectedEdges()
  const nodeIds = useMemo(() => nodes.map((n) => n.id), [nodes])
  const edgeIds = useMemo(() => edges.map((e) => e.id), [edges])
  const bar = useRef<HTMLDivElement>(null)
  const side = useFollowSelection(bar)
  // Tooltips, palettes and menus open on the side of the bar that faces away from the selection.
  const away = side === 'above' ? 'top' : 'bottom'
  const factory = useUI((s) => s.appMode === 'factory')
  // Read here, not where they are drawn: when the Build view brings its controls the bar is another width, and
  // every render of this component has the bar measured and placed again.
  const parts = useInspectorSections()

  if (nodes.length === 0 && edges.length === 0) return null
  // A locked selection gets only the way out (see ShapeTools): nothing that changes it is offered from the bar.
  const locked = edges.length === 0 && nodes.every((n) => n.locked)

  return (
    <Toolbar ref={bar} className="seltool" aria-label="Selection" data-testid="selection-toolbar">
      {factory && !locked && <RunQuick parts={parts} nodeIds={nodeIds} edgeIds={edgeIds} opens={side} />}
      {edges.length === 0 ? (
        <ShapeTools nodes={nodes} ids={nodeIds} away={away} />
      ) : nodes.length === 0 ? (
        <ConnectorTools edges={edges} ids={edgeIds} away={away} />
      ) : (
        <MixedTools nodes={nodes} edges={edges} edgeIds={edgeIds} away={away} />
      )}
      <FoldedTools away={away} />
    </Toolbar>
  )
}
