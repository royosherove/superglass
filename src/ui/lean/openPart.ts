import { useCallback, useState } from 'react'
import type { PartId } from '../inspector/partNames'
import type { PartSelection } from '../inspector/shapeParts'

/** The one part whose panel is open above the line, as the holder of the words keeps it, and what opens and closes a panel. */
export interface OpenPart {
  /** The part whose panel is open; null while none is. */
  part: PartId | null
  /** Opens the panel of a part, which closes the one that was open. */
  open: (part: PartId) => void
  /** Closes the panel of a part, where it is the open one. */
  close: (part: PartId) => void
}

/**
 * WHICH PANEL IS OPEN above the line, for the holder of the words that open the parts `parts` of `selection`:
 * one at the most, so opening one closes the other. A panel is open for the shapes it was opened for and while
 * its word stands: when another thing is pressed, or its word leaves the line, it is closed for good and does
 * not come back with them.
 */
export function useOpenPart(selection: PartSelection, parts: readonly PartId[]): OpenPart {
  const [panel, setPanel] = useState<{ part: PartId; for: string } | null>(null)
  const pressed = selection.ids.join(' ')
  const stands = panel !== null && panel.for === pressed && parts.includes(panel.part)
  if (panel !== null && !stands) setPanel(null)
  const open = useCallback((part: PartId) => setPanel({ part, for: pressed }), [pressed])
  const close = useCallback((part: PartId) => setPanel((now) => (now?.part === part ? null : now)), [])
  return { part: stands ? panel.part : null, open, close }
}
