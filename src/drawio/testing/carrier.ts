/**
 * Pictures of a test's own make that carry a draw.io file as draw.io saves one in an SVG: in the attribute
 * `content` of the picture's own element, under the escapes of XML.
 */

/** What stands before the element: a declaration, a comment and a doctype with no bracketed part. */
export const BEFORE = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Drawn by hand for a row. -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n'

/** The attributes of the element that say how large the picture is. */
export const SIZE = 'xmlns="http://www.w3.org/2000/svg" width="121px" height="61px" viewBox="-0.5 -0.5 121 61"'

const DRAWN = '<rect x="0" y="0" width="120" height="60" fill="#ffffff" stroke="#000000"/>'

/** An SVG picture whose own element has these attributes. */
export const pictureOf = (attributes: string, before = BEFORE, inside = DRAWN): string => `${before}<svg ${attributes}>${inside}</svg>`

/** A picture that carries `value`, written as it stands in the file, in one of the two quotes. */
export const carrier = (value: string, quote = '"', before = BEFORE): string => pictureOf(`${SIZE} content=${quote}${value}${quote}`, before)

/** A text as the value of the attribute: the three marks of XML, the double quote and the line feed under their escapes. */
export const asValue = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;')

/** A picture that carries a draw.io file. */
export const carrying = (drawing: string): string => carrier(asValue(drawing))

/** A draw.io file under the escapes, as short as one is told by. */
export const FILE_VALUE = '&lt;mxfile host=&quot;hand&quot;&gt;&lt;diagram name=&quot;Page-1&quot;&gt;&lt;/diagram&gt;&lt;/mxfile&gt;'

/**
 * Bytes that count each time one of them is read by its place. Whoever reads them through a method of the
 * platform is not counted: the walks that are held by a count read by place alone.
 */
export function counting(bytes: Uint8Array): { bytes: Uint8Array; looked: () => number } {
  let looked = 0
  const isPlace = (key: string | symbol): boolean => typeof key === 'string' && key.charCodeAt(0) >= 0x30 && key.charCodeAt(0) <= 0x39
  const counted = new Proxy(bytes, {
    get(target, key) {
      if (isPlace(key)) looked++
      const held: unknown = Reflect.get(target, key)
      return typeof held === 'function' ? held.bind(target) : held
    },
  })
  return { bytes: counted, looked: () => looked }
}

/** Whole numbers from 0 up to, not with, a bound: the same row for the same seed, on every machine. */
export function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0 || 1
  return (below) => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state % below
  }
}
