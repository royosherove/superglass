/**
 * Stands in the viewer for the table of the outlines of the signs of the monospace font
 * (src/assets/fonts/dejavu-sans-mono/monoOutlines.ts). The app reads it where a picture with words is sent to a
 * drawing, to lay the words out as paths. A still drawing is sent nothing, so the table stays out of the
 * viewer's file: whatever is read of it here says so.
 */
import type * as App from '../../assets/fonts/dejavu-sans-mono/monoOutlines'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('lay the words of a picture out as paths')

export const MONO_OUTLINES: typeof App.MONO_OUTLINES = {
  get unitsPerEm() {
    return cannot()
  },
  get regular() {
    return cannot()
  },
  get bold() {
    return cannot()
  },
}
