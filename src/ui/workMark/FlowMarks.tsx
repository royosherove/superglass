import { useDoc } from '../../store/docStore'
import { FLOW_MARKS, fromShape } from '../../workMark/words'
import { MarkTile } from './MarkTile'
import './flowMarks.css'

/**
 * Basic's stage says which colour is from which shape: above the data flow's bar, one line for each marked
 * shape of the diagram on the stage, a dot of its colour (data is a dot there) and "from" with the shape's
 * name. Where no shape is marked it draws nothing, and the stage is what it always was.
 */
export function FlowMarks() {
  const nodes = useDoc((s) => s.doc.nodes)
  const marked = Object.values(nodes).flatMap((node) => (node.mark ? [{ id: node.id, name: node.label, color: node.mark.color }] : []))
  if (marked.length === 0) return null
  return (
    // `data-stage-bar`: the selection toolbar keeps off whatever floats on the stage, as it does off the readout.
    <div className="flow-marks" role="list" aria-label={FLOW_MARKS} data-testid="flow-marks" data-stage-bar="">
      {marked.map((mark) => (
        <span key={mark.id} className="flow-marks__mark" role="listitem">
          <MarkTile mark={{ color: mark.color, form: 'dot' }} />
          <span className="flow-marks__name">{fromShape(mark.name)}</span>
        </span>
      ))}
    </div>
  )
}
