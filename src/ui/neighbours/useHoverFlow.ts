import { useLayoutEffect, useSyncExternalStore } from 'react'
import { useRun } from '../../factory/runStore'
import { isLargeDrawing } from '../../hoverFlow/large'
import type { ID } from '../../model/types'
import { flowStandsDown } from '../../sim/runtime'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useReducedMotion } from '../tutorials/useReducedMotion'
import { useOpenCard } from '../whatIs/open'
import { pageFlow } from './flowPlace'
import { hasMap } from './hasMap'
import './flow.css'

/** What the box of a map wears while the page shows the way of its connectors: `travel` where something moves, `still` where less motion is asked and on a large drawing. */
export type FlowWorn = 'travel' | 'still'

/**
 * For the map in the card of a shape: tells the page's place (./flowPlace.ts) that this card is up, and answers
 * what the map's box wears for it. The place hears whether it plays (the run in AI factory, the data flow on a
 * plain diagram), whether less motion is asked and whether the drawing is a large one (src/hoverFlow/large.ts)
 * BEFORE it hears of the card: it never answers what is untrue for a moment. While the card is up it hears of
 * the drawing again at every change of it. Nothing is told and nothing worn in the card that is open and for a
 * shape that has no map. The card is told by its id alone: a map is drawn many times while one card stands.
 */
export function useHoverFlow(kind: 'shape', id: ID): FlowWorn | undefined {
  const runPlays = useRun((run) => run.playing)
  const flowPlays = useSim((sim) => sim.playing)
  const playing = useUI(flowStandsDown) ? runPlays : flowPlays
  const lessMotion = useReducedMotion()
  const mapped = useDoc((s) => hasMap(s.doc, id))
  const open = useOpenCard((card) => card.item !== null)
  const told = mapped && !open
  useLayoutEffect(() => pageFlow.tellPlaying(playing), [playing])
  useLayoutEffect(() => pageFlow.tellLessMotion(lessMotion), [lessMotion])
  useLayoutEffect(() => {
    const tellLarge = () => pageFlow.tellLarge(isLargeDrawing(useDoc.getState().doc))
    tellLarge()
    return useDoc.subscribe(tellLarge)
  }, [])
  useLayoutEffect(() => {
    if (!told) return
    pageFlow.tellShown({ [kind]: id })
    return () => pageFlow.tellShown(null)
  }, [told, kind, id])
  const flowing = useSyncExternalStore(pageFlow.onFlowing, pageFlow.flowingNow)
  if (!told || flowing?.of[kind] !== id) return undefined
  return flowing.travel ? 'travel' : 'still'
}
