import type { ViewMode } from './uiStore'

/**
 * Whether a view draws loops: the flat view does, the 3D view draws none. Whoever shows a loop, picks one, makes
 * one or says how one is made asks here, so that nobody makes a loop that they cannot see.
 */
export function drawsHomeLoops(viewMode: ViewMode): boolean {
  return viewMode === '2d'
}
