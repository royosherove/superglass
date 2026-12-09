import { useCallback, useState } from 'react'
import type { ConnectorPartId, ConnectorSelection } from '../inspector/connectorParts'
import type { PartId } from '../inspector/partNames'
import type { PartSelection } from '../inspector/shapeParts'

/** A part that a word of the line opens: one of what a shape has, or one of what a connector has. */
export type PanelPart = PartId | ConnectorPartId

/** The one part whose panel is open above the line, as the holder of the words keeps it, and what opens and closes a panel. */
export interface OpenPart {
  /** The part whose panel is open; null while none is. */
  part: PanelPart | null
  /** Opens the panel of a part, which closes the one that was open. */
  open: (part: PanelPart) => void
  /** Closes the panel of a part, where it is the open one. */
  close: (part: PanelPart) => void
}

/**
 * WHICH PANEL IS OPEN above the line, for the holder of the words that open the parts `parts` of `selection`:
 * one at the most, so opening one closes the other. A panel is open for what was pressed as it was opened and
 * while its word stands: when another thing is pressed, or its word leaves the line, it is closed for good and
 * does not come back with them.
 */
export function useOpenPart(selection: Pick<PartSelection | ConnectorSelection, 'ids'>, parts: readonly PanelPart[]): OpenPart {
  const [panel, setPanel] = useState<{ part: PanelPart; for: string } | null>(null)
  const pressed = selection.ids.join(' ')
  const stands = panel !== null && panel.for === pressed && parts.includes(panel.part)
  if (panel !== null && !stands) setPanel(null)
  const open = useCallback((part: PanelPart) => setPanel({ part, for: pressed }), [pressed])
  const close = useCallback((part: PanelPart) => setPanel((now) => (now?.part === part ? null : now)), [])
  return { part: stands ? panel.part : null, open, close }
}
