import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'

/**
 * Whether the dashes that travel and the glows that pulse on this page hold still because the person stopped
 * them (the reason is read by ../scene/edges/march.ts: this keeps the switch). It is the page's alone: moving
 * when the page loads, in no drawing, no file and no step of Undo, not kept by the browser; the report of the
 * page tells the server of its workspace how it stands; each window has its own.
 */
interface MotionHeldState {
  held: boolean
}

export const useMotionHeld: UseBoundStore<StoreApi<MotionHeldState>> = create<MotionHeldState>()(() => ({ held: false }))

/** How the switch stands now. */
export const motionIsHeld = (): boolean => useMotionHeld.getState().held

/** Turns the switch, and answers how it stands now. */
export function switchMotionHeld(): boolean {
  const held = !motionIsHeld()
  useMotionHeld.setState({ held })
  return held
}
