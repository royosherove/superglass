import { cx, Spinner } from '../../ui/kit'
import type { PreviewPlan } from './settings'
import { usePreview } from './usePreview'

export interface PreviewProps {
  /** What to show; null hides the preview (formats that are not a picture). */
  plan: PreviewPlan | null
  /** Hold off drawing new pictures (an export is using the renderer). */
  paused: boolean
}

/** The frame that will be exported, small: its shape, its framing and its background, before anything is saved. */
export function Preview({ plan, paused }: PreviewProps) {
  const { url, busy, failed, leftOut } = usePreview(plan, paused)
  if (!plan) return null
  return (
    <div className={cx('xd__preview', plan.background === 'transparent' && 'xd__preview--clear')} aria-busy={busy}>
      {url && <img src={url} alt="Preview of what will be exported" draggable={false} />}
      {busy && <Spinner className={url ? 'xd__preview-wait' : undefined} size="sm" label="Drawing the preview" />}
      {!url && !busy && failed && <span className="xd__preview-note">The preview could not be drawn.</span>}
      {/* In the page all the while, so that it is read out when its sentence comes; empty, it shows nothing. Its one line may cut the sentence: the title says it whole. */}
      <p className="xd__preview-lacks" role="status" title={leftOut || undefined}>
        {leftOut}
      </p>
    </div>
  )
}
