/**
 * How much of a trace file is read (docs/traces.md says the same numbers, and so does every refusal). Every
 * function that reads takes `opts.limits`, so that a test of a limit runs on small numbers.
 */
export interface TraceLimits {
  /** Characters of text: what the local server takes in one request. More is refused before anything is parsed. */
  text: number
  /** Spans read, in the file's order (the engine's limit of items). The rest are counted, and the run says 'tooBig'. */
  spans: number
  /** How deep calls are SHOWN: a call under more calls than this less one is added to the call above it, counted. */
  shown: number
  /** Attributes looked at on one span, one resource or one event. */
  attributes: number
  /** Characters a name is KEPT in, its true length among them. A name is compared whole. */
  name: number
  /** Characters of a failure's words. */
  words: number
  /** Names that ASK in the table (no shape, and no word of the person's); the rest of them are one row with no shape. A name that a rule places always has its row. */
  names: number
  /** Pairs of shapes with no connector that are listed. */
  pairs: number
  /** Runs of the file that are listed. */
  traces: number
  /** Days one record may span (a run lasts a year at most). */
  days: number
}

export const TRACE_LIMITS: TraceLimits = Object.freeze({
  text: 64 * 1024 * 1024,
  spans: 400_000,
  shown: 64,
  attributes: 1_000,
  name: 200,
  words: 2_000,
  names: 2_000,
  pairs: 500,
  traces: 2_000,
  days: 366,
})

/** The limits to read with: the ones handed in, each over the usual one. */
export function limitsOf(given?: Partial<TraceLimits>): TraceLimits {
  return given ? { ...TRACE_LIMITS, ...given } : TRACE_LIMITS
}
