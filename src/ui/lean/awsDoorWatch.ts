import { toast } from '../../commands/context'
import { stripHidden } from '../../commands/defs/factory'
import { leanInUse, onShellChange } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { awsDoorOpen, subscribe as onAwsDoorChange, setAwsDoorOpen } from '../rail/awsDoorOpen'

const lower = (): void => setAwsDoorOpen(false)

/**
 * Lets no door of AWS stand where none can, from the instant the folder's file loads (./index.ts); returns what
 * stops it (for tests).
 *
 * A switch of the interface, there or back, leaves no door open: the rail's door would open again on “Shape…”,
 * and the holder's on the rail. At a page's first switch the folder comes after the choice, so the watch lowers
 * the flag as it starts.
 *
 * While the simple UI is in use with the interface hidden no door can stand: the tool line is out of the page,
 * and a rail that a place's classic bars brought back is not drawn. A flag that goes up there is lowered in the
 * same turn, so that no door opens when the interface is shown again, and the app says how to show it. It hears
 * the flag itself: the command raises the flag in a task of its own, after its hearers were told. The classic UI
 * is left as it is.
 */
export function startAwsDoorWatch(): () => void {
  const stops = [
    onShellChange(lower),
    onAwsDoorChange(() => {
      const showFirst = leanInUse() && !useUI.getState().showUI ? stripHidden() : undefined
      if (!awsDoorOpen() || showFirst === undefined) return
      lower()
      toast(showFirst)
    }),
  ]
  lower()
  return () => {
    for (const stop of stops) stop()
  }
}
