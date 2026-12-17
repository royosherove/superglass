import { thereIn } from '../../../model/phases'
import { phasesFixture } from '../../../model/phasesFixture'
import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'

/**
 * The drawing of three phases with a shape at another place: said of a phase on (`from`), or in the file itself,
 * where the connectors at that shape are without their bend points, as the stage draws them when an end stands
 * elsewhere. Under that phase the stage draws the two alike, so a test holds one against the other.
 */
export function moved(shape: ID, to: { x: number; z: number }, from: ID | null): ArchDocument {
  const doc = phasesFixture()
  if (from !== null) {
    doc.nodes[shape].later = [{ from, position: { ...to } }]
    return doc
  }
  doc.nodes[shape].position = { ...to }
  for (const connector of Object.values(doc.edges)) if (connector.source.nodeId === shape || connector.target.nodeId === shape) delete connector.waypoints
  return doc
}

/** Shows that phase of the open diagram on the stage, as a press on it does; no phase for null. */
export function hold(phase: ID | null): void {
  const { doc } = useDoc.getState()
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc, phase, null) })
}
