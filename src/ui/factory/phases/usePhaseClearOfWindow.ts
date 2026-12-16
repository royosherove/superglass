import { useEffect, useRef } from 'react'
import type { ID } from '../../../model/types'
import { shapesOnStage } from '../../../scene/stage/rig/framing'
import { framingIsAutomatic } from '../../../scene/stage/Rig'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bringIntoView } from '../../phases/arrive'

/**
 * WHERE THE WINDOW STANDS OVER A DRAWING THAT IS NOT FRAMED FOR EACH PHASE, A PHASE THAT IS SHOWN STANDS CLEAR
 * OF IT. The stage is framed there once, for the phase it then shows; a later phase may bring a shape in above
 * that framing, under the window. So when another phase is taken in hand, or all phases at once, every shape the
 * stage then shows is brought into view by the least move, the one a shape that arrives gets
 * (src/ui/phases/arrive.ts): nothing moves where they stand clear already, else the drawing slides at the size
 * it has, and backs off only where a slide cannot hold them all. It never closes in.
 *
 * `follows`: the room of the stage has the window's word and keeps it. Only a change of the phase in hand WHILE
 * it follows asks: the phase that is in hand as it starts to follow is framed by the stage itself. The phase in
 * hand is what is followed, and the stage is asked only where it shows that phase: presenting takes the phase
 * off the stage and gives it back with the phase in hand unchanged, so nothing is asked as it begins or ends.
 * A view a person placed is not asked here: what another phase adds is brought into it by the phases' own rule
 * (`followPhase` of src/ui/phases/arrive.ts), and every shape is asked for again once the drawing is framed anew.
 */
export function usePhaseClearOfWindow(follows: boolean): void {
  const inHand = useUI((s) => s.phaseAt)
  const followed = useRef<{ phase: ID | null } | null>(null)
  useEffect(() => {
    const before = followed.current
    followed.current = follows ? { phase: inHand } : null
    if (!follows || before === null || before.phase === inHand) return
    const onStage = useUI.getState().phaseHolds?.phase ?? null
    if (onStage !== inHand || !framingIsAutomatic()) return
    bringIntoView(shapesOnStage(useDoc.getState().doc))
  }, [inHand, follows])
}
