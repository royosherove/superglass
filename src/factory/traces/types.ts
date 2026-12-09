import type { FactoryRun, RecordedFacts, Seconds, StationId } from '../../model/types'
import type { TraceLimits } from './limits'

/**
 * A trace file becomes a recorded run: the types every seat of the feature shares (docs/traces.md).
 *
 * Three steps, each pure: `readTraceFile` (the text of a file becomes spans, with everything that was left out
 * counted), `placeTrace` (each NAME of the trace gets a shape of the drawing, or none) and `recordOf` (a
 * `FactoryRun` with `source: 'recorded'`, and a report of what the record has no field for).
 */

/** What a span is, which decides the name its row of the table goes by. */
export type SpanWhat = 'agent' | 'tool' | 'model' | 'step'

/** One span of a file as it was read: what placing and the record need of it. Nothing that was SAID in the run is here. */
export interface ReadSpan {
  /** The trace's id and the span's own: opaque text in lower case. '' where the file gave none. */
  trace: string
  id: string
  /** Its place in `TraceFile.spans` of the span over it; -1 where it has none in this file. */
  parent: number
  /** It names a parent that is not in this file. */
  orphan: boolean
  what: SpanWhat
  /** The name its row goes by, as it is kept: one line, cut to the limit with its true length. */
  name: string
  /** Where that name was cut: this folder's hash of the whole of it, so that two long names that are kept alike are still two rows. Absent: kept whole. */
  cut?: string
  /** That name whole, folded: what it is compared by. */
  fold: string
  /** The span's own name, as it is kept. */
  said: string
  /** The resource's `service.name`, as it is kept, and folded. '' where there is none, and for a call out of the program (of an AWS service; in X-Ray of any other too): such a span is not of the service that made it. */
  service: string
  serviceFold: string
  /** The AWS service it calls (`rpc.service` where `rpc.system` is `aws-api`). '' where it calls none. */
  aws: string
  /** Who serves the model (`gen_ai.provider.name`, else `gen_ai.system`), in lower case. '' where not said. */
  provider: string
  /** The trace's own word for its shape (`superglass.shape`): a shape's id or its text. '' where not said. */
  shape: string
  /** Why the trace says it stands there (`superglass.why`): one line, cut. Absent where not said. */
  why?: string
  /** Superglass added this span to the file's own (`superglass.added`): a call that no span of the file records. Absent where it did not. */
  added?: true
  /** Seconds from the file's 0. `end` null: it never ended. */
  start: Seconds
  end: Seconds | null
  failed: boolean
  /** A failure's words: the status message, else the exception's. One line, cut. */
  words: string
  /** Tokens in and out, and a count that came as a total alone. Null: not said. */
  in: number | null
  out: number | null
  total: number | null
  /** Dollars, where the span says them. Null: not said. */
  cost: number | null
}

/** What was left out or read otherwise than written, each a count and one sentence (`sayLeft`). Never in silence. */
export type LeftWhat =
  | 'line' // a line that is not JSON
  | 'segment' // a segment of an X-Ray trace whose document is not JSON
  | 'notTraces' // a line of metrics or logs in a file of traces
  | 'time' // a time that cannot be used
  | 'far' // more than the limit of days from the rest
  | 'noEnd' // no end: read as still open
  | 'endFirst' // an end before its start: read with no length
  | 'parent' // a parent that is not in this file
  | 'under' // a span shown under the span that was open when it began, though no span over it has a shape
  | 'tokensNoShape' // tokens that only spans with no shape say: `count` is the tokens
  | 'costNoShape' // a cost that only spans with no shape say: `count` is the dollars
  | 'twice' // a span that is there twice: the first counts
  | 'ring' // a ring of parents, cut at the span that began first
  | 'limit' // spans past the limit
  | 'attributes' // spans with more attributes than are looked at
  | 'deep' // calls deeper than is shown, added to the call above
  | 'names' // names past the limit of the table: they are one row with no shape
  | 'noRow' // of a saved record: placed spans whose names found no room in its table (`count` is the spans)
  | 'pairs' // pairs with no connector past the limit of the list
  | 'noWork' // traces of which nothing is placed

export interface Left {
  what: LeftWhat
  count: number
  /** 'line': the numbers of the first such lines, from 1. */
  at?: number[]
  /** 'parent': how many of them are shown under the span that was open when they began. */
  under?: number
  /** 'limit', 'deep', 'names', 'pairs', 'far', 'attributes': the limit that was met. */
  limit?: number
}

