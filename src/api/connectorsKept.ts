import { readAsItGrows } from '../model/factory'
import type { GrowingReading } from '../model/factory'
import type { DiagramContent, ID } from '../model/types'
import type { OpName } from './ops'

/**
 * What a batch has read of the connectors of each diagram, kept from one `connect` to the next: reading a diagram
 * takes as long as it is large, and a batch may hold thousands of connectors. A `connect` tells the reading of its
 * connector and an addShape of its shape; any other operation may change what a shape or a connector is read as, so
 * after it the next `connect` reads its diagram anew.
 */
export type ConnectorsKept = Map<DiagramContent, GrowingReading>

/** The connectors of a diagram as they are read before one more is added. */
export function connectorsRead(kept: ConnectorsKept, content: DiagramContent): GrowingReading {
  const read = kept.get(content) ?? readAsItGrows(content)
  kept.set(content, read)
  return read
}

/** After an operation: what is kept holds of the diagrams as they stand now. */
export function connectorsAfter(kept: ConnectorsKept, name: OpName, sent: Readonly<Record<string, unknown>>, content: DiagramContent, id: ID | undefined): void {
  if (kept.size === 0) return
  if (name === 'addShape' && id !== undefined) kept.get(content)?.shapeCame(content.nodes[id])
  // The logic of a loop lays what its connector is in a run after the connector was read.
  else if (name !== 'connect' || Object.hasOwn(sent, 'logic')) kept.clear()
}
