import type { CSSProperties } from 'react'
import { captionMetrics } from '../../scene/factory/stageText'

/**
 * The two sizes of the card that says what a shape is, for an audience, on a stage this high: a caption's own,
 * the one rule that sizes words for a room (`captionMetrics`). The shape's name is as large as a caption's words
 * and its kind and the sentence as its title, each to the whole pixel. They are set on the card for its sheet to read
 * (./whatIs.css).
 */
export function audienceSizes(stageHeight: number): CSSProperties {
  const { font, titleFont } = captionMetrics(stageHeight, true)
  return { '--whatis-name': `${Math.round(font)}px`, '--whatis-sentence': `${Math.round(titleFont)}px` } as CSSProperties
}
