/**
 * What a drawing may say of how far the rest steps back while a step is lit (`settings.dimLevel`): a share of its
 * opacity, from the rest nearly gone to the rest almost as drawn.
 * With nothing said the level is reckoned from the background (src/factory/dim.ts).
 */
export const DIM_LEVEL = Object.freeze({ least: 0.1, most: 0.9 })
/** The word a file or a caller may say in a share's place for "reckon it": it is kept as nothing said. */
export const DIM_AUTO = 'auto'
