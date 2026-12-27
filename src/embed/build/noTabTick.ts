/**
 * Stands in the viewer for the tick of a ticked layer at the end of its name (src/scene/stage/sheets/TabTick.tsx):
 * a stage that presents draws none, so it answers with nothing. A row holds the tick of the app to the same.
 */
import type * as App from '../../scene/stage/sheets/TabTick'

export const TICK_ATTRIBUTE = 'data-layer-tick'
export const TabTick: typeof App.TabTick = () => null
