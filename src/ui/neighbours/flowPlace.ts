import { flowingPlace } from '../../hoverFlow/flowing'

/** For which shape the page shows the way of its connectors now: the one place of the page, by the page's own clock. Its writer is ./useHoverFlow.ts; whoever draws the way reads it here. */
export const pageFlow = flowingPlace(() => performance.now())
