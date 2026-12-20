import type { CSSProperties } from 'react'
import type { Unshown } from '../loader/loaderStates.ts'
import { SENTENCES } from '../loader/viewerSentences.ts'

/**
 * Fills the frame with a plate of the browser's own colours, light or dark as the reader has set them, so that
 * the sentence reads on a page of any colour.
 */
const PLACE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  margin: 0,
  padding: '1rem',
  border: '1px solid GrayText',
  font: '16px/1.4 system-ui, sans-serif',
  textAlign: 'center',
  colorScheme: 'light dark',
  color: 'CanvasText',
  background: 'Canvas',
}

/** What stands in the frame in the place of a diagram that is not shown: the one sentence that says why. */
export function SentenceInPlace({ why }: { why: Unshown }) {
  return <p style={PLACE}>{SENTENCES[why]}</p>
}
