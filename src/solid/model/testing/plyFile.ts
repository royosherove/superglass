/**
 * FOR TESTS ALONE: a PLY file that a case makes for itself, byte by byte, in any of its three forms, so that no
 * case reads a file from anywhere. The writer writes whatever it is told, a header that lies too.
 */
export type PlyForm = 'ascii' | 'binary_little_endian' | 'binary_big_endian'

export const PLY_FORMS: PlyForm[] = ['ascii', 'binary_little_endian', 'binary_big_endian']

/** One value of a row: a number, or the entries of a list. */
export type PlyValue = number | number[]

export interface PlyElement {
  name: string
  /** Its properties as a header writes them: `float x`, `list uchar int vertex_indices`. */
  properties: string[]
  rows: PlyValue[][]
  /** The count the header says, where it is not the count of the rows that are written. */
  says?: number
}

export interface PlyWays {
  lineEnd?: string
  /** Lines of the header between `format` and the first element. */
  remarks?: string[]
}

type Write = (view: DataView, at: number, value: number, little: boolean) => void

const int8: [number, Write] = [1, (view, at, value) => view.setInt8(at, value)]
const uint8: [number, Write] = [1, (view, at, value) => view.setUint8(at, value)]
const int16: [number, Write] = [2, (view, at, value, little) => view.setInt16(at, value, little)]
const uint16: [number, Write] = [2, (view, at, value, little) => view.setUint16(at, value, little)]
const int32: [number, Write] = [4, (view, at, value, little) => view.setInt32(at, value, little)]
const uint32: [number, Write] = [4, (view, at, value, little) => view.setUint32(at, value, little)]
const float32: [number, Write] = [4, (view, at, value, little) => view.setFloat32(at, value, little)]
const float64: [number, Write] = [8, (view, at, value, little) => view.setFloat64(at, value, little)]

const TYPES: Record<string, [number, Write]> = {
  char: int8,
  int8,
  uchar: uint8,
  uint8,
  short: int16,
  int16,
  ushort: uint16,
  uint16,
  int: int32,
  int32,
  uint: uint32,
  uint32,
  float: float32,
  float32,
  double: float64,
  float64,
}

/** The header of these elements, to the end of its last line. */
export function plyHeader(form: string, elements: PlyElement[], { lineEnd = '\n', remarks = [] }: PlyWays = {}): string {
  const lines = ['ply', `format ${form} 1.0`, ...remarks]
  for (const { name, properties, rows, says } of elements) lines.push(`element ${name} ${says ?? rows.length}`, ...properties.map((property) => `property ${property}`))
  return [...lines, 'end_header'].join(lineEnd) + lineEnd
}

/** The types of a property's numbers: of its one number, or of a list's count and of its entries. */
const typesOf = (property: string): string[] => property.split(' ').slice(property.startsWith('list ') ? 1 : 0, -1)

function binaryRows(elements: PlyElement[], little: boolean): Uint8Array<ArrayBuffer> {
  const written: Array<[string, number]> = []
  for (const { properties, rows } of elements) {
    for (const row of rows) {
      row.forEach((value, at) => {
        const types = typesOf(properties[at])
        if (typeof value === 'number') written.push([types[0], value])
        else {
          written.push([types[0], value.length])
          for (const entry of value) written.push([types[1], entry])
        }
      })
    }
  }
  const bytes = new Uint8Array(written.reduce((sum, [type]) => sum + TYPES[type][0], 0))
  const view = new DataView(bytes.buffer)
  let at = 0
  for (const [type, value] of written) {
    TYPES[type][1](view, at, value, little)
    at += TYPES[type][0]
  }
  return bytes
}

function textRows(elements: PlyElement[], lineEnd: string): string {
  const lines = elements.flatMap(({ rows }) => rows.map((row) => row.flatMap((value) => (typeof value === 'number' ? [value] : [value.length, ...value])).join(' ')))
  return lines.length > 0 ? lines.join(lineEnd) + lineEnd : ''
}

/** A PLY file of these elements, as a program writes one. */
export function plyFile(form: PlyForm, elements: PlyElement[], ways: PlyWays = {}): Blob {
  const header = plyHeader(form, elements, ways)
  return new Blob([header, form === 'ascii' ? textRows(elements, ways.lineEnd ?? '\n') : binaryRows(elements, form === 'binary_little_endian')])
}

/** How a mesh is written: a colour for the vertex at a place (red, green and blue from 0 to 255), as bytes or as floats from 0 to 1. */
export interface MeshWays {
  colourAt?: (x: number, y: number, z: number) => number[]
  floats?: boolean
}

/**
 * These triangles (nine numbers each) as the two elements of a PLY: a corner that several triangles share is one
 * vertex, and every triangle is a face of three corners, in the order given.
 */
export function meshOf(corners: ArrayLike<number>, { colourAt, floats = false }: MeshWays = {}): PlyElement[] {
  const numbers = new Map<string, number>()
  const vertices: number[][] = []
  const faces: number[][][] = []
  for (let at = 0; at < corners.length; at += 9) {
    const face: number[] = []
    for (let corner = at; corner < at + 9; corner += 3) {
      const place = [corners[corner], corners[corner + 1], corners[corner + 2]]
      const key = place.join(' ')
      if (!numbers.has(key)) {
        numbers.set(key, vertices.length)
        const colour = colourAt ? colourAt(place[0], place[1], place[2]) : []
        vertices.push([...place, ...(floats ? colour.map((part) => part / 255) : colour)])
      }
      face.push(numbers.get(key) as number)
    }
    faces.push([face])
  }
  const colourType = floats ? 'float' : 'uchar'
  const colours = colourAt ? [`${colourType} red`, `${colourType} green`, `${colourType} blue`] : []
  return [
    { name: 'vertex', properties: ['float x', 'float y', 'float z', ...colours], rows: vertices },
    { name: 'face', properties: ['list uchar int vertex_indices'], rows: faces },
  ]
}
