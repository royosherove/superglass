import { useUI } from '../../../store/uiStore'
import { ZOOM_PUBLISH_INTERVAL } from '../constants'

/**
 * Keeps `useUI.zoomPercent` up to date for the status bar and the view bar without re-rendering them on every
 * frame of a zoom: at most one update per interval, and always a final one when the camera stops.
 *
 * It is display only, so wall-clock throttling is fine here (nothing in the scene depends on it).
 */
export class ZoomReadout {
  private published = Number.NaN
  private publishedAt = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private latest = 100

  /** Reports the current zoom; `now` skips the throttle (the camera has arrived somewhere). */
  report(percent: number, now = false): void {
    this.latest = Math.round(percent)
    if (this.latest === this.published) return
    const elapsed = performance.now() - this.publishedAt
    if (now || elapsed >= ZOOM_PUBLISH_INTERVAL) this.flush()
    else if (this.timer === null) this.timer = setTimeout(() => this.flush(), ZOOM_PUBLISH_INTERVAL - elapsed)
  }

  dispose(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  private flush(): void {
    this.dispose()
    this.published = this.latest
    this.publishedAt = performance.now()
    useUI.getState().setZoomPercent(this.latest)
  }
}
