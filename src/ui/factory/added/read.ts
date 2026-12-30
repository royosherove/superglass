import { openScenario, runReader, useRun } from '../../../factory'
import type { FactoryGraph } from '../../../factory/engine'
import { fill } from '../../../extend/view/fill'
import type { Filled } from '../../../extend/view/types'
import type { ArchDocument, FactoryRun, StationId } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { stageOfRun } from '../stageOfRun'
import { entryOf, useEntry } from './entries'
import type { AddedEntry } from './entries'
import { choicesFor, useAdded } from './store'
import type { AddedChoices } from './store'

/**
 * What a described view shows now: its description filled for the run on the stage (`fill`, the one pure step),
 * read from the stores a view may read and from nothing else: the run and its reader, the graph the run names
 * its shapes in and the diagram on the stage (as Simulate and Bottleneck read both: `stageOfRun`), the drawing, the
 * scenario in hand, and what a person chose in this view (how a table is sorted). Nothing here writes.
 *
 * The figures are the whole run's, so nothing is read from the playhead and a run that plays draws nothing here
 * again. A record that is still being worked out has no totals yet: what the run before it came to stands until
 * the next one is whole, as in Simulate's table.
 */

/** What the last answer of a view was made from: asked again with the same, it is not made again. */
interface Made {
  entry: AddedEntry
  run: FactoryRun | null
  graph: FactoryGraph
  doc: ArchDocument
  scenario: string
  scope: StationId
  choices: AddedChoices
  filled: Filled
}

const made = new Map<string, Made>()

/** Forgets what was made for a view: when it is given back. */
export function forgetFilled(id: string): void {
  made.delete(id)
}

/**
 * What a view shows now; null for a view that is not taken in. It never throws: a description that cannot be
 * filled for this run is said by whoever draws it (each part of the view stands inside a boundary of its own).
 */
export function filledNow(id: string): Filled | null {
  const entry = entryOf(id)
  if (!entry) return null
  const { run, status } = useRun.getState()
  const { doc } = useDoc.getState()
  const { graph, scope } = stageOfRun()
  const scenario = openScenario()
  const choices = choicesFor(useAdded.getState().views, id)
  // A record that is still being worked out has no totals yet: the answer for the run before it stands.
  const whole = run !== null && (status === 'ready' || status === 'old')
  const last = made.get(id)
  if (!whole && run !== null && last && last.entry === entry && last.doc.id === doc.id && last.run !== null) return last.filled
  const read = whole ? run : null
  if (last && last.entry === entry && last.run === read && last.graph === graph && last.doc === doc && last.scenario === scenario.id && last.scope === scope && last.choices === choices) return last.filled
  const filled = fill(entry.content, { run: read, reader: whole ? runReader() : null, graph, doc, scenario, at: 0, scope, sorts: choices.sorts })
  made.set(id, { entry, run: read, graph, doc, scenario: scenario.id, scope, choices, filled })
  return filled
}

/**
 * What the view tells the agent of what is in hand: the card's sentence as it reads now, 600 characters at
 * most; where there is nothing to read, the sentence that says so.
 */
export function inHandOf(id: string): string | null {
  try {
    const filled = filledNow(id)
    if (!filled) return null
    return (filled.empty !== null ? filled.empty.title : filled.card.say).slice(0, 600)
  } catch {
    return null
  }
}

/** The same for a component: it draws again when the run, the drawing, the scenario in hand, the view or a choice in it changes. */
export function useFilled(id: string): Filled | null {
  useEntry(id)
  useRun((s) => s.run)
  useRun((s) => s.status)
  useRun((s) => s.alone)
  useDoc((s) => s.doc)
  useUI((s) => s.scenarioId)
  useAdded((s) => choicesFor(s.views, id))
  return filledNow(id)
}
