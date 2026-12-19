import { saidName } from '../../drop/words'
import { factoryGraph, openScenario, useRun } from '../../factory'
import { nodeOf } from '../../factory/advice/read'
import { refOf } from '../../factory/advice/rules'
import { playable } from '../../factory/playable'
import type { Playable } from '../../factory/playable'
import { NOTHING_TO_PLAY, nothingToPlayFrom } from '../../factory/words/leanLines'
import { kindName } from '../../model/shapeWords'
import type { ArchDocument } from '../../model/types'
import { playRefused } from '../../sim/loopsPlay'
import { flowsWouldPlay } from '../../sim/playsAlone'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { usePlayStartsNoRunHere } from '../factory/picture/actions'
import { PLAY_STARTS_NO_RUN } from '../factory/picture/words'

/*
 * WHAT THE GREY “Play” OF THE TOOL LINE SAYS (./ToolLine.tsx). It is grey only where nothing could move: no
 * piece of work can be played (../../factory/playable.ts), no connector carries data for the flows to play alone
 * (../../sim/playsAlone.ts), which they do only while no run is on the stage, and no loop would travel either
 * (../../sim/loopsPlay.ts).
 */

/**
 * What the grey button says of such an answer, null where a piece of work can be played. The shape at which the
 * work would start is named as a sentence names a thing: its name on one line, cut where it is long, between
 * quotation marks; and by the word of its kind where it has no name, or one that shows nothing.
 */
function whyNot({ can, stuckAt }: Playable, doc: ArchDocument): string | null {
  if (can) return null
  const shape = stuckAt && nodeOf(doc, refOf(stuckAt))
  return shape ? nothingToPlayFrom(saidName(shape.label, kindName(shape))) : NOTHING_TO_PLAY
}

/**
 * Why Play has nothing to play on the drawing on the stage under the scenario in hand, as the grey “Play” says
 * it; null where a piece of work can be played, the flows would play alone, or a loop would travel. A run on the
 * stage has the stage and no dot is sent beside it, so the flows count only while none stands there. On a picture,
 * where the key of Play starts no run, it is what that key says. Asked again whenever the drawing changes, a run
 * comes onto the stage or leaves it, and whenever another scenario is taken in hand or other shapes are shown:
 * those are the window's choices, so their change draws the component anew.
 */
export function useNothingToPlay(): string | null {
  useUI((ui) => ui.scenarioId)
  useUI((ui) => ui.shownNodeIds)
  const startsNoRun = usePlayStartsNoRunHere()
  const runStands = useRun(({ run }) => run !== null)
  return useDoc(({ doc }) => {
    const why = startsNoRun ? PLAY_STARTS_NO_RUN : whyNot(playable(factoryGraph(), openScenario()), doc)
    return why && (runStands || !flowsWouldPlay()) ? playRefused(why) : null
  })
}
