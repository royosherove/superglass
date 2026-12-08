import { useEffect } from 'react'
import { bridge } from '../../../scene/bridge'
import { freeNow } from '../../../scene/stage/freeNow'
import { framingIsAutomatic } from '../../../scene/stage/Rig'
import { useUI } from '../../../store/uiStore'

/**
 * THE STAGE TAKES THE PHASE'S OWN FIT, WHICHEVER WAY THE PHASE WAS REACHED. By
 * itself the stage frames everything again only when a card comes, goes or grows (`watchFree` of
 * src/scene/stage/Rig.ts): the cards of two phases that are one size left the second phase in the first one's
 * framing; and such a framing comes no closer than the last fit that was asked for, which the stage made before
 * this view had said that its drawing is framed without the layers' sheets (opened in the view, the drawing did
 * not grow when the window was put away). So the view asks: once the stage's room has the view's word in its sum
 * (`said`), and from then whenever another phase holds the stage, or none any more, everything shown is framed,
 * into what the interface leaves free as the page has it now. Only while the framing is the automatic one: a
 * view a person placed is theirs, here as everywhere.
 *
 * No run of the effect is told from another: a development server runs every effect twice as a component mounts
 * and a build once, and the two frame alike only where a second run asks what the first asked.
 */
export function useFitOfPhase(said: boolean): void {
  const held = useUI((s) => s.phaseHolds?.phase ?? null)
  useEffect(() => {
    if (!said || !framingIsAutomatic()) return
    freeNow(true)
    bridge.camera?.fit('all')
  }, [held, said])
}
