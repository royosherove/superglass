import boldItalic from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-700-italic.woff?url'
import bold from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-700-normal.woff?url'
import italic from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-500-italic.woff?url'
import regular from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-500-normal.woff?url'
import monoBold from '../assets/fonts/dejavu-sans-mono/DejaVuSansMono-Bold.ttf?url'
import monoRegular from '../assets/fonts/dejavu-sans-mono/DejaVuSansMono.ttf?url'
// Never inlined: the licence is a file of the build, beside the font's.
import monoLicence from '../assets/fonts/dejavu-sans-mono/LICENSE.txt?no-inline'
import { isBrandType } from '../look/brandType'
import type { WordFont } from '../look/brandType'
import type { ShapeFont } from '../model/types'

/**
 * Font files for text drawn in the 3D scene (troika / drei <Text>), bundled with the app. Use
 * `labelFont(bold, italic)` as the `font` prop.
 *
 * They hold Latin alone, and for any other character the text renderer fetches a font from a public CDN. So
 * a text goes to it only when `needsSystemFont` (nodes/labelText.ts) says these files draw all of it; the rest
 * is painted with the system's fonts (nodes/systemText.tsx). textRenderer.test.ts holds every place to that.
 */
export const LABEL_FONTS = { regular, bold, italic, boldItalic } as const

/**
 * DejaVu Sans Mono, for a shape whose words are set in the monospace font (src/look/mono.ts): the regular and the
 * bold cut alone, so slanted words in it stand upright.
 */
const MONO_FONTS: typeof LABEL_FONTS = { regular: monoRegular, bold: monoBold, italic: monoRegular, boldItalic: monoBold }

/**
 * The font's licence, which must be "included in all copies": named here so that every build and every release
 * carries the file as an asset beside the font's own.
 */
export const MONO_FONT_LICENCE: string = monoLicence

export function labelFont(isBold: boolean, isItalic: boolean, font?: ShapeFont): string {
  const fonts = font === 'mono' ? MONO_FONTS : LABEL_FONTS
  if (isBold && isItalic) return fonts.boldItalic
  if (isBold) return fonts.bold
  if (isItalic) return fonts.italic
  return fonts.regular
}

/** The font files that a text on the stage has been drawn with since the page opened: the text renderer has read them. */
const fontsRead = new Set<string>()

/** A text in this font file is on the stage, so the file is read. */
export function noteFontRead(file: string): void {
  fontsRead.add(file)
}

/** Whether a text in this font file can go on the stage at once. The first text of a file waits until it is read. */
export function fontIsRead(file: string): boolean {
  return fontsRead.has(file)
}

/** CSS font-family matching the 3D label font, for HTML that must line up with it (the inline label editor). */
export const LABEL_FONT_FAMILY = "'Barlow Semi Condensed', 'Barlow', system-ui, sans-serif"

/** The same for the monospace font: its faces are declared in src/assets/fonts/dejavu-sans-mono/mono.css. */
const MONO_FONT_FAMILY = "'DejaVu Sans Mono', ui-monospace, monospace"

/** CSS font-family of a shape's words, by the font its style asks for, or by that of the brand of its drawing. */
export function labelFontFamily(font?: WordFont): string {
  if (isBrandType(font)) return `'${font.id}', ${LABEL_FONT_FAMILY}`
  return font === 'mono' ? MONO_FONT_FAMILY : LABEL_FONT_FAMILY
}
