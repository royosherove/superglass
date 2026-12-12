import { flowingPlace } from '../../hoverFlow/flowing'

/** For which shape the page shows the way of its connectors now: the one place of the page, by the page's own clock. The card writes it (./useHoverFlow.ts) and the drawing tells it whether the run moves (src/scene/hoverFlow/HoverFlow.tsx); whoever draws the way reads it here. */
export const pageFlow = flowingPlace(() => performance.now())
