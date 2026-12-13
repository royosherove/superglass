import type { Color } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { FLOW_MARKS, FROM_OUTSIDE, fromShape, moreMarks } from '../../workMark/words'
import { useAutoStarts, useComesIn } from './autoShown'
import { MarkTile } from './MarkTile'
import './flowMarks.css'

/** The most lines of the block that are of what flows, what comes in from outside and Auto's together: past them it says how many more there are. */
const AUTO_LINES = 6

/** A line of the block: a dot of the colour and where data in that colour is from. `outside`: a shape of a diagram above the open one. */
interface Line {
  key: string
  name: string
  color: Color
  outside?: true
}

/**
 * Basic's stage says which colour is from which shape: above the data flow's bar, one line for each marked
 * shape of the diagram on the stage, a dot of its colour (data is a dot there) and "from" with the shape's
 * name; and while data flows (`flowing`), after them, a line for each colour that comes into the diagram from
 * outside (sim/comesIn.ts), named by the shape where that data starts, and a line for each starting point that
 * Auto colours (workMark/auto.ts). Where it has no line it draws nothing, and the stage is what it always was.
 */
export function FlowMarks({ flowing }: { flowing: boolean }) {
  const nodes = useDoc((s) => s.doc.nodes)
  const marked: Line[] = Object.values(nodes).flatMap((node) => (node.mark ? [{ key: node.id, name: node.label, color: node.mark.color }] : []))
  const comesIn: Line[] = useComesIn().map(({ place, from, color }) => ({ key: `outside ${place}`, name: from, color, outside: true }))
  const starts: Line[] = useAutoStarts().map(({ id, color }) => ({ key: id, name: nodes[id]?.label ?? '', color }))
  const flows = flowing ? [...comesIn, ...starts] : []
  const lines = [...marked, ...flows.slice(0, AUTO_LINES)]
  if (lines.length === 0) return null
  return (
    // `data-stage-bar`: the selection toolbar keeps off whatever floats on the stage, as it does off the readout.
    <div className="flow-marks" role="list" aria-label={FLOW_MARKS} data-testid="flow-marks" data-stage-bar="">
      {lines.map((line) => {
        const name = <span className="flow-marks__name">{fromShape(line.name)}</span>
        return (
          <span key={line.key} className="flow-marks__mark" role="listitem">
            <MarkTile mark={{ color: line.color, form: 'dot' }} />
            {line.outside ? (
              <span className="flow-marks__from">
                {name}
                {FROM_OUTSIDE}
              </span>
            ) : (
              name
            )}
          </span>
        )
      })}
      {flows.length > AUTO_LINES && (
        <span className="flow-marks__mark" role="listitem">
          {moreMarks(flows.length - AUTO_LINES)}
        </span>
      )}
    </div>
  )
}
