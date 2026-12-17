import type { Drawn } from '../drawn'

type Shape = Drawn['shapes'][number]
type Connector = Drawn['connectors'][number]

/** A box under a label, in a zone or in none. */
export const box = (label: string, zone?: number): Shape => ({ kind: 'box', label, ...(zone !== undefined && { zone }) })

/** A connector from one shape to another, by their places in the list. */
export const joins = (from: number, to: number): Connector => ({ from: { shape: from }, to: { shape: to } })

/** So many boxes, each joined to the next, in no zone. */
export function chain(count: number): Drawn {
  return {
    shapes: Array.from({ length: count }, (_, at) => box(`Step ${at + 1}`)),
    zones: [],
    connectors: Array.from({ length: Math.max(0, count - 1) }, (_, at) => joins(at, at + 1)),
    direction: 'right',
  }
}

/** So many zones, each in the one before, with one box in each. */
export function tower(deep: number): Drawn {
  return {
    shapes: Array.from({ length: deep }, (_, at) => box(`Floor ${at + 1}`, at)),
    zones: Array.from({ length: deep }, (_, at) => ({ label: `Zone ${at + 1}`, ...(at > 0 && { zone: at - 1 }) })),
    connectors: [],
    direction: 'right',
  }
}

/**
 * One box joined to so many others, all in the innermost of so many zones in one another (none: in no zone), with
 * two boxes more in each zone around it.
 */
export function fan(others: number, deep = 0): Drawn {
  const around = Array.from({ length: 2 * Math.max(0, deep - 1) }, (_, at) => box(`Beside ${at + 1}`, Math.floor(at / 2)))
  const first = around.length
  return {
    shapes: [...around, ...Array.from({ length: others + 1 }, (_, at) => box(`Fan ${at}`, deep > 0 ? deep - 1 : undefined))],
    zones: Array.from({ length: deep }, (_, at) => ({ label: `Zone ${at + 1}`, ...(at > 0 && { zone: at - 1 }) })),
    connectors: Array.from({ length: others }, (_, at) => joins(first, first + at + 1)),
    direction: 'right',
  }
}

/** A hundred zones, ten towers of ten, with so many boxes spread over them and so many connectors: each box to the next, then to the seventh after it. */
export function inTowers(shapes: number, connectors: number): Drawn {
  return {
    shapes: Array.from({ length: shapes }, (_, at) => box(`Box ${at + 1}`, at % 100)),
    zones: Array.from({ length: 100 }, (_, at) => ({ label: `Zone ${at + 1}`, ...(at % 10 > 0 && { zone: at - 1 }) })),
    connectors: Array.from({ length: connectors }, (_, at) => (at < shapes ? joins(at, (at + 1) % shapes) : joins(at - shapes, (at - shapes + 7) % shapes))),
    direction: 'right',
  }
}
