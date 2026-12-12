import type { ViewMode } from './uiStore'

/**
 * Whether a drag from a connection dot draws a loop in a view: in the flat view. In the 3D view a loop is made by
 * its command and a drag from a dot draws a connector. Whoever starts that drag or says how it is done asks here.
 */
export function dragDrawsHomeLoop(viewMode: ViewMode): boolean {
  return viewMode === '2d'
}
