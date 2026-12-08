/**
 * The colour a line of a chart is drawn in on the dock's ground (docs/design/ai-factory-simulate.md, 10.1,
 * "Rules for the charts"). Pure: colours come in as `#rgb`, `#rrggbb` or `rgb(r, g, b)` and go out as given, or
 * as `#rrggbb`.
 */

type Rgb = readonly [number, number, number]

/** A line must stand out from the ground by this much to be drawn in a colour of its own (the contrast of two colours runs from 1 to 21). */
export const STANDS_OUT = 3

/** A colour's red, green and blue from 0 to 255. Null for what is no colour this file reads, and for a colour that is see-through: what shows is then not that colour. */
function rgbOf(color: string | null | undefined): Rgb | null {
  if (typeof color !== 'string') return null
  const text = color.trim()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join('') : hex[1]
    return [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16)) as unknown as Rgb
  }
  const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)\s*(?:[,/]\s*(\d*\.?\d+)(%?)\s*)?\)$/i.exec(text)
  if (!rgb) return null
  if (rgb[4] !== undefined && Number(rgb[4]) / (rgb[5] === '%' ? 100 : 1) < 1) return null
  const parts = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  return parts.every((part) => part >= 0 && part <= 255) ? (parts as unknown as Rgb) : null
}

function hexOf(rgb: Rgb): string {
  return `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`
}

/** How light a colour is, from 0 (black) to 1 (white), as the eye weighs red, green and blue. */
function lightness(rgb: Rgb): number {
  const [r, g, b] = rgb.map((part) => {
    const share = part / 255
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastOf(a: Rgb, b: Rgb): number {
  const [light, dark] = [lightness(a), lightness(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** How far two colours stand apart, from 1 (the same lightness) to 21 (black on white). Null when one of them is no colour this file reads. */
export function contrast(a: string | null | undefined, b: string | null | undefined): number | null {
  const x = rgbOf(a)
  const y = rgbOf(b)
  return x && y ? contrastOf(x, y) : null
}

/**
 * The colour of a shape's line: the shape's fill when it stands out from the dock's ground by three to one,
 * else the text colour. A shape with no fill, and a fill or a ground that cannot be read, give the text colour too.
 */
export function chartColor(fill: string | null | undefined, ground: string, text: string): string {
  const stands = contrast(fill, ground)
  return typeof fill === 'string' && stands !== null && stands >= STANDS_OUT ? fill : text
}

/**
 * The colour of a line that stands for an outcome's tone (done, failed): the tone's own colour where it stands
 * out from the ground by three to one, else that colour moved towards the text colour, a tenth at a time,
 * until it does. So green stays a green on a light ground, only darker. With a ground or a text colour that
 * cannot be read the tone's colour is left as it is.
 */
export function toneColor(tone: string, ground: string, text: string): string {
  const from = rgbOf(tone)
  const on = rgbOf(ground)
  const towards = rgbOf(text)
  if (!from || !on || !towards) return tone
  for (let tenths = 0; tenths <= 10; tenths++) {
    const share = tenths / 10
    const mixed = from.map((part, i) => part + (towards[i] - part) * share) as unknown as Rgb
    if (contrastOf(mixed, on) >= STANDS_OUT) return tenths === 0 ? tone : hexOf(mixed)
  }
  return text
}

/**
 * The colour a shape's line is drawn in beside the other lines of its chart. Where the shape's fill stands out
 * from the ground it is the fill, as `chartColor` has it. Where it does not, the fill is moved towards the text
 * colour until it does, as a tone is, in place of the text colour itself: two pale shapes are then two lines of
 * two colours, each still a shade of its shape's own, and not two lines in the colour of the text. A shape with
 * no fill, and a fill, a ground or a text colour that cannot be read, are left to `chartColor`.
 */
export function lineColor(fill: string | null | undefined, ground: string, text: string): string {
  if (typeof fill !== 'string' || !rgbOf(fill) || !rgbOf(ground) || !rgbOf(text)) return chartColor(fill, ground, text)
  return toneColor(fill, ground, text)
}
