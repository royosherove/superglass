import { inLineAt } from '../factory/bottleneck'
import { readRun } from '../factory/engine'
import type { FactoryGraph, RunCame } from '../factory/engine'
import { fellBehindIn, verdict } from '../factory/simulate'
import { constraintOf } from '../factory/waits'
import type { Constraint } from '../factory/waits'
import type { FactoryRun, StationId } from '../model/types'
import { cutShort } from './runCut'

/**
 * What an answer keeps of a run that it works out beside the run of its request (the run it is compared with, a
 * what-if of the scenario, a trial): what the run came to, and the few things that only its record could say.
 * The record is let go once this is read, so a request holds the record of its own run and of the one run in
 * work, however many runs it sets beside its own.
 */
export interface ReadDown extends RunCame {
  /** The shape it fell behind at, as its verdict reads the record. */
  fellBehind: StationId | null
  /** What limited how much it got done; null where that was not asked for, and of a run that ended too big. */
  constraint: Constraint | null
  /** How many stood in line at its end at the shape asked of; null where none was asked of, and of a run that ended too big. */
  inLine: number | null
}

/** What the answer will ask of the record: its bottleneck, and the line at one shape at its end. */
export interface AskedOfRecord {
  constraint: boolean
  lineAt: StationId | null
}

/** Nothing is asked of the record beyond what the run came to. */
export const NOTHING_ASKED: AskedOfRecord = { constraint: false, lineAt: null }

/** What a door hands in for a run that was wanted: its record, or the record read down where the asker said what it keeps of it. */
export type RunWorked = FactoryRun | ReadDown

/** The record of a run that was wanted whole. */
export function recordOf(worked: RunWorked): FactoryRun {
  if (!('spans' in worked)) throw new TypeError('A run that was wanted whole was handed in read down.')
  return worked
}

/** What was read of a run that was wanted read down. */
export function readOf(worked: RunWorked): ReadDown {
  if ('spans' in worked) throw new TypeError('A run that was wanted read down was handed in whole.')
  return worked
}

/** A record read down to what an answer keeps of it. Of a run that ended too big nothing is read: it is no figure. */
export function readDown(record: FactoryRun, graph: FactoryGraph, asked: AskedOfRecord): ReadDown {
  const { items: _items, spans: _spans, marks: _marks, ...came } = record
  if (cutShort(record)) return { ...came, fellBehind: null, constraint: null, inLine: null }
  const reader = readRun(record, graph)
  return {
    ...came,
    fellBehind: fellBehindIn(record),
    constraint: asked.constraint ? constraintOf(record, graph, reader, verdict(record, graph, reader)) : null,
    inLine: asked.lineAt === null ? null : inLineAt(record, graph, reader, asked.lineAt, record.ended),
  }
}
