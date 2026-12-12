import type { ViewMode } from './uiStore'

/**
 * Whether a hand makes and picks loops in a view: in the flat view. The 3D view draws them and takes no hand to
 * them. Whoever picks a loop, makes one or says how one is made asks here.
 */
export function drawsHomeLoops(viewMode: ViewMode): boolean {
  return viewMode === '2d'
}
