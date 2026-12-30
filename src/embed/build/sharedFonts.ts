/**
 * The fonts that the page of the frame and the words in 3D are both drawn with, each a file from the top of the
 * repository without its ending. The page would take the `.woff2` file and the reader of the stage the `.woff`
 * file of the same letters (src/scene/fonts.ts): the build lays one file for both (./woffOfWoff2.ts).
 */
export const SHARED_FONTS: readonly string[] = ['500-normal', '500-italic', '700-normal', '700-italic'].map(
  (cut) => `node_modules/@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-${cut}`,
)

/** The shared font that a file is of, whichever of its two endings the file has; nothing for any other file. */
export const sharedFont = (file: string): string | undefined => SHARED_FONTS.find((font) => file === `${font}.woff` || file === `${font}.woff2`)
