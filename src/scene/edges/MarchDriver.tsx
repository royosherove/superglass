import { addAfterEffect, addEffect, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { useRun } from '../../factory'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useLayersAway } from './layersAway'
import { marchStands, marchSteps, pageHoldsStill, someLineTravels } from './march'

/**
 * The one clock of the dashes that travel: the steps of march.ts on the stage of the app, its clock and its
 * timer, told whatever may hold the lines or let them go. It writes into no store and into no drawing.
 */

const LESS_MOTION = '(prefers-reduced-motion: reduce)'

/** Tells `reader` whenever one of the reasons of the moment may have begun or ended; the answer ends the telling. */
function hearTheMoment(reader: () => void): () => void {
  // Of the interface only what the reasons read: a picture that is being made and which interface is in use.
  const ui = useUI.subscribe((now, before) => {
    if (now.exporting !== before.exporting || now.appMode !== before.appMode) reader()
  })
  const stops = [ui, useDoc.subscribe(reader), useSim.subscribe(reader), useRun.subscribe(reader), useLoopsAlone.subscribe(reader)]
  document.addEventListener('visibilitychange', reader)
  const asked = typeof matchMedia === 'function' ? matchMedia(LESS_MOTION) : null
  asked?.addEventListener('change', reader)
  return () => {
    for (const stop of stops) stop()
    document.removeEventListener('visibilitychange', reader)
    asked?.removeEventListener('change', reader)
  }
}

function Marching() {
  const invalidate = useThree((state) => state.invalidate)
  const get = useThree((state) => state.get)
  const steps = useMemo(
    () =>
      marchSteps({
        invalidate: () => invalidate(),
        moves: () => marchStands(get().frameloop, useDoc.getState().doc) === null,
        now: () => performance.now(),
        setTimer: (run, ms) => window.setTimeout(run, ms),
        clearTimer: (timer) => window.clearTimeout(timer),
      }),
    [invalidate, get],
  )
  useEffect(() => {
    const stops = [addEffect(steps.began), addAfterEffect(steps.ended), hearTheMoment(steps.heard)]
    // The first step, and the step after a line has come to say the word.
    steps.heard()
    return () => {
      for (const stop of stops) stop()
      steps.end()
    }
  }, [steps])
  // After the clocks of Play and of a run (-2), before the lines read the sum (0).
  useFrame(steps.frame, -1)
  return null
}

/** Mounted by the stage of the app alone: a stage without it draws every line where its drawing lays it. */
export function MarchDriver() {
  const [still] = useState(pageHoldsStill)
  const doc = useDoc((s) => s.doc)
  const away = useLayersAway(doc)
  const travels = useMemo(() => !still && someLineTravels(doc, away), [still, doc, away])
  return travels ? <Marching /> : null
}
