import { useAnnouncement } from './useAnnouncement'
import { useWhereKept } from './useKeeping'

/**
 * What just happened on the stage, for a screen reader: the canvas is a picture to it. One polite region for
 * the whole app (finding a11y-10), read out and never seen. The hint in the status bar is deliberately not
 * live: it changes with every gesture and would never stop talking.
 *
 * It is rendered beside the toasts and not in the status bar. Hiding the interface takes the status bar off
 * the page (`display: none`), and a region in there is gone from the accessibility tree with it, while the
 * stage stays fully usable from the keyboard; this must still be said then.
 */
export function StageStatus() {
  const announced = useAnnouncement(useWhereKept())

  return (
    <div className="chrome-sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="stage-status">
      {announced}
    </div>
  )
}
