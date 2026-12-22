import type { CSSProperties, ReactElement } from 'react'
import { openShapeNameAfter } from '../../model/diagrams'
import { cutTo } from '../../model/line'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { INSIDE_WORDS } from './insideWords'
import { goOut } from './wayInside'

/**
 * The plate of a reader who is inside a shape: at the top left of the frame it says where they are, "Inside"
 * and the name of the shape, and its one button brings them out, one level a press (./wayInside.ts). It
 * stands for as long as a diagram inside is open, since it says a state, and is not there at the top diagram.
 * It is drawn in the colours of the browser, which follow the page that holds the frame.
 */

/** Where the reader is: the word, and the name of the shape whose diagram is open. Undefined at the top diagram. */
function insideWhat(doc: ArchDocument): string | undefined {
  const shape = openShapeNameAfter(doc, INSIDE_WORDS.inside)
  return shape === undefined ? undefined : `${INSIDE_WORDS.inside} ${shape}`
}

/**
 * Where the reader is, in as many letters as the name of a diagram may have at the most: what the plate holds
 * as text, as the tip of the pointer and for speech. It shows fewer (`NAME`).
 */
function heldByThePlate(inside: string | undefined): string | undefined {
  return inside === undefined || inside.length <= LIMITS.name ? inside : `${cutTo(inside, LIMITS.name - 1)}…`
}

const PLATE: CSSProperties = {
  position: 'absolute',
  top: '8px',
  left: '8px',
  boxSizing: 'border-box',
  // A third of the frame at the most: the bar of the reader stands in the middle of the same edge.
  maxWidth: 'min(20em, 34%)',
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  padding: '2px 2px 2px 10px',
  border: '1px solid GrayText',
  borderRadius: '8px',
  font: '14px/1 system-ui, sans-serif',
  color: 'CanvasText',
  background: 'Canvas',
}
/** A name is one line, cut where the plate has no more room for it. */
const NAME: CSSProperties = { flex: '0 1 auto', minWidth: 0, padding: '4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const BUTTON: CSSProperties = { flex: 'none', height: '34px', margin: 0, padding: '0 12px', border: '1px solid GrayText', borderRadius: '6px', font: 'inherit', color: 'ButtonText', background: 'ButtonFace', cursor: 'pointer' }

export function InsidePlate(): ReactElement | null {
  const inside = useDoc((s) => heldByThePlate(insideWhat(s.doc)))
  if (inside === undefined) return null
  return (
    <div role="group" aria-label={inside} style={PLATE}>
      <span title={inside} style={NAME}>
        {inside}
      </span>
      <button type="button" style={BUTTON} onClick={() => void goOut()}>
        {INSIDE_WORDS.out}
      </button>
    </div>
  )
}
