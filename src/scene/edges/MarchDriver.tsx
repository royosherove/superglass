import { addAfterEffect, addEffect, useFrame, useThree } from '@react-three/fiber'
import type { RootState } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { useRun } from '../../factory'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { useSim } from '../../sim/simStore'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useMotionHeld } from '../../store/motionHeld'
import { useUI } from '../../store/uiStore'
import { personZooms } from '../interaction/viewAtHand'
import { haloWearersNow } from '../look/wearers'
import { useLayersAway } from './layersAway'
import { marchStands, marchSteps, pageHoldsStill, someHaloBreathes, someLineTravels } from './march'

/**
 * The one clock of the dashes that travel and of the glows that breathe: the steps of march.ts on the stage of
 * the app, its clock and its timer, told whatever may hold the lines or let them go. It writes into no store and
 * into no drawing.
 */

/** What a person does that keeps the lines from resting, heard on the window: that it came, never what it was. */
const TOUCHES = ['keydown', 'pointerdown', 'pointermove', 'wheel'] as const
const HEARD = { capture: true, passive: true } as const

const LESS_MOTION = '(prefers-reduced-motion: reduce)'

/** Tells `reader` whenever one of the reasons of the moment may have begun or ended; the answer ends the telling. */
function hearTheMoment(reader: () => void): () => void {
  // Of the interface only what the reasons read: a picture that is being made, which interface is in use and
  // whether the stage is presented.
  const ui = useUI.subscribe((now, before) => {
    if (now.exporting !== before.exporting || now.appMode !== before.appMode || now.presenting !== before.presenting) reader()
  })
  const stops = [ui, useDoc.subscribe(reader), useSim.subscribe(reader), useRun.subscribe(reader), useLoopsAlone.subscribe(reader), useMotionHeld.subscribe(reader)]
  document.addEventListener('visibilitychange', reader)
  const asked = typeof matchMedia === 'function' ? matchMedia(LESS_MOTION) : null
  asked?.addEventListener('change', reader)
  return () => {
    for (const stop of stops) stop()
    document.removeEventListener('visibilitychange', reader)
    asked?.removeEventListener('change', reader)
  }
}

/**
 * Whether the step of a frame counts toward a slow drawing, asked once after each such frame: not where the
 * person zoomed in it, nor where the drawing or the view is not the one of the step before (a shape is dragged,
 * a text typed, a paste, a pan, a turn), whose frame is heavy with work of its own. The first step has none
 * before it.
 */
function stepsThatCount(get: () => RootState): () => boolean {
  let drawing: ArchDocument | null = null
  const view = new Float64Array(32)
  return () => {
    const doc = useDoc.getState().doc
    const { matrixWorld, projectionMatrix } = get().camera
    const at = [...matrixWorld.elements, ...projectionMatrix.elements]
    const same = doc === drawing && at.every((n, i) => n === view[i])
    drawing = doc
    view.set(at)
    return same && !personZooms()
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
        counts: stepsThatCount(get),
        presents: () => useUI.getState().presenting,
      }),
    [invalidate, get],
  )
  useEffect(() => {
    // Another drawing in place of the one that stood, by its id, begins anew before the steps hear of it.
    const another = useDoc.subscribe((now, before) => {
      if (now.doc.id !== before.doc.id) steps.anew()
    })
    const stops = [another, addEffect(steps.began), addAfterEffect(steps.ended), hearTheMoment(steps.heard)]
    const touched = () => steps.touched()
    for (const touch of TOUCHES) window.addEventListener(touch, touched, HEARD)
    // The first step, and the step after a line has come to say the word.
    steps.heard()
    return () => {
      for (const stop of stops) stop()
      for (const touch of TOUCHES) window.removeEventListener(touch, touched, HEARD)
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
  // Who wears a halo turns with the selection: a glowing line past the bound that is selected begins to breathe.
  const selection = useUI((s) => s.selection)
  // The wearers of the moment are chosen from the drawing and the selection in hand, which this asks again for.
  // oxlint-disable-next-line react/exhaustive-deps
  const moves = useMemo(() => !still && (someLineTravels(doc, away) || someHaloBreathes(doc, away, haloWearersNow().connectors)), [still, doc, away, selection])
  return moves ? <Marching /> : null
}
