import { hoverNow } from '../../hoverFlow/clock'
import { flowingPlace } from '../../hoverFlow/flowing'

/** For which shape the page shows the way of its connectors now: the one place of the page, by the clock of the dots (src/hoverFlow/clock.ts). The card writes it (./useHoverFlow.ts), in the film of a recording what the film laid (src/export/hoverLaid.ts), and the drawing tells it whether the run moves (src/scene/hoverFlow/HoverFlow.tsx); whoever draws the way reads it here. */
export const pageFlow = flowingPlace(hoverNow)
