import type { CSSProperties } from 'react'
import { backgroundOf } from '../../model/backgroundOf'
import { useDiagramTransition } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'

/** How the veil is found by whoever reads the frame. */
export const VEIL_NAME = 'still-veil'

/**
 * Over the picture of the stage and no further; a press goes through it. It comes and goes in the time and with
 * the ease of the veil of the app (styles/shell.css and the token `--ease`), which the viewer does not lay.
 */
const UP: CSSProperties = { position: 'absolute', inset: 0, opacity: 0, pointerEvents: 'none', transition: 'opacity 190ms cubic-bezier(0.2, 0.7, 0.2, 1)' }
const DOWN: CSSProperties = { ...UP, opacity: 1 }

/**
 * The veil of the still stage: down, in the background colour of the diagram on the stage, while one diagram is swapped for
 * another on the way into a shape or out of it (scene/diagramTransition.ts says when). Where less motion is
 * asked the move never asks for it and it stays up.
 */
export function DiagramVeil() {
  const veil = useDiagramTransition((s) => s.veil)
  const background = useDoc((s) => backgroundOf(s.doc))
  return <div data-testid={VEIL_NAME} style={{ ...(veil ? DOWN : UP), background }} aria-hidden="true" />
}
