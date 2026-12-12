import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'

/**
 * Where the count of what others changed (./FlagCount.tsx) stands in the window while it is up; null while it
 * is not. The count is no bar of the stage, so nothing that reads the stage's bars finds it: the flags on the
 * changed shapes, which keep clear of it (src/scene/flags), ask here.
 */
export function flagCountBox(): Box | null {
  return boxOf(document.querySelector('.flag-count'))
}
