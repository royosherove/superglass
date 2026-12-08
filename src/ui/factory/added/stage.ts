import { useRun } from '../../../factory'
import type { Callout, RunState } from '../../../factory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { onEntriesChanged } from './entries'
import { filledNow } from './read'

/**
 * What a described view puts on the stage (the plan of "extend", section 3): the plates of its rule, under the
 * view's own id as their owner, and the light on their shapes. No React, and nothing is drawn here: the scene
 * draws the callouts and the spotlight this file hands to `useRun`, so a picture and a clip have them. Both
 * follow the run. When it stops (the view's `leave`) nothing of the view stays on the stage.
 */

/** The plates of a view as the run's store takes them: on the shape, its name as the title, the rule's line under it. */
export function calloutsOf(view: string): Callout[] {
  const filled = filledNow(view)
  if (!filled) return []
  return filled.plates.map((plate) => ({ id: `${view}:${plate.station}`, at: { node: plate.node }, title: plate.title, text: plate.text }))
}

/**
 * Starts laying a view's plates and lighting their shapes, and follows the run, the drawing, the scenario in
 * hand and the view's own description from then on. Answers the function that stops it: that takes the plates
 * off, and the light when it is still this view's.
 */
export function startStage(view: string): () => void {
  let stopped = false
  let after: ReturnType<typeof setTimeout> | null = null
  /** What the stage was last told, as text: it is told again only when this changes. */
  let told = '[]'
  /** The light this view last set: replaced or taken off only while it is still the one on the stage. */
  let lit: RunState['spotlight'] = null

  const look = (): void => {
    if (stopped) return
    let callouts: Callout[] = []
    try {
      callouts = calloutsOf(view)
    } catch (error) {
      // A description that cannot be filled for this run has no plates; the run and the stage go on.
      console.error(`The view ${view} could not lay its plates`, error)
    }
    const text = JSON.stringify(callouts)
    if (text === told) return
    told = text
    useRun.getState().setCallouts(view, callouts)
    const nodes = callouts.flatMap((callout) => ('node' in callout.at ? [callout.at.node] : []))
    const mine = lit !== null && useRun.getState().spotlight === lit
    // The light follows the plates while it is this view's, or nothing is lit: a light a person set stays theirs.
    if (lit === null ? useRun.getState().spotlight !== null : !mine) return
    lit = nodes.length > 0 ? { nodes, edges: [] } : null
    useRun.getState().setSpotlight(lit)
  }
  /** Looks now, and once more when whoever changed the stores has finished. */
  const lookNow = (): void => {
    look()
    if (stopped || after !== null) return
    after = setTimeout(() => {
      after = null
      look()
    }, 0)
  }

  const stopRun = useRun.subscribe((state, before) => {
    if (state.run !== before.run || state.status !== before.status || state.alone !== before.alone || state.part !== before.part) lookNow()
  })
  const stopUI = useUI.subscribe((state, before) => {
    if (state.scenarioId !== before.scenarioId) lookNow()
  })
  const stopDoc = useDoc.subscribe((state, before) => {
    if (state.doc !== before.doc) lookNow()
  })
  const stopEntries = onEntriesChanged(lookNow)
  lookNow()

  return () => {
    if (stopped) return
    stopped = true
    if (after !== null) clearTimeout(after)
    after = null
    stopRun()
    stopUI()
    stopDoc()
    stopEntries()
    if (lit !== null && useRun.getState().spotlight === lit) useRun.getState().setSpotlight(null)
    lit = null
    useRun.getState().setCallouts(view, [])
  }
}
