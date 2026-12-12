import { useDoc } from '../../store/docStore'
import { FLOW_MARKS, fromShape, moreMarks } from '../../workMark/words'
import { useAutoStarts } from './autoShown'
import { MarkTile } from './MarkTile'
import './flowMarks.css'

/** The most lines of the block that are Auto's: past them it says how many more starting points there are. */
const AUTO_LINES = 6

/**
 * Basic's stage says which colour is from which shape: above the data flow's bar, one line for each marked
 * shape of the diagram on the stage, a dot of its colour (data is a dot there) and "from" with the shape's
 * name; and while data flows (`flowing`), after them, a line for each starting point that Auto colours
 * (workMark/auto.ts). Where it has no line it draws nothing, and the stage is what it always was.
 */
export function FlowMarks({ flowing }: { flowing: boolean }) {
  const nodes = useDoc((s) => s.doc.nodes)
  const marked = Object.values(nodes).flatMap((node) => (node.mark ? [{ id: node.id, name: node.label, color: node.mark.color }] : []))
  const starts = useAutoStarts()
  const auto = flowing ? starts : []
  const lines = [...marked, ...auto.slice(0, AUTO_LINES).map(({ id, color }) => ({ id, name: nodes[id]?.label ?? '', color }))]
  if (lines.length === 0) return null
  return (
    // `data-stage-bar`: the selection toolbar keeps off whatever floats on the stage, as it does off the readout.
    <div className="flow-marks" role="list" aria-label={FLOW_MARKS} data-testid="flow-marks" data-stage-bar="">
      {lines.map((mark) => (
        <span key={mark.id} className="flow-marks__mark" role="listitem">
          <MarkTile mark={{ color: mark.color, form: 'dot' }} />
          <span className="flow-marks__name">{fromShape(mark.name)}</span>
        </span>
      ))}
      {auto.length > AUTO_LINES && (
        <span className="flow-marks__mark" role="listitem">
          {moreMarks(auto.length - AUTO_LINES)}
        </span>
      )}
    </div>
  )
}
