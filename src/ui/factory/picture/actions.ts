import { toast } from '../../../commands/context'
import { findingsAtRest } from '../../../factory/advice'
import type { FactoryGraph } from '../../../factory/engine/types'
import { playStartsNoRun } from '../../../factory/picture'
import { useRun } from '../../../factory/runStore'
import type { ArchDocument } from '../../../model/types'
import { notMeantToRun } from '../../../model/notMeantToRun'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { factoryViewParts, useFactoryViewParts } from '../slots'
import { A_PICTURE_PLAYS_IN_STORY, NOW_A_FACTORY, NOW_A_PICTURE, restWords } from './words'

/** The views that work a load out: Story plays one piece of work and Build draws, so neither rests. */
const VIEWS_THAT_RUN: readonly string[] = ['simulate', 'bottleneck', 'observe']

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

/**
 * A door that makes a run where none stands (a step, work sent by hand, other chances, a path kept as a story, the
 * next breakpoint), as its command runs it. On a picture, where it would make the first run, it makes none and
 * one sentence says where the stories play: the answer that the key of Play asks. A message that still stands is
 * not said again, so a held key says it once.
 */
export function unlessFirstRunOfPicture(door: () => void): () => void {
  return () => {
    if (playStartsNoRunHere()) toast(`${A_PICTURE_PLAYS_IN_STORY}.`)
    else door()
  }
}

/** True while `view` rests: it works a load out and the open document is marked as not meant to run. Its panel and its card on the stage give way to the one card that says why. */
export function useViewRests(view: string): boolean {
  return useNotMeantToRun() && VIEWS_THAT_RUN.includes(view)
}

/** What Build's dock opens with in place of how the drawing runs, while the mark stands; null for a drawing that runs. */
export function restLine(doc: ArchDocument, graph: FactoryGraph): string | null {
  return notMeantToRun(doc) ? restWords(findingsAtRest(doc, graph)) : null
}

/** Marks the drawing as not meant to run as a factory, or takes the mark off: one Undo step, said in a toast. */
export function setRunsAsFactory(runs: boolean): void {
  if (notMeantToRun(useDoc.getState().doc) === !runs) return
  useDoc.getState().updateFactory({ picture: !runs })
  toast(runs ? NOW_A_FACTORY : NOW_A_PICTURE)
}
