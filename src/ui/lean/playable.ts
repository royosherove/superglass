import { saidName } from '../../drop/words'
import { factoryGraph, openScenario, useRun } from '../../factory'
import { nodeOf } from '../../factory/advice/read'
import { refOf } from '../../factory/advice/rules'
import { playable } from '../../factory/playable'
import type { Playable } from '../../factory/playable'
import type { FactoryGraph } from '../../factory/engine/types'
import { NOTHING_TO_PLAY, nothingToPlayFrom } from '../../factory/words/leanLines'
import { kindName } from '../../model/shapeWords'
import type { ArchDocument } from '../../model/types'
import { playRefused } from '../../sim/loopsPlay'
import { flowsWouldPlay } from '../../sim/playsAlone'
import { runHoldsStage } from '../../sim/runHoldsStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { graphAsDrawn } from '../lineCard/graphAsDrawn'

/*
 * WHAT THE GREY “Play” OF THE TOOL LINE SAYS (./ToolLine.tsx). It is grey only where nothing could move: no
 * piece of work can be played (../../factory/playable.ts), no connector carries data for the flows to play alone
 * (../../sim/playsAlone.ts), which they do only while no run has the stage (../../sim/runHoldsStage.ts), and no
 * loop would travel either (../../sim/loopsPlay.ts).
 */

/**
 * What the grey button says of such an answer, null where a piece of work can be played. The shape at which the
 * work would start is named as a sentence names a thing: its name on one line, cut where it is long, between
 * quotation marks; and by the word of its kind where it has no name, or one that shows nothing. Where the stage
 * draws it under another name than the file's, it is named by that one.
 */
function whyNot({ can, stuckAt }: Playable, graph: FactoryGraph, doc: ArchDocument): string | null {
  if (can) return null
  const shape = stuckAt && nodeOf(doc, refOf(stuckAt))
  if (!shape) return NOTHING_TO_PLAY
  const drawn = graphAsDrawn(graph).stations.get(stuckAt.id)?.label ?? stuckAt.label
  return nothingToPlayFrom(saidName(drawn === stuckAt.label ? shape.label : drawn, kindName(shape)))
}

/**
 * Why Play has nothing to play on the drawing on the stage under the scenario in hand, as the grey “Play” says
 * it; null where a piece of work can be played, the flows would play alone, or a loop would travel. No dot is
 * sent beside a run that has the stage, so the flows count only while none has it. Asked again whenever the
 * drawing changes, a run comes to have the stage or loses it, and whenever another scenario or phase is taken in
 * hand or other shapes are shown: those are the window's choices, so their change draws the component anew.
 */
export function useNothingToPlay(): string | null {
  useUI((ui) => ui.scenarioId)
  useUI((ui) => ui.shownNodeIds)
  useUI((ui) => ui.phaseHolds?.phase)
  const runHasStage = useRun(runHoldsStage)
  return useDoc(({ doc }) => {
    const graph = factoryGraph()
    const why = whyNot(playable(graph, openScenario()), graph, doc)
    return why && (runHasStage || !flowsWouldPlay()) ? playRefused(why) : null
  })
}
