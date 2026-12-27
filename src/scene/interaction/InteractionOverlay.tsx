import { backgroundOf } from '../../model/backgroundOf'
import { selectionColor } from '../../model/colors'
import { useDoc } from '../../store/docStore'
import { useVisuals } from './visuals'

/**
 * HTML drawn over the canvas by the interaction module: the marquee rectangle.
 * It is plain HTML rather than a scene object so that it is a crisp screen-space rectangle at any camera angle.
 */
export function InteractionOverlay() {
  const box = useVisuals((s) => s.marquee)
  const background = useDoc((s) => backgroundOf(s.doc))
  if (!box) return null
  const color = selectionColor(background)
  return (
    <div
      data-testid="marquee"
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        boxSizing: 'border-box',
        border: `1px solid ${color}`,
        borderRadius: 2,
        // The selection colour at about 14% (8-digit hex): the shapes underneath stay readable.
        background: `${color}24`,
        // The overlay's children take pointer events by default; the marquee must never get in the pointer's way.
        pointerEvents: 'none',
      }}
    />
  )
}
