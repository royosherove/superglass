/**
 * FOR TESTS ALONE: an AMF that a case makes for itself: its XML, written piece by piece, and the zip around it.
 */
import { deflated, textBytes, zipOf } from './zipFile'

/** A colour as an AMF writes one: red, green and blue from 0 to 1. */
export const amfColour = (red: number, green: number, blue: number): string => `<color><r>${red}</r><g>${green}</g><b>${blue}</b></color>`

export interface Volume {
  /** Its triangles: nine numbers each, three corners written for each. */
  corners: ArrayLike<number>
  /** What the volume says of itself: the material it is of. */
  says?: string
  /** What stands in the volume before its triangles: its colour. */
  before?: string
  /** What a triangle holds beside its corners: its colour. */
  paint?: (triangle: number) => string
  /** What a corner holds beside its place: its colour. Corners are counted within the volume. */
  cornerPaint?: (corner: number) => string
}

/** An object whose mesh has these volumes; with no id where `id` is null. `before`: what stands in the object before its mesh: its colour. */
export function amfObject(id: number | null, volumes: Volume[], before = ''): string {
  const vertices: string[] = []
  const written = volumes.map(({ corners, says = '', before: first = '', paint, cornerPaint }) => {
    const from = vertices.length
    for (let at = 0; at < corners.length; at += 3) {
      vertices.push(`<vertex><coordinates><x>${corners[at]}</x><y>${corners[at + 1]}</y><z>${corners[at + 2]}</z></coordinates>${cornerPaint?.(at / 3) ?? ''}</vertex>`)
    }
    const triangles = Array.from({ length: corners.length / 9 }, (_, n) => `<triangle><v1>${from + 3 * n}</v1><v2>${from + 3 * n + 1}</v2><v3>${from + 3 * n + 2}</v3>${paint?.(n) ?? ''}</triangle>`)
    return `<volume${says}>${first}${triangles.join('')}</volume>`
  })
  return `<object${id === null ? '' : ` id="${id}"`}>${before}<mesh><vertices>${vertices.join('')}</vertices>${written.join('')}</mesh></object>`
}

/** A copy of an object or of a constellation: how far it is moved (`deltax`, `deltay`, `deltaz`) and by how many degrees it is turned (`rx`, `ry`, `rz`). */
export const instance = (objectid: number, put: Record<string, number> = {}): string =>
  `<instance objectid="${objectid}">${Object.entries(put)
    .map(([name, value]) => `<${name}>${value}</${name}>`)
    .join('')}</instance>`

export const constellation = (id: number, instances: string[]): string => `<constellation id="${id}">${instances.join('')}</constellation>`

/** The XML of an AMF that holds this. */
export const amfXml = (inside: string): string => `<?xml version="1.0" encoding="UTF-8"?>\n<amf unit="millimeter" version="1.1">\n${inside}\n</amf>\n`

/** An AMF as it is: its XML, and nothing around it. */
export const plainAmf = (xml: string): Blob => new Blob([xml])

/** An AMF as the one entry of a zip, deflated. */
export async function zippedAmf(xml: string, name = 'part.amf'): Promise<Blob> {
  return zipOf([{ name, bytes: await deflated(textBytes(xml)), packing: 8 }])
}
