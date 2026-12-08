import type { FactoryRun, LinkId, Seconds, StationId } from '../model/types'
import { markOnLeaving } from './firstMark'

/**
 * Which mark a piece of work carries at a moment of a run: a person chooses the colour of what comes out
 * of a shape, and it stays the same so that the work is easy to follow. Read for the drawing from the
 * run's record and from which shapes are marked, and from nothing else: the engine knows nothing of marks, so
 * no number of a run moves with one, and a mark that is set, changed or taken away simulates nothing again.
 *
 * The rule (./firstMark.ts has it, for Basic's dots too). Work takes the mark of the FIRST marked shape it
 * leaves and keeps it through every later shape, whatever kind it becomes and whatever else is marked on its
 * way: a mark says where work came from. It LEAVES a shape when it sets out along a connector from it (an
 * answer on its way back leaves the shape that was called), and when it is next somewhere that is neither that
 * shape nor inside it (work that comes out of a diagram has left the last shape it stood at in there). What is
 * done on its behalf starts with the mark it carries at that moment: a call made for it, a copy where a shape
 * sends to all.
 *
 * A moment is more than the clock. A hop takes no time and neither does the visit of some shapes, so one
 * instant may hold several hops of a piece, and the picture of a step shows the piece before some of them. A
 * piece is therefore asked for with where the picture draws it (`Drawn`), and carries what it had got to there.
 */

/** What the rule reads of a factory: where each connector leads from and to. The engine's `FactoryGraph` is one. */
export interface MarkWays {
  links: ReadonlyMap<LinkId, { from: StationId; to: StationId }>
}

/** Where a picture draws a piece of work: on its way along a connector (an answer goes back along it), or at a shape. */
export type Drawn = { link: LinkId; back: boolean } | { shape: StationId }

/** The marks that the work of one record carries, read for one set of marked shapes. */
export interface CarriedMarks {
  /**
   * The marked shape whose mark this item carries at this moment; null where it carries none. `drawn` is where
   * the picture of that moment has the item: on a connector it carries what it set out along it with, at a
   * shape what it came there with, until it leaves. Absent: by the clock alone, every hop of the moment made.
   */
  at: (item: number, time: Seconds, drawn?: Drawn) => StationId | null
  /**
   * The marked shapes whose marks work of the record wears, in the order work first took them. A marked shape
   * that only marked work has left is not among them: nothing wears its mark.
   */
  worn: () => readonly StationId[]
  /**
   * True while these are the marks of this record and these marked shapes. The ways are the record's own: a
   * record is worked out for one factory, and a drawing whose connectors lead elsewhere gets another record.
   */
  of: (run: FactoryRun, marked: ReadonlySet<StationId>) => boolean
}

