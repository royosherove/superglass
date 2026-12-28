/**
 * Where the slots of a definition file stand that has more of them than fit beside its line, and the ways of the
 * connectors that lead to them. A block is laid in rows that are read as lines of text, so the order of the file
 * is the reading order of the drawing. The slots stand half a step east of the stations: what a station uses runs
 * straight south from it, between two columns. In the free space before each row every shape has a lane of its own,
 * in which its connectors turn, so that a line on the drawing belongs to one shape from end to end.
 */

interface Place {
  readonly x: number
  readonly z: number
}

/** A connector that begins on the south side and comes down on its end from the north. */
export interface Way {
  readonly fromSide: 's'
  readonly fromOffset?: number
  readonly toSide: 'n'
  readonly waypoints: readonly Place[]
}

/** From one shape of a row to the next, and from one row to the next where no lane lies between them. */
export const APART = 300
/** The shapes of a block, or of the standing checks, that stand in one row however short the line is. */
export const ONE_ROW = 6
/** The first lane is this far south of the middle of the row before it, clear of its names; a lane from the next; the last lane from the row after it. */
const LANE = { after: 150, apart: 30, before: 120 } as const
/** The part of a window in which a drawing stands is about this many times as wide as it is high. */
const WINDOW = 2
/** A slot that uses another leaves at this part of half its side, beside the connectors that come down on the slot under it. */
const SLOT_OUT = 0.5
const HALF_SIDE = 48
/** Where the ways of slots pass between two columns, from the middle: clear of the way of a station and of the names. */
const PASSES = [-24, 48, -48, 72, -72] as const

/** A shape of the line that may use a slot: how far east it stands, and by which part of half its side its connectors leave it. */
export interface Stand {
  readonly id: string
  readonly x: number
  readonly out?: number
}

/** What is laid: the shapes of the line, how far south the line reaches, the slots of each block, how many standing checks follow, and who uses what. */
export interface ToLay {
  readonly line: readonly Stand[]
  readonly south: number
  readonly blocks: ReadonlyArray<readonly string[]>
  readonly checks: number
  readonly uses: ReadonlyArray<readonly [from: string, to: string]>
}

const rowsFor = (count: number, columns: number): number => Math.ceil(count / columns)
/** From one row to the next with this many lanes between them. */
const rowApart = (lanes: number): number => Math.max(APART, LANE.after + LANE.apart * (lanes - 1) + LANE.before)

/**
 * How many shapes stand in a row: of all numbers from what fits beside the line to one row for all, the one with
 * which the whole drawing is largest in a window. Of each block it is said how many shapes use its slots, and by
 * how many connectors: before a row there are at the most as many lanes as either gives for it.
 */
export function columnsFor({ line, south, blocks, checks }: Pick<ToLay, 'south' | 'checks'> & { readonly line: number; readonly blocks: ReadonlyArray<{ readonly slots: number; readonly users: number; readonly connectors: number }> }): number {
  const least = Math.max(line, ONE_ROW)
  const most = Math.max(checks, ...blocks.map((each) => each.slots))
  let best = { columns: least, scale: 0 }
  for (let columns = least; columns <= Math.max(least, most); columns += 1) {
    const high = blocks.reduce((sum, { slots, users, connectors }) => sum + rowsFor(slots, columns) * rowApart(Math.min(users, Math.ceil((connectors * columns) / Math.max(1, slots)))), APART + south + rowsFor(checks, columns) * APART)
    const scale = Math.min(WINDOW / ((columns + 1) * APART), 1 / high)
    if (scale > best.scale) best = { columns, scale }
  }
  return best.columns
}

/** The stretch that the connectors of one shape take between two rows, from its west to its east end, or between two columns, from its first to its last row. */
interface Stretch {
  readonly of: string
  readonly from: number
  readonly to: number
}

/** Stretches laid beside one another: each shape takes a place that is free again, or else a new one, so that none meets another. */
function sideBySide(stretches: readonly Stretch[]): Map<string, number> {
  const byEnd = [...stretches].sort((a, b) => a.to - b.to)
  const placed = new Map<string, number>()
  const free: number[] = []
  let [ended, places] = [0, 0]
  for (const { of, from } of [...stretches].sort((a, b) => a.from - b.from)) {
    for (; byEnd[ended].to < from; ended += 1) free.push(placed.get(byEnd[ended].of) ?? 0)
    placed.set(of, free.pop() ?? places++)
  }
  return placed
}

/** Where a slot stands: in which row of them all, and how far east. */
interface Cell {
  readonly row: number
  readonly x: number
}

/** The row and the column of each slot, block after block, and how many rows there are. */
function cellsOf(blocks: ToLay['blocks'], columns: number): { readonly blocks: ReadonlyArray<readonly Cell[]>; readonly rows: number } {
  let rows = 0
  const cells = blocks.map((slots) => {
    const first = rows
    rows += rowsFor(slots.length, columns)
    return slots.map((_, at) => ({ row: first + Math.floor(at / columns), x: APART * (at % columns) + APART / 2 }))
  })
  return { blocks: cells, rows }
}

/** A shape that uses slots: the slots, the row before which its connectors first turn, where they leave it, and where they pass from row to row. */
interface User {
  readonly id: string
  readonly ends: readonly Cell[]
  readonly first: number
  readonly out?: number
  readonly leaves: number
  readonly pass: number
}

