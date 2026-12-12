import type { ViewMode } from '../../store/uiStore'

/**
 * Whether a view stands the way back of a loop up as an arch: the 3D view does, the flat view lays it on the floor.
 * The scene asks here for the loops that it draws, and the drag that draws a loop out of a dot for its ghost.
 */
export function loopsStandArched(viewMode: ViewMode): boolean {
  return viewMode === '3d'
}