/** A file that was read. */
export interface TraceFile {
  from: 'otlp' | 'xray'
  /** The file's base name as it is kept (one line, cut), never a path. */
  name: string
  /** The name without its ending, as a scenario's name is written: what the record is called. "A recorded run" where nothing is left of it. */
  title: string
  /** This folder's own hash of the text. */
  hash: string
  /** The instant of 0, as ISO text in UTC. */
  startedAt: string
  /** The file says of itself that no system wrote it (`superglass.made_up` on a resource). */
  madeUp: boolean
  /** The spans that were read, in the file's order. */
  spans: readonly ReadSpan[]
  /** How many spans the file holds (those left out among them), and how many traces the spans read are of. */
  found: number
  traces: number
  left: readonly Left[]
}

/** Why a text was not read, or why no record was made of it. `say` is the whole sentence, safe to show: it never quotes the file. */
export type RefusalWhy =
  | 'tooLarge'
  | 'notText'
  | 'empty'
  | 'xray'
  | 'cloudwatch'
  | 'simulatedRun'
  | 'recordedRun'
  | 'runUnsound'
  | 'runNewer'
  | 'notARun'
  | 'diagram'
  | 'jaeger'
  | 'tempo'
  | 'console'
  | 'metrics'
  | 'none'
  | 'noSpans'
  | 'nothingPlaced'
  | 'noSuchTrace'

export interface Refusal {
  refused: true
  why: RefusalWhy
  say: string
  /** 'nothingPlaced': the table and the counts, so that the door can ask. */
  report?: TraceReport
}

/** How a name came to its shape: the rule that placed it. 'none': no shape. */
export type PlacedHow = 'you' | 'kept' | 'trace' | 'name' | 'service' | 'aws' | 'provider' | 'kind' | 'none'

/** One row of the table: one NAME of the trace. All its spans go to one shape. */
export interface PlacingRow {
  /** What the row is told apart by, for `choices`: never shown. */
  key: string
  what: SpanWhat
  /** The name as it is kept. '' for the one row that stands for the names past the limit. */
  name: string
  spans: number
  shape: StationId | null
  how: PlacedHow
  /** Placed by a rule that guesses (its service's name, its AWS service, who serves it, its kind). */
  guess: boolean
  /** Why it has no shape, where there is a reason: "3 shapes are called Search". */
  why?: string
  /** The row that stands for the names past the limit: how many names. */
  more?: number
}

export interface Placing {
  rows: readonly PlacingRow[]
  /** For each span of the file, in its order: the place of its row in `rows`. */
  of: Int32Array
  /**
   * For each row, in the order of `rows`: its name whole and folded, as it was compared ('' for the row that
   * stands for the names past the limit). A row's `name` is the name as it is kept, and a name that was cut is
   * compared whole: `namesToKeep` holds names against one another by this. Absent in a placing that was not made
   * by `placeTrace`: the kept name is folded then.
   */
  folds?: readonly string[]
  /** The names that are in the one row with no shape that stands for the names past the limit, each whole and folded. Absent where there is no such row. */
  restFolds?: readonly string[]
  /** This folder's own hash of which name went where. */
  hash: string
}

/**
 * What a recorded run says of itself and the record has no other field for: the model's own (`FactoryRun.recorded`,
 * src/model/types.ts), passed on under the name every seat of the feature reads it by. `recordOf` writes it into
 * the run, within the limits of a saved record, and the report carries it whole.
 */
export type { RecordedFacts }

/** A row of `RecordedFacts.names` and one of `noConnector`. */
export type RecordedName = RecordedFacts['names'][number]
export type NoConnector = RecordedFacts['noConnector'][number]

/** One run of the file, for "this piece of work alone". */
export interface TraceListed {
  /** The trace's id: what `recordOf` takes as `only`. */
  id: string
  /** The first stop's name in the table; '' where nothing of it is placed. */
  name: string
  /** From the record's 0, and how long it took. Null: a span of it never ended. */
  start: Seconds
  length: Seconds | null
  /** The spans of the file that are of it, placed or not. In a report made again from a saved record (`reportOf`): its visits in the record, which is all a record says of it. */
  spans: number
  /** The piece of work it is in the record (`RunItem.case`). Null: nothing of it is placed. */
  item: number | null
}

