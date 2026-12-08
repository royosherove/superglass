import { findingsOf } from '../findings'
import { verdict } from '../simulate'
import type { Constraint } from '../waits'
import { constraintOf } from '../waits'
import { lineAtReviewer } from '../waits/testkit'
import type { Fixture } from '../waits/testkit'
import type { PlayContext } from './types'

/**
 * For the tests of this folder: what a play is asked with, on a record of the product's engine in which a line
 * grows in front of one reviewer (`lineAtReviewer`), with Simulate's verdict of it, its findings, and whatever
 * the rule says of its bottleneck today.
 */
export function atReviewer(): PlayContext & Fixture {
  const fixture = lineAtReviewer()
  const { run, graph, reader } = fixture
  const said = verdict(run, graph, reader)
  return { ...fixture, whatIf: null, verdict: said, constraint: constraintOf(run, graph, reader, said), findings: findingsOf(run, graph, reader), tried: [], kept: [], adopted: null }
}

/** A bottleneck at the reviewer, written out by hand: what the rule will say of that record once it is written. */
export const AT_REVIEWER: Constraint = {
  none: null,
  at: 'reviewer',
  seenAt: null,
  kind: 'tooFew',
  rule: false,
  limits: 'done',
  share: 0.8,
  closedShare: 0,
  also: null,
  second: null,
  room: [],
  moment: 14_400,
  usual: false,
}
