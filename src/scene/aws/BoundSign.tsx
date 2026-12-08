import { Html } from '@react-three/drei'
import { Cloud } from 'lucide-react'
import { ROW, standsForLines } from '../../aws'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { openStandsFor } from '../../ui/aws/standsFor'
import { IconButton } from '../../ui/kit'
import { interaction } from '../interaction'
import { useEyeHost } from '../stage/sheets/eyeHost'
import { boundShapes, signPlace, signShift, signSide } from './boundRules'
import { useMarkedShapes } from './live/marked'
import './boundSign.css'

/** The signs carry this attribute, with the id of their shape. */
const BOUND_SIGN_ATTRIBUTE = 'data-bound-sign'
const SIGN_CLASS = 'aws-bound-sign'
/** The sign alone takes the pointer, where it is drawn: not the box at the corner it is placed from. */
const PLACED_FROM = { pointerEvents: 'none' } as const

/**
 * The sign every bound shape wears, flat and in 3D, in AI factory and in Basic: a small grey cloud beside a corner
 * (`boundRules.ts`). Pointed at, it says what the shape stands for in the row's own words; pressed (or Enter on
 * it), it selects the shape and goes to the row "Stands for". Not drawn into an exported picture.
 *
 * A SELECTED shape is in hand: its handles, its controls and a drag of it go first, so its sign lets the pointer
 * through (what worked on a shape with no sign works on one that wears it); the row is then in the Design tab.
 */
export function BoundSign() {
  const doc = useDoc((s) => s.doc)
  const shown = useUI((s) => s.shownNodeIds)
  const exporting = useUI((s) => s.exporting)
  const side = useUI((s) => signSide(s.zoomPercent))
  /** Basic's inspector has no row "Stands for": there a press selects the shape and no more. */
  const hasRow = useUI((s) => s.appMode === 'factory')
  const selected = useUI((s) => s.selection.nodeIds)
  const host = useEyeHost()
  // The sign of a shape rests while a mark of a play stands at it: a plate is never under a cloud (./live/markRules.ts).
  const marked = useMarkedShapes()
  if (exporting) return null
  return (
    <>
      {boundShapes(doc)
        .filter((node) => (shown === null || shown.includes(node.id)) && !marked.has(node.id))
        .map((node) => {
          const lines = standsForLines(doc, node.id)
          return (
            <Html key={node.id} position={signPlace(doc, node)} portal={host} center style={PLACED_FROM}>
              <IconButton
                size="sm"
                className={selected.includes(node.id) ? `${SIGN_CLASS} ${SIGN_CLASS}--in-hand` : SIGN_CLASS}
                style={{ width: side, height: side, left: signShift(side) }}
                icon={<Cloud />}
                label={`${ROW.sign}: ${lines.map((line) => line.text).join('. ')}`}
                help={
                  <span className="aws-bound-sign__says">
                    {lines.map((line, at) => (
                      <span key={at}>{line.text}</span>
                    ))}
                    {hasRow && <span className="aws-bound-sign__way">{ROW.signWay}</span>}
                  </span>
                }
                {...{ [BOUND_SIGN_ATTRIBUTE]: node.id }}
                // The press is the sign's own: unclaimed, the stage behind it would take it for a press on the shape or on empty space.
                onPointerDown={(e) => interaction.claimPointer(e.nativeEvent)}
                onClick={() => openStandsFor(node.id)}
              />
            </Html>
          )
        })}
    </>
  )
}