/** Everything a reader says of a recorded run that the record has no field for. */
export interface TraceReport {
  recorded: RecordedFacts
  /** The table as it was applied, with what the door needs to ask again. */
  rows: readonly PlacingRow[]
  /** Each work span's own name, by the span's id in the record. */
  said: Record<number, string>
  left: readonly Left[]
  /** The runs the file holds, the first of them (`TRACE_LIMITS.traces`). */
  traces: readonly TraceListed[]
  /** How long the record is, and the dollars the trace said (0 where `recorded.unknown` holds 'cost'). */
  ended: Seconds
  cost: number
  /** How long the file's own spans go on, from the first start to the last end, placed or not: what `sayFile` says. */
  length: Seconds
  /** How many of the placed spans Superglass added to the file's own (`ReadSpan.added`): what `sayPlaced` says of them. 0 for a run that was saved. */
  added: number
}

export interface TraceReading {
  run: FactoryRun
  report: TraceReport
}

export interface ReadOptions {
  limits?: Partial<TraceLimits>
}

export interface PlaceOptions extends ReadOptions {
  /** The person's word: a shape, or null for no shape, by a row's `key` or by its name. */
  choices?: ReadonlyMap<string, StationId | null>
  /** The names a person left with no shape before. */
  leftOut?: Iterable<string>
}

export interface RecordOptions extends ReadOptions {
  /** The record of ONE trace of the file, by its id, with its own 0. */
  only?: string
}

export type TraceOptions = PlaceOptions & RecordOptions

/** For a sentence that says a name of the trace: the quotes a text for a model uses. Absent: the name as it is. */
export interface SayOptions {
  quote?: (name: string) => string
}

/**
 * What `namesToKeep` answers: the fact "Trace names" of each shape as it is to be written, and the names that
 * cannot be kept: one that is not plain, one that no longer fits the fact ('room'), and one that reads as another
 * name of the trace does while the two stand in different places ('alike': kept, it would move the other; a row
 * that asks is a place too).
 *
 * A fact is answered for every shape whose fact changes. `added`: the names joined to it. `removed`: the names
 * taken out of it, because a person placed them on another shape (a name is found where exactly one shape keeps
 * it), whether or not their word can be kept there; absent where none is. `value` is the whole fact as it is to
 * be written, '' where no name is left in it: a seat then takes the fact away and writes no empty one.
 *
 * The next trace ASKS for a name that is not kept, but for one that carries `stays`: the one other shape that
 * keeps it, where a name of this trace that reads as it stands (taken out there, it would move that name). The
 * next trace puts such a name back on that shape with nothing asked, and `sayNotKept(count, stays)` says so.
 *
 * A person's "no shape" is answered too, where the words of the table are handed in (`namesToKeep(placing, graph,
 * { choices })`: a row with no shape and `how: 'you'` whose word there is null; a name that was only left out
 * before, `PlaceOptions.leftOut`, is no word said now and takes nothing out). The name leaves the facts of the
 * shapes that keep it (`removed`, with nothing in `notKept`: no fact keeps a "no shape", and none is promised),
 * but where a name of this trace that reads as it stands on the one shape that keeps it: nothing is taken out
 * there, and the name is in `notKept` with `why: 'alike'`, `stays` and `noShape`. `noShape` says whose word it
 * was. The word holds for the trace in hand, where it is among the table's words. At the next trace the name
 * stands on `stays` again for whoever reads it, the browser that heard the word too: the app hands this reader no
 * remembered name that a shape's fact keeps (the fact wins; a seat that did hand one in as
 * `PlaceOptions.leftOut` would leave it with no shape). So a seat counts such an entry into neither count of
 * `sayNotKept` and says of it, in a sentence of its own, that the diagram still keeps
 * the name.
 */
export interface NamesToKeep {
  facts: Array<{ shape: StationId; value: string; added: string[]; removed?: string[] }>
  notKept: Array<{ name: string; why: 'plain' | 'room' | 'alike'; stays?: StationId; noShape?: true }>
}

/**
 * What `stillPlaced` finds: the shapes of the record that the drawing still has, the shapes it lost and the
 * connectors it lost, each with the name the record has for it ("a shape with no name", "a connector with no
 * name" where it had no text: never its id) and how many of the record's spans are there.
 */
export interface StillPlaced {
  here: Array<StationId>
  gone: Array<{ id: string; name: string; spans: number }>
  connectors: Array<{ id: string; name: string; spans: number }>
}

export function isRefusal(value: unknown): value is Refusal {
  return typeof value === 'object' && value !== null && (value as { refused?: unknown }).refused === true
}
