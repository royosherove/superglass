/**
 * Stands in the viewer for the eye at the end of a layer's name (src/scene/stage/sheets/TabEye.tsx). It is the
 * editor's own: a stage that presents has none, and the still stage presents for the life of its page. The name
 * draws it with every tab, so it answers quietly, with nothing. A row holds the eye of the app to the same.
 */
import type * as App from '../../scene/stage/sheets/TabEye'

export const LINGER_MS = 700
export const TabEye: typeof App.TabEye = () => null
