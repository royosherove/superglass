/**
 * The words of the two ways to work on one layer among several, in their one place. "Focus" hides the other
 * layers, which is what a person means who asks to focus on a layer;
 * "dim" leaves them where they are, faint and out of the pointer's reach. Earlier the dimming was called
 * focus and the hiding "Show only this layer": src/commands/oldTitles.ts keeps both findable.
 * The two commands (src/commands/defs/layers.ts) and the rows of a layer's menus (./layerMenu.ts, and
 * through it ./tagMenu.ts) read them here.
 */

/** The title of `layer.solo`, and its row in a layer's menus. */
export const FOCUS_ON_LAYER = 'Focus on this layer'

/** The title of `layer.focus`, and its row in a layer's menus while no layer is dimmed. */
export const DIM_OTHER_LAYERS = 'Dim the other layers'

/**
 * The title of `layer.showOnlyTicked`, and its row in a layer's menus: the same deed as `layer.solo`, for the
 * ticked layers (one word for one deed). Until 25 November 2026 "Show only the ticked layers".
 */
export const FOCUS_ON_TICKED = 'Focus on the ticked layers'

/** The name of the button that does it, in the bar of the ticked layers at the foot of the Layers pane. */
export const FOCUS_ON_THESE = 'Focus on these'

/** What a click on a row's eye does with Alt (Option on a Mac) held: said after the key's name and a hyphen. */
export const CLICK_FOCUSES = 'click to focus on this one'