function sameShapes(a: ReadonlySet<StationId>, b: ReadonlySet<StationId>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/** True when a place of a record (a shape or a connector) is that shape or somewhere in the diagram inside it. */
function within(place: StationId | LinkId, shape: StationId): boolean {
  return place === shape || place.startsWith(`${shape}/`)
}

/**
 * The marks the work of `run` carries where the shapes `marked` are marked (by the ids a run knows shapes by).
 * A record that is still being worked out grows: what it has gained is read when the marks are next asked for.
 */
export function carriedMarks(run: FactoryRun, ways: MarkWays, marked: ReadonlySet<StationId>): CarriedMarks {
  /** For each item that wears a mark: from which span of the record on, and the marked shape whose mark it is. */
  const taken = new Map<number, { span: number; shape: StationId }>()
  /** Each item's own spans as places in the record, in its order. A unit in use is not among them. */
  const own = new Map<number, number[]>()
  /** The shape each item stood at last, until it has left it. */
  const stood = new Map<number, StationId>()
  const worn: StationId[] = []
  let readItems = 0
  let readSpans = 0
  const parents = new Map<number, number>()

  /**
   * An item is offered the mark of a marked shape at this span of the record: as it leaves the shape, or as it
   * starts for work that wears that mark. The rule says what it wears from there on: the first mark stays.
   */
  const take = (item: number, span: number, shape: StationId): void => {
    const before = taken.get(item)?.shape ?? null
    const after = markOnLeaving(before, shape)
    if (after === before) return
    taken.set(item, { span, shape: after })
    if (!worn.includes(after)) worn.push(after)
  }

  /** The shape a hop leaves and the one it leads to; undefined for a connector the factory does not have. */
  const endsOf = (link: LinkId, back: boolean | undefined): { origin: StationId; goal: StationId } | undefined => {
    const way = ways.links.get(link)
    if (way === undefined) return undefined
    return back ? { origin: way.to, goal: way.from } : { origin: way.from, goal: way.to }
  }

  const read = (): void => {
    if (marked.size === 0) return
    for (; readItems < run.items.length; readItems++) {
      const { id, parent } = run.items[readItems]
      if (parent !== null) parents.set(id, parent)
    }
    for (; readSpans < run.spans.length; readSpans++) {
      const span = run.spans[readSpans]
      // A unit in use is a span at the shape that lends it: the work itself has not gone there.
      if (span.via !== undefined) continue
      const { item } = span
      const mine = own.get(item)
      if (mine) mine.push(readSpans)
      else {
        own.set(item, [readSpans])
        // A call or a copy starts with what the work it was made for carries now.
        const from = taken.get(parents.get(item) ?? -1)
        if (from !== undefined) take(item, readSpans, from.shape)
      }
      const was = stood.get(item)
      if (was !== undefined && !within(span.at, was)) {
        stood.delete(item)
        if (marked.has(was)) take(item, readSpans, was)
      }
      if (span.kind !== 'move') {
        stood.set(item, span.at)
        continue
      }
      const origin = endsOf(span.at, span.back)?.origin
      if (origin !== undefined && marked.has(origin)) take(item, readSpans, origin)
    }
  }

  /** The last of an item's spans that has begun by `time`, as a place in its own list; -1 before its first. */
  const begun = (mine: readonly number[], time: Seconds): number => {
    let low = 0
    let high = mine.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (run.spans[mine[middle]].start <= time) low = middle + 1
      else high = middle
    }
    return low - 1
  }

  /** What an item carries once the record has come as far as this span; null: no mark. */
  const carriedBy = (item: number, span: number): StationId | null => {
    const mine = taken.get(item)
    return mine !== undefined && mine.span <= span ? mine.shape : null
  }

  /** How far the record has come for an item that a picture draws on a connector: its last hop along it, that way. Null: it made none. */
  const hopAlong = (mine: readonly number[], last: number, link: LinkId, back: boolean): number | null => {
    for (let i = last; i >= 0; i--) {
      const span = run.spans[mine[i]]
      if (span.kind === 'move' && span.at === link && (span.back ?? false) === back) return mine[i]
    }
    return null
  }

  /**
   * How far the record has come for an item that a picture draws at a shape: its last span there (a visit of
   * the shape or of the diagram inside it, a hop that ends there), or the span before a hop that leaves the
   * shape, which the picture has not made. Null: nothing of the record has it there.
   */
  const standingAt = (mine: readonly number[], last: number, shape: StationId): number | null => {
    for (let i = last; i >= 0; i--) {
      const at = mine[i]
      const span = run.spans[at]
      if (span.kind !== 'move') {
        if (within(span.at, shape)) return at
        continue
      }
      const ends = endsOf(span.at, span.back)
      if (ends === undefined) continue
      if (ends.origin === shape) return at - 1
      if (within(ends.goal, shape)) return at
    }
    return null
  }

  return {
    at: (item, time, drawn) => {
      read()
      const mine = taken.has(item) ? own.get(item) : undefined
      if (mine === undefined) return null
      const last = begun(mine, time)
      if (last < 0) return null
      const shown = drawn === undefined ? null : 'link' in drawn ? hopAlong(mine, last, drawn.link, drawn.back) : standingAt(mine, last, drawn.shape)
      // Drawn where nothing of the record has it: by the clock.
      return carriedBy(item, shown ?? mine[last])
    },
    worn: () => {
      read()
      return worn
    },
    of: (theRun, theMarked) => theRun === run && sameShapes(theMarked, marked),
  }
}