/** Who uses the slots. A shape of the line passes straight south from where it stands; a slot passes east of its column, each beside the others that pass there. */
function usersOf(cells: ReadonlyMap<string, Cell>, line: readonly Stand[], uses: ToLay['uses']): User[] {
  const reach = new Map<string, Cell[]>()
  for (const [from, to] of uses) {
    const cell = cells.get(to)
    if (cell === undefined) continue
    const ends = reach.get(from)
    if (ends === undefined) reach.set(from, [cell])
    else ends.push(cell)
  }
  const passing = new Map<number, Stretch[]>()
  for (const [of, ends] of reach) {
    const cell = cells.get(of)
    if (cell === undefined || ends.every((end) => end.row === cell.row + 1)) continue
    const rows = [cell.row + 1, ...ends.map((end) => end.row)]
    const stretch = { of, from: Math.min(...rows), to: Math.max(...rows) }
    const there = passing.get(cell.x)
    if (there === undefined) passing.set(cell.x, [stretch])
    else there.push(stretch)
  }
  const passOf = new Map([...passing].flatMap(([x, stretches]) => [...sideBySide(stretches)].map(([id, at]): [string, number] => [id, x + APART / 2 + PASSES[at % PASSES.length]])))
  const standing = new Map(line.map((each) => [each.id, each]))
  return [...reach].flatMap(([id, ends]): User[] => {
    const [stand, cell] = [standing.get(id), cells.get(id)]
    if (stand !== undefined) {
      const leaves = stand.x + (stand.out ?? 0) * HALF_SIDE
      return [{ id, ends, first: 0, out: stand.out, leaves, pass: leaves }]
    }
    if (cell === undefined) return []
    const leaves = cell.x + SLOT_OUT * HALF_SIDE
    return [{ id, ends, first: cell.row + 1, out: SLOT_OUT, leaves, pass: passOf.get(id) ?? leaves }]
  })
}

/** What each user draws before each row, and before what follows the last one: from the westernmost to the easternmost of its turns there. */
function turnsBefore(rows: number, users: readonly User[]): Stretch[][] {
  const turns = Array.from({ length: rows + 1 }, (): Stretch[] => [])
  for (const { id, ends, first, leaves, pass } of users) {
    const xs = new Map<number, number[]>([[first, [leaves, pass]]])
    for (const { row, x } of ends) {
      const there = xs.get(row)
      if (there === undefined) xs.set(row, [pass, x])
      else there.push(x)
    }
    for (const [row, each] of xs) {
      const [from, to] = [Math.min(...each), Math.max(...each)]
      if (from < to) turns[row].push({ of: id, from, to })
    }
  }
  return turns
}

/** The places of the slots, block by block in the order they came in, the way of each connector between a shape of the line or a slot and a slot, how many stand in a row, and how far south the last row or lane reaches. */
export interface Laid {
  readonly places: ReadonlyArray<readonly Place[]>
  readonly wayOf: (from: string, to: string) => Way | undefined
  readonly columns: number
  readonly south: number
}

export function slotsInRows({ line, south, blocks, checks, uses }: ToLay): Laid {
  const usedIn = (slots: readonly string[]): { readonly slots: number; readonly users: number; readonly connectors: number } => {
    const held = new Set(slots)
    const users = uses.flatMap(([from, to]) => (held.has(to) ? [from] : []))
    return { slots: slots.length, users: new Set(users).size, connectors: users.length }
  }
  const columns = columnsFor({ line: line.length, south, checks, blocks: blocks.map(usedIn) })
  const { blocks: laid, rows } = cellsOf(blocks, columns)
  const cells = new Map(blocks.flatMap((slots, of) => slots.map((id, at): [string, Cell] => [id, laid[of][at]])))
  const users = usersOf(cells, line, uses)

  /* From north to south: the lanes before a row, then the row. */
  const rowAt: number[] = []
  const laneAt: Array<ReadonlyMap<string, number>> = []
  let last = south
  turnsBefore(rows, users).forEach((turns, row) => {
    const lanes = sideBySide(turns)
    const north = last + LANE.after
    laneAt.push(new Map([...lanes].map(([of, at]) => [of, north + LANE.apart * at])))
    const apart = rowApart(new Set(lanes.values()).size)
    last += row < rows ? apart : lanes.size > 0 ? apart - APART : 0
    rowAt.push(last)
  })

  const userAt = new Map(users.map((each) => [each.id, each]))
  const wayOf = (from: string, to: string): Way | undefined => {
    const [user, end] = [userAt.get(from), cells.get(to)]
    if (user === undefined || end === undefined) return undefined
    const { first, out, leaves, pass } = user
    const turn = { x: end.x, z: laneAt[end.row].get(from) ?? 0 }
    const round = end.row === first || pass === leaves ? [] : [{ x: pass, z: laneAt[first].get(from) ?? 0 }, { x: pass, z: turn.z }]
    return { fromSide: 's', ...(out === undefined ? {} : { fromOffset: out }), toSide: 'n', waypoints: [...round, turn] }
  }
  return { places: laid.map((block) => block.map(({ row, x }) => ({ x, z: rowAt[row] }))), wayOf, columns, south: last }
}
