import { toast, untoast } from '../../../commands/context'
import { adviseFactory, everyFinding, findingsAtRest } from '../../../factory/advice'
import type { FactoryGraph } from '../../../factory/engine/types'
import { partWhileMarked, playStartsNoRun } from '../../../factory/picture'
import { useRun } from '../../../factory/runStore'
import type { ArchDocument, FactoryRun, Scenario } from '../../../model/types'
import { notMeantToRun } from '../../../model/notMeantToRun'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { factoryViewParts, useFactoryViewParts } from '../slots'
import { A_PICTURE_PLAYS_IN_STORY, PLAY_STARTS_NO_RUN } from './words'

/** True while the open document is marked as not meant to run as a factory; whoever draws with it is drawn again when the mark turns. */
export function useNotMeantToRun(): boolean {
  return useDoc((s) => notMeantToRun(s.doc))
}

/**
 * THE ONE READING of the stage as it stands for "would a press of Play start the first run of a picture"
 * (../../../factory/picture.ts): the open drawing, whether a run is on the stage, and whether the view in hand
 * waits for the first press of Play. The key of Play and everything that says what that key would do ask here.
 */
export function playStartsNoRunHere(): boolean {
  return playStartsNoRun(useDoc.getState().doc, useRun.getState().run !== null, !factoryViewParts(useUI.getState().factoryView).needsRun)
}

/** The same answer for a component, which is drawn again when the mark turns, a run comes or goes, or another view is in hand. */
export function usePlayStartsNoRunHere(): boolean {
  useNotMeantToRun()
  useRun((run) => run.run !== null)
  useFactoryViewParts(useUI((ui) => ui.factoryView))
  return playStartsNoRunHere()
}

/**
 * What a command that waits for a run says of Play: `playFirst`, its own clause with the key of Play, and on a
 * picture, where that key starts no run, where its stories play.
 */
export function playFirstOrInStory(playFirst: string): string {
  return playStartsNoRunHere() ? A_PICTURE_PLAYS_IN_STORY : playFirst
}

/** What a door that would make the first run of a picture says, as a message: the commands' clause with its full stop. */
const STORIES_PLAY_SAID = `${A_PICTURE_PLAYS_IN_STORY}.`

/** The two sentences a picture answers a press with: what Play says, and what every other door of a run says. */
const SAID_OF_A_PICTURE = [PLAY_STARTS_NO_RUN, STORIES_PLAY_SAID] as const

/**
 * Says one of the two sentences and takes the other back, so that the answer to the last press stands alone. A
 * message that still stands is not said again: a held key says it once.
 */
export function sayOfPicture(sentence: (typeof SAID_OF_A_PICTURE)[number]): void {
  for (const other of SAID_OF_A_PICTURE) if (other !== sentence) untoast(other)
  toast(sentence)
}

/**
 * A door that makes a run where none stands (a step, work sent by hand, other chances, a path kept as a story, the
 * next breakpoint, a run set beside another), as its command runs it. On a picture, where it would make the first
 * run, it makes none and one sentence says where the stories play: the answer that the key of Play asks.
 */
export function unlessFirstRunOfPicture(door: () => void): () => void {
  return () => {
    if (playStartsNoRunHere()) sayOfPicture(STORIES_PLAY_SAID)
    else door()
  }
}

/**
 * LIST THEM. Where the findings about running a drawing rest (the mark stands), Build's dock says how many in one
 * line with a button, and a press lists them: a choice of the window (`useUI.findingsListedOf`, the id of the
 * drawing), written to no file and kept over no reload. It holds while that drawing is open, whatever is fixed
 * in it, and ends when another drawing is opened.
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
 * True where findings about running the drawing rest: the mark stands and nobody asked for them. Build's dock
 * then says no line of how the drawing runs.
 */
export function findingsRest(doc: ArchDocument): boolean {
  return notMeantToRun(doc) && !findingsListed(doc)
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
 * heads such a load at every door (../../../factory/picture.ts), which names what its figures rest on. Null on
 * every other drawing, and for a run that is no load worked out here (the lead, a recorded run, no run).
 */
export function loadRestsOn(doc: ArchDocument, run: Pick<FactoryRun, 'part' | 'source'> | null): string | null {
  if (run === null || run.part !== 'load' || run.source === 'recorded') return null
  return partWhileMarked(doc, 'load')?.says ?? null
}
