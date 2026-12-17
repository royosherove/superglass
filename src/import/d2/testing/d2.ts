import { expect } from 'vitest'
import { leftOutOf } from '../../leftOut'
import { IMPORT_LIMITS } from '../../limits'
import type { LeftOut, Refused } from '../../result'
import type { Walked } from '../drawn'
import type { Drawn } from '../../laid'
import { drawnFrom } from '../read'

/** The bytes of a D2 text that a row writes. */
export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

/** Lines of D2, one entry each. */
export const d2 = (...lines: string[]): string => lines.join('\n')

/** What the reader makes of bytes before the drawing is laid out: the bounds of a file first, then the walk. */
export const readBytes = (bytes: Uint8Array): Promise<Walked> => drawnFrom(bytes)

const counts = (leftOut: LeftOut[]): Record<string, number> => Object.fromEntries(leftOut.map(({ kind, count }) => [kind, count]))

/** The drawing of a text that is opened, with what it leaves out as a record of counts. */
export async function drawing(text: string): Promise<Drawn & { parts: number; leftOut: Record<string, number> }> {
  const read = await drawnFrom(bytesOf(text))
  if ('refused' in read) throw new Error(`The text was refused: ${read.refused.kind}`)
  return { ...read.drawn, parts: read.counts.parts, leftOut: counts(leftOutOf(read.leftOut)) }
}

/** The refusal of a text that is not opened. */
export async function refusal(text: string): Promise<Refused> {
  const read = await drawnFrom(bytesOf(text))
  expect(read).toHaveProperty('refused')
  return 'refused' in read ? read.refused : { kind: 'notThis' }
}

/** The labels of the shapes of a drawing, in their order. */
export const labels = (drawn: Drawn): string[] => drawn.shapes.map((shape) => shape.label)

/** The connectors of a drawing as `from > to`, by the labels of their ends. */
export function joins(drawn: Drawn): string[] {
  const name = (end: Drawn['connectors'][number]['from']): string => ('shape' in end ? drawn.shapes[end.shape]?.label : drawn.zones[end.zone]?.label) ?? '?'
  return drawn.connectors.map((connector) => `${name(connector.from)} > ${name(connector.to)}`)
}

/** A text at every bound that opens: zones as deep as they go, as many shapes and connectors as open, long keys, labels and comments. */
export function atEveryBound(shapes: number): string {
  const deep = IMPORT_LIMITS.zonesDeep
  const key = (nth: number): string => `k${nth}${'x'.repeat(40)}`
  const tower = `${Array.from({ length: deep }, (_, nth) => `z${nth}: {`).join(' ')} ${Array.from({ length: shapes - deep }, (_, nth) => `${key(nth)}: "${'label '.repeat(20)}" { shape: cloud; style.fill: red }`).join('\n')} ${'}'.repeat(deep)}`
  const path = Array.from({ length: deep }, (_, nth) => `z${nth}`).join('.')
  const lines = Array.from({ length: shapes - deep - 1 }, (_, nth) => `${path}.${key(nth)} -> ${path}.${key(nth + 1)}: sends { style.stroke-dash: 2 } # a comment`)
  return `${tower}\n${lines.join('\n')}\n`
}
