import { adviseFactory, everyFinding, findingsAtRest } from '../../../factory/advice'
import type { FactoryGraph } from '../../../factory/engine/types'
import { partWhileMarked } from '../../../factory/whileQuiet'
import type { ArchDocument, FactoryRun, Scenario } from '../../../model/types'
import { saysNoWork } from '../../../model/saysNoWork'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'

/**
 * LIST THEM. Where the findings about running a drawing rest (nothing in it says how work runs), Build's dock
 * says how many in one line with a button, and a press lists them: a choice of the window
 * (`useUI.findingsListedOf`, the id of the drawing), written to no file and kept over no reload. It holds while
 * that drawing is open, whatever is fixed in it, and ends when another drawing is opened.
 */

/** True while a person has asked for the findings of this drawing to be listed. A drawing as of a phase bears the id of its document. */
function findingsListed(doc: Pick<ArchDocument, 'id'>): boolean {
  return useUI.getState().findingsListedOf === doc.id
}

/** What a press of "List them" does: the findings of the open drawing are listed from now on. */
export function listFindings(): void {
  useUI.getState().listFindingsOf(useDoc.getState().doc.id)
}

/** The list of advice as the window lists it: `adviseFactory`, and every finding once a person asked for them. */
export function adviseAsListed(doc: ArchDocument, graph: FactoryGraph, scenario?: Scenario): ReturnType<typeof adviseFactory> {
  return (findingsListed(doc) ? everyFinding : adviseFactory)(doc, graph, scenario)
}

/**
 * Calls `changed` whenever the choice turns, so that the list is asked again, and takes the choice back when
 * another drawing is opened. What is returned ends both.
 */
export function onFindingsListedChanged(changed: () => void): () => void {
  const stopDoc = useDoc.subscribe((state, before) => {
    if (state.doc.id !== before.doc.id) useUI.getState().listFindingsOf(null)
  })
  const stopChoice = useUI.subscribe((state, before) => {
    if (state.findingsListedOf !== before.findingsListedOf) changed()
  })
  return () => {
    stopDoc()
    stopChoice()
  }
}

/**
 * True where findings about running the drawing rest: nothing in it says how work runs and nobody asked for
 * them. Build's dock then says no line of how the drawing runs.
 */
export function findingsRest(doc: ArchDocument): boolean {
  return saysNoWork(doc) && !findingsListed(doc)
}

/**
 * How many findings Build's dock says are not listed, in the place of those lines. Where it is 0 the dock says
 * no such line and offers no button: a count of nought is never said.
 */
export function findingsNotListed(doc: ArchDocument, graph: FactoryGraph): number {
  return findingsRest(doc) ? findingsAtRest(doc, graph) : 0
}

/**
 * What a panel says of the load it reads where nothing in the drawing says how work runs: the one sentence that
 * heads such a load at every door (../../../factory/whileQuiet.ts), which names what its figures rest on. Null on
 * every other drawing, and for a run that is no load worked out here (the lead, a recorded run, no run).
 */
export function loadRestsOn(doc: ArchDocument, run: Pick<FactoryRun, 'part' | 'source'> | null): string | null {
  if (run === null || run.part !== 'load' || run.source === 'recorded') return null
  return partWhileMarked(doc, 'load')?.says ?? null
}
