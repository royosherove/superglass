import { scenariosOf } from '../../model/factory'
import type { ArchDocument, Scenario, ScenarioStep } from '../../model/types'

/**
 * Other ways a story goes (docs/design/ai-factory-story.md, 4.7): the scenarios that begin as this one does and
 * then differ. Nothing is saved: they are found by comparing the hops of the steps, so two scenarios written
 * at different times, or by an agent, are found the same way. Pure.
 */

/** What a step travels, as one text: the same for two steps that travel the same connectors, whatever they say. */
function travelled(step: ScenarioStep): string {
  return (step.hops ?? [])
    .map((hop) => `${hop.diagram ?? ''}|${hop.edge}|${hop.back ? 'back' : ''}`)
    .sort()
    .join(' + ')
}

/** The steps of a scenario that move something, each with its place in the list. Captions with nothing moving are skipped. */
function moving(scenario: Scenario): Array<{ index: number; hops: string }> {
  const out: Array<{ index: number; hops: string }> = []
  ;(scenario.steps ?? []).forEach((step, index) => {
    if ((step.hops ?? []).length > 0) out.push({ index, hops: travelled(step) })
  })
  return out
}

/**
 * Every other scenario of the document whose hops begin as this one's do and then differ, or go on where this
 * one ends, or end where this one goes on. `at` is the number, from 1, of this scenario's step where they part:
 * its first step that travels something the other does not, and one more than its last step when it is the
 * other that goes on. Captions with nothing moving are skipped in the comparison and counted in the number. In
 * the order of `scenariosOf(doc)`; none for a scenario with no step that moves.
 *
 * Whatever load either sends: a story is the steps of its lead, and Story tells the lead alone (the
 * specification's 2.3), so a path kept from "A working day" and another way told from it are two ways though
 * both send a stream.
 */
export function otherWays(doc: ArchDocument, scenario: Scenario): Array<{ scenario: Scenario; at: number }> {
  const mine = moving(scenario)
  if (mine.length === 0) return []
  const out: Array<{ scenario: Scenario; at: number }> = []
  for (const other of scenariosOf(doc)) {
    if (other === scenario || other.id === scenario.id) continue
    const theirs = moving(other)
    let shared = 0
    while (shared < mine.length && shared < theirs.length && mine[shared].hops === theirs[shared].hops) shared++
    // They begin the same way, and are not the same way all along.
    if (shared === 0 || (shared === mine.length && shared === theirs.length)) continue
    out.push({ scenario: other, at: shared < mine.length ? mine[shared].index + 1 : (scenario.steps ?? []).length + 1 })
  }
  return out
}

/**
 * The step of `to` at the same place as step `step` of `from`, measured in hops: the one after which as many
 * steps have moved something. `step` and the answer are places in the list of steps, from 0, as a beat of a
 * told scenario is counted; -1 is before the first step, and the answer when nothing has moved yet. A story
 * that has fewer steps that move something is at its last one.
 */
export function samePlace(from: Scenario, step: number, to: Scenario): number {
  const last = Number.isFinite(step) ? Math.floor(step) : -1
  const done = moving(from).filter((one) => one.index <= last).length
  const theirs = moving(to)
  if (done === 0 || theirs.length === 0) return -1
  return theirs[Math.min(done, theirs.length) - 1].index
}
