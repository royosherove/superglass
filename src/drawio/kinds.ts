/** What a diagram does not carry of a draw.io file, as the kinds that a message counts. One list, in the order in which two equal counts are said. */
export const LEFT_OUT_KINDS = ['icons', 'pictures', 'otherShapes', 'nowZones', 'styles', 'looseConnectors', 'links', 'merged', 'notRead'] as const

export type LeftOutKind = (typeof LEFT_OUT_KINDS)[number]

/** How many things of one kind were left out. */
export interface LeftOut {
  kind: LeftOutKind
  count: number
}

/** The count of each kind while a file is read. */
export type Tally = Record<LeftOutKind, number>

export const emptyTally = (): Tally => ({ icons: 0, pictures: 0, otherShapes: 0, nowZones: 0, styles: 0, looseConnectors: 0, links: 0, merged: 0, notRead: 0 })

/** The kinds that count something, the larger count first, and in the order of the list where two are equal. */
export function leftOutOf(tally: Tally): LeftOut[] {
  return LEFT_OUT_KINDS.map((kind) => ({ kind, count: tally[kind] }))
    .filter((one) => one.count > 0)
    .sort((a, b) => b.count - a.count)
}
