import type { Run } from './measure'

/** One run of the bench, as `--out` keeps it and `--compare` reads it. */
export interface BenchResult {
  /** The form of this file. */
  bench: 1
  at: string
  server: string
  agent: { id: string; name: string; version?: string }
  /** What was sent with every message beside the agent; a field left out was not sent. */
  asked: { model?: string; effort?: string; care?: string }
  /** The table of asks, by its name or its file. */
  asks: string
  times: number
  /** No page was open: the agent was told of no selection and had no page to select or show on. */
  page: false
  rows: BenchRow[]
  /** What each look at the agent's program took, one before every ask, in seconds. */
  looks: number[]
}

export interface BenchRow {
  ask: string
  example: string | null
  message: string
  runs: Run[]
}

/** Reads a file `--out` wrote. Null: it is not one. */
export function readResult(written: string): BenchResult | null {
  try {
    const result = JSON.parse(written) as Partial<BenchResult> | null
    return result !== null && result.bench === 1 && Array.isArray(result.rows) && Array.isArray(result.looks) && typeof result.agent?.name === 'string' ? (result as BenchResult) : null
  } catch {
    return null
  }
}

/** The middle value of some figures, the least and the most. */
export function spreadOf(values: readonly number[]): { middle: number; least: number; most: number } {
  const sorted = [...values].sort((a, b) => a - b)
  const half = Math.floor(sorted.length / 2)
  const middle = sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
  return { middle, least: sorted[0], most: sorted[sorted.length - 1] }
}

/** The model or the effort some turns ran with, as their records name it; a turn whose record names none ran as the program is set up. */
export function namedBy(runs: readonly Run[], what: 'model' | 'effort'): string {
  return [...new Set(runs.map((run) => run[what] ?? 'as set up'))].join(', ')
}
