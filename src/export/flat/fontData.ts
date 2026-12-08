import boldItalic from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-700-italic.woff?inline'
import bold from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-700-normal.woff?inline'
import italic from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-500-italic.woff?inline'
import regular from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-500-normal.woff?inline'

/**
 * The four cuts of the label font as WOFF data URLs (the same files scene/fonts.ts gives the 3D labels).
 * About 100 kB of text, so nothing imports this module statically: fonts.ts loads it on first use.
 */
export const LABEL_FONT_DATA = { regular, bold, italic, boldItalic } as const
